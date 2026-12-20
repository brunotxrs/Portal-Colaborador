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
      ? `${colab.nome} <span class="badge-perfil badge-${classePerfil || "generico"}">${rotulo}</span>`
      : colab.nome;
  }

  if (codigoEl) {
    codigoEl.textContent = "Matrícula: " + colab.codigo;
  }

  if (colab.foto) {
    fotoEl.src = colab.foto;
    fotoEl.classList.remove("hidden");
    inicialEl.classList.add("hidden");
    fotoEl.onerror = () => {
      fotoEl.classList.add("hidden");
      inicialEl.classList.remove("hidden");
      inicialEl.textContent = colab.nome.charAt(0).toUpperCase();
    };
  } else {
    fotoEl.classList.add("hidden");
    inicialEl.classList.remove("hidden");
    inicialEl.textContent = colab.nome.charAt(0).toUpperCase();
  }
}