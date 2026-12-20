import { login, criarSenha, salvarSessao, obterSessao, limparSessao } from "./auth.js";
import { mostrarMensagem, limparMensagem, renderizarPerfil } from "./ui.js";

const URL_MAILER = "https://script.google.com/macros/s/AKfycbzmMghjtKUbEqWI49EvI-i9IZx3mVHWe76umCy9mbJ_7gK-xh5SyM6c60yMVkkD6Xm4/exec";

let codigoPrimeiroAcesso = null;
let basePrimeiroAcesso = null;

// ============================================
// BOTÃO "ATIVAR ENVIO DE E-MAIL" (só para LÍDER)
// ============================================
function configurarBotaoAutorizarEmail(colab) {
  const btnAuth = document.getElementById("btnAutorizarEmail");
  if (!btnAuth) return;

  const isLider = String((colab && colab.perfil) || "").toUpperCase() === "LIDER";
  if (!isLider) {
    btnAuth.classList.add("hidden");
    return;
  }

  btnAuth.classList.remove("hidden");
  btnAuth.onclick = async () => {
    try {
      const base = encodeURIComponent((colab && colab.base) || "");
      const res = await fetch(`${URL_MAILER}?acao=authUrl&base=${base}`).then(r => r.json());
      if (res.sucesso && res.url) {
        window.location.href = res.url;
      } else {
        alert("Erro ao montar URL de autorização: " + (res.erro || "desconhecido"));
      }
    } catch (err) {
      alert("Erro de conexão: " + err.message);
    }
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
}

// ============================================
// AUTO-LOGIN + EVENTOS
// ============================================
window.addEventListener("DOMContentLoaded", () => {
  const salvo = obterSessao();
  if (salvo && salvo.codigo) {
    renderizarPerfil(salvo);
    configurarBotaoAutorizarEmail(salvo);
    document.getElementById("telaLogin").classList.add("hidden");
    document.getElementById("telaMenu").classList.remove("hidden");
  }

  document.getElementById("btnEntrar").addEventListener("click", entrar);
  document.getElementById("btnSair").addEventListener("click", sair);
  document.getElementById("btnConfirmarSenha").addEventListener("click", confirmarCriacaoSenha);
  document.getElementById("btnCancelarPrimeiroAcesso").addEventListener("click", fecharPrimeiroAcesso);

  document.getElementById("senha").addEventListener("keydown", e => {
    if (e.key === "Enter") entrar();
  });
});