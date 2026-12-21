import { CONFIG } from "./config.js";
import { login, criarSenha, salvarSessao, obterSessao, limparSessao } from "./auth.js";
import { mostrarMensagem, limparMensagem, renderizarPerfil } from "./ui.js";

let codigoPrimeiroAcesso = null;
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

  const base = encodeURIComponent((colab && colab.base) || "");
  const codigo = encodeURIComponent((colab && colab.codigo) || "");

  let autenticado = false;
  try {
    const res = await fetch(
      `${CONFIG.API_MAILER}?acao=statusToken&base=${base}&codigo=${codigo}`
    ).then(r => r.json());
    autenticado = !!(res && res.sucesso && res.temToken);
  } catch (err) {
    console.warn("Falha ao verificar statusToken:", err);
    autenticado = false;
  }

  atualizarWidgetAuthLider(autenticado);

  const iniciarAuth = async () => {
    if (circle.disabled) return;
    try {
      circle.disabled = true;
      const res = await fetch(
        `${CONFIG.API_MAILER}?acao=authUrl&base=${base}&codigo=${codigo}`
      ).then(r => r.json());

      if (res.sucesso && res.url) {
        window.location.href = res.url;
      } else {
        circle.disabled = false;
        alert("Erro ao montar URL de autorização: " + (res.erro || "desconhecido"));
      }
    } catch (err) {
      circle.disabled = false;
      alert("Erro de conexão: " + err.message);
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
  if (!btn) return;

  const isLider = String((colab && colab.perfil) || "").toUpperCase() === "LIDER";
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

  if (!base) return mostrarMensagem("mensagemLogin", "Informe a Base (ex.: EQT-ITA).", "erro");
  if (!codigo) return mostrarMensagem("mensagemLogin", "Informe o código funcional.", "erro");

  const btn = document.getElementById("btnEntrar");
  btn.disabled = true;
  btn.textContent = "Entrando...";
  limparMensagem("mensagemLogin");

  try {
    const res = await login(codigo, senha, base);

    if (res.primeiroAcesso) {
      codigoPrimeiroAcesso = res.colaborador.codigo;
      basePrimeiroAcesso = res.colaborador.base || base;
      document.getElementById("modalPrimeiroAcessoInfo").textContent =
        `Olá, ${res.colaborador.nome}! Como é seu primeiro acesso, crie uma senha para continuar.`;
      document.getElementById("novaSenha").value = "";
      document.getElementById("confirmaSenha").value = "";
      limparMensagem("mensagemPrimeiroAcesso");
      document.getElementById("modalPrimeiroAcesso").classList.remove("hidden");
      return;
    }

    if (res.sucesso) {
      salvarSessao(res.colaborador);
      renderizarPerfil(res.colaborador);
      configurarBotaoAutorizarEmail(res.colaborador);
      configurarBotaoAdmin(res.colaborador);
      document.getElementById("telaLogin").classList.add("hidden");
      document.getElementById("telaMenu").classList.remove("hidden");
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

  if (senha.length < 6) return mostrarMensagem("mensagemPrimeiroAcesso", "A senha deve ter no mínimo 6 caracteres.", "erro");
  if (senha !== confirma) return mostrarMensagem("mensagemPrimeiroAcesso", "As senhas não coincidem.", "erro");

  const btn = document.getElementById("btnConfirmarSenha");
  btn.disabled = true;
  btn.textContent = "Salvando...";

  try {
    const res = await criarSenha(codigoPrimeiroAcesso, senha, basePrimeiroAcesso);

    if (res.sucesso) {
      fecharPrimeiroAcesso();
      salvarSessao(res.colaborador);
      renderizarPerfil(res.colaborador);
      configurarBotaoAutorizarEmail(res.colaborador);
      configurarBotaoAdmin(res.colaborador);
      document.getElementById("telaLogin").classList.add("hidden");
      document.getElementById("telaMenu").classList.remove("hidden");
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
  document.getElementById("modalPrimeiroAcesso").classList.add("hidden");
  codigoPrimeiroAcesso = null;
  basePrimeiroAcesso = null;
}

// ============================================
// SAIR
// ============================================
function sair() {
  limparSessao();
  document.getElementById("telaMenu").classList.add("hidden");
  document.getElementById("telaLogin").classList.remove("hidden");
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
window.addEventListener("DOMContentLoaded", () => {
  const salvo = obterSessao();
  if (salvo && salvo.codigo) {
    renderizarPerfil(salvo);
    configurarBotaoAutorizarEmail(salvo);
    configurarBotaoAdmin(salvo);
    document.getElementById("telaLogin").classList.add("hidden");
    document.getElementById("telaMenu").classList.remove("hidden");
  }

  document.getElementById("btnEntrar").addEventListener("click", entrar);
  document.getElementById("btnMaster").addEventListener("click", () => {
    window.location.href = "./src/html/master.html";
  });
  document.getElementById("btnSair").addEventListener("click", sair);
  document.getElementById("btnConfirmarSenha").addEventListener("click", confirmarCriacaoSenha);
  document.getElementById("btnCancelarPrimeiroAcesso").addEventListener("click", fecharPrimeiroAcesso);

  document.getElementById("senha").addEventListener("keydown", e => {
    if (e.key === "Enter") entrar();
  });
});