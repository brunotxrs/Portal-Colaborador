import { CONFIG } from "./config.js";
import { exigirLogin } from "./auth.js";
import { mostrarMensagem, limparMensagem } from "./ui.js";

let lider = null;

window.addEventListener("DOMContentLoaded", async () => {
  lider = exigirLogin("../../index.html");
  if (!lider) return;

  if (String(lider.perfil || "").toUpperCase() !== "LIDER") {
    alert("Acesso restrito a líderes.");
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

  await carregarEpisParaSelect();
});

// ============================================
// CADASTRAR COLABORADOR (POST → auth.gs)
// ============================================
async function cadastrarColaborador() {
  limparMensagem("msgColab");

  const codigo = document.getElementById("colabCodigo").value.trim();
  const nome = document.getElementById("colabNome").value.trim();
  const perfil = document.getElementById("colabPerfil").value.trim().toUpperCase();
    const email = document.getElementById("colabEmail").value.trim();

    if (!codigo || !nome || !perfil) {
        return mostrarMensagem("msgColab", "Código, Nome e Perfil são obrigatórios.", "erro");
    }

  const btn = document.getElementById("btnAddColab");
  btn.disabled = true;
  btn.textContent = "Cadastrando...";

  try {
    const res = await fetch(CONFIG.API_AUTH, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
            acao: "adicionarColaborador",
            base: lider.base,
            codigoLider: lider.codigo,
            codigo,
            nome,
            perfil,
            email
        })
    }).then(r => r.json());

    if (res.sucesso) {
      mostrarMensagem("msgColab", "✅ " + (res.mensagem || "Colaborador cadastrado."), "sucesso");
      document.getElementById("colabCodigo").value = "";
      document.getElementById("colabNome").value = "";
      document.getElementById("colabEmail").value = "";
    } else {
      mostrarMensagem("msgColab", "❌ " + (res.erro || "Erro desconhecido"), "erro");
    }
  } catch (err) {
    mostrarMensagem("msgColab", "❌ Erro de conexão: " + err.message, "erro");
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
    const res = await fetch(CONFIG.API_EPI, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        acao: "adicionarEpi",
        base: lider.base,
        codigoLider: lider.codigo,
        codigo,
        nome,
        ca,
        quantidade
      })
    }).then(r => r.json());

    if (res.sucesso) {
      mostrarMensagem("msgEpi", "✅ " + (res.mensagem || "EPI cadastrado."), "sucesso");
      document.getElementById("epiCodigo").value = "";
      document.getElementById("epiNome").value = "";
      document.getElementById("epiCA").value = "";
      document.getElementById("epiQtdInicial").value = 0;
      await carregarEpisParaSelect();
    } else {
      mostrarMensagem("msgEpi", "❌ " + (res.erro || "Erro desconhecido"), "erro");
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
    const res = await fetch(CONFIG.API_EPI, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        acao: "entradaEstoque",
        base: lider.base,
        codigoLider: lider.codigo,
        codigo,
        quantidade
      })
    }).then(r => r.json());

    if (res.sucesso) {
      mostrarMensagem("msgEntrada", "✅ " + (res.mensagem || "Entrada registrada."), "sucesso");
      document.getElementById("entradaQtd").value = 1;
      await carregarEpisParaSelect();
    } else {
      mostrarMensagem("msgEntrada", "❌ " + (res.erro || "Erro desconhecido"), "erro");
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
  const select = document.getElementById("entradaCodigo");
  if (!select) return;

  try {
    const base = encodeURIComponent(lider.base || "");
    const url = `${CONFIG.API_EPI}?acao=epis&base=${base}&_t=${Date.now()}`;
    const res = await fetch(url, { cache: "no-store" }).then(r => r.json());

    if (!res.sucesso || !res.epis || res.epis.length === 0) {
      select.innerHTML = '<option value="">Nenhum EPI cadastrado</option>';
      return;
    }

    select.innerHTML = res.epis
      .map(e => `<option value="${e.codigo}">${e.codigo} — ${e.nome} (Estoque: ${e.estoqueAtual})</option>`)
      .join("");
  } catch (err) {
    console.error("Erro ao carregar EPIs:", err);
    select.innerHTML = '<option value="">Erro ao carregar EPIs</option>';
  }
}