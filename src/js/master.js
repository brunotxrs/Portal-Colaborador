import { apiFetch, obterTokenMaster, limparTokenMaster,
  loginMaster, logoutTodos, consumirMensagemSessao, temSessaoMaster, restaurarSessaoLembrada, encerrarSessao } from "./auth.js";
import { mostrarMensagem, escapeHTML, fecharAlertaPorId, formatarDataHoraLocal } from "./ui.js"; // registra o <portal-footer>
import { compartilharPrimeiroAcesso, compartilharPrimeiroAcessoTst } from "./primeiro-acesso-link.js";
import { ligarCardNotificacoes } from "./notificacoes-card.js";

let token = obterTokenMaster();
const codigosAtivacaoLideres = JSON.parse(sessionStorage.getItem("portal_codigos_ativacao") || "{}");
function guardarCodigoAtivacao(liderId, codigo) {
  codigosAtivacaoLideres[liderId] = codigo;
  sessionStorage.setItem("portal_codigos_ativacao", JSON.stringify(codigosAtivacaoLideres));
}

async function chamar(caminho, opcoes = {}) {
  return apiFetch(caminho, { token, ...opcoes });
}

function mensagem(id, texto) {
  mostrarMensagem(id, texto, texto.startsWith("✅") ? "sucesso" : "erro");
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
let basesMaster = [];
async function carregarBases() {
  const { bases } = await chamar("/mestre/bases");
  basesMaster = bases;
  renderizarCheckboxesBasesTst("tstBases", []);
  renderizarCheckboxesBasesTst("editarTstBases", tstEditando?.bases?.map((b) => b.id) || []);
  const select = document.getElementById("liderBase");
  select.innerHTML = "";
  const lista = document.getElementById("listaBases"); const selFech=document.getElementById("fechamentoBase"); if(selFech) selFech.innerHTML="";
  lista.innerHTML = `<table style="border-collapse:collapse;width:100%;table-layout:fixed"><thead><tr>` +
    ["BASE","LÍDER","COLABORADORES","CÓD. ATIVAÇÃO","AÇÕES"].map(c=>`<th style="background:#1677ff;color:#fff;border:1px solid #ddd;padding:8px;text-align:left;word-break:break-word">${c}</th>`).join("") +
    `</tr></thead><tbody></tbody></table>`;
  const tbody = lista.querySelector("tbody");
  for (const base of bases) {
    const option = document.createElement("option");
    option.value = base.id;
    option.textContent = `${base.codigo} — ${base.nome}`;
    select.appendChild(option); if(selFech){const o2=option.cloneNode(true); selFech.appendChild(o2);}
    const lideres = base.lideres?.length ? base.lideres : [null];
    for (const lider of lideres) {
      const tr = document.createElement("tr");
      const codigoAtivacao = lider ? codigosAtivacaoLideres[lider.id] : null;
      tr.innerHTML =
        `<td style="border:1px solid #ddd;padding:8px;word-break:break-word"><strong>${esc(base.codigo)}</strong><br>${esc(base.nome)}</td>` +
        `<td style="border:1px solid #ddd;padding:8px;word-break:break-word">${lider ? `👷 <strong>${esc(lider.nome)}</strong><br>(${esc(lider.codigo)})` : "Sem líder"}</td>` +
        `<td style="border:1px solid #ddd;padding:8px;text-align:center"><strong>${base.total_colaboradores ?? 0}</strong></td>` +
        `<td style="border:1px solid #ddd;padding:8px;word-break:break-word">${lider?.ativacaoPendente || codigoAtivacao ? "Pendente" : lider ? "Ativado" : "-"}</td>` +
        `<td style="border:1px solid #ddd;padding:8px"></td>`;
      if (lider) {
        const acoes = document.createElement("div"); acoes.className = "base-acoes";
        tr.lastElementChild.appendChild(acoes);
        if (lider.ativacaoPendente || codigoAtivacao) {
          const btn=document.createElement("button"); btn.type="button"; btn.className="btn-icone btn-compartilhar-whatsapp"; btn.innerHTML='<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M16 3C9.4 3 4 8.3 4 14.9c0 2.3.7 4.5 1.9 6.4L4 29l7.9-2c1.2.7 2.6 1 4.1 1 6.6 0 12-5.3 12-11.9S22.6 3 16 3Zm5.8 16.9c-.3.8-1.5 1.5-2.1 1.6-.5.1-1.2.2-3.8-.8-3.2-1.3-5.3-4.6-5.4-4.8-.2-.2-1.3-1.8-1.3-3.4s.8-2.4 1.1-2.7c.3-.3.6-.4.9-.4h.6c.2 0 .5-.1.7.6l1 2.4c.1.2.1.4 0 .6l-.4.7-.4.5c-.1.2-.3.4-.1.7.1.3.7 1.2 1.6 2 1.1 1 2 1.3 2.3 1.4.3.1.5.1.6-.1l1-1.2c.2-.3.4-.2.7-.1l2.3 1.1c.3.2.5.3.6.4 0 .1 0 .7-.3 1.5Z"/></svg><span>Compartilhar</span>';
          btn.title="Compartilhar link de primeiro acesso do líder no WhatsApp"; btn.setAttribute("aria-label", btn.title);
          btn.addEventListener("click", async () => {
            let codigo = codigosAtivacaoLideres[lider.id];
            try {
              if (!codigo) {
                const ok = await confirmar("Compartilhar acesso do líder",
                  `O código de ativação de ${lider.nome} não está disponível nesta sessão. Gerar um novo código para compartilhar pelo WhatsApp? O código anterior será invalidado.`,
                  "Gerar e compartilhar");
                if (!ok) return;
                const dados = await chamar(`/mestre/lideres/${lider.id}/regenerar-ativacao`,
                  { method: "POST", body: "{}" });
                codigo = dados.codigoAtivacao;
                guardarCodigoAtivacao(lider.id, codigo);
              }
              const r = await compartilharPrimeiroAcesso({ nome: lider.nome, base: base.codigo,
                matricula: lider.codigo, codigoAtivacao: codigo });
              if (r === "copiado") mensagem("resultadoMaster", "✅ Mensagem com link de primeiro acesso copiada. Cole no WhatsApp do líder.");
            } catch (err) {
              mensagem("resultadoMaster", "❌ Não foi possível compartilhar: " + mensagemErro(err));
            }
          });
          acoes.appendChild(btn);
        }
        for (const [icone,titulo,fn] of [["🔄","Atualizar líder / gerar novo código de ativação",atualizarLider],["🔑","Remover senha do líder (ele cria nova)",removerSenhaLider],["🗑️","Excluir líder",excluirLider]]) {
          const btn=document.createElement("button"); btn.type="button"; btn.className="btn-icone"; btn.textContent=icone; btn.title=titulo; btn.setAttribute("aria-label",titulo);
          btn.addEventListener("click",()=>fn(lider)); acoes.appendChild(btn);
        }
      }
      tbody.appendChild(tr);
    }
  }
}

async function mostrarPainelMaster(usuario) {
  document.getElementById("telaLoginMaster").classList.add("hidden");
  document.getElementById("painelMaster").classList.remove("hidden");
  if (usuario) preencherPerfil(usuario);
  else {
    try {
      const dados = await chamar("/auth/me", { semSpinner: true });
      if (dados.usuario) preencherPerfil(dados.usuario);
    } catch { /* perfil preenche no proximo login */ }
  }
  if (!document.body.dataset.pushMasterLigado) {
    document.body.dataset.pushMasterLigado = "1";
    ligarCardNotificacoes("msgNotificacoesMaster");
  }
  await carregarBases();
  await carregarTsts();
  await carregarMensagensMaster();
}

async function entrar() {
  const btn = document.getElementById("btnEntrarMaster");
  if (btn.disabled) return;
  btn.disabled = true;
  btn.textContent = "Entrando...";
  try {
    const dados = await loginMaster(
      document.getElementById("codigoMaster").value.trim(),
      document.getElementById("senhaMaster").value,
      document.getElementById("lembrarMaster").checked);
    token = dados.token;
    await mostrarPainelMaster(dados.usuario);
  } catch (err) {
    mensagem("mensagemMaster", "❌ " + mensagemErro(err));
  } finally {
    btn.disabled = false;
    btn.textContent = "Entrar como Desenvolvedor";
  }
}

/* Token guardado (lembrar acesso): entra direto se ainda vale.
   Se expirou, o apiFetch devolve ao login com retorno p/ ca. */
const mensagemSessao = consumirMensagemSessao();
(async () => {
  if (!temSessaoMaster()) await restaurarSessaoLembrada("master");
  if (temSessaoMaster()) {
    mostrarPainelMaster(null).catch((err) => {
      if (!err.sessaoExpirada) mensagem("mensagemMaster", "❌ " + mensagemErro(err));
    });
  } else if (mensagemSessao) mensagem("mensagemMaster", "❌ " + mensagemSessao);
})();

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
  const sexoLider = document.getElementById("liderSexo").value;
  const faltantes = [
    [!baseId, "Base", "liderBase"],
    [!codigoLider, "Matrícula do líder", "liderCodigo"],
    [nomeLider.length < 2, "Nome do líder", "liderNome"],
    [!emailLider, "E-mail do líder", "liderEmail"],
    [!sexoLider, "Sexo", "liderSexo"],
  ].filter(([falta]) => falta);
  if (faltantes.length) {
    document.getElementById(faltantes[0][2]).focus();
    return mensagem("resultadoMaster",
      `❌ Preencha todas as informações. Falta: ${faltantes.map(([, rotulo]) => rotulo).join(", ")}.`);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLider)) {
    document.getElementById("liderEmail").focus();
    return mensagem("resultadoMaster", "❌ Informe um e-mail válido para o líder.");
  }
  try {
    const dados = await chamar(`/mestre/bases/${baseId}/lider`, {
      method: "POST",
      body: JSON.stringify({
        codigo: document.getElementById("liderCodigo").value.trim(),
        nome: document.getElementById("liderNome").value.trim(),
        email: emailLider,
        sexo: sexoLider,
      }),
    });
    guardarCodigoAtivacao(dados.lider.id, dados.codigoAtivacao);
    document.getElementById("liderCodigo").value = "";
    document.getElementById("liderNome").value = "";
    document.getElementById("liderEmail").value = "";
    document.getElementById("liderSexo").value = "";
    fecharModais();
    await carregarBases();
  } catch (err) {
    mensagem("resultadoMaster", "❌ " + mensagemErro(err));
  }
});
document.getElementById("btnSairMaster").addEventListener("click", async () => {
  token = "";
  await encerrarSessao("master");
  window.location.href = "../../index.html";
});
document.getElementById("btnSairTodosMaster").addEventListener("click", async () => {
  const ok = await confirmar("Sair de todos os dispositivos",
    "Isso encerra sua sessão de Master neste aparelho e em todos os outros. Continuar?",
    "Sair de todos");
  if (!ok) return;
  try {
    await logoutTodos("master");
    token = "";
    window.location.href = "../../index.html";
  } catch (err) {
    if (!err.sessaoExpirada) {
      mensagem("msgMensagensMaster", "❌ Não foi possível sair de todos: " + mensagemErro(err));
    }
  }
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
document.getElementById("btnAbrirCriarTst").addEventListener("click", () => abrirModal("modalCriarTst"));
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
  btn.innerHTML = '<img src="../assets/img/operador-senha-oculta.webp" alt="" width="28" height="28" style="border-radius:50%;object-fit:cover;display:block">';
  btn.title = "Mostrar senha";
  btn.setAttribute("aria-label", "Mostrar senha");
  btn.style.cssText = "position:absolute;right:0.35rem;top:50%;transform:translateY(-50%);border:0;background:transparent;cursor:pointer;font-size:1.1rem;padding:0.25rem";
  btn.addEventListener("click", () => {
    const mostrando = campo.type === "text";
    campo.type = mostrando ? "password" : "text";
    btn.innerHTML = `<img src="../assets/img/operador-senha-${mostrando ? "oculta" : "visivel"}.webp" alt="" width="28" height="28" style="border-radius:50%;object-fit:cover;display:block">`;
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
  document.getElementById("editarLiderSexo").value = lider.sexo || "";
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
      body: JSON.stringify({ codigo, nome, email: email || undefined, sexo: document.getElementById("editarLiderSexo").value || undefined }),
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
      `Use o botão Compartilhar na tabela para enviar a ${lider.nome} o link de primeiro acesso já preenchido (válido por 48h).`,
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

/* ============================================
   MENSAGENS DOS LIDERES (item 9) — Master so ve destino
   DESENVOLVEDOR, de todas as bases (base_codigo); mensagem de
   colaborador fica com o lider. Vista só ao abrir.
   ============================================ */
async function carregarMensagensMaster() {
  const lista = document.getElementById("listaMensagensMaster");
  if (!lista) return;
  try {
    const { mensagens } = await chamar("/mensagens");
    const naoLidas = (mensagens || []).filter((m) => !m.lida_em).length;
    const contador = document.getElementById("contadorMensagensMaster");
    if (contador) {
      contador.textContent = naoLidas ? String(naoLidas) : "";
      contador.classList.toggle("hidden", !naoLidas);
      contador.setAttribute("aria-label", `${naoLidas} mensagem(ns) não lida(s)`);
    }
    if (!mensagens.length) {
      lista.innerHTML = "<p>Nenhuma mensagem de líder.</p>";
      return;
    }
    lista.innerHTML = mensagens.map((m) => `
      <div class="mensagem-item${m.lida_em ? "" : " nao-lida"}" data-id="${escapeHTML(m.id)}" style="border-bottom:1px solid #edf0f4;padding:10px 0">
        <strong>${m.lida_em ? "" : "✋ "}${escapeHTML(m.assunto)}</strong>
        <div><small>De ${escapeHTML(m.remetente_nome)} (${escapeHTML(m.remetente_codigo)})
          ${m.base_codigo ? "· Base " + escapeHTML(m.base_codigo) : ""}
          ${m.modulo ? "· " + escapeHTML(m.modulo) : ""}
          · ${formatarDataHoraLocal(m.criado_em)} · ${escapeHTML(m.status)}
          ${m.lida_em ? "· lida" : "· não lida"}</small></div>
        <button class="btn btn-secundario" type="button" data-abrir-mensagem aria-expanded="false">Abrir mensagem</button>
        <div class="mensagem-corpo hidden">
          <p>${escapeHTML(m.corpo)}</p>
          <button class="btn btn-secundario" type="button" data-status="ATENDIDA">✅ Marcar atendida</button>
          <button class="btn btn-secundario" type="button" data-status="ARQUIVADA">🗄️ Arquivar</button>
        </div>
      </div>`).join("");
    lista.querySelectorAll("[data-abrir-mensagem]").forEach((btn) => {
      btn.addEventListener("click", () => abrirMensagemMaster(btn.closest(".mensagem-item")));
    });
    lista.querySelectorAll("[data-status]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.closest(".mensagem-item").dataset.id;
        try {
          await chamar(`/mensagens/${id}`, { method: "PATCH",
            body: JSON.stringify({ status: btn.dataset.status }) });
          mensagem("msgMensagensMaster", "✅ Mensagem atualizada.");
          await carregarMensagensMaster();
        } catch (err) {
          mensagem("msgMensagensMaster", "❌ " + mensagemErro(err));
        }
      });
    });
    // Deep link master.html?mensagem=ID
    const idDestaque = new URLSearchParams(window.location.search).get("mensagem");
    if (idDestaque) {
      const item = lista.querySelector(`.mensagem-item[data-id="${CSS.escape(idDestaque)}"]`);
      if (item) {
        item.classList.add("destacada");
        item.scrollIntoView({ behavior: "smooth", block: "center" });
        await abrirMensagemMaster(item);
      }
    }
  } catch (err) {
    lista.innerHTML = `<p>Erro ao carregar mensagens: ${escapeHTML(mensagemErro(err))}</p>`;
  }
}

async function abrirMensagemMaster(item) {
  if (!item) return;
  const corpo = item.querySelector(".mensagem-corpo");
  const btn = item.querySelector("[data-abrir-mensagem]");
  const abrir = corpo.classList.contains("hidden");
  corpo.classList.toggle("hidden", !abrir);
  btn.setAttribute("aria-expanded", String(abrir));
  btn.textContent = abrir ? "Fechar mensagem" : "Abrir mensagem";
  if (abrir && item.classList.contains("nao-lida")) {
    try {
      await chamar(`/mensagens/${item.dataset.id}/lida`, { method: "POST", body: "{}" });
      item.classList.remove("nao-lida");
      const contador = document.getElementById("contadorMensagensMaster");
      const restantes = document.querySelectorAll(".mensagem-item.nao-lida").length;
      if (contador) {
        contador.textContent = restantes ? String(restantes) : "";
        contador.classList.toggle("hidden", !restantes);
      }
      fecharAlertaPorId("mensagens");
    } catch (err) {
      mensagem("msgMensagensMaster",
        "❌ Não foi possível marcar como lida: " + mensagemErro(err));
    }
  }
}

document.getElementById("fechamentoAno").value = new Date().getFullYear() - 1;
async function dadosFechamento(){ const b=document.getElementById("fechamentoBase").value, a=document.getElementById("fechamentoAno").value; return chamar(`/mestre/fechamento-anual/${b}/${a}`); }
document.getElementById("btnBaixarFechamento").addEventListener("click", async () => {
  try {
    if (typeof XLSX === "undefined") throw new Error("Biblioteca de planilha não carregou. Confira a internet e tente de novo.");
    const d = await dadosFechamento(); const wb = XLSX.utils.book_new();
    for (const [nome, linhas] of Object.entries(d.abas)) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhas.length ? linhas : [{ aviso: "Sem registros" }]), nome.slice(0,31));
    XLSX.writeFile(wb, `${d.base.codigo}-${d.ano}.xlsx`);
    mostrarMensagem("msgFechamento", `✅ Planilha ${d.base.codigo}-${d.ano}.xlsx baixada. Confira antes de arquivar.`, "sucesso");
  } catch(e){ mostrarMensagem("msgFechamento", "❌ " + mensagemErro(e), "erro"); }
});
document.getElementById("btnArquivarFechamento").addEventListener("click", async () => {
  const ano=document.getElementById("fechamentoAno").value;
  const ok=await confirmar("Arquivar fechamento anual", `Arquivar ${ano} desta base e limpar os comprovantes RPC antigos? Baixe e confira a planilha antes. O banco não será apagado.`, "Arquivar");
  if(!ok) return;
  try { const b=document.getElementById("fechamentoBase").value; const r=await chamar(`/mestre/fechamento-anual/${b}/${ano}/arquivar`,{method:"POST",body:"{}"});
    mostrarMensagem("msgFechamento", `✅ Ano ${ano} arquivado. Comprovantes limpos: ${r.comprovantesLimpos}.`, "sucesso");
  } catch(e){ mostrarMensagem("msgFechamento", "❌ " + mensagemErro(e), "erro"); }
});

