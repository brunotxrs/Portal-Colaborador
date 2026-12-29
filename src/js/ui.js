import { apiFetch, atualizarSessao, obterSessao, obterSessaoTst, temSessaoMaster, temSessaoColaborador, temSessaoTst, ehPaginaMaster, ehPaginaTst } from "./auth.js";
import { listaDemandas, normalizarDemanda, ordenarDemandas } from "./demandas-comum.js";
import { formatarDataSomenteDia, dataSomenteDiaISO, formatarDataHoraLocal, formatarDataLocal } from "./formatos.js";
export { formatarDataSomenteDia, dataSomenteDiaISO, formatarDataHoraLocal, formatarDataLocal };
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
/* Fila de alertas + tour (ver bloco TOUR + FILA DE ALERTAS abaixo) */
let filaAlertas = [];
let alertaAtual = null;
let timerAlerta = null;
let etaEnfileirado = false;
let tourEstado = "desconhecido"; // desconhecido | pendente | liberado
let tourVerificando = false;
let tourAberto = false;
function loginVisivel() {
  return ["telaLogin", "telaLoginMaster", "telaLoginTst"].some((id) => {
    const el = document.getElementById(id);
    return el && !el.classList.contains("hidden");
  });
}
function temSessaoDoContexto() {
  if (ehPaginaMaster()) return temSessaoMaster();
  if (ehPaginaTst()) return temSessaoTst();
  return temSessaoColaborador();
}
function podeMostrarAvisoAutenticado(geracao) {
  return geracao === geracaoAvisos && temSessaoDoContexto() && !loginVisivel();
}
export function limparAvisosAutenticados() {
  geracaoAvisos += 1;
  limparFilaAlertas();
  document.getElementById("modalTour")?.remove();
  tourAberto = false;
  tourEstado = "desconhecido";
  etaEnfileirado = false;
  ["avisoOperador", "avisoOperadorCarregando", "avisoEta",
   "avisoMensagensLider", "modalMensagemLider",
   "avisoMovimentoTst"].forEach((id) => {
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


/* ============================================
   ACORDEAO DO APP TODO (regra)
   Abrir um card expansivel fecha o anterior DO MESMO NIVEL
   (irmaos diretos no mesmo pai). Filho nao fecha o pai:
   no ADM agrupado, abrir um sub-card fecha so os sub-cards
   irmaos e o grupo pai continua aberto; abrir um grupo
   fecha os outros cards de primeiro nivel (sessao,
   notificacoes e demais grupos), sem apagar o estado dos
   filhos. Vale para <details> (Daily, Demandas, Documentos,
   Master, menus de performance) e para .admin-card /
   .card-expansivel (header .admin-card-header /
   .card-expansivel-header). ui.js e importado por todas as
   telas (direto ou via modulo da tela), entao a regra liga
   sozinha em todo o app.
   ============================================ */
document.addEventListener("toggle", (event) => {
  const detalhes = event.target;
  if (!(detalhes instanceof HTMLDetailsElement)) return;
  if (!detalhes.open) {
    // Fechou o pai: filhos voltam fechados (so abrem por acao do user).
    detalhes.querySelectorAll("details[open]")
      .forEach((filho) => { filho.open = false; });
    return;
  }
  detalhes.parentElement
    ?.querySelectorAll(":scope > details[open]")
    .forEach((irmao) => { if (irmao !== detalhes) irmao.open = false; });
}, true);

document.addEventListener("click", (event) => {
  const header = event.target.closest?.(
    ".admin-card-header, .card-expansivel-header");
  if (!header) return;
  const card = header.closest(".admin-card, .card-expansivel");
  if (!card) return;
  const abrir = !card.classList.contains("open");
  const fecharFilhos = (pai) => pai
    .querySelectorAll(".admin-card.open, .card-expansivel.open")
    .forEach((filho) => {
      filho.classList.remove("open");
      filho.querySelector(":scope > .admin-card-header, :scope > .card-expansivel-header")
        ?.setAttribute("aria-expanded", "false");
    });
  if (!abrir) fecharFilhos(card); // fechou o pai: filhos voltam fechados
  if (abrir) {
    card.parentElement
      ?.querySelectorAll(":scope > .admin-card.open, :scope > .card-expansivel.open")
      .forEach((irmao) => {
        if (irmao === card) return;
        fecharFilhos(irmao);
        irmao.classList.remove("open");
        irmao.querySelector(":scope > .admin-card-header, :scope > .card-expansivel-header")
          ?.setAttribute("aria-expanded", "false");
      });
  }
  card.classList.toggle("open", abrir);
  header.setAttribute("aria-expanded", String(abrir));
});

/* ============================================
   TOUR DE PRIMEIRO ACESSO + MODO DE USO + FILA DE ALERTAS
   Contratos API: GET /tour {concluido, concluidoEm},
   POST /tour/concluir, POST /tour/refazer.
   Alertas (ETA, demandas, operador, mensagens) so aparecem
   depois do tour concluido/fechado, UM POR VEZ em fila:
   mostra 15s, some 30s e reexibe em loop ate fechar no ❌
   bem visivel. Mensagens de resposta (.mensagem, 5s no
   centro da tela) NAO sao alertas e nao entram na fila.
   Nenhum alerta na tela de login; sair limpa fila/timers.
   Se GET /tour falhar (API antiga/offline), nao trava a
   tela nem os alertas: libera e tenta de novo no proximo
   login. Fechar/concluir o tour sempre libera os alertas,
   mesmo se o POST falhar (o tour volta no proximo login).
   ============================================ */
const ALERTA_VISIVEL_MS = 15000;
const ALERTA_OCULTO_MS = 30000;

function enfileirarAlerta({ id, elemento, aoFechar, aoExibir }) {
  return new Promise((resolve) => {
    if (filaAlertas.some((a) => a.id === id)) { resolve(false); return; }
    const entry = {
      id, elemento, aoFechar, aoExibir,
      resolveExibicao: resolve, exibido: false, geracao: geracaoAvisos,
    };
    elemento.querySelectorAll("[data-fechar-alerta]").forEach((btn) => {
      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        fecharAlerta(entry, true);
      });
    });
    filaAlertas.push(entry);
    processarFilaAlertas();
  });
}

export function fecharAlertaPorId(id) {
  const entry = filaAlertas.find((a) => a.id === id);
  if (entry) fecharAlerta(entry, false);
}

function fecharAlerta(entry, peloX) {
  if (!filaAlertas.includes(entry)) return;
  clearTimeout(timerAlerta);
  timerAlerta = null;
  entry.elemento.remove();
  filaAlertas = filaAlertas.filter((a) => a !== entry);
  if (alertaAtual === entry) alertaAtual = null;
  if (!entry.exibido) entry.resolveExibicao(false);
  try { entry.aoFechar?.(peloX); } catch { /* fechar nunca quebra a tela */ }
  processarFilaAlertas();
}

function processarFilaAlertas() {
  if (alertaAtual || tourEstado !== "liberado" || tourAberto) return;
  const entry = filaAlertas[0];
  if (!entry) return;
  if (entry.geracao !== geracaoAvisos) {
    filaAlertas.shift();
    entry.resolveExibicao(false);
    processarFilaAlertas();
    return;
  }
  if (!podeMostrarAvisoAutenticado(entry.geracao)) return; // login/sem sessao
  alertaAtual = entry;
  exibirAlerta(entry);
}

function exibirAlerta(entry) {
  if (alertaAtual !== entry || tourEstado !== "liberado" || tourAberto) return;
  if (!podeMostrarAvisoAutenticado(entry.geracao)) {
    limparFilaAlertas(); // saiu ou voltou ao login: nada de alerta
    return;
  }
  document.body.appendChild(entry.elemento);
  if (!entry.exibido) {
    entry.exibido = true;
    try { entry.aoExibir?.(); } catch { /* idem */ }
    entry.resolveExibicao(true);
  }
  clearTimeout(timerAlerta);
  timerAlerta = setTimeout(() => {
    entry.elemento.remove(); // some 30s e reexibe, ate o ❌
    timerAlerta = setTimeout(() => exibirAlerta(entry), ALERTA_OCULTO_MS);
  }, ALERTA_VISIVEL_MS);
}

function pausarAlertas() {
  clearTimeout(timerAlerta);
  timerAlerta = null;
  alertaAtual?.elemento.remove();
}

function retomarAlertas() {
  if (alertaAtual) exibirAlerta(alertaAtual);
  else processarFilaAlertas();
}

function limparFilaAlertas() {
  clearTimeout(timerAlerta);
  timerAlerta = null;
  filaAlertas.forEach((entry) => {
    entry.elemento.remove();
    if (!entry.exibido) entry.resolveExibicao(false);
  });
  filaAlertas = [];
  alertaAtual = null;
}

function prefixoDoc() {
  return window.location.pathname.includes("/src/html/")
    ? "../assets/doc/" : "./src/assets/doc/";
}

/* Badge/botao "Modo de uso": manual em PDF conforme o perfil. */
export function abrirModoDeUso() {
  const perfil = String((ehPaginaTst() ? obterSessaoTst() : obterSessao())?.perfil || "").toUpperCase();
  const arquivo = perfil === "TST" ? "manual-tst.pdf"
    : perfil === "LIDER" ? "manual-lider.pdf" : "manual-operador.pdf";
  window.open(prefixoDoc() + arquivo, "_blank", "noopener");
}

const PASSOS_TOUR = [
  { titulo: "🏠 Home — Programações da base",
    texto: "Ao entrar, você cai na Home: os navios e OS programados da sua base, com status, ETA/ETB/ETC e quem foi direcionado para cada atendimento." },
  { titulo: "🧩 Ações — os módulos",
    texto: "No menu, em Ações ficam os módulos do Portal: Controle de EPI, Prestação de Contas (RPC), Controle de Ponto, Daily Update (líder), Suas Demandas, Documentos e Mensagens. No EPI, a devolução fica registrada no histórico, mas não volta para o estoque (é EPI usado)." },
  { titulo: "👷 Suas Demandas",
    texto: "Aqui chegam os atendimentos direcionados para você, com navio, OS e atividade. Confirme, conclua após o ETC ou recuse informando o motivo — o líder acompanha tudo." },
  { titulo: "✉️ Mensagens",
    texto: "Colaborador fala com o líder da própria base pelo card Mensagens (ou pelo operador animado). O líder fala com o desenvolvedor na Administração, em Falar com desenvolvedor. Cada um só vê as mensagens do seu destino." },
  { titulo: "🗂️ Documentos e scanner",
    texto: "Em Documentos você escaneia e organiza os arquivos do atendimento pelo celular: enquadre a folha, ajuste recorte, modo, contraste e brilho e salve o PDF direto no Portal." },
  { titulo: "⚙️ Configurações e Modo de uso",
    texto: "Em Configuração, no menu, você ativa as notificações e abre o 📖 Modo de uso, o manual em PDF do seu perfil, sempre que precisar rever como algo funciona." },
  { titulo: "🎨 Tema claro ou noturno",
    texto: "Ainda em Configuração, escolha o tema Claro, Noturno ou Sistema (segue o aparelho). A identidade azul do Portal fica nos dois modos. Bom trabalho! 🚢" },
];

const PASSOS_TOUR_TST = [
  { titulo: "🦺 Área TST — suas bases",
    texto: "Ao entrar, você vê os cards de todas as bases. Toque numa base para consultar o EPI dela. Você não escolhe Base/Unidade no login, e base nova aparece aqui automaticamente." },
  { titulo: "⚠️ Estoque crítico no card",
    texto: "O card da base avisa quando há EPI em estoque crítico (2 ou menos) ou zerado, para você priorizar a base que precisa de reposição." },
  { titulo: "📋 Estoque somente leitura",
    texto: "Dentro da base, o estoque mostra código, EPI, CA, retirados, devoluções e estoque atual. É somente leitura: o TST não retira, devolve nem altera EPI - quem lança é a equipe da base. Devolução é EPI usado e não volta para o estoque." },
  { titulo: "🔎 Retiradas e devoluções",
    texto: "Abaixo do estoque ficam as retiradas e devoluções: quem, dia, EPI e quantidade. Filtre por período, colaborador e tipo para conferir o movimento da base." },
  { titulo: "🖨️ Imprimir / PDF",
    texto: "O botão Imprimir gera a folha A4 em retrato, clara mesmo no modo noturno, com o estoque e as movimentações do filtro escolhido - pronta para salvar em PDF." },
  { titulo: "🦺 Aviso de movimento de EPI",
    texto: "Quando houver retirada ou devolução nova de EPI, o operador avisa na tela inicial, agrupado por base e tipo. Toque num grupo para abrir a base já filtrada no dia do movimento, com as linhas destacadas; fechar no ❌ marca o aviso como visto." },
  { titulo: "⚙️ Configurações, notificações e mensagem",
    texto: "Na engrenagem do perfil você envia mensagem ao líder da base ou ao desenvolvedor e abre as Configurações: tema (Claro, Noturno ou Sistema), notificações push de movimento de EPI neste aparelho, 📖 Modo de uso (manual do TST em PDF), refazer tour e sair. Bom trabalho! 🚢" },
];

function passosTour() {
  const perfil = String((ehPaginaTst() ? obterSessaoTst() : obterSessao())?.perfil || "").toUpperCase();
  return perfil === "TST" || ehPaginaTst() ? PASSOS_TOUR_TST : PASSOS_TOUR;
}

export async function iniciarTourSeNecessario() {
  if (ehPaginaMaster()) {
    tourEstado = "liberado"; // Master nao faz tour; alertas liberados
    retomarAlertas();
    return;
  }
  if (!temSessaoDoContexto() || tourVerificando || tourAberto
      || tourEstado === "liberado") return;
  tourVerificando = true;
  const geracao = geracaoAvisos;
  try {
    const dados = await apiFetch("/tour", { semSpinner: true });
    if (geracao !== geracaoAvisos || !temSessaoDoContexto() || loginVisivel()) return;
    if (dados?.concluido) {
      tourEstado = "liberado";
      retomarAlertas();
    } else {
      tourEstado = "pendente";
      abrirTour();
    }
  } catch {
    if (geracao === geracaoAvisos) {
      tourEstado = "liberado";
      retomarAlertas();
    }
  } finally {
    tourVerificando = false;
  }
}

export async function refazerTour(aoErro) {
  try {
    await apiFetch("/tour/refazer", { method: "POST", body: "{}", semRetry: true });
  } catch (err) {
    aoErro?.(err);
    return false;
  }
  tourEstado = "pendente";
  abrirTour();
  return true;
}

function abrirTour() {
  if (document.getElementById("modalTour")) return;
  const PASSOS = passosTour();
  tourAberto = true;
  pausarAlertas(); // alerta so depois do tour concluido/fechado
  let passo = 0;
  const modal = document.createElement("div");
  modal.id = "modalTour";
  modal.className = "modal-overlay modal-tour";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "Tour de primeiro acesso");
  modal.innerHTML = `<div class="modal-box" style="position:relative">
    <button type="button" class="alerta-fechar" data-tour-fechar
      aria-label="Fechar o tour" title="Fechar o tour">❌</button>
    <div class="tour-progresso"></div>
    <h3 class="tour-titulo"></h3>
    <p class="tour-texto"></p>
    <div class="tour-pontos" aria-hidden="true"></div>
    <div class="modal-acoes">
      <button class="btn btn-secundario" type="button" data-tour-voltar>⬅ Voltar</button>
      <button class="btn" type="button" data-tour-proximo>Próximo ➡</button>
    </div></div>`;
  document.body.appendChild(modal);
  const btnVoltar = modal.querySelector("[data-tour-voltar]");
  const btnProximo = modal.querySelector("[data-tour-proximo]");
  const renderizar = () => {
    modal.querySelector(".tour-progresso").textContent =
      `👋 Tour do Portal · Passo ${passo + 1} de ${PASSOS.length}`;
    modal.querySelector(".tour-titulo").textContent = PASSOS[passo].titulo;
    modal.querySelector(".tour-texto").textContent = PASSOS[passo].texto;
    modal.querySelector(".tour-pontos").innerHTML = PASSOS
      .map((_, i) => `<span class="tour-ponto${i === passo ? " ativo" : ""}"></span>`)
      .join("");
    btnVoltar.disabled = passo === 0;
    btnVoltar.style.visibility = passo === 0 ? "hidden" : "visible";
    btnProximo.textContent = passo === PASSOS.length - 1
      ? "Concluir ✓" : "Próximo ➡";
  };
  const concluir = () => {
    modal.remove();
    tourAberto = false;
    tourEstado = "liberado";
    retomarAlertas();
    // Fechar no ❌ tambem conclui; se o POST falhar, o tour
    // volta no proximo login, sem travar alertas nem a tela.
    apiFetch("/tour/concluir", { method: "POST", body: "{}", semRetry: true, semSpinner: true })
      .catch(() => {});
  };
  btnVoltar.addEventListener("click", () => { if (passo > 0) { passo -= 1; renderizar(); } });
  btnProximo.addEventListener("click", () => {
    if (passo < PASSOS.length - 1) { passo += 1; renderizar(); }
    else concluir();
  });
  modal.querySelector("[data-tour-fechar]").addEventListener("click", concluir);
  renderizar();
  btnProximo.focus();
}

