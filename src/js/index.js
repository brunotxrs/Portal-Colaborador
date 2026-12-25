import { login, criarSenha, salvarSessao, obterSessao, limparSessao,
  logoutTodos, apiFetch, consumirRetorno, restaurarSessaoLembrada, encerrarSessao, temSessaoColaborador,
  consumirMensagemSessao } from "./auth.js";
import { lerLinkPrimeiroAcesso } from "./primeiro-acesso-link.js";
import { ligarCardNotificacoes } from "./notificacoes-card.js";
import { mostrarMensagem, limparMensagem, renderizarPerfil, mostrarNotificacaoMensagens, mostrarAvisosEta, mostrarAvisoDemandas, mostrarAvisoOperador, limparAvisosAutenticados } from "./ui.js";

function atualizarAreaDesenvolvedor() {
  const loginVisivel = !document.getElementById("telaLogin")?.classList.contains("hidden");
  document.getElementById("areaDesenvolvedor")?.classList.toggle("hidden", !loginVisivel);
}
function mostrarTelaMenu() {
  document.getElementById("telaLogin").classList.add("hidden");
  document.getElementById("telaMenu").classList.remove("hidden");
  atualizarAreaDesenvolvedor();
}
function configurarSairTodos(colab) {
  const isLider = String((colab && colab.perfil) || "").toUpperCase() === "LIDER";
  // Líder: opção fica na Administração. Colaborador: engrenagem ⚙️ no menu.
  document.getElementById("btnConfiguracoes")?.classList.toggle("hidden", isLider);
}
function mostrarAviso(texto, titulo = "Aviso") {
  document.getElementById("avisoTitulo").textContent = titulo;
  document.getElementById("avisoTexto").textContent = texto;
  document.getElementById("modalAviso").classList.remove("hidden");
}
document.getElementById("btnFecharAviso")?.addEventListener("click", () => {
  document.getElementById("modalAviso").classList.add("hidden");
});


// Base/Unidade: lista de selecao conforme bases criadas pelo Master.
const CHAVE_ULTIMA_BASE = "portalUltimaBase";
const CHAVE_BASES_CACHE = "portalBasesCache";
function preencherBases(bases, aviso) {
  const sel = document.getElementById("base");
  const ajuda = document.getElementById("baseAjuda");
  if (!sel) return;
  const ultima = (window.__basePrimeiroAcessoLink || localStorage.getItem(CHAVE_ULTIMA_BASE) || "");
  sel.innerHTML = "";
  if (!bases.length) {
    sel.innerHTML = '<option value="">Nenhuma base disponível</option>';
    sel.disabled = true;
  } else {
    sel.disabled = false;
    for (const b of bases) {
      const opt = document.createElement("option");
      opt.value = b.codigo;
      opt.textContent = b.nome && b.nome !== b.codigo ? `${b.codigo} — ${b.nome}` : b.codigo;
      sel.appendChild(opt);
    }
    sel.value = bases.some((b) => b.codigo === ultima) ? ultima : bases[0].codigo;
  }
  if (ajuda) {
    ajuda.textContent = aviso || "";
    ajuda.classList.toggle("hidden", !aviso);
  }
}
async function carregarBases() {
  try {
    const res = await apiFetch("/auth/bases", { semSpinner: true });
    const bases = Array.isArray(res.bases) ? res.bases.filter((b) => b && b.codigo) : [];
    if (bases.length) localStorage.setItem(CHAVE_BASES_CACHE, JSON.stringify(bases));
    preencherBases(bases, bases.length ? "" : "Nenhuma base ativa cadastrada. Fale com o desenvolvedor.");
  } catch (err) {
    let cache = [];
    try { cache = JSON.parse(localStorage.getItem(CHAVE_BASES_CACHE) || "[]"); } catch { cache = []; }
    const ultima = localStorage.getItem(CHAVE_ULTIMA_BASE);
    if (!cache.length && ultima) cache = [{ codigo: ultima, nome: ultima }];
    preencherBases(cache, cache.length
      ? "Não foi possível atualizar a lista de bases agora; usando a última lista conhecida."
      : "Não foi possível carregar as bases. Confira sua conexão e recarregue a página.");
  }
}
document.getElementById("base")?.addEventListener("change", (e) => {
  if (e.target.value) localStorage.setItem(CHAVE_ULTIMA_BASE, e.target.value);
});
const basesCarregadas = carregarBases();