/* ============================================
   TST (etapa 2): mestre cria como cria lider, escolhendo as
   bases que o TST ve. Login proprio sem Base/Unidade;
   somente leitura de EPI das bases vinculadas.
   ============================================ */
let tstEditando = null;
let fotoTstDataUrl = "";

function renderizarCheckboxesBasesTst(containerId, selecionadas) {
  const container = document.getElementById(containerId);
  if (!container) return;
  if (!basesMaster.length) {
    container.innerHTML = "<p class=\"ajuda\">Nenhuma base cadastrada. Crie uma base primeiro.</p>";
    return;
  }
  container.innerHTML = basesMaster.map((base) => `
    <label class="executor-opcao" style="display:flex;gap:0.5rem;align-items:center;padding:0.5rem;border:1px solid var(--cinza-borda);border-radius:0.5rem;margin-bottom:0.5rem">
      <input type="checkbox" value="${esc(base.id)}" ${selecionadas.includes(base.id) ? "checked" : ""}>
      <span><strong>${esc(base.codigo)}</strong> — ${esc(base.nome)}</span>
    </label>`).join("");
}
function basesSelecionadasTst(containerId) {
  return [...document.querySelectorAll(`#${containerId} input[type="checkbox"]:checked`)]
    .map((input) => input.value);
}

