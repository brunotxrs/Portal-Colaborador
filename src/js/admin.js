import { CONFIG } from "./config.js";
import { exigirLogin } from "./auth.js";
import { mostrarMensagem, limparMensagem, escapeHTML } from "./ui.js";

let lider = null;
let fotoColaboradorDataUrl = "";

window.addEventListener("DOMContentLoaded", async () => {
  lider = exigirLogin("../../index.html");
  if (!lider) return;

  if (String(lider.perfil || "").toUpperCase() !== "LIDER") {
    mostrarMensagem("msgColab", "Acesso restrito a líderes.", "erro");
    window.location.href = "../../index.html";
    return;
  }

  // ============================================
  // ACCORDION — abrir/fechar cards
  // ============================================
  const cards = document.querySelectorAll(".admin-card");
  cards.forEach(card => {
    const header = card.querySelector(".admin-card-header");
    if (!header) return;

    header.addEventListener("click", () => {
      const jaAberto = card.classList.contains("open");

      // Fecha todos os cards (comportamento accordion)
      cards.forEach(c => {
        c.classList.remove("open");
        const h = c.querySelector(".admin-card-header");
        if (h) h.setAttribute("aria-expanded", "false");
      });

      // Se o clicado estava fechado, abre
      if (!jaAberto) {
        card.classList.add("open");
        header.setAttribute("aria-expanded", "true");
      }
    });
  });

  // Eventos dos formulários
  document.getElementById("btnAddColab").addEventListener("click", cadastrarColaborador);
  document.getElementById("btnAddEpi").addEventListener("click", cadastrarEpi);
  document.getElementById("btnEntradaEstoque").addEventListener("click", registrarEntrada);

  document.getElementById("colabFoto").addEventListener("change", (event) => {
    const arquivo = event.target.files[0];
    if (!arquivo) return;
    const imagem = new Image();
    imagem.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 256; canvas.height = 256;
      const ctx = canvas.getContext("2d");
      const escala = Math.max(256 / imagem.width, 256 / imagem.height);
      ctx.drawImage(imagem, (256 - imagem.width * escala) / 2,
        (256 - imagem.height * escala) / 2, imagem.width * escala, imagem.height * escala);
      fotoColaboradorDataUrl = canvas.toDataURL("image/jpeg", 0.85);
      const preview = document.getElementById("colabFotoPreview");
      preview.src = fotoColaboradorDataUrl;
      preview.style.display = "block";
      URL.revokeObjectURL(imagem.src);
    };
    imagem.src = URL.createObjectURL(arquivo);
  });

  await carregarEpisParaSelect();
  await carregarColaboradores();
  await carregarEmailBase();
});

