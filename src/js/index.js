import { login, criarSenha, salvarSessao, obterSessao, limparSessao } from "./auth.js";
import { mostrarMensagem, limparMensagem, renderizarPerfil } from "./ui.js";

let codigoPrimeiroAcesso = null;

// ============================================
// LOGIN
// ============================================
async function entrar() {
  const codigo = document.getElementById("codigo").value.trim();
  const senha = document.getElementById("senha").value.trim();

  if (!codigo) return mostrarMensagem("mensagemLogin", "Informe o código funcional.", "erro");

  const btn = document.getElementById("btnEntrar");
  btn.disabled = true;
  btn.textContent = "Entrando...";
  limparMensagem("mensagemLogin");

  try {
    const res = await login(codigo, senha);

    if (res.primeiroAcesso) {
      codigoPrimeiroAcesso = res.colaborador.codigo;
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
    const res = await criarSenha(codigoPrimeiroAcesso, senha);

    if (res.sucesso) {
      fecharPrimeiroAcesso();
      salvarSessao(res.colaborador);
      renderizarPerfil(res.colaborador);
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
  // Sessão já salva → vai direto pro menu
  const salvo = obterSessao();
  if (salvo && salvo.codigo) {
    renderizarPerfil(salvo);
    document.getElementById("telaLogin").classList.add("hidden");
    document.getElementById("telaMenu").classList.remove("hidden");
  }

  // Botões
  document.getElementById("btnEntrar").addEventListener("click", entrar);
  document.getElementById("btnSair").addEventListener("click", sair);
  document.getElementById("btnConfirmarSenha").addEventListener("click", confirmarCriacaoSenha);
  document.getElementById("btnCancelarPrimeiroAcesso").addEventListener("click", fecharPrimeiroAcesso);

  // Enter dispara login
  document.getElementById("senha").addEventListener("keydown", e => {
    if (e.key === "Enter") entrar();
  });
});