let codigoPrimeiroAcesso = null;
let codigoAtivacaoLink = "";
let basePrimeiroAcesso = null;

// ============================================
// WIDGET "AUTENTICAR CONTA CORPORATIVA" (LÍDER)
// ============================================
function atualizarWidgetAuthLider(autenticado) {
  const widget = document.getElementById("widgetAuthLider");
  const label = document.getElementById("labelAuthLider");
  const circle = document.getElementById("btnAutorizarEmail");
  if (!widget || !label || !circle) return;

  if (autenticado) {
    label.classList.add("hidden");
    circle.classList.remove("auth-off");
    circle.classList.add("auth-on");
    circle.disabled = true;
    circle.title = "Conta corporativa autenticada";
  } else {
    label.classList.remove("hidden");
    circle.classList.remove("auth-on");
    circle.classList.add("auth-off");
    circle.disabled = false;
    circle.title = "Autenticar conta corporativa";
  }
}

async function configurarBotaoAutorizarEmail(colab) {
  const widget = document.getElementById("widgetAuthLider");
  const label = document.getElementById("labelAuthLider");
  const circle = document.getElementById("btnAutorizarEmail");
  if (!widget || !label || !circle) return;

  const isLider = String((colab && colab.perfil) || "").toUpperCase() === "LIDER";
  if (!isLider) {
    widget.classList.add("hidden");
    return;
  }

  widget.classList.remove("hidden");

  let autenticado = false;
  try {
    const res = await apiFetch("/email/status", { token: colab.token, semSpinner: true });
    autenticado = res.status === "HABILITADO";
  } catch (err) {
    console.warn("Falha ao verificar status do e-mail:", err);
    autenticado = false;
  }

  atualizarWidgetAuthLider(autenticado);

  const iniciarAuth = async () => {
    if (circle.disabled) return;
    try {
      circle.disabled = true;
      const res = await apiFetch(
        `/email/google/auth-url?returnTo=${encodeURIComponent(window.location.origin + window.location.pathname)}`,
        { token: colab.token });

      if (res.authUrl) {
        window.location.href = res.authUrl;
      } else {
        circle.disabled = false;
        mostrarAviso("Erro ao montar URL de autorização: " + (res.erro || "desconhecido"));
      }
    } catch (err) {
      circle.disabled = false;
      mostrarAviso("Erro de conexão: " + err.message);
    }
  };

  circle.onclick = iniciarAuth;
  label.onclick = iniciarAuth;
}

// ============================================
// BADGE "ADM" (somente LÍDER)
// ============================================
function configurarBotaoAdmin(colab) {
  const btn = document.getElementById("btnAdmin");
  const cardDaily = document.getElementById("cardDailyUpdate");
  const isLider = String((colab && colab.perfil) || "").toUpperCase() === "LIDER";
  if (cardDaily) cardDaily.classList.toggle("hidden", !isLider);
  document.querySelector(".menu-cards")?.classList.toggle("menu-cards-lider", isLider);
  mostrarAvisosEta();
  mostrarAvisoDemandas();
  if (isLider) mostrarNotificacaoMensagens("src/html/admin.html");
  if (!btn) return;
  if (!isLider) {
    btn.classList.add("hidden");
    return;
  }

  btn.classList.remove("hidden");
  btn.onclick = () => {
    window.location.href = "./src/html/admin.html";
  };
}

