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

  nomeEl.textContent = colab.nome;
  codigoEl.textContent = "Matrícula: " + colab.codigo;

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