// ============================================
// CADASTRAR COLABORADOR (POST → auth.gs)
// ============================================
async function cadastrarColaborador() {
  limparMensagem("msgColab");
  const codigo = document.getElementById("colabCodigo").value.trim();
  const nome = document.getElementById("colabNome").value.trim();
  const funcao = document.getElementById("colabPerfil").value.trim();
  if (!codigo || !nome || !funcao) {
    return mostrarMensagem("msgColab", "Código, Nome e Perfil são obrigatórios.", "erro");
  }
  const btn = document.getElementById("btnAddColab");
  btn.disabled = true;
  btn.textContent = "Cadastrando...";
  try {
    const res = await fetch(`${CONFIG.API_BASE}/usuarios`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${lider.token}`,
      },
      body: JSON.stringify({
        codigo, nome, funcao,
        perfil: funcao.toUpperCase() === "LIDER" ? "LIDER" : "COLABORADOR",
        fotoUrl: fotoColaboradorDataUrl || undefined,
      }),
    });
    const dados = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(dados.erro || `Erro ${res.status}`);
    guardarCodigoColab(dados.usuario.id, dados.codigoAtivacao);
    mostrarMensagem("msgColab",
      `✅ Colaborador cadastrado. Código de ativação: ${dados.codigoAtivacao}`, "sucesso");
    await carregarColaboradores();
    document.getElementById("colabCodigo").value = "";
    document.getElementById("colabNome").value = "";
    document.getElementById("colabPerfil").value = "";
    document.getElementById("colabFoto").value = "";
    document.getElementById("colabFotoPreview").style.display = "none";
    fotoColaboradorDataUrl = "";
  } catch (err) {
    mostrarMensagem("msgColab", "❌ " + err.message, "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "Cadastrar Colaborador";
  }
}

// ============================================
// CADASTRAR EPI (POST → epi.gs)
// ============================================
async function cadastrarEpi() {
  limparMensagem("msgEpi");

  const codigo = document.getElementById("epiCodigo").value.trim();
  const nome = document.getElementById("epiNome").value.trim();
  const ca = document.getElementById("epiCA").value.trim();
  const quantidade = parseInt(document.getElementById("epiQtdInicial").value, 10) || 0;

  if (!codigo || !nome) {
    return mostrarMensagem("msgEpi", "Código e Nome são obrigatórios.", "erro");
  }

  const btn = document.getElementById("btnAddEpi");
  btn.disabled = true;
  btn.textContent = "Cadastrando...";

  try {
    const res = await chamarApi("/epi", {
      method: "POST",
      body: JSON.stringify({ codigo, nome, ca, quantidade }),
    });

    if (res.epi) {
      mostrarMensagem("msgEpi", "✅ EPI cadastrado.", "sucesso");
      document.getElementById("epiCodigo").value = "";
      document.getElementById("epiNome").value = "";
      document.getElementById("epiCA").value = "";
      document.getElementById("epiQtdInicial").value = 0;
      document.getElementById("colabFoto").addEventListener("change", (event) => {
    const arquivo = event.target.files[0];
    if (!arquivo) return;
    const imagem = new Image();
    imagem.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 256; canvas.height = 256;
      const ctx = canvas.getContext("2d");
      const escala = Math.max(256 / imagem.width, 256 / imagem.height);
      ctx.drawImage(imagem, (256 - imagem.width * escala) / 2,
        (256 - imagem.height * escala) / 2, imagem.width * escala, imagem.height * escala);
      fotoColaboradorDataUrl = canvas.toDataURL("image/jpeg", 0.85);
      const preview = document.getElementById("colabFotoPreview");
      preview.src = fotoColaboradorDataUrl;
      preview.style.display = "block";
      URL.revokeObjectURL(imagem.src);
    };
    imagem.src = URL.createObjectURL(arquivo);
  });

  await carregarEpisParaSelect();
    }
  } catch (err) {
    mostrarMensagem("msgEpi", "❌ Erro de conexão: " + err.message, "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "Cadastrar EPI";
  }
}

// ============================================
// ENTRADA DE ESTOQUE (POST → epi.gs)
// ============================================
async function registrarEntrada() {
  limparMensagem("msgEntrada");

  const codigo = document.getElementById("entradaCodigo").value;
  const quantidade = parseInt(document.getElementById("entradaQtd").value, 10) || 0;

  if (!codigo) return mostrarMensagem("msgEntrada", "Selecione um EPI.", "erro");
  if (quantidade < 1) return mostrarMensagem("msgEntrada", "Informe quantidade >= 1.", "erro");

  const btn = document.getElementById("btnEntradaEstoque");
  btn.disabled = true;
  btn.textContent = "Registrando...";

  try {
    const res = await chamarApi(`/epi/${encodeURIComponent(codigo)}/entrada`, {
      method: "POST",
      body: JSON.stringify({ quantidade }),
    });

    if (res.ok) {
      mostrarMensagem("msgEntrada", "✅ Entrada registrada.", "sucesso");
      document.getElementById("entradaQtd").value = 1;
      document.getElementById("colabFoto").addEventListener("change", (event) => {
    const arquivo = event.target.files[0];
    if (!arquivo) return;
    const imagem = new Image();
    imagem.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 256; canvas.height = 256;
      const ctx = canvas.getContext("2d");
      const escala = Math.max(256 / imagem.width, 256 / imagem.height);
      ctx.drawImage(imagem, (256 - imagem.width * escala) / 2,
        (256 - imagem.height * escala) / 2, imagem.width * escala, imagem.height * escala);
      fotoColaboradorDataUrl = canvas.toDataURL("image/jpeg", 0.85);
      const preview = document.getElementById("colabFotoPreview");
      preview.src = fotoColaboradorDataUrl;
      preview.style.display = "block";
      URL.revokeObjectURL(imagem.src);
    };
    imagem.src = URL.createObjectURL(arquivo);
  });

  await carregarEpisParaSelect();
    }
  } catch (err) {
    mostrarMensagem("msgEntrada", "❌ Erro de conexão: " + err.message, "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "Registrar Entrada";
  }
}

// ============================================
// CARREGA EPIs NO SELECT (GET ?acao=epis)
// ============================================
async function carregarEpisParaSelect() {
  const selects = [document.getElementById("entradaCodigo"), document.getElementById("deletarEpiCodigo")]
    .filter(Boolean);
  if (!selects.length) return;
  try {
    const res = await chamarApi("/epi");
    const epis = res.epis || [];
    for (const select of selects) {
      select.innerHTML = epis.length
        ? epis.map(e => `<option value="${escapeHTML(e.codigo)}">${escapeHTML(e.codigo)} — ${escapeHTML(e.nome)} (Estoque: ${escapeHTML(e.estoqueAtual)})</option>`).join("")
        : '<option value="">Nenhum EPI cadastrado</option>';
    }
  } catch (err) {
    console.error("Erro ao carregar EPIs:", err);
    for (const select of selects) select.innerHTML = '<option value="">Erro ao carregar EPIs</option>';
  }
}

// ============================================
// COLABORADORES + DELETAR EPI (API nova)
// ============================================
const codigosAtivacaoColabs = JSON.parse(sessionStorage.getItem("portal_codigos_ativacao_colabs") || "{}");
function guardarCodigoColab(id, codigo) {
  codigosAtivacaoColabs[id] = codigo;
  sessionStorage.setItem("portal_codigos_ativacao_colabs", JSON.stringify(codigosAtivacaoColabs));
}
async function chamarApi(caminho, opcoes = {}, tentativa = 0) {
  let res;
  try {
    res = await fetch(`${CONFIG.API_BASE}${caminho}`, {
    ...opcoes,
    headers: {
      ...(opcoes.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${lider.token}`,
      ...(opcoes.headers || {}),
    },
    });
  } catch (err) {
    if (tentativa < 1) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      return chamarApi(caminho, opcoes, tentativa + 1);
    }
    throw new Error("API acordando ou sem conexão. Aguarde alguns segundos e tente novamente.");
  }
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(dados.erro || `Erro ${res.status}`);
  return dados;
}
let resolverConfirmacaoAdmin = null;
function confirmarAdmin(titulo, texto, rotulo = "Confirmar") {
  document.getElementById("confirmacaoAdminTitulo").textContent = titulo;
  document.getElementById("confirmacaoAdminTexto").textContent = texto;
  document.getElementById("btnConfirmarAdmin").textContent = rotulo;
  document.getElementById("modalConfirmacaoAdmin").classList.remove("hidden");
  return new Promise((resolve) => { resolverConfirmacaoAdmin = resolve; });
}
function fecharConfirmacaoAdmin(resultado) {
  document.getElementById("modalConfirmacaoAdmin").classList.add("hidden");
  if (resolverConfirmacaoAdmin) resolverConfirmacaoAdmin(resultado);
  resolverConfirmacaoAdmin = null;
}
document.getElementById("btnConfirmarAdmin").addEventListener("click", () => fecharConfirmacaoAdmin(true));
document.getElementById("btnCancelarAdmin").addEventListener("click", () => fecharConfirmacaoAdmin(false));
document.getElementById("modalConfirmacaoAdmin").addEventListener("click", (event) => {
  if (event.target.id === "modalConfirmacaoAdmin") fecharConfirmacaoAdmin(false);
});