export async function mostrarAvisoOperador(mensagem, opcoes = {}) {
  if (ehPaginaMaster() || !temSessaoColaborador()) return false;
  const id = opcoes.id || ("operador:" + mensagem);
  if (filaAlertas.some((a) => a.id === id)) return false;
  const geracao = geracaoAvisos;
  const marcador = document.createElement("span");
  marcador.id = "avisoOperadorCarregando"; marcador.hidden = true;
  document.body.appendChild(marcador);
  let sessaoAtual = obterSessao();
  if (sessaoAtual && !sessaoAtual.sexo) sessaoAtual = await atualizarSessao();
  marcador.remove();
  if (!podeMostrarAvisoAutenticado(geracao)) return false;
  const aviso = document.createElement("div");
  aviso.id = "avisoOperador";
  const sessao = sessaoAtual || obterSessao();
  const ehColaborador = sessao && String(sessao.perfil || "").toUpperCase() === "COLABORADOR";
  aviso.innerHTML = `<div class="balao">
      <button type="button" class="alerta-fechar" data-fechar-alerta
        aria-label="Fechar aviso" title="Fechar aviso">❌</button>
      ${mensagem}
      ${opcoes.acao
        ? `<br><button type="button" class="btn-aviso-operador" data-acao-aviso>${escapeHTML(opcoes.acao.rotulo)}</button>`
        : ehColaborador && !opcoes.semBotao
        ? '<br><button type="button" class="btn-aviso-operador" data-msg-lider>✉️ Enviar mensagem ao líder</button>'
        : ""}</div>
    <div class="bonequinho"><img src="${prefixoAssets()}operador${String(sessao?.sexo || "").toUpperCase() === "FEMININO" ? "a" : ""}-mao-levantada.webp" alt="Operador(a) avisando" width="84" height="84" style="object-fit:contain;display:block;background:transparent"></div>`;
  aviso.querySelector("[data-acao-aviso]")?.addEventListener("click", () => {
    fecharAlertaPorId(id); opcoes.acao?.executar?.();
  });
  aviso.querySelector("[data-msg-lider]")?.addEventListener("click", () => {
    fecharAlertaPorId(id);
    abrirModalMensagemLider(opcoes.modulo || document.title || "");
  });
  // Resolve true quando o alerta aparece de fato (pode esperar
  // o tour e os alertas anteriores da fila).
  return enfileirarAlerta({ id, elemento: aviso, aoExibir: opcoes.aoExibir });
}

