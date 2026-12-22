import { CONFIG } from "./config.js";
import "./ui.js"; // registra o <portal-footer>

let token = sessionStorage.getItem("portal_master_token") || "";
const codigosAtivacaoLideres = JSON.parse(sessionStorage.getItem("portal_codigos_ativacao") || "{}");
function guardarCodigoAtivacao(liderId, codigo) {
  codigosAtivacaoLideres[liderId] = codigo;
  sessionStorage.setItem("portal_codigos_ativacao", JSON.stringify(codigosAtivacaoLideres));
}

async function chamar(caminho, opcoes = {}) {
  const res = await fetch(`${CONFIG.API_BASE}${caminho}`, {
    ...opcoes,
    headers: {
      ...(opcoes.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opcoes.headers || {}),
    },
  });
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(dados.erro || `Erro ${res.status}`);
  return dados;
}

const timersMensagem = {};
function mensagem(id, texto, timeout = 5000) {
  const el = document.getElementById(id);
  el.textContent = texto;
  el.style.display = "block";
  el.style.marginTop = "0.75rem";
  el.style.color = texto.startsWith("✅") ? "#137333" : "#b3261e";
  el.style.fontWeight = "600";
  clearTimeout(timersMensagem[id]);
  if (timeout > 0) {
    timersMensagem[id] = setTimeout(() => {
      el.textContent = "";
      el.style.display = "none";
    }, timeout);
  }
}

function mensagemErro(err) {
  if (err.message === "CREDENCIAIS_INVALIDAS") {
    return "Código ou senha incorretos. Confira e tente novamente.";
  }
  if (err.message === "DADOS_INVALIDOS") {
    return "Confira os campos preenchidos e tente novamente.";
  }
  if (err.message === "FOTO_INVALIDA") {
    return "Foto inválida. Use uma imagem PNG, JPG ou WebP.";
  }
  if (err.message === "NAO_AUTENTICADO" || err.message === "SESSAO_INVALIDA") {
    return "Sessão expirada. Faça login novamente.";
  }
  return err.message;
}

function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
async function carregarBases() {
  const { bases } = await chamar("/mestre/bases");
  const select = document.getElementById("liderBase");
  select.innerHTML = "";
  const lista = document.getElementById("listaBases");
  lista.innerHTML = `<table style="border-collapse:collapse;width:100%;table-layout:fixed"><thead><tr>` +
    ["BASE","LÍDER","CÓD. ATIVAÇÃO","AÇÕES"].map(c=>`<th style="background:#1677ff;color:#fff;border:1px solid #ddd;padding:8px;text-align:left;word-break:break-word">${c}</th>`).join("") +
    `</tr></thead><tbody></tbody></table>`;
  const tbody = lista.querySelector("tbody");
  for (const base of bases) {
    const option = document.createElement("option");
    option.value = base.id;
    option.textContent = `${base.codigo} — ${base.nome}`;
    select.appendChild(option);
    const lideres = base.lideres?.length ? base.lideres : [null];
    for (const lider of lideres) {
      const tr = document.createElement("tr");
      const codigoAtivacao = lider ? codigosAtivacaoLideres[lider.id] : null;
      tr.innerHTML =
        `<td style="border:1px solid #ddd;padding:8px;word-break:break-word"><strong>${esc(base.codigo)}</strong><br>${esc(base.nome)}</td>` +
        `<td style="border:1px solid #ddd;padding:8px;word-break:break-word">${lider ? `👷 <strong>${esc(lider.nome)}</strong><br>(${esc(lider.codigo)})` : "Sem líder"}</td>` +
        `<td style="border:1px solid #ddd;padding:8px;word-break:break-word">${codigoAtivacao ? `<strong>${esc(codigoAtivacao)}</strong>` : lider?.ativacaoPendente ? "Pendente" : lider ? "Ativado" : "-"}</td>` +
        `<td style="border:1px solid #ddd;padding:8px"></td>`;
      if (lider) {
        const acoes = tr.lastElementChild;
        for (const [icone,titulo,fn] of [["🔄","Atualizar líder / gerar novo código de ativação",atualizarLider],["🔑","Remover senha do líder (ele cria nova)",removerSenhaLider],["🗑️","Excluir líder",excluirLider]]) {
          const btn=document.createElement("button"); btn.type="button"; btn.textContent=icone; btn.title=titulo;
          btn.style.cssText="display:block;margin:0 auto 4px"; btn.addEventListener("click",()=>fn(lider)); acoes.appendChild(btn);
        }
      }
      tbody.appendChild(tr);
    }
  }
}