async function carregarColaboradores() {
  const lista = document.getElementById("listaColaboradores");
  if (!lista) return;
  try {
    const { usuarios } = await chamarApi("/usuarios");
    lista.innerHTML = "";
    for (const usuario of usuarios) {
      const item = document.createElement("li");
      const codigoAtivacao = codigosAtivacaoColabs[usuario.id];
      item.innerHTML = `<strong>${escapeHTML(usuario.nome)}</strong> (${escapeHTML(usuario.codigo)})` +
        (usuario.funcao ? ` — ${escapeHTML(usuario.funcao)}` : "") +
        (codigoAtivacao ? ` — ativação: <strong>${escapeHTML(codigoAtivacao)}</strong>`
          : usuario.ativacaoPendente ? " — ativação pendente" : " — ativado");
      const btnAtualizar = document.createElement("button");
      btnAtualizar.type = "button"; btnAtualizar.textContent = "🔄";
      btnAtualizar.title = "Atualizar colaborador";
      btnAtualizar.addEventListener("click", () => editarColaborador(usuario));
      const btnExcluir = document.createElement("button");
      btnExcluir.type = "button"; btnExcluir.textContent = "🗑️";
      btnExcluir.title = "Excluir colaborador";
      btnExcluir.addEventListener("click", () => excluirColaborador(usuario));
      item.append(" ", btnAtualizar, " ", btnExcluir);
      lista.appendChild(item);
    }
  } catch (err) {
    lista.innerHTML = `<li>Erro ao carregar colaboradores: ${escapeHTML(err.message)}</li>`;
  }
}

