import { apiFetch, atualizarSessao, obterSessao, temSessaoMaster, temSessaoColaborador, ehPaginaMaster } from "./auth.js";
import { listaDemandas, normalizarDemanda } from "./demandas-comum.js";
import { registrarServiceWorker } from "./pwa.js";
import "./tema.js"; // tema claro/escuro/sistema em toda tela

/* PWA: registra o service worker (app shell + push) em toda tela
   que usa o ui.js. Falha aqui nunca quebra a tela. */
registrarServiceWorker();

export function escapeHTML(valor) {
  return String(valor ?? "").replace(/[&<>"']/g, (caractere) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[caractere]));
}

export function urlSegura(valor) {
  try {
    const url = new URL(String(valor || ""));
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

export function urlImagemSegura(valor) {
  const texto = String(valor || "");
  if (/^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(texto)) {
    return texto;
  }
  return urlSegura(texto);
}

export function hojeLocalISO(data = new Date()) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function backdropMensagem() {
  let bd = document.getElementById("mensagemBackdrop");
  if (!bd) {
    bd = document.createElement("div");
    bd.id = "mensagemBackdrop";
    bd.className = "mensagem-backdrop";
    bd.setAttribute("aria-hidden", "true");
    // Clique fora da mensagem e consumido aqui: nao atravessa para tras.
    // Aproveita e fecha a mensagem visivel.
    bd.addEventListener("click", (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      document.querySelectorAll(".mensagem.erro, .mensagem.sucesso").forEach((m) => {
        clearTimeout(m._mensagemTimer); m.textContent = ""; m.className = "mensagem";
      });
      bd.classList.remove("visivel");
    });
    document.body.appendChild(bd);
  }
  return bd;
}
function sincronizarBackdrop() {
  const visivel = document.querySelector(".mensagem.erro, .mensagem.sucesso");
  backdropMensagem().classList.toggle("visivel", Boolean(visivel));
}
// Observa mensagens mostradas fora de mostrarMensagem (rpc-relatorio, espelho etc.)
if (typeof MutationObserver !== "undefined" && typeof document !== "undefined") {
  const iniciar = () => new MutationObserver(sincronizarBackdrop)
    .observe(document.body, { attributes: true, attributeFilter: ["class"], subtree: true });
  if (document.body) iniciar(); else document.addEventListener("DOMContentLoaded", iniciar);
}

export function mostrarMensagem(elId, texto, tipo = "erro") {
  const el = document.getElementById(elId);
  if (!el) return;
  document.body.appendChild(el); // sempre na frente dos modais
  el.textContent = texto;
  el.setAttribute("role", "alert");
  el.className = "mensagem " + tipo;
  sincronizarBackdrop();
  clearTimeout(el._mensagemTimer);
  el._mensagemTimer = setTimeout(() => limparMensagem(elId), 5000);
}

export function limparMensagem(elId) {
  const el = document.getElementById(elId);
  if (!el) return;
  clearTimeout(el._mensagemTimer);
  el.textContent = "";
  el.className = "mensagem";
  sincronizarBackdrop();
}

export function renderizarPerfil(colab) {
  const fotoEl = document.getElementById("avatarFoto");
  const inicialEl = document.getElementById("avatarInicial");
  const nomeEl = document.getElementById("perfilNome");
  const codigoEl = document.getElementById("perfilCodigo");

  const perfilRaw = String(colab.perfil || "").trim();

  // Mapa só para nomes amigáveis/abreviados; se não estiver no mapa, usa o texto original da planilha
  const rotulos = {
    LIDER: "Líder",
    TST: "TST",
    GERENTE: "Gerente",
    DIRETOR: "Diretor",
    COLABORADOR: "Colaborador"
  };

  const perfilUpper = perfilRaw.toUpperCase();
  const rotulo = rotulos[perfilUpper] || perfilRaw; // ex.: "Inspetor I" sai como "Inspetor I"

  // Classe CSS: usa o perfil em minúsculo, sem espaços (ex.: "Inspetor I" → "inspetori")
  const classePerfil = perfilUpper
    .replace(/[^A-Z0-9]/g, "")
    .toLowerCase();

  if (nomeEl) {
    nomeEl.innerHTML = rotulo
      ? `${escapeHTML(colab.nome)} <span class="badge-perfil badge-${classePerfil || "generico"}">${escapeHTML(rotulo)}</span>`
      : escapeHTML(colab.nome);
  }

  if (codigoEl) {
    codigoEl.textContent = "Matrícula: " + colab.codigo;
  }

  const fotoSegura = urlImagemSegura(colab.foto);
  if (fotoSegura) {
    fotoEl.src = fotoSegura;
    fotoEl.classList.remove("hidden");
    inicialEl.classList.add("hidden");
    fotoEl.onerror = () => {
      fotoEl.classList.add("hidden");
      inicialEl.classList.remove("hidden");
      inicialEl.textContent = String(colab.nome || "?").charAt(0).toUpperCase();
    };
  } else {
    fotoEl.classList.add("hidden");
    inicialEl.classList.remove("hidden");
    inicialEl.textContent = String(colab.nome || "?").charAt(0).toUpperCase();
  }
}
/* Avisos autenticados (ETA, operador/foto, mensagens) nunca
   aparecem na tela de login: sair limpa elementos/timers e
   invalida buscas em andamento; voltam apos novo login. */
let geracaoAvisos = 0;
let avisosEtaBuscando = false;
let notificacaoBuscando = false;
let avisoDemandasBuscando = false;
let avisoDemandasTimer = null;
function loginVisivel() {
  return ["telaLogin", "telaLoginMaster"].some((id) => {
    const el = document.getElementById(id);
    return el && !el.classList.contains("hidden");
  });
}
function temSessaoDoContexto() {
  return ehPaginaMaster()
    ? temSessaoMaster() : temSessaoColaborador();
}
function podeMostrarAvisoAutenticado(geracao) {
  return geracao === geracaoAvisos && temSessaoDoContexto() && !loginVisivel();
}
export function limparAvisosAutenticados() {
  geracaoAvisos += 1;
  ["avisoOperador", "avisoOperadorCarregando", "avisoEta",
   "avisoMensagensLider", "modalMensagemLider"].forEach((id) => {
    const el = document.getElementById(id);
    if (el?._avisoTimer) clearTimeout(el._avisoTimer);
    el?.remove();
  });
  avisosEtaBuscando = false;
  notificacaoBuscando = false;
  avisoDemandasBuscando = false;
  if (avisoDemandasTimer) clearTimeout(avisoDemandasTimer);
  avisoDemandasTimer = null;
  // Saiu: a próxima pessoa a logar neste aparelho vê as demandas dela.
  sessionStorage.removeItem("portal_demandas_vistas");
}
document.addEventListener("portal:sessao-limpa", () => {
  if (!temSessaoDoContexto()) limparAvisosAutenticados();
});
window.addEventListener("pageshow", () => {
  if (loginVisivel() || !temSessaoDoContexto()) {
    limparAvisosAutenticados();
  }
});

export async function mostrarAvisoOperador(mensagem, opcoes = {}) {
  if (ehPaginaMaster() || !temSessaoColaborador()) return;
  if (document.getElementById("avisoOperador")) return;
  const geracao = geracaoAvisos;
  const marcador = document.createElement("span");
  marcador.id = "avisoOperadorCarregando"; marcador.hidden = true;
  document.body.appendChild(marcador);
  let sessaoAtual = obterSessao();
  if (sessaoAtual && !sessaoAtual.sexo) sessaoAtual = await atualizarSessao();
  marcador.remove();
  if (!podeMostrarAvisoAutenticado(geracao)) return;
  if (document.getElementById("avisoOperador")) return;
  const style = document.createElement("style");
  style.textContent = `
    @keyframes operadorEntra {
      from { transform: translateY(120%); opacity: 0; }
      to { transform: translateY(0); opacity: 1; }
    }
    @keyframes operadorBalanca {
      0%, 100% { transform: rotate(-4deg); }
      50% { transform: rotate(4deg); }
    }
    #avisoOperador {
      position: fixed; right: 16px; bottom: 16px; z-index: 9999;
      display: flex; align-items: flex-end; gap: 8px;
      animation: operadorEntra .5s ease-out;
      font-family: Arial, sans-serif;
    }
    #avisoOperador .balao {
      background: #fff; color: #222; border: 2px solid #1677ff;
      border-radius: 14px; padding: 10px 12px; max-width: 240px;
      box-shadow: 0 4px 16px rgba(0,0,0,.25); font-size: 14px;
    }
    #avisoOperador .bonequinho {
      font-size: 52px; line-height: 1;
      animation: operadorBalanca 1.6s ease-in-out infinite;
      transform-origin: bottom center;
    }
    #avisoOperador button {
      border: none; background: transparent; cursor: pointer;
      font-size: 16px; color: #666; padding: 0 0 0 6px;
    }`;
  document.head.appendChild(style);
  const aviso = document.createElement("div");
  aviso.id = "avisoOperador";
  const sessao = sessaoAtual || obterSessao();
  const ehColaborador = sessao && String(sessao.perfil || "").toUpperCase() === "COLABORADOR";
  aviso.innerHTML = `<div class="balao">${mensagem}
      <button type="button" title="Fechar aviso">✖</button>
      ${opcoes.acao
        ? `<br><button type="button" data-acao-aviso style="background:#1677ff;color:#fff;border-radius:8px;padding:6px 10px;margin-top:8px;font-size:13px">${escapeHTML(opcoes.acao.rotulo)}</button>`
        : ehColaborador && !opcoes.semBotao
        ? '<br><button type="button" data-msg-lider style="background:#1677ff;color:#fff;border-radius:8px;padding:6px 10px;margin-top:8px;font-size:13px">✉️ Enviar mensagem ao líder</button>'
        : ""}</div>
    <div class="bonequinho"><img src="${prefixoAssets()}operador${String(sessao?.sexo || "").toUpperCase() === "FEMININO" ? "a" : ""}-mao-levantada.webp" alt="Operador(a) avisando" width="84" height="84" style="object-fit:contain;display:block;background:transparent"></div>`;
  document.body.appendChild(aviso);
  aviso.querySelector("button").addEventListener("click", () => aviso.remove());
  aviso.querySelector("[data-acao-aviso]")?.addEventListener("click", () => {
    aviso.remove(); opcoes.acao?.executar?.();
  });
  aviso.querySelector("[data-msg-lider]")?.addEventListener("click", () => {
    aviso.remove();
    abrirModalMensagemLider(opcoes.modulo || document.title || "");
  });
  aviso._avisoTimer = setTimeout(() => aviso.remove(), 20000);
}

/* ============================================
   FOOTER REUTILIZAVEL <portal-footer titulo="...">
   Definido uma unica vez aqui; CSS unico no global.css.
   Hover, foco por teclado ou clique/toque revelam os sociais.
   ============================================ */
const ICONE_LINKEDIN = `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.47-.9 1.63-1.85 3.36-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.72v20.55C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.72C24 .77 23.2 0 22.22 0z"/></svg>`;
const ICONE_GITHUB = `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55v-2.15c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.75 2.69 1.25 3.34.95.1-.74.4-1.25.72-1.53-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.38-5.25 1.28.41.36 1.53 0 1.53 0 1.02-.01 2.07-.01 2.35 0 .23.16.67.8.55A10.52 10.52 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"/></svg>`;

class PortalFooter extends HTMLElement {
  connectedCallback() {
    if (this.dataset.pronto) return;
    this.dataset.pronto = "1";
    const titulo = this.getAttribute("titulo") || "Portal do Colaborador";
    const ano = new Date().getFullYear();
    this.innerHTML = `
      <footer class="portal-footer" title="Direitos Autorais">
        <button type="button" class="pf-toggle" aria-expanded="false"
          aria-label="Mostrar redes sociais de Bruno Teixeira">
          &copy; ${ano} <strong>${escapeHTML(titulo)}</strong> &middot;
          Desenvolvido por <span class="pf-nome">Bruno Teixeira</span>
          &middot; Todos os direitos reservados.
        </button>
        <nav class="pf-sociais" aria-label="Redes sociais de Bruno Teixeira">
          <a class="pf-social pf-linkedin" href="https://www.linkedin.com/in/bruno-txrs/"
             target="_blank" rel="noopener noreferrer">${ICONE_LINKEDIN}<span class="pf-nome-longo">LinkedIn Developer</span><span class="pf-nome-curto">Developer</span></a>
          <a class="pf-social pf-linkedin" href="https://www.linkedin.com/in/brunotxrs/"
             target="_blank" rel="noopener noreferrer">${ICONE_LINKEDIN}<span class="pf-nome-longo">LinkedIn Marine Survey</span><span class="pf-nome-curto">Survey</span></a>
          <a class="pf-social pf-github" href="https://github.com/brunotxrs"
             target="_blank" rel="noopener noreferrer">${ICONE_GITHUB}<span>GitHub</span></a>
        </nav>
      </footer>`;
    const toggle = this.querySelector(".pf-toggle");
    toggle.addEventListener("click", () => {
      const aberto = this.classList.toggle("pf-aberto");
      toggle.setAttribute("aria-expanded", String(aberto));
    });
  }
}

if (!customElements.get("portal-footer")) {
  customElements.define("portal-footer", PortalFooter);
}

/* ============================================
   MENSAGEM DO COLABORADOR AO LIDER
   Bonequinho sugere enviar; modal com assunto e corpo.
   ============================================ */

function sessaoAtual() {
  return obterSessao();
}
async function apiMensagens(caminho, opcoes = {}) {
  return apiFetch(caminho, { semSpinner: true, ...opcoes });
}
export function abrirModalMensagemLider(modulo = "") {
  document.getElementById("modalMensagemLider")?.remove();
  const modal = document.createElement("div");
  modal.id = "modalMensagemLider";
  modal.className = "modal-overlay";
  modal.style.zIndex = "10001";
  modal.innerHTML = `<div class="modal-box">
    <h2>✉️ Mensagem para o líder</h2>
    <p class="modal-sub">Descreva o que você precisa. O líder recebe no Portal e avalia o pedido.</p>
    <div class="form-group"><label for="msgLiderAssunto">Assunto *</label>
      <input id="msgLiderAssunto" placeholder="Ex.: Excluir uma retirada de EPI"></div>
    <div class="form-group"><label for="msgLiderCorpo">Mensagem *</label>
      <textarea id="msgLiderCorpo" rows="5" placeholder="Explique o que precisa, com data e detalhes..."></textarea></div>
    <div id="msgLiderErro" class="mensagem"></div>
    <div class="modal-acoes">
      <button class="btn btn-secundario" type="button" data-fechar>Cancelar</button>
      <button class="btn" type="button" data-enviar>Enviar ao líder</button>
    </div></div>`;
  document.body.appendChild(modal);
  modal.querySelector("[data-fechar]").addEventListener("click", () => modal.remove());
  modal.addEventListener("click", (e) => { if (e.target === modal) modal.remove(); });
  modal.querySelector("[data-enviar]").addEventListener("click", async () => {
    const assunto = modal.querySelector("#msgLiderAssunto").value.trim();
    const corpo = modal.querySelector("#msgLiderCorpo").value.trim();
    const erro = modal.querySelector("#msgLiderErro");
    if (assunto.length < 3 || corpo.length < 3) {
      erro.textContent = "Preencha assunto e mensagem para enviar.";
      erro.className = "mensagem erro";
      return;
    }
    const btnEnviar = modal.querySelector("[data-enviar]");
    btnEnviar.disabled = true;
    btnEnviar.textContent = "Enviando...";
    try {
      await comEnvioNavio(() => apiMensagens("/mensagens", { method: "POST", semRetry: true,
        body: JSON.stringify({ assunto, corpo, modulo }) }), "Enviando mensagem...");
      modal.remove();
      mostrarAvisoOperador("✅ Mensagem enviada ao líder! Ele vai avaliar seu pedido. 👷", { semBotao: true });
    } catch (err) {
      erro.textContent = "❌ Não foi possível enviar: " + err.message + " Toque em Enviar para tentar novamente.";
      erro.className = "mensagem erro";
      btnEnviar.disabled = false;
      btnEnviar.textContent = "Enviar ao líder";
    }
  });
  modal.querySelector("#msgLiderAssunto").focus();
}

/* ============================================
   SPINNER DE TELA (item 5)
   Aparece só após ~300ms de chamada/navegação longa,
   bloqueia cliques repetidos e some ao concluir/errar.
   Alimentado pelos eventos do apiFetch (auth.js).
   ============================================ */
let carregamentosAtivos = 0;
let timerSpinner = null;

function overlayCarregando() {
  let el = document.getElementById("portalCarregando");
  if (!el) {
    el = document.createElement("div");
    el.id = "portalCarregando";
    el.className = "portal-carregando hidden";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.innerHTML = `<div class="portal-carregando-caixa">
      <div class="portal-spinner" aria-hidden="true"></div>
      <div>Carregando...</div></div>`;
    document.body.appendChild(el);
  }
  return el;
}

export function iniciarCarregamento() {
  carregamentosAtivos += 1;
  if (carregamentosAtivos === 1 && !timerSpinner) {
    timerSpinner = setTimeout(() => {
      timerSpinner = null;
      if (carregamentosAtivos > 0) overlayCarregando().classList.remove("hidden");
    }, 300);
  }
}

export function encerrarCarregamento() {
  carregamentosAtivos = Math.max(0, carregamentosAtivos - 1);
  if (carregamentosAtivos === 0) {
    clearTimeout(timerSpinner);
    timerSpinner = null;
    document.getElementById("portalCarregando")?.classList.add("hidden");
  }
}

document.addEventListener("portal:api-inicio", iniciarCarregamento);
document.addEventListener("portal:api-fim", encerrarCarregamento);

/* Navegação entre telas: link interno também mostra o spinner
   (se a próxima tela demorar mais que ~300ms). */
document.addEventListener("click", (event) => {
  const link = event.target.closest?.("a[href]");
  if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
  let url;
  try { url = new URL(link.href, window.location.href); } catch { return; }
  if (!["http:", "https:"].includes(url.protocol)) return;
  if (url.origin !== window.location.origin) return;
  if (url.pathname === window.location.pathname && url.hash) return;
  iniciarCarregamento();
});
window.addEventListener("pageshow", () => {
  carregamentosAtivos = 0;
  clearTimeout(timerSpinner);
  timerSpinner = null;
  document.getElementById("portalCarregando")?.classList.add("hidden");
});

/* ============================================
   SPINNER NAVIO — ENVIO DE E-MAIL/RELATÓRIO (item 6)
   🚢 zarpando enquanto envia; some ao confirmar/errar.
   ============================================ */
export function mostrarEnvioNavio(texto = "Enviando relatório...") {
  let el = document.getElementById("portalEnvioNavio");
  if (!el) {
    el = document.createElement("div");
    el.id = "portalEnvioNavio";
    el.className = "portal-envio-navio hidden";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.innerHTML = `<div class="portal-envio-caixa">
      <div class="portal-navio-pista" aria-hidden="true">
        <span class="portal-navio">🚢</span>
      </div>
      <div class="portal-envio-texto"></div></div>`;
    document.body.appendChild(el);
  }
  el.querySelector(".portal-envio-texto").textContent = texto;
  el.classList.remove("hidden");
}

export function ocultarEnvioNavio() {
  document.getElementById("portalEnvioNavio")?.classList.add("hidden");
}

export async function comEnvioNavio(fn, texto = "Enviando relatório...") {
  mostrarEnvioNavio(texto);
  try {
    return await fn();
  } finally {
    ocultarEnvioNavio();
  }
}

/* ============================================
   AVISO DE ETA (item 9) — canto esquerdo
   🚢 MV X - ETA DD/MM, cores D-2/D-1/hoje, agrupado.
   Líder clica e abre o Daily Update; colaborador só vê.
   Fechar vale só nesta sessão (sessionStorage).
   ============================================ */
function prefixoTelas() {
  return window.location.pathname.includes("/src/html/") ? "./" : "./src/html/";
}
function prefixoAssets() {
  return window.location.pathname.includes("/src/html/") ? "../assets/img/" : "./src/assets/img/";
}

function formatarEtaCurta(eta) {
  const texto = String(eta || "");
  const iso = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}`;
  const br = texto.match(/(\d{2})\/(\d{2})/);
  return br ? `${br[1]}/${br[2]}` : texto;
}

function diasAteEta(aviso) {
  if (Number.isFinite(Number(aviso.dias))) return Number(aviso.dias);
  const iso = String(aviso.eta || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!iso) return null;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const data = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  return Math.round((data - hoje) / 86400000);
}

export async function mostrarAvisosEta() {
  const sessao = sessaoAtual();
  if (!temSessaoColaborador() || avisosEtaBuscando) return; // token normal ou cookie lembrado
  const geracao = geracaoAvisos;
  if (sessionStorage.getItem("portal_eta_fechado")) return;
  if (document.getElementById("avisoEta")) return;
  avisosEtaBuscando = true;
  let avisos = [];
  try {
    const dados = await apiFetch("/daily-update/avisos-eta", { semSpinner: true });
    avisos = Array.isArray(dados.avisos) ? dados.avisos : [];
  } catch {
    return; // aviso é complementar: sem ele, a tela segue normal
  } finally {
    avisosEtaBuscando = false;
  }
  if (!avisos.length || sessionStorage.getItem("portal_eta_fechado")) return;
  if (!podeMostrarAvisoAutenticado(geracao)) return;

  const ehLider = String(sessao.perfil || "").toUpperCase() === "LIDER";
  const caixa = document.createElement("div");
  caixa.id = "avisoEta";
  caixa.className = "aviso-eta";
  const linhas = avisos.map((aviso) => {
    const dias = diasAteEta(aviso);
    const rotulo = dias === 0 ? "Hoje" : dias === 1 ? "D-1" : dias === 2 ? "D-2"
      : dias != null ? `D-${dias}` : "";
    const classe = dias === 0 ? "eta-hoje" : dias === 1 ? "eta-d1" : "eta-d2";
    const nome = String(aviso.navio || "").replace(/^\s*(MV|MT)\s+/i, "");
    return `<div class="aviso-eta-linha">
      <span>🚢 MV ${escapeHTML(nome)} - ETA ${escapeHTML(formatarEtaCurta(aviso.eta))}</span>
      ${rotulo ? `<span class="aviso-eta-badge ${classe}">${rotulo}</span>` : ""}
    </div>`;
  }).join("");
  caixa.innerHTML = `
    <button type="button" class="aviso-eta-fechar" aria-label="Fechar aviso de ETA">✖</button>
    <div class="aviso-eta-titulo">⚓ ETA próximo</div>
    ${linhas}
    ${ehLider ? '<div class="aviso-eta-ajuda">Toque para abrir o Daily Update</div>' : ""}`;
  caixa.querySelector(".aviso-eta-fechar").addEventListener("click", (event) => {
    event.stopPropagation();
    sessionStorage.setItem("portal_eta_fechado", "1");
    caixa.remove();
  });
  if (ehLider) {
    caixa.classList.add("aviso-eta-clicavel");
    caixa.setAttribute("role", "button");
    caixa.setAttribute("tabindex", "0");
    caixa.title = "Abrir o Daily Update";
    const abrir = () => { window.location.href = prefixoTelas() + "daily-update.html"; };
    caixa.addEventListener("click", abrir);
    caixa.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); abrir(); }
    });
  }
  document.body.appendChild(caixa);
}

/* ============================================
   NOTIFICAÇÃO DE MENSAGENS (item 7)
   Líder (Administração) e Master (painel Master):
   contador de não lidas; clicar no balão mostra
   "Ir ver mensagem", que abre a mensagem específica
   (deep link ?mensagem=ID). Vista só ao abrir lá.
   ============================================ */
export async function mostrarNotificacaoMensagens(destino = "") {
  const sessao = sessaoAtual();
  const ehMaster = ehPaginaMaster() && temSessaoMaster();
  const ehLider = !ehPaginaMaster()
    && String(sessao?.perfil || "").toUpperCase() === "LIDER";
  if ((!ehLider && !ehMaster) || notificacaoBuscando) return;
  const geracao = geracaoAvisos;
  notificacaoBuscando = true;
  let total = 0;
  let primeiraNaoLida = null;
  try {
    const dados = await apiMensagens("/mensagens/nao-lidas");
    total = Number(dados.total) || 0;
    if (total > 0) {
      try {
        const { mensagens } = await apiMensagens("/mensagens");
        primeiraNaoLida = (mensagens || []).find((m) => !m.lida_em && m.status === "NOVA")
          || (mensagens || []).find((m) => !m.lida_em)
          || (mensagens || [])[0] || null;
      } catch { /* sem a lista, o balão leva à área de mensagens */ }
    }
  } catch {
    return;
  } finally {
    notificacaoBuscando = false;
  }
  document.getElementById("avisoMensagensLider")?.remove();
  if (!total || !podeMostrarAvisoAutenticado(geracao)) return;

  const destinoBase = destino
    || prefixoTelas() + (ehMaster ? "master.html" : "admin.html");
  const destinoFinal = primeiraNaoLida?.id
    ? `${destinoBase}?mensagem=${encodeURIComponent(primeiraNaoLida.id)}`
    : destinoBase;
  const nome = primeiraNaoLida?.remetente_nome || "colaborador";

  const aviso = document.createElement("div");
  aviso.id = "avisoMensagensLider";
  aviso.className = "aviso-mensagens";
  aviso.innerHTML = `
    <div class="aviso-mensagens-balao">
      <button type="button" class="aviso-mensagens-texto" aria-expanded="false">
        ✋ Mensagem de ${escapeHTML(nome)}${total > 1 ? ` e mais ${total - 1}` : ""}
        <span class="aviso-mensagens-contador" aria-label="${total} não lida(s)">${total}</span>
        <br><small>Toque para ver o pedido</small>
      </button>
      <button type="button" class="aviso-mensagens-ir hidden">Ir ver mensagem</button>
    </div>
    <img class="aviso-mensagens-emoji" src="${prefixoAssets()}operador${String(primeiraNaoLida?.remetente_sexo || "").toUpperCase() === "FEMININO" ? "a" : ""}-mao-levantada.webp" alt="Operador(a) com a mão levantada" width="84" height="84" style="object-fit:contain;background:transparent">`;
  const btnTexto = aviso.querySelector(".aviso-mensagens-texto");
  const btnIr = aviso.querySelector(".aviso-mensagens-ir");
  btnTexto.addEventListener("click", () => {
    const abrir = btnIr.classList.contains("hidden");
    btnIr.classList.toggle("hidden", !abrir);
    btnTexto.setAttribute("aria-expanded", String(abrir));
    if (abrir) btnIr.focus();
  });
  btnIr.addEventListener("click", () => { window.location.href = destinoFinal; });
  document.body.appendChild(aviso);
}

/* ============================================
   AVISO DE DEMANDA NOVA (Suas Demandas)
   Ao logar / abrir tela logada, se houver demanda pendente
   ainda não vista nesta sessão, o operador avisa com
   navio/OS/atividade e leva para Suas Demandas.
   Nunca na tela de login; falha da API não quebra a tela.
   ============================================ */
function demandasVistas() {
  try {
    const lista = JSON.parse(sessionStorage.getItem("portal_demandas_vistas") || "[]");
    return new Set(Array.isArray(lista) ? lista.map(String) : []);
  } catch { return new Set(); }
}

export async function mostrarAvisoDemandas(tentativa = 0) {
  if (ehPaginaMaster() || !temSessaoColaborador() || avisoDemandasBuscando) return;
  if (window.location.pathname.endsWith("/demandas.html")) return;
  // Sem checar a tela de login aqui: no login, a chamada acontece
  // um instante antes de o menu aparecer; quem protege a exibição
  // é o podeMostrarAvisoAutenticado depois da busca.
  const geracao = geracaoAvisos;
  avisoDemandasBuscando = true;
  let pendentes = [];
  try {
    const dados = await apiFetch("/demandas/minhas", { semSpinner: true });
    pendentes = listaDemandas(dados).map(normalizarDemanda)
      .filter((d) => d.pendente && d.id !== null);
  } catch {
    return; // aviso é complementar: sem ele, a tela segue normal
  } finally {
    avisoDemandasBuscando = false;
  }
  if (!podeMostrarAvisoAutenticado(geracao)) return;
  const vistas = demandasVistas();
  const novas = pendentes.filter((d) => !vistas.has(String(d.id)));
  if (!novas.length) return;
  // Outro aviso do operador na tela (ex.: foto de perfil): espera
  // um pouco e tenta de novo, sem marcar a demanda como vista.
  if (document.getElementById("avisoOperador")) {
    if (tentativa < 6) {
      avisoDemandasTimer = setTimeout(() => mostrarAvisoDemandas(tentativa + 1), 5000);
    }
    return;
  }
  const primeira = novas[0];
  const navio = String(primeira.navio || "").replace(/^\s*(MV|MT)\s+/i, "");
  const linhas = [
    navio ? `🚢 MV ${escapeHTML(navio)}` : "",
    primeira.os ? `OS ${escapeHTML(primeira.os)}` : "",
    primeira.servico ? escapeHTML(primeira.servico) : "",
  ].filter(Boolean).join("<br>");
  const extras = novas.length > 1
    ? `<br>…e mais ${novas.length - 1} demanda(s) pendente(s).` : "";
  await mostrarAvisoOperador(
    `👷🏻‍♂️ Você tem demanda nova direcionada para você!<br>${linhas}${extras}`,
    {
      acao: {
        rotulo: "📋 Abrir Suas Demandas",
        executar: () => { window.location.href = prefixoTelas() + "demandas.html"; },
      },
    });
  if (document.getElementById("avisoOperador")) {
    novas.forEach((d) => vistas.add(String(d.id)));
    sessionStorage.setItem("portal_demandas_vistas", JSON.stringify([...vistas]));
  }
}

/* Telas logadas: aviso de ETA + notificação de mensagens
   entram sozinhos (menu e módulos). Estoque público e
   callback do OAuth ficam de fora. */
function iniciarAvisosLogado() {
  const pagina = window.location.pathname;
  if (/estoque-publico/.test(pagina)) return;
  if (!temSessaoDoContexto()) return;
  // Na tela de login (sem sessao) nao mostra aviso: o menu chama
  // mostrarAvisosEta/mostrarNotificacaoMensagens apos entrar.
  const naLogin = pagina.endsWith("/") || pagina.endsWith("/index.html");
  if (naLogin && !temSessaoColaborador()) return;
  if (!ehPaginaMaster()) {
    mostrarAvisosEta();
    mostrarAvisoDemandas();
  }
  mostrarNotificacaoMensagens();
}
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", iniciarAvisosLogado);
} else {
  iniciarAvisosLogado();
}