async function entrar() {
  try {
    const dados = await chamar("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        codigo: document.getElementById("codigoMaster").value.trim(),
        senha: document.getElementById("senhaMaster").value,
      }),
    });
    if (dados.usuario.perfil !== "MESTRE") throw new Error("Acesso somente do mestre.");
    token = dados.token;
    sessionStorage.setItem("portal_master_token", token);
    document.getElementById("telaLoginMaster").classList.add("hidden");
    document.getElementById("painelMaster").classList.remove("hidden");
    preencherPerfil(dados.usuario);
    await carregarBases();
  } catch (err) {
    mensagem("mensagemMaster", "❌ " + mensagemErro(err));
  }
}

document.getElementById("btnEntrarMaster").addEventListener("click", entrar);
document.getElementById("btnCriarBase").addEventListener("click", async () => {
  const codigoBase = document.getElementById("baseCodigo").value.trim();
  const nomeBase = document.getElementById("baseNome").value.trim();
  if (codigoBase.length < 2 || nomeBase.length < 2) {
    return mensagem("mensagemCriarBase", "❌ Informe a sigla e o nome da base.");
  }
  try {
    const dados = await chamar("/mestre/bases", {
      method: "POST",
      body: JSON.stringify({
        codigo: document.getElementById("baseCodigo").value.trim(),
        nome: document.getElementById("baseNome").value.trim(),
      }),
    });
    document.getElementById("baseCodigo").value = "";
    document.getElementById("baseNome").value = "";
    fecharModais();
    await carregarBases();
  } catch (err) {
    mensagem("mensagemCriarBase", "❌ " + mensagemErro(err));
  }
});
document.getElementById("btnCriarLider").addEventListener("click", async () => {
  const baseId = document.getElementById("liderBase").value;
  const codigoLider = document.getElementById("liderCodigo").value.trim();
  const nomeLider = document.getElementById("liderNome").value.trim();
  const emailLider = document.getElementById("liderEmail").value.trim();
  if (!baseId) return mensagem("resultadoMaster", "❌ Crie ou selecione uma base primeiro.");
  if (!codigoLider) return mensagem("resultadoMaster", "❌ Informe o código do líder.");
  if (nomeLider.length < 2) return mensagem("resultadoMaster", "❌ Informe o nome completo do líder.");
  if (emailLider && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLider)) {
    return mensagem("resultadoMaster", "❌ Informe um e-mail válido para o líder.");
  }
  try {
    const dados = await chamar(`/mestre/bases/${baseId}/lider`, {
      method: "POST",
      body: JSON.stringify({
        codigo: document.getElementById("liderCodigo").value.trim(),
        nome: document.getElementById("liderNome").value.trim(),
        email: document.getElementById("liderEmail").value.trim() || undefined,
      }),
    });
    guardarCodigoAtivacao(dados.lider.id, dados.codigoAtivacao);
    document.getElementById("liderCodigo").value = "";
    document.getElementById("liderNome").value = "";
    document.getElementById("liderEmail").value = "";
    fecharModais();
    await carregarBases();
  } catch (err) {
    mensagem("resultadoMaster", "❌ " + mensagemErro(err));
  }
});
document.getElementById("btnSairMaster").addEventListener("click", () => {
  token = "";
  sessionStorage.removeItem("portal_master_token");
  window.location.href = "../../index.html";
});


let fotoMasterDataUrl = "";

function preencherPerfil(usuario) {
  document.getElementById("codigoPerfilMaster").value = usuario.codigo || "";
  document.getElementById("nomeMaster").value = usuario.nome || "";
  document.getElementById("emailMaster").value = usuario.email || "";
  fotoMasterDataUrl = usuario.fotoUrl || "";
  const preview = document.getElementById("fotoMasterPreview");
  if (fotoMasterDataUrl) {
    preview.src = fotoMasterDataUrl;
    preview.style.display = "block";
  }
}

