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