async function carregarTsts() {
  const lista = document.getElementById("listaTsts");
  if (!lista) return;
  try {
    const { tsts } = await chamar("/mestre/tsts");
    if (!tsts.length) {
      lista.innerHTML = "<p>Nenhum TST cadastrado. Use o botão Criar TST.</p>";
      return;
    }
    lista.innerHTML = `<table style="border-collapse:collapse;width:100%;table-layout:fixed"><thead><tr>` +
      ["TST", "BASES", "CÓD. ATIVAÇÃO", "AÇÕES"].map((c) =>
        `<th style="background:#1677ff;color:#fff;border:1px solid #ddd;padding:8px;text-align:left;word-break:break-word">${c}</th>`).join("") +
      `</tr></thead><tbody></tbody></table>`;
    const tbody = lista.querySelector("tbody");
    for (const tst of tsts) {
      const tr = document.createElement("tr");
      const codigoAtivacao = codigosAtivacaoLideres[tst.id];
      tr.innerHTML =
        `<td style="border:1px solid #ddd;padding:8px;word-break:break-word">🦺 <strong>${esc(tst.nome)}</strong><br>(${esc(tst.codigo)})</td>` +
        `<td style="border:1px solid #ddd;padding:8px;word-break:break-word">${esc((tst.bases || []).map((b) => b.codigo).join(", ") || "Sem base")}</td>` +
        `<td style="border:1px solid #ddd;padding:8px;word-break:break-word">${tst.ativacaoPendente || codigoAtivacao ? "Pendente" : "Ativado"}</td>` +
        `<td style="border:1px solid #ddd;padding:8px"></td>`;
      const acoes = document.createElement("div");
      acoes.className = "base-acoes";
      tr.lastElementChild.appendChild(acoes);
      if (tst.ativacaoPendente || codigoAtivacao) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn-icone btn-compartilhar-whatsapp";
        btn.innerHTML = '<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M16 3C9.4 3 4 8.3 4 14.9c0 2.3.7 4.5 1.9 6.4L4 29l7.9-2c1.2.7 2.6 1 4.1 1 6.6 0 12-5.3 12-11.9S22.6 3 16 3Zm5.8 16.9c-.3.8-1.5 1.5-2.1 1.6-.5.1-1.2.2-3.8-.8-3.2-1.3-5.3-4.6-5.4-4.8-.2-.2-1.3-1.8-1.3-3.4s.8-2.4 1.1-2.7c.3-.3.6-.4.9-.4h.6c.2 0 .5-.1.7.6l1 2.4c.1.2.1.4 0 .6l-.4.7-.4.5c-.1.2-.3.4-.1.7.1.3.7 1.2 1.6 2 1.1 1 2 1.3 2.3 1.4.3.1.5.1.6-.1l1-1.2c.2-.3.4-.2.7-.1l2.3 1.1c.3.2.5.3.6.4 0 .1 0 .7-.3 1.5Z"/></svg><span>Compartilhar</span>';
        btn.title = "Compartilhar link de primeiro acesso do TST no WhatsApp (sem Base/Unidade)";
        btn.setAttribute("aria-label", btn.title);
        btn.addEventListener("click", () => compartilharTst(tst));
        acoes.appendChild(btn);
      }
      for (const [icone, titulo, fn] of [
        ["🔄", "Atualizar TST / gerar novo código de ativação", atualizarTst],
        ["🔑", "Remover senha do TST (ele cria nova)", removerSenhaTst],
        ["🗑️", "Excluir TST", excluirTst],
      ]) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn-icone";
        btn.textContent = icone;
        btn.title = titulo;
        btn.setAttribute("aria-label", titulo);
        btn.addEventListener("click", () => fn(tst));
        acoes.appendChild(btn);
      }
      tbody.appendChild(tr);
    }
  } catch (err) {
    lista.innerHTML = `<p>Erro ao carregar TSTs: ${esc(mensagemErro(err))}</p>`;
  }
}