// ============================================
// LOGIN
// ============================================
async function entrar() {
  const base = document.getElementById("base").value.trim();
  const codigo = document.getElementById("codigo").value.trim();
  const senha = document.getElementById("senha").value.trim();

  if (!base) return mostrarMensagem("mensagemLogin", "Selecione a Base / Unidade.", "erro");
  if (!codigo) return mostrarMensagem("mensagemLogin", "Informe a matrícula.", "erro");

  const btn = document.getElementById("btnEntrar");
  btn.disabled = true;
  btn.textContent = "Entrando...";
  limparMensagem("mensagemLogin");

  localStorage.setItem(CHAVE_ULTIMA_BASE, base);
  const lembrar = document.getElementById("lembrarAcesso").checked;
  try {
    const res = await login(codigo, senha, base, lembrar);

    if (res.primeiroAcesso) {
      codigoPrimeiroAcesso = res.colaborador.codigo;
      basePrimeiroAcesso = res.colaborador.base || base;
      document.getElementById("modalPrimeiroAcessoInfo").textContent =
        `Olá, ${res.colaborador.nome}! Como é seu primeiro acesso, crie uma senha para continuar.`;
      document.getElementById("codigoAtivacao").value = codigoAtivacaoLink || "";
      document.getElementById("novaSenha").value = "";
      document.getElementById("confirmaSenha").value = "";
      limparMensagem("mensagemPrimeiroAcesso");
      document.getElementById("modalPrimeiroAcesso").classList.remove("hidden");
      return;
    }

    if (res.sucesso) {
      salvarSessao(res.colaborador, lembrar);
      const retorno = consumirRetorno();
      if (retorno) { window.location.href = retorno; return; }
      renderizarPerfil(res.colaborador);
      configurarBotaoAutorizarEmail(res.colaborador);
      configurarBotaoAdmin(res.colaborador);
      configurarSairTodos(res.colaborador);
      mostrarTelaMenu(); avisarFotoPerfil(res.colaborador);
    } else {
      mostrarMensagem("mensagemLogin", "❌ " + res.erro, "erro");
    }
  } catch (err) {
    mostrarMensagem("mensagemLogin", "❌ Erro de conexão: " + err.message, "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "Entrar";
  }
}

// ============================================
// PRIMEIRO ACESSO — CRIAR SENHA
// ============================================
async function confirmarCriacaoSenha() {
  const senha = document.getElementById("novaSenha").value.trim();
  const confirma = document.getElementById("confirmaSenha").value.trim();

  if (senha.length < 8) return mostrarMensagem("mensagemPrimeiroAcesso", "A senha deve ter no mínimo 8 caracteres.", "erro");
  if (senha !== confirma) return mostrarMensagem("mensagemPrimeiroAcesso", "As senhas não coincidem.", "erro");

  const btn = document.getElementById("btnConfirmarSenha");
  btn.disabled = true;
  btn.textContent = "Salvando...";

  try {
    const codigoAtivacao = document.getElementById("codigoAtivacao").value.trim();
    const lembrar = document.getElementById("lembrarAcesso").checked;
    const res = await criarSenha(codigoPrimeiroAcesso, senha, basePrimeiroAcesso, codigoAtivacao, lembrar);

    if (res.sucesso) {
      fecharPrimeiroAcesso();
      salvarSessao(res.colaborador, lembrar);
      const retorno = consumirRetorno();
      if (retorno) { window.location.href = retorno; return; }
      renderizarPerfil(res.colaborador);
      configurarBotaoAutorizarEmail(res.colaborador);
      configurarBotaoAdmin(res.colaborador);
      configurarSairTodos(res.colaborador);
      mostrarTelaMenu(); avisarFotoPerfil(res.colaborador);
    } else {
      mostrarMensagem("mensagemPrimeiroAcesso", "❌ " + res.erro, "erro");
    }
  } catch (err) {
    mostrarMensagem("mensagemPrimeiroAcesso", "❌ Erro de conexão: " + err.message, "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "Confirmar";
  }
}

function fecharPrimeiroAcesso() {
  codigoAtivacaoLink = "";
  document.getElementById("modalPrimeiroAcesso").classList.add("hidden");
  codigoPrimeiroAcesso = null;
  basePrimeiroAcesso = null;
}

// ============================================
// SAIR
// ============================================
async function sair() {
  await encerrarSessao("colaborador");
  limparAvisosAutenticados();
  avisoFotoMostrado = false;
  document.getElementById("telaMenu").classList.add("hidden");
  document.getElementById("telaLogin").classList.remove("hidden");
  document.getElementById("modalConfiguracoes")?.classList.add("hidden");
  document.getElementById("btnConfiguracoes")?.classList.add("hidden");
  atualizarAreaDesenvolvedor();
  document.getElementById("codigo").value = "";
  document.getElementById("senha").value = "";
  limparMensagem("mensagemLogin");

  const btnAdmin = document.getElementById("btnAdmin");
  if (btnAdmin) btnAdmin.classList.add("hidden");
  const widgetAuth = document.getElementById("widgetAuthLider");
  if (widgetAuth) widgetAuth.classList.add("hidden");
}

// ============================================
// AUTO-LOGIN + EVENTOS
// ============================================
window.addEventListener("DOMContentLoaded", async () => {
  const linkPrimeiroAcesso = lerLinkPrimeiroAcesso();
  if (linkPrimeiroAcesso) {
    codigoAtivacaoLink = linkPrimeiroAcesso.codigoAtivacao;
    window.__basePrimeiroAcessoLink = linkPrimeiroAcesso.base;
    document.getElementById("codigo").value = linkPrimeiroAcesso.matricula;
    document.getElementById("senha").value = "";
    await basesCarregadas;
    const selBase = document.getElementById("base");
    if ([...selBase.options].some((o) => o.value === linkPrimeiroAcesso.base)) {
      selBase.value = linkPrimeiroAcesso.base;
    }
    mostrarMensagem("mensagemLogin",
      "🔐 Primeiro acesso: seus dados já estão preenchidos. Crie sua senha para continuar.", "sucesso");
  }
  const mensagemSessao = consumirMensagemSessao();
  if (mensagemSessao) {
    mostrarMensagem("mensagemLogin", mensagemSessao, "erro");
  }
  if (new URLSearchParams(window.location.search).get("email") === "habilitado") {
    mostrarAviso("E-mail da base habilitado com sucesso. A chave deve ficar verde.", "✅ E-mail habilitado");
    window.history.replaceState({}, "", window.location.pathname);
  }
  let salvo = linkPrimeiroAcesso ? null : obterSessao();
  if (!linkPrimeiroAcesso && !temSessaoColaborador()) salvo = await restaurarSessaoLembrada("colaborador");
  if (salvo && salvo.codigo) {
    renderizarPerfil(salvo);
    configurarBotaoAutorizarEmail(salvo);
    configurarBotaoAdmin(salvo);
    configurarSairTodos(salvo);
    mostrarTelaMenu(); avisarFotoPerfil(salvo);
  }
  atualizarAreaDesenvolvedor();

  document.getElementById("btnEntrar").addEventListener("click", entrar);
  configurarAreaDesenvolvedor();
  document.getElementById("btnSair").addEventListener("click", sair);
  document.getElementById("btnSairTodos").addEventListener("click", sairDeTodos);
  ligarCardNotificacoes("msgNotificacoesConfig");
  document.getElementById("btnConfiguracoes").addEventListener("click", () => {
    document.getElementById("modalConfiguracoes").classList.remove("hidden");
  });
  document.getElementById("btnFecharConfiguracoes").addEventListener("click", () => {
    document.getElementById("modalConfiguracoes").classList.add("hidden");
  });
  document.getElementById("modalConfiguracoes").addEventListener("click", (event) => {
    if (event.target.id === "modalConfiguracoes") event.target.classList.add("hidden");
  });
  document.getElementById("btnConfirmarSenha").addEventListener("click", confirmarCriacaoSenha);
  document.getElementById("btnCancelarPrimeiroAcesso").addEventListener("click", fecharPrimeiroAcesso);

  document.getElementById("senha").addEventListener("keydown", e => {
    if (e.key === "Enter") entrar();
  });
  if (linkPrimeiroAcesso) {
    await entrar();
    document.getElementById("novaSenha")?.focus();
  }
});
let avisoFotoMostrado = false;
function avisarFotoPerfil(colab) {
  if (!colab || avisoFotoMostrado || colab.foto || colab.fotoUrl) return;
  avisoFotoMostrado = true;
  mostrarAvisoOperador(
    "Você pode adicionar uma imagem ao seu perfil clicando no círculo com a letra do seu nome.",
    { acao: { rotulo: "📷 Adicionar foto", executar: abrirModalFotoPerfil } });
}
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
  btn.innerHTML = '<img src="./src/assets/img/operador-senha-oculta.webp" alt="" width="28" height="28" style="border-radius:50%;object-fit:cover;display:block">';
  btn.title = "Mostrar senha";
  btn.setAttribute("aria-label", "Mostrar senha");
  btn.style.cssText = "position:absolute;right:0.35rem;top:50%;transform:translateY(-50%);border:0;background:transparent;cursor:pointer;font-size:1.1rem;padding:0.25rem";
  btn.addEventListener("click", () => {
    const mostrando = campo.type === "text";
    campo.type = mostrando ? "password" : "text";
    btn.innerHTML = `<img src="./src/assets/img/operador-senha-${mostrando ? "oculta" : "visivel"}.webp" alt="" width="28" height="28" style="border-radius:50%;object-fit:cover;display:block">`;
    btn.title = mostrando ? "Mostrar senha" : "Ocultar senha";
    btn.setAttribute("aria-label", btn.title);
    campo.focus();
  });
  wrapper.appendChild(btn);
}
document.querySelectorAll('input[type="password"]').forEach(ativarOlhoSenha);


let fotoPerfilDataUrl = "";
function abrirModalFotoPerfil() {
  const colab = obterSessao();
  if (!colab) return;
  fotoPerfilDataUrl = colab.foto || colab.fotoUrl || "";
  const preview = document.getElementById("fotoPerfilPreview");
  preview.style.display = fotoPerfilDataUrl ? "block" : "none";
  if (fotoPerfilDataUrl) preview.src = fotoPerfilDataUrl;
  document.getElementById("modalFotoPerfil").classList.remove("hidden");
}
document.getElementById("avatarInicial").addEventListener("click", abrirModalFotoPerfil);
document.getElementById("avatarFoto").addEventListener("click", abrirModalFotoPerfil);
document.getElementById("avatarInicial").style.cursor = "pointer";
document.getElementById("avatarFoto").style.cursor = "pointer";
document.getElementById("avatarInicial").title = "Alterar foto de perfil";
document.getElementById("avatarFoto").title = "Alterar foto de perfil";
document.getElementById("btnCancelarFotoPerfil").addEventListener("click", () => {
  document.getElementById("modalFotoPerfil").classList.add("hidden");
});
document.getElementById("fotoPerfilArquivo").addEventListener("change", (event) => {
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
    fotoPerfilDataUrl = canvas.toDataURL("image/jpeg", 0.85);
    const preview = document.getElementById("fotoPerfilPreview");
    preview.src = fotoPerfilDataUrl;
    preview.style.display = "block";
    URL.revokeObjectURL(imagem.src);
  };
  imagem.src = URL.createObjectURL(arquivo);
});
document.getElementById("btnSalvarFotoPerfil").addEventListener("click", async () => {
  const colab = obterSessao();
  if (!colab || !fotoPerfilDataUrl) {
    return mostrarMensagem("mensagemFotoPerfil", "Escolha uma foto primeiro.", "erro");
  }
  try {
    const dados = await apiFetch("/auth/perfil", {
      method: "PUT",
      token: colab.token,
      body: JSON.stringify({
        nome: colab.nome, email: colab.email || "", fotoUrl: fotoPerfilDataUrl,
      }),
    });
    const atualizado = { ...colab, ...dados.usuario, foto: dados.usuario.fotoUrl };
    salvarSessao(atualizado);
    renderizarPerfil(atualizado);
    document.getElementById("modalFotoPerfil").classList.add("hidden");
  } catch (err) {
    mostrarMensagem("mensagemFotoPerfil", "❌ " + err.message, "erro");
  }
});