/* Fila de alertas p/ outras areas autenticadas (TST): mesmo
   loop 15s visivel / 30s oculto ate o ❌, um por vez, depois
   do tour e nunca na tela de login. Quem monta o elemento e
   a tela (ex.: aviso de movimento de EPI em tst.js); fechar
   no ❌ chama aoFechar(true), fechar por codigo (clique que
   abre a base) chama aoFechar(false) via fecharAlertaPorId. */
export function enfileirarAvisoAutenticado({ id, elemento, aoFechar, aoExibir }) {
  if (!temSessaoDoContexto() || loginVisivel()) return Promise.resolve(false);
  return enfileirarAlerta({ id, elemento, aoFechar, aoExibir });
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
        body: JSON.stringify({ assunto, corpo, modulo, destino: "LIDER" }) }), "Enviando mensagem...");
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
  const dia = formatarDataSomenteDia(texto);
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(dia)) return dia.slice(0, 5);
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
  if (etaEnfileirado) return;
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
    <button type="button" class="alerta-fechar" data-fechar-alerta aria-label="Fechar aviso de ETA" title="Fechar aviso de ETA">❌</button>
    <div class="aviso-eta-titulo">⚓ ETA próximo</div>
    ${linhas}
    ${ehLider ? '<div class="aviso-eta-ajuda">Toque para abrir o Daily Update</div>' : ""}`;
  // O ❌ (data-fechar-alerta) fecha pela fila e grava o
  // "fechado nesta sessao" no aoFechar abaixo.
  if (ehLider) {
    caixa.classList.add("aviso-eta-clicavel");
    caixa.setAttribute("role", "button");
    caixa.setAttribute("tabindex", "0");
    caixa.title = "Abrir o Daily Update";
    const abrir = () => {
      fecharAlertaPorId("eta");
      window.location.href = prefixoTelas() + "daily-update.html";
    };
    caixa.addEventListener("click", abrir);
    caixa.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); abrir(); }
    });
  }
  etaEnfileirado = true;
  enfileirarAlerta({
    id: "eta",
    elemento: caixa,
    aoFechar: (peloX) => {
      if (peloX) sessionStorage.setItem("portal_eta_fechado", "1");
    },
  });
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
  fecharAlertaPorId("mensagens");
  if (!total || !podeMostrarAvisoAutenticado(geracao)) return;

  const destinoBase = destino
    || prefixoTelas() + (ehMaster ? "master.html" : "admin.html");
  const destinoFinal = primeiraNaoLida?.id
    ? `${destinoBase}?mensagem=${encodeURIComponent(primeiraNaoLida.id)}`
    : destinoBase;
  const nome = primeiraNaoLida?.remetente_nome || (ehMaster ? "líder" : "colaborador");

  const aviso = document.createElement("div");
  aviso.id = "avisoMensagensLider";
  aviso.className = "aviso-mensagens";
  aviso.innerHTML = `
    <div class="aviso-mensagens-balao">
      <button type="button" class="alerta-fechar" data-fechar-alerta
        aria-label="Fechar aviso de mensagens" title="Fechar aviso">❌</button>
      <button type="button" class="aviso-mensagens-texto" aria-expanded="false">
        ✋ Mensagem de ${escapeHTML(nome)}${total > 1 ? ` e mais ${total - 1}` : ""}
        <span class="aviso-mensagens-contador" aria-label="${total} não lida(s)">${total}</span>
        <br><small>Toque para ver a mensagem</small>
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
  btnIr.addEventListener("click", () => {
    fecharAlertaPorId("mensagens");
    window.location.href = destinoFinal;
  });
  enfileirarAlerta({ id: "mensagens", elemento: aviso });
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