async function compartilharTst(tst) {
  let codigo = codigosAtivacaoLideres[tst.id];
  try {
    if (!codigo) {
      const ok = await confirmar("Compartilhar acesso do TST",
        `O código de ativação de ${tst.nome} não está disponível nesta sessão. Gerar um novo código para compartilhar pelo WhatsApp? O código anterior será invalidado.`,
        "Gerar e compartilhar");
      if (!ok) return;
      const dados = await chamar(`/mestre/tsts/${tst.id}/regenerar-ativacao`,
        { method: "POST", body: "{}" });
      codigo = dados.codigoAtivacao;
      guardarCodigoAtivacao(tst.id, codigo);
    }
    const r = await compartilharPrimeiroAcessoTst({
      nome: tst.nome, matricula: tst.codigo, codigoAtivacao: codigo });
    if (r === "copiado") {
      mensagem("msgTsts", "✅ Mensagem com link de primeiro acesso do TST copiada. Cole no WhatsApp do TST.");
    }
  } catch (err) {
    mensagem("msgTsts", "❌ Não foi possível compartilhar: " + mensagemErro(err));
  }
}

document.getElementById("tstFoto")?.addEventListener("change", (event) => {
  const arquivo = event.target.files[0];
  if (!arquivo) { fotoTstDataUrl = ""; return; }
  const imagem = new Image();
  imagem.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 256; canvas.height = 256;
    const ctx = canvas.getContext("2d");
    const escala = Math.max(256 / imagem.width, 256 / imagem.height);
    ctx.drawImage(imagem, (256 - imagem.width * escala) / 2,
      (256 - imagem.height * escala) / 2, imagem.width * escala, imagem.height * escala);
    fotoTstDataUrl = canvas.toDataURL("image/jpeg", 0.85);
    URL.revokeObjectURL(imagem.src);
  };
  imagem.src = URL.createObjectURL(arquivo);
});