let colaboradorEditando = null;
function editarColaborador(usuario) {
  colaboradorEditando = usuario;
  document.getElementById("editarColabCodigo").value = usuario.codigo || "";
  document.getElementById("editarColabNome").value = usuario.nome || "";
  document.getElementById("editarColabFuncao").value = usuario.funcao || usuario.perfil || "";
  document.getElementById("editarColabRegenerar").checked = false;
  document.getElementById("modalEditarColaborador").classList.remove("hidden");
}
document.getElementById("btnCancelarEditarColab").addEventListener("click", () => {
  document.getElementById("modalEditarColaborador").classList.add("hidden");
});
document.getElementById("btnSalvarColab").addEventListener("click", async () => {
  if (!colaboradorEditando) return;
  const codigo = document.getElementById("editarColabCodigo").value.trim();
  const nome = document.getElementById("editarColabNome").value.trim();
  const funcao = document.getElementById("editarColabFuncao").value.trim();
  if (!codigo || nome.length < 2) {
    return mostrarMensagem("msgEditarColab", "Informe código e nome.", "erro");
  }
  if (document.getElementById("editarColabRegenerar").checked) {
    const ok = await confirmarAdmin("Novo código de ativação",
      "Gerar um novo código invalida o anterior. Continuar?", "Gerar novo código");
    if (!ok) return;
  }
  try {
    await chamarApi(`/usuarios/${colaboradorEditando.id}`, {
      method: "PUT",
      body: JSON.stringify({ codigo, nome, funcao,
        perfil: funcao.toUpperCase() === "LIDER" ? "LIDER" : "COLABORADOR" }),
    });
    if (document.getElementById("editarColabRegenerar").checked) {
      const dados = await chamarApi(`/usuarios/${colaboradorEditando.id}/regenerar-ativacao`,
        { method: "POST", body: "{}" });
      guardarCodigoColab(colaboradorEditando.id, dados.codigoAtivacao);
    }
    document.getElementById("modalEditarColaborador").classList.add("hidden");
    await carregarColaboradores();
  } catch (err) {
    mostrarMensagem("msgEditarColab", "❌ " + err.message, "erro");
  }
});