export async function mostrarAvisoDemandas() {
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
  // Um alerta por vez: a fila segura este ate o tour acabar
  // e os alertas anteriores serem fechados no ❌.
  // Aviso destaca a demanda de ETA/ATA mais proxima (mesma ordem de Suas Demandas).
  const primeira = ordenarDemandas(novas)[0];
  const navio = String(primeira.navio || "").replace(/^\s*(MV|MT)\s+/i, "");
  const linhas = [
    navio ? `🚢 MV ${escapeHTML(navio)}` : "",
    primeira.os ? `OS ${escapeHTML(primeira.os)}` : "",
    primeira.servico ? escapeHTML(primeira.servico) : "",
  ].filter(Boolean).join("<br>");
  const extras = novas.length > 1
    ? `<br>…e mais ${novas.length - 1} demanda(s) pendente(s).` : "";
  mostrarAvisoOperador(
    `👷🏻‍♂️ Você tem demanda nova direcionada para você!<br>${linhas}${extras}`,
    {
      id: "demandas:" + novas.map((d) => d.id).join(","),
      acao: {
        rotulo: "📋 Abrir Suas Demandas",
        executar: () => { window.location.href = prefixoTelas() + "demandas.html"; },
      },
      aoExibir: () => {
        novas.forEach((d) => vistas.add(String(d.id)));
        sessionStorage.setItem("portal_demandas_vistas", JSON.stringify([...vistas]));
      },
    });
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
  iniciarTourSeNecessario();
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