document.getElementById("btnCriarTst").addEventListener("click", async () => {
  const codigo = document.getElementById("tstCodigo").value.trim();
  const nome = document.getElementById("tstNome").value.trim();
  const email = document.getElementById("tstEmail").value.trim();
  const sexo = document.getElementById("tstSexo").value;
  const baseIds = basesSelecionadasTst("tstBases");
  const faltantes = [
    [!codigo, "Matrícula do TST", "tstCodigo"],
    [nome.length < 2, "Nome do TST", "tstNome"],
    [!email, "E-mail do TST", "tstEmail"],
    [!sexo, "Sexo", "tstSexo"],
    [!baseIds.length, "Bases que o TST vai ver", null],
  ].filter(([falta]) => falta);
  if (faltantes.length) {
    if (faltantes[0][2]) document.getElementById(faltantes[0][2]).focus();
    return mensagem("resultadoTst",
      `❌ Preencha todas as informações. Falta: ${faltantes.map(([, rotulo]) => rotulo).join(", ")}. Somente a foto é opcional.`);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    document.getElementById("tstEmail").focus();
    return mensagem("resultadoTst", "❌ Informe um e-mail válido para o TST.");
  }
  try {
    const dados = await chamar("/mestre/tsts", {
      method: "POST",
      body: JSON.stringify({ codigo, nome, email, sexo, baseIds,
        ...(fotoTstDataUrl ? { fotoUrl: fotoTstDataUrl } : {}) }),
    });
    guardarCodigoAtivacao(dados.tst.id, dados.codigoAtivacao);
    document.getElementById("tstCodigo").value = "";
    document.getElementById("tstNome").value = "";
    document.getElementById("tstEmail").value = "";
    document.getElementById("tstSexo").value = "";
    document.getElementById("tstFoto").value = "";
    fotoTstDataUrl = "";
    fecharModais();
    await carregarTsts();
    mensagem("msgTsts", `✅ TST ${dados.tst.nome} criado. Use Compartilhar na lista para enviar o primeiro acesso.`);
  } catch (err) {
    mensagem("resultadoTst", "❌ " + mensagemErro(err));
  }
});