/* ============================================
   ÁREA DO DESENVOLVEDOR (item 11) + SAIR DE TODOS (item 10)
   ============================================ */
function confirmarIndex(titulo, texto, rotulo = "Confirmar") {
  return new Promise((resolve) => {
    const modal = document.getElementById("modalConfirmacaoIndex");
    document.getElementById("confirmacaoIndexTitulo").textContent = titulo;
    document.getElementById("confirmacaoIndexTexto").textContent = texto;
    const btnOk = document.getElementById("btnConfirmarIndex");
    const btnCancelar = document.getElementById("btnCancelarIndex");
    btnOk.textContent = rotulo;
    modal.classList.remove("hidden");
    const fechar = (valor) => {
      modal.classList.add("hidden");
      btnOk.onclick = null;
      btnCancelar.onclick = null;
      modal.onclick = null;
      resolve(valor);
    };
    btnOk.onclick = () => fechar(true);
    btnCancelar.onclick = () => fechar(false);
    modal.onclick = (event) => { if (event.target === modal) fechar(false); };
  });
}

async function sairDeTodos() {
  document.getElementById("modalConfiguracoes")?.classList.add("hidden");
  const ok = await confirmarIndex("Sair de todos os dispositivos",
    "Isso encerra sua sessão neste aparelho e em todos os outros. Continuar?",
    "Sair de todos");
  if (!ok) return;
  try {
    await logoutTodos();
    sair();
    mostrarMensagem("mensagemLogin",
      "✅ Você saiu de todos os dispositivos.", "sucesso");
  } catch (err) {
    if (!err.sessaoExpirada) {
      mostrarMensagem("mensagemLogin",
        "❌ Não foi possível sair de todos: " + err.message, "erro");
    }
  }
}

function configurarAreaDesenvolvedor() {
  // No index fica somente o botão circular: o formulário do
  // desenvolvedor abre em master.html, com storage próprio.
  document.getElementById("btnAreaDesenvolvedor")?.addEventListener("click", () => {
    window.location.href = "./src/html/master.html";
  });
}