async function excluirColaborador(usuario) {
  const ok = await confirmarAdmin("Excluir colaborador",
    `Excluir ${usuario.nome} (${usuario.codigo})? As sessões dele serão encerradas.`, "Excluir");
  if (!ok) return;
  try {
    await chamarApi(`/usuarios/${usuario.id}`, { method: "DELETE" });
    delete codigosAtivacaoColabs[usuario.id];
    sessionStorage.setItem("portal_codigos_ativacao_colabs", JSON.stringify(codigosAtivacaoColabs));
    await carregarColaboradores();
  } catch (err) {
    await confirmarAdmin("Erro", "❌ " + err.message, "Entendi");
  }
}

document.getElementById("btnDeletarEpi").addEventListener("click", async () => {
  const select = document.getElementById("deletarEpiCodigo");
  const codigo = select.value;
  if (!codigo) return mostrarMensagem("msgDeletarEpi", "Selecione um EPI.", "erro");
  const rotulo = select.options[select.selectedIndex]?.textContent || codigo;
  const ok = await confirmarAdmin("Deletar EPI", `Deletar o EPI ${rotulo}?`, "Deletar");
  if (!ok) return;
  try {
    await chamarApi(`/epi/${encodeURIComponent(codigo)}`, { method: "DELETE" });
    mostrarMensagem("msgDeletarEpi", "✅ EPI deletado.", "sucesso");
    await carregarEpisParaSelect();
  } catch (err) {
    mostrarMensagem("msgDeletarEpi", "❌ " + err.message, "erro");
  }
});


async function carregarEmailBase() {
  try {
    const dados = await chamarApi("/email/status");
    document.getElementById("statusEmailBase").textContent =
      dados.status === "HABILITADO"
        ? `✅ E-mail habilitado: ${dados.emailLider}`
        : "⚠️ E-mail ainda não habilitado pelo líder.";
    document.getElementById("btnExcluirEmailBase").classList.toggle(
      "hidden", dados.status !== "HABILITADO");
    const d = dados.destinatarios || {};
    document.getElementById("epiEmailPrincipal").value = d.epiEmail || "";
    document.getElementById("epiEmailCc").value = d.epiCc || "";
    document.getElementById("rpcEmailPrincipal").value = d.rpcEmail || "";
    document.getElementById("rpcEmailCc").value = d.rpcCc || "";
  } catch (err) {
    document.getElementById("statusEmailBase").textContent = "Erro ao carregar e-mail: " + err.message;
  }
}
document.getElementById("btnSalvarDestinatarios").addEventListener("click", async () => {
  try {
    await chamarApi("/email/destinatarios", {
      method: "PUT",
      body: JSON.stringify({
        epiEmail: document.getElementById("epiEmailPrincipal").value.trim(),
        epiCc: document.getElementById("epiEmailCc").value.trim(),
        rpcEmail: document.getElementById("rpcEmailPrincipal").value.trim(),
        rpcCc: document.getElementById("rpcEmailCc").value.trim(),
      }),
    });
    mostrarMensagem("msgEmailBase", "✅ Destinatários salvos.", "sucesso");
  } catch (err) {
    mostrarMensagem("msgEmailBase", "❌ Confira os e-mails informados.", "erro");
  }
});
document.getElementById("btnAtivarEmailGoogle").addEventListener("click", async () => {
  try {
    const dados = await chamarApi("/email/google/auth-url");
    window.location.href = dados.authUrl;
  } catch (err) {
    mostrarMensagem("msgEmailBase", "❌ " + err.message, "erro");
  }
});


document.getElementById("btnExcluirEmailBase").addEventListener("click", async () => {
  const ok = await confirmarAdmin("Excluir autenticação do e-mail",
    "Excluir a autenticação atual? Os envios param até o líder habilitar novamente.", "Excluir");
  if (!ok) return;
  try {
    await chamarApi("/email", { method: "DELETE" });
    mostrarMensagem("msgEmailBase", "✅ Autenticação excluída. Você já pode habilitar novamente.", "sucesso");
    await carregarEmailBase();
  } catch (err) {
    mostrarMensagem("msgEmailBase", "❌ " + err.message, "erro");
  }
});