function atualizarTst(tst) {
  tstEditando = tst;
  document.getElementById("editarTstCodigo").value = tst.codigo || "";
  document.getElementById("editarTstNome").value = tst.nome || "";
  document.getElementById("editarTstEmail").value = tst.email || "";
  document.getElementById("editarTstSexo").value = tst.sexo || "";
  document.getElementById("editarTstRegenerar").checked = false;
  renderizarCheckboxesBasesTst("editarTstBases", (tst.bases || []).map((b) => b.id));
  abrirModal("modalEditarTst");
}
document.getElementById("btnSalvarTst").addEventListener("click", async () => {
  if (!tstEditando) return;
  const codigo = document.getElementById("editarTstCodigo").value.trim();
  const nome = document.getElementById("editarTstNome").value.trim();
  const email = document.getElementById("editarTstEmail").value.trim();
  const sexo = document.getElementById("editarTstSexo").value;
  const baseIds = basesSelecionadasTst("editarTstBases");
  if (!codigo || nome.length < 2 || !email || !sexo || !baseIds.length) {
    return mensagem("mensagemEditarTst",
      "❌ Preencha matrícula, nome, e-mail, sexo e pelo menos uma base do TST.");
  }
  if (document.getElementById("editarTstRegenerar").checked) {
    const ok = await confirmar("Novo código de ativação",
      "Gerar um novo código invalida o código anterior. Continuar?", "Gerar novo código");
    if (!ok) return;
  }
  try {
    await chamar(`/mestre/tsts/${tstEditando.id}`, {
      method: "PUT",
      body: JSON.stringify({ codigo, nome, email, sexo, baseIds }),
    });
    if (document.getElementById("editarTstRegenerar").checked) {
      const dados = await chamar(`/mestre/tsts/${tstEditando.id}/regenerar-ativacao`,
        { method: "POST", body: "{}" });
      guardarCodigoAtivacao(tstEditando.id, dados.codigoAtivacao);
    }
    tstEditando = null;
    fecharModais();
    await carregarTsts();
  } catch (err) {
    mensagem("mensagemEditarTst", "❌ " + mensagemErro(err));
  }
});

