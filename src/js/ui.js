import { CONFIG } from "./config.js";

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
export function mostrarAvisoOperador(mensagem, opcoes = {}) {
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
  const sessao = (() => { try { return JSON.parse(localStorage.getItem("portal_colaborador")); } catch { return null; } })();
  const ehColaborador = sessao && String(sessao.perfil || "").toUpperCase() === "COLABORADOR";
  aviso.innerHTML = `<div class="balao">${mensagem}
      <button type="button" title="Fechar aviso">✖</button>
      ${ehColaborador && !opcoes.semBotao
        ? '<br><button type="button" data-msg-lider style="background:#1677ff;color:#fff;border-radius:8px;padding:6px 10px;margin-top:8px;font-size:13px">✉️ Enviar mensagem ao líder</button>'
        : ""}</div>
    <div class="bonequinho">👷</div>`;
  document.body.appendChild(aviso);
  aviso.querySelector("button").addEventListener("click", () => aviso.remove());
  aviso.querySelector("[data-msg-lider]")?.addEventListener("click", () => {
    aviso.remove();
    abrirModalMensagemLider(opcoes.modulo || document.title || "");
  });
  setTimeout(() => aviso.remove(), 20000);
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
  try { return JSON.parse(localStorage.getItem("portal_colaborador")); } catch { return null; }
}
async function apiMensagens(caminho, opcoes = {}) {
  const sessao = sessaoAtual();
  const res = await fetch(`${CONFIG.API_BASE}${caminho}`, {
    ...opcoes,
    headers: { "Content-Type": "application/json",
      Authorization: `Bearer ${sessao?.token || ""}`, ...(opcoes.headers || {}) },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.mensagem || json.erro || `Erro ${res.status}`);
  return json;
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
    try {
      await apiMensagens("/mensagens", { method: "POST",
        body: JSON.stringify({ assunto, corpo, modulo }) });
      modal.remove();
      mostrarAvisoOperador("✅ Mensagem enviada ao líder! Ele vai avaliar seu pedido. 👷", { semBotao: true });
    } catch (err) {
      erro.textContent = "❌ " + err.message;
      erro.className = "mensagem erro";
    }
  });
  modal.querySelector("#msgLiderAssunto").focus();
}

/* Notificacao do lider: operario de mao levantada com balao. */
export async function mostrarNotificacaoMensagens(destino = "admin.html") {
  const sessao = sessaoAtual();
  if (!sessao || String(sessao.perfil || "").toUpperCase() !== "LIDER") return;
  let dados;
  try { dados = await apiMensagens("/mensagens/nao-lidas"); } catch { return; }
  if (!dados.total) return;
  document.getElementById("avisoMensagensLider")?.remove();
  const aviso = document.createElement("button");
  aviso.id = "avisoMensagensLider";
  aviso.type = "button";
  aviso.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:9999;display:flex;align-items:flex-end;gap:8px;background:transparent;border:none;cursor:pointer;font-family:Arial,sans-serif";
  const nome = dados.ultimoRemetente || "colaborador";
  aviso.innerHTML = `<span style="background:#fff;color:#222;border:2px solid #f5a623;border-radius:14px;padding:10px 12px;max-width:240px;box-shadow:0 4px 16px rgba(0,0,0,.25);font-size:14px;text-align:left">
      ✋ Mensagem de ${escapeHTML(nome)}${dados.total > 1 ? ` e mais ${dados.total - 1}` : ""}<br>
      <small>Toque para ver o pedido</small></span>
    <span style="font-size:52px;line-height:1">👷</span>`;
  aviso.addEventListener("click", () => { window.location.href = destino; });
  document.body.appendChild(aviso);
}
