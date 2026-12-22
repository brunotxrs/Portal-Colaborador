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

export function mostrarMensagem(elId, texto, tipo = "erro") {
  const el = document.getElementById(elId);
  if (!el) return;
  el.textContent = texto;
  el.className = "mensagem " + tipo;
}

export function limparMensagem(elId) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.textContent = "";
  el.className = "mensagem";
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
export function mostrarAvisoOperador(mensagem) {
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
  aviso.innerHTML = `<div class="balao">${mensagem}
      <button type="button" title="Fechar aviso">✖</button></div>
    <div class="bonequinho">👷</div>`;
  document.body.appendChild(aviso);
  aviso.querySelector("button").addEventListener("click", () => aviso.remove());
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
             target="_blank" rel="noopener noreferrer">${ICONE_LINKEDIN}<span>LinkedIn Developer</span></a>
          <a class="pf-social pf-linkedin" href="https://www.linkedin.com/in/brunotxrs/"
             target="_blank" rel="noopener noreferrer">${ICONE_LINKEDIN}<span>LinkedIn Marine Survey</span></a>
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
