/* Tema claro / escuro / conforme o sistema do aparelho.
   Preferencia salva neste aparelho; padrao = sistema.
   Relatorios de impressao ficam sempre claros. */
const CHAVE_TEMA = "portalTema";
const consultaSistema = window.matchMedia("(prefers-color-scheme: dark)");
const paginaImpressao = /ponto-espelho|ponto-freelance|rpc-relatorio/.test(location.pathname);

export function preferenciaTema() {
  const salva = localStorage.getItem(CHAVE_TEMA);
  return ["claro", "escuro", "sistema"].includes(salva) ? salva : "sistema";
}
function temaEfetivo() {
  if (paginaImpressao) return "claro";
  const pref = preferenciaTema();
  return pref === "sistema" ? (consultaSistema.matches ? "escuro" : "claro") : pref;
}
export function aplicarTema() {
  const efetivo = temaEfetivo();
  document.documentElement.dataset.tema = efetivo;
  document.documentElement.style.colorScheme = efetivo === "escuro" ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", efetivo === "escuro" ? "#0d1526" : "#1a2b4c");
  document.querySelectorAll("[data-tema-opcao]").forEach((btn) => {
    const ativo = btn.dataset.temaOpcao === preferenciaTema();
    btn.classList.toggle("ativo", ativo);
    btn.setAttribute("aria-pressed", String(ativo));
  });
}
export function definirTema(pref) {
  if (["claro", "escuro", "sistema"].includes(pref)) {
    localStorage.setItem(CHAVE_TEMA, pref);
  }
  aplicarTema();
}
export function ligarSeletorTema() {
  document.querySelectorAll("[data-tema-opcao]").forEach((btn) => {
    btn.addEventListener("click", () => definirTema(btn.dataset.temaOpcao));
  });
  aplicarTema();
}
consultaSistema.addEventListener?.("change", aplicarTema);
/* Impressao: folha clara vem so do @media print; nenhum handler
   troca o tema da tela. Ao fechar/cancelar, reaplica o tema salvo
   pra tela atras da previa continuar como estava (noturno). */
window.addEventListener?.("afterprint", aplicarTema);
aplicarTema();