async function removerSenhaTst(tst) {
  const ok = await confirmar("Remover senha do TST",
    `Remover a senha de ${tst.nome} (${tst.codigo})? As sessões dele serão encerradas e ele criará uma nova senha com o código de ativação. Os dados e as bases dele permanecem.`,
    "Remover senha");
  if (!ok) return;
  try {
    const dados = await chamar(`/mestre/tsts/${tst.id}/remover-senha`,
      { method: "POST", body: "{}" });
    guardarCodigoAtivacao(tst.id, dados.codigoAtivacao);
    await carregarTsts();
    await confirmar("Senha removida",
      `Use o botão Compartilhar na lista para enviar a ${tst.nome} o link de primeiro acesso já preenchido, sem Base/Unidade (válido por 48h).`,
      "Entendi", false);
  } catch (err) {
    await confirmar("Erro", "❌ " + mensagemErro(err), "Entendi", false);
  }
}

async function excluirTst(tst) {
  const ok = await confirmar("Excluir TST",
    `Excluir o TST ${tst.nome} (${tst.codigo})? As sessões dele serão encerradas e ele perde o acesso às bases vinculadas.`,
    "Excluir");
  if (!ok) return;
  try {
    await chamar(`/mestre/tsts/${tst.id}`, { method: "DELETE" });
    delete codigosAtivacaoLideres[tst.id];
    sessionStorage.setItem("portal_codigos_ativacao", JSON.stringify(codigosAtivacaoLideres));
    await carregarTsts();
  } catch (err) {
    await confirmar("Erro", "❌ " + mensagemErro(err), "Entendi", false);
  }
}