document.getElementById("fotoMaster").addEventListener("change", (event) => {
  const arquivo = event.target.files[0];
  if (!arquivo) return;
  const imagem = new Image();
  imagem.onload = () => {
    const canvas = document.createElement("canvas");
    const tamanho = 256;
    canvas.width = tamanho;
    canvas.height = tamanho;
    const ctx = canvas.getContext("2d");
    const escala = Math.max(tamanho / imagem.width, tamanho / imagem.height);
    const largura = imagem.width * escala;
    const altura = imagem.height * escala;
    ctx.drawImage(imagem, (tamanho - largura) / 2, (tamanho - altura) / 2, largura, altura);
    fotoMasterDataUrl = canvas.toDataURL("image/jpeg", 0.85);
    const preview = document.getElementById("fotoMasterPreview");
    preview.src = fotoMasterDataUrl;
    preview.style.display = "block";
    URL.revokeObjectURL(imagem.src);
  };
  imagem.src = URL.createObjectURL(arquivo);
});

document.getElementById("btnSalvarPerfilMaster").addEventListener("click", async () => {
  try {
    const dados = await chamar("/auth/perfil", {
      method: "PUT",
      body: JSON.stringify({
        codigo: document.getElementById("codigoPerfilMaster").value.trim(),
        nome: document.getElementById("nomeMaster").value.trim(),
        email: document.getElementById("emailMaster").value.trim(),
        fotoUrl: fotoMasterDataUrl,
      }),
    });
    preencherPerfil(dados.usuario);
    mensagem("mensagemPerfil", "✅ Perfil atualizado.");
  } catch (err) {
    mensagem("mensagemPerfil", "❌ " + mensagemErro(err));
  }
});

document.getElementById("btnTrocarSenhaMaster").addEventListener("click", async () => {
  try {
    await chamar("/auth/senha", {
      method: "PUT",
      body: JSON.stringify({
        senhaAtual: document.getElementById("senhaAtualMaster").value,
        novaSenha: document.getElementById("novaSenhaMaster").value,
      }),
    });
    document.getElementById("senhaAtualMaster").value = "";
    document.getElementById("novaSenhaMaster").value = "";
    mensagem("mensagemPerfil", "✅ Senha alterada. Outras sessões foram encerradas.");
  } catch (err) {
    const texto = err.message === "SENHA_ATUAL_INVALIDA"
      ? "Senha atual incorreta." : mensagemErro(err);
    mensagem("mensagemPerfil", "❌ " + texto);
  }
});


function abrirModal(id) {
  document.getElementById(id).classList.remove("hidden");
}
function fecharModais() {
  document.querySelectorAll(".modal-overlay").forEach((modal) => modal.classList.add("hidden"));
}
document.getElementById("btnAbrirPerfil").addEventListener("click", () => abrirModal("modalPerfil"));
document.getElementById("btnAbrirCriarBase").addEventListener("click", () => abrirModal("modalCriarBase"));
document.getElementById("btnAbrirCriarLider").addEventListener("click", () => abrirModal("modalCriarLider"));
document.querySelectorAll(".btnFecharModal").forEach((btn) =>
  btn.addEventListener("click", fecharModais));
document.querySelectorAll(".modal-overlay").forEach((modal) =>
  modal.addEventListener("click", (event) => {
    if (event.target === modal) fecharModais();
  }));

function ativarOlhoSenha(campo) {
  if (!campo || campo.dataset.olhoSenha) return;
  campo.dataset.olhoSenha = "true";
  const wrapper = document.createElement("div");
  wrapper.style.position = "relative";
  campo.parentNode.insertBefore(wrapper, campo);
  wrapper.appendChild(campo);
  campo.style.paddingRight = "2.75rem";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = "🙈";
  btn.title = "Mostrar senha";
  btn.setAttribute("aria-label", "Mostrar senha");
  btn.style.cssText = "position:absolute;right:0.35rem;top:50%;transform:translateY(-50%);border:0;background:transparent;cursor:pointer;font-size:1.1rem;padding:0.25rem";
  btn.addEventListener("click", () => {
    const mostrando = campo.type === "text";
    campo.type = mostrando ? "password" : "text";
    btn.textContent = mostrando ? "🙈" : "👁️";
    btn.title = mostrando ? "Mostrar senha" : "Ocultar senha";
    btn.setAttribute("aria-label", btn.title);
    campo.focus();
  });
  wrapper.appendChild(btn);
}
document.querySelectorAll('input[type="password"]').forEach(ativarOlhoSenha);


document.getElementById("btnVoltarLogin").addEventListener("click", () => {
  window.location.href = "../../index.html";
});


