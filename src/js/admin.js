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
    mostrarMensagem("msgColab",
      `✅ Colaborador cadastrado. Código de ativação: ${dados.codigoAtivacao}`, "sucesso");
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
      .map(e => `<option value="${escapeHTML(e.codigo)}">${escapeHTML(e.codigo)} — ${escapeHTML(e.nome)} (Estoque: ${escapeHTML(e.estoqueAtual)})</option>`)
      .join("");
  } catch (err) {
    console.error("Erro ao carregar EPIs:", err);
    select.innerHTML = '<option value="">Erro ao carregar EPIs</option>';
  }
}