let resolverConfirmacao = null;
function confirmar(titulo, texto, rotuloConfirmar = "Confirmar", mostrarCancelar = true) {
  document.getElementById("confirmacaoTitulo").textContent = titulo;
  document.getElementById("confirmacaoTexto").textContent = texto;
  document.getElementById("btnConfirmarAcao").textContent = rotuloConfirmar;
  document.getElementById("btnCancelarConfirmacao").style.display = mostrarCancelar ? "" : "none";
  document.getElementById("modalConfirmacao").classList.remove("hidden");
  return new Promise((resolve) => { resolverConfirmacao = resolve; });
}
function fecharConfirmacao(resultado) {
  document.getElementById("modalConfirmacao").classList.add("hidden");
  if (resolverConfirmacao) resolverConfirmacao(resultado);
  resolverConfirmacao = null;
}
document.getElementById("btnConfirmarAcao").addEventListener("click", () => fecharConfirmacao(true));
document.getElementById("btnCancelarConfirmacao").addEventListener("click", () => fecharConfirmacao(false));
document.getElementById("modalConfirmacao").addEventListener("click", (event) => {
  if (event.target.id === "modalConfirmacao") fecharConfirmacao(false);
});

let liderEditando = null;
function atualizarLider(lider) {
  liderEditando = lider;
  document.getElementById("editarLiderCodigo").value = lider.codigo || "";
  document.getElementById("editarLiderNome").value = lider.nome || "";
  document.getElementById("editarLiderEmail").value = lider.email || "";
  document.getElementById("editarLiderRegenerar").checked = false;
  abrirModal("modalEditarLider");
}
document.getElementById("btnSalvarLider").addEventListener("click", async () => {
  if (!liderEditando) return;
  const codigo = document.getElementById("editarLiderCodigo").value.trim();
  const nome = document.getElementById("editarLiderNome").value.trim();
  const email = document.getElementById("editarLiderEmail").value.trim();
  if (!codigo || nome.length < 2) {
    return mensagem("mensagemEditarLider", "❌ Informe código e nome do líder.");
  }
  if (document.getElementById("editarLiderRegenerar").checked) {
    const ok = await confirmar("Novo código de ativação",
      "Gerar um novo código invalida o código anterior. Continuar?", "Gerar novo código");
    if (!ok) return;
  }
  try {
    await chamar(`/mestre/lideres/${liderEditando.id}`, {
      method: "PUT",
      body: JSON.stringify({ codigo, nome, email: email || undefined }),
    });
    if (document.getElementById("editarLiderRegenerar").checked) {
      const dados = await chamar(`/mestre/lideres/${liderEditando.id}/regenerar-ativacao`,
        { method: "POST", body: "{}" });
      guardarCodigoAtivacao(liderEditando.id, dados.codigoAtivacao);
    }
    fecharModais();
    await carregarBases();
  } catch (err) {
    mensagem("mensagemEditarLider", "❌ " + mensagemErro(err));
  }
});

async function removerSenhaLider(lider) {
  const ok = await confirmar(
    "Remover senha do líder",
    `Remover a senha de ${lider.nome} (${lider.codigo})? As sessões dele serão encerradas e ele criará uma nova senha com o código de ativação. Os dados dele permanecem.`,
    "Remover senha",
  );
  if (!ok) return;
  try {
    const dados = await chamar(`/mestre/lideres/${lider.id}/remover-senha`, { method: "POST", body: "{}" });
    guardarCodigoAtivacao(lider.id, dados.codigoAtivacao);
    await carregarBases();
    await confirmar("Senha removida",
      `Passe este código de ativação para ${lider.nome} criar a nova senha: ${dados.codigoAtivacao} (válido por 48h)`,
      "Entendi", false);
  } catch (err) {
    await confirmar("Erro", "❌ " + mensagemErro(err), "Entendi", false);
  }
}

async function excluirLider(lider) {
  const ok = await confirmar(
    "Excluir líder",
    `Excluir o líder ${lider.nome} (${lider.codigo})? As sessões dele serão encerradas.`,
    "Excluir",
  );
  if (!ok) return;
  try {
    await chamar(`/mestre/lideres/${lider.id}`, { method: "DELETE" });
    delete codigosAtivacaoLideres[lider.id];
    sessionStorage.setItem("portal_codigos_ativacao", JSON.stringify(codigosAtivacaoLideres));
    await carregarBases();
  } catch (err) {
    await confirmar("Erro", "❌ " + mensagemErro(err), "Entendi", false);
  }
}
