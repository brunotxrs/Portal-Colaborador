import { exigirLogin, apiFetch } from "./auth.js";
import { mostrarMensagem, limparMensagem, renderizarPerfil, escapeHTML, mostrarAvisoOperador, formatarDataSomenteDia } from "./ui.js";
import { periodoPontoPorInicio, periodoPontoDaData, dataNoPeriodoPonto } from "./formatos.js";

/* Chamada central (auth.js): 401 -> login, spinner, retry de rede. */
async function chamarApi(caminho, opcoes = {}) {
  return apiFetch(caminho, opcoes);
}

function isoParaBRPonto(iso) {
  return /^\d{4}-\d{2}-\d{2}/.test(String(iso || ""))
    ? formatarDataSomenteDia(iso) : "";
}

function fmtMinutosPonto(min) {
  const m = Math.max(0, Math.round(Number(min) || 0));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

function mapearJornada(j) {
  if (!j) return null;
  return {
    tipo: j.tipo === "OUTRO" ? "OUTRO" : "5X2",
    descricao: j.descricao || "",
    escala: j.escala || "5x2",
    segSexEntrada: j.segSexEntrada || "08:00",
    segSexSaida: j.segSexSaida || "18:00",
    intervaloPadraoMin: j.intervaloPadraoMin ?? 120,
    baseDiariaMin: j.baseDiariaMin ?? 480,
    limiteExtraDiaUtilMin: j.limiteExtraDiaUtilMin ?? 120,
    limiteFdsFeriadoMin: j.limiteFdsFeriadoMin ?? 600,
    maxDiasConsecutivos: j.maxDiasConsecutivos ?? 5,
    diasFolgaConsecutivos: j.diasFolgaConsecutivos ?? 2,
  };
}

function mapearLancamento(l) {
  const dias = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  const dataISO = l.data_iso || String(l.data || "").slice(0, 10);
  const destinos = String(l.remanejar_para_texto || "")
    .split(",").map(s => isoParaBRPonto(s.trim())).filter(Boolean);
  return {
    id: l.id,
    data: isoParaBRPonto(dataISO),
    dataSaida: isoParaBRPonto(l.data_saida_iso || dataISO),
    diaSemana: dias[new Date(`${dataISO}T12:00:00`).getDay()] || "",
    tipoDia: l.tipo_dia || "Normal",
    entrada1: l.entrada1 ? String(l.entrada1).slice(0, 5) : "",
    saida1: l.saida1 ? String(l.saida1).slice(0, 5) : "",
    entrada2: l.entrada2 ? String(l.entrada2).slice(0, 5) : "",
    saida2: l.saida2 ? String(l.saida2).slice(0, 5) : "",
    naoIntervalo: l.nao_intervalo ? "Sim" : "Não",
    servicoNavio: l.servico_navio || "",
    p1: fmtMinutosPonto(l.p1_min),
    p2: fmtMinutosPonto(l.p2_min),
    intervalo: fmtMinutosPonto(l.int_min),
    hDiaria: fmtMinutosPonto(l.h_diaria_min),
    extras: fmtMinutosPonto(l.extras_min),
    acaoExtra: l.acao_extra || "Nenhuma",
    todasExtrasFreelance: Boolean(l.todas_extras_freelance),
    entradaOriginal: l.entrada_original ? String(l.entrada_original).slice(0, 5) : "",
    saidaOriginal: l.saida_original ? String(l.saida_original).slice(0, 5) : "",
    remanejarPara: destinos.join(", "),
    observacao: l.observacao || "",
    localFreelance: l.local_freelance || "",
    origemId: l.origem_id || null,
    dataISO,
    dataSaidaISO: l.data_saida_iso || dataISO,
    /* Historico cru do lancamento original (API): entrada/saida
       hora+dia e jornada/HE/total sem distribuicao P1/P2. */
    historicoCru: l.historico_cru || null,
  };
}

function mapearFeriado(f) {
  const dataISO = String(f.data || "").slice(0, 10);
  return {
    id: f.id ?? null,
    data: isoParaBRPonto(dataISO),
    dataISO,
    nome: f.nome || f.descricao || "",
    descricao: f.nome || f.descricao || "",
    // Feriado manual (do lider) pode editar/excluir; nacional nao.
    manual: f.manual !== false && f.origem !== "nacional" && f.id != null,
  };
}

let colaboradorAtual = null;
let jornadaAtual = null;
let feriados = [];
let lancamentos = [];
/* Dia raiz em atualização: os dias gerados por ele podem ser
   mantidos como destino do remanejamento ao salvar de novo. */
let lancamentoRaizEditando = null; // { id, dataISO }

window.addEventListener("DOMContentLoaded", async () => {
  colaboradorAtual = exigirLogin("../../index.html");
  if (!colaboradorAtual) return;

  renderizarPerfil(colaboradorAtual);
  if (colaboradorAtual.perfil !== "LIDER") {
    setTimeout(() => mostrarAvisoOperador(
      "Você pode excluir seus próprios lançamentos na lixeira 🗑️. Precisa excluir outro dado? Fale com seu líder. 👷", { modulo: "Ponto" }), 800);
  }

  /* Padrao: periodo 26->25 que contem hoje (28/12/2026 abre em
     26/12/2026 e fecha 25/01/2027), nao o mes calendario. */
  const periodoAtual = periodoPontoDaData(new Date());
  const filtroEl = document.getElementById("filtroPeriodoInicio");
  if (filtroEl && periodoAtual) {
    filtroEl.value = periodoAtual.inicio;
    ultimoPeriodoInicioValido = periodoAtual.inicio;
  }
  atualizarTextoPeriodo();

  bind("btnJornada", "click", abrirModalJornada);
  bind("btnNovoLancamento", "click", abrirModalLancamento);
  bind("btnHistoricoPeriodo", "click", abrirHistorico);
  bind("btnFecharHistorico", "click", () => document.getElementById("modalHistorico").classList.add("hidden"));
  bind("btnBuscarHistorico", "click", buscarHistorico);
  bind("btnPdfHistorico", "click", imprimirHistorico);
  bind("btnFeriados", "click", abrirFeriados);
  bind("btnFecharFeriados", "click", () => document.getElementById("modalFeriados").classList.add("hidden"));
  bind("btnCancelarEdicaoFeriado", "click", cancelarEdicaoFeriado);
  document.getElementById("formFeriado")?.addEventListener("submit", salvarFeriado);
  bind("btnFecharJornada", "click", fecharModalJornada);
  bind("btnCancelarLancamento", "click", fecharModalLancamento);
  bind("btnSalvarLancamento", "click", salvarLancamento);
  bind("btnExcluirLancamento", "click", excluirLancamentoOrigem);
  bind("filtroPeriodoInicio", "change", aoMudarFiltroPeriodo);
  bind("historicoPeriodoInicio", "change", aoMudarHistoricoPeriodo);
  bind("btnVerEspelho", "click", abrirEspelho);
  bind("btnVerFreelance", "click", abrirFreelance);
  bind("lancAcaoExtra", "change", toggleRemanejar);
  bind("lancTodasExtrasFreelance", "change", aoAlternarTodasExtrasFreelance);
  bind("lancData", "change", (evento) => {
    if (lancamentoRaizEditando && evento.target.value !== lancamentoRaizEditando.dataISO) {
      lancamentoRaizEditando = null;
    }
    atualizarAjudaTodasExtras();
    popularRemanejar();
  });
  bind("lancDataSaida", "change", () => { validarDataSaida(); atualizarResumoRemanejamento(); });
  bind("lancEntrada", "input", atualizarResumoRemanejamento);
  bind("lancSaida", "input", atualizarResumoRemanejamento);
  bind("lancNaoIntervalo", "change", atualizarResumoRemanejamento);
  bind("listaDiasRemanejar", "change", (evento) => atualizarResumoSelecaoRemanejamento(evento));
  bind("lancSobraFreela", "change", () => { atualizarResumoSelecaoRemanejamento(); atualizarVisibilidadeLocalFreelance(); });

  await carregarTudo();
});

function bind(id, evento, fn) {
  const el = document.getElementById(id);
  if (el) el.addEventListener(evento, fn);
}

// ============================================
// MODAL DE CONFIRMAÇÃO (substitui window.confirm)
// ============================================
function confirmarModal(titulo, texto, textoOk = "Confirmar") {
  return new Promise((resolve) => {
    const modal = document.getElementById("modalConfirmacao");
    const tituloEl = document.getElementById("modalConfTitulo");
    const textoEl = document.getElementById("modalConfTexto");
    const btnCancelar = document.getElementById("btnModalConfCancelar");
    const btnOk = document.getElementById("btnModalConfOk");

    tituloEl.textContent = titulo;
    textoEl.textContent = texto;
    btnOk.textContent = textoOk;

    const fechar = (resultado) => {
      modal.classList.add("hidden");
      btnCancelar.onclick = null;
      btnOk.onclick = null;
      resolve(resultado);
    };

    btnCancelar.onclick = () => fechar(false);
    btnOk.onclick = () => fechar(true);

    modal.classList.remove("hidden");
  });
}

async function carregarTudo() {
  try {
    const [jRes, pRes, fRes] = await Promise.all([
      chamarApi("/ponto/jornada"),
      chamarApi("/ponto/lancamentos"),
      chamarApi("/ponto/feriados")
    ]);

    jornadaAtual = mapearJornada(jRes.jornada);
    lancamentos = (pRes.lancamentos || []).map(mapearLancamento);
    feriados = (fRes.feriados || []).map(mapearFeriado);

    if (!jornadaAtual) {
      setTimeout(() => {
        mostrarMensagem("mensagem", colaboradorAtual.perfil === "LIDER"
          ? "⚠️ Sua jornada ainda não foi definida. Defina na Administração, no card Jornadas da base."
          : "⚠️ Sua jornada ainda não foi definida pelo líder. Aguarde o líder definir para lançar o ponto.", "erro");
        abrirModalJornada();
      }, 400);
    }

    renderizarLista();
  } catch (err) {
    mostrarMensagem("mensagem", "❌ Erro ao carregar: " + err.message, "erro");
    renderizarLista();
  }
}

function _sanitizarData(valor, comHora = false) {
  if (!valor) return "";
  if (valor instanceof Date && !isNaN(valor.getTime())) {
    const d = String(valor.getDate()).padStart(2, "0");
    const m = String(valor.getMonth() + 1).padStart(2, "0");
    const a = valor.getFullYear();
    if (!comHora) return `${d}/${m}/${a}`;
    const hh = String(valor.getHours()).padStart(2, "0");
    const mm = String(valor.getMinutes()).padStart(2, "0");
    return `${d}/${m}/${a} ${hh}:${mm}`;
  }
  let s = String(valor).trim();
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime()) && /GMT|UTC|^\w{3}\s+\w{3}/.test(s)) {
    const d = String(parsed.getDate()).padStart(2, "0");
    const m = String(parsed.getMonth() + 1).padStart(2, "0");
    const a = parsed.getFullYear();
    if (!comHora) return `${d}/${m}/${a}`;
    const hh = String(parsed.getHours()).padStart(2, "0");
    const mm = String(parsed.getMinutes()).padStart(2, "0");
    return `${d}/${m}/${a} ${hh}:${mm}`;
  }
  if (/^\d{2}\/\d{2}\/\d{4}/.test(s)) {
    return comHora ? s : s.substring(0, 10);
  }
  // ISO data-somente-dia: inverte sem Date (nunca um dia antes).
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return formatarDataSomenteDia(s);
  return s;
}

function renderizarLista() {
  const container = document.getElementById("listaPonto");
  const periodo = obterPeriodoSelecionado();

  if (!container) return;

  if (!periodo) {
    container.innerHTML = `<p class="vazio">Selecione o início do período (dia 26) para filtrar.</p>`;
    return;
  }

  /* Periodo 26->25, nao mes calendario: 26/12 entra no periodo que
     fecha 25/01, e 26/01 ja e do periodo seguinte. Compara o texto
     ISO data-somente-dia (fuso nunca tira um dia). */
  const filtrados = lancamentos
    .filter((l) => dataNoPeriodoPonto(l.dataISO, periodo))
    .sort((a, b) => String(a.dataISO).localeCompare(String(b.dataISO)));

  if (filtrados.length === 0) {
    container.innerHTML = `<p class="vazio">Nenhum lançamento neste período (${isoParaBRPonto(periodo.inicio)} a ${isoParaBRPonto(periodo.fim)}).</p>`;
    return;
  }

  container.innerHTML = "";
  filtrados.forEach(l => {
    const div = document.createElement("div");
    div.className = "ponto-item tipo-" + String(l.tipoDia || "Normal").replace(/[^a-zA-Z0-9-]/g, "");

    const tagAcao = l.acaoExtra && l.acaoExtra !== "Nenhuma"
      ? `<span class="ponto-tag ${escapeHTML(String(l.acaoExtra).toLowerCase().replace(/[^a-z0-9-]/g, ""))}">${escapeHTML(l.acaoExtra)}</span>` : "";

    const horariosHTML = [];
    if (l.entrada1) horariosHTML.push(`<span class="horario-chip">${escapeHTML(l.entrada1)}→${escapeHTML(l.saida1 || "?")}</span>`);
    if (l.entrada2) horariosHTML.push(`<span class="horario-chip">${escapeHTML(l.entrada2)}→${escapeHTML(l.saida2 || "?")}</span>`);

    const servico = String(l.servicoNavio || "").trim();

    let obsLimpa = String(l.observacao || "")
      .replace(/Turno:\s*\d{2}\/\d{2}\/\d{4}[^|]*/gi, "")
      .replace(/\b\w{3}\s+\w{3}\s+\d{2}\s+\d{4}[^|]*GMT[^|]*/gi, "")
      .replace(/\s+/g, " ")
      .trim();

    const obsLinhas = obsLimpa
      ? obsLimpa.split("|").map(t => t.trim()).filter(Boolean)
      : [];

    div.innerHTML = `
      <div class="ponto-data">
        ${escapeHTML(l.data || "—")}
        <div class="dia-semana">${escapeHTML(l.diaSemana || "")}</div>
      </div>

      <div class="ponto-horarios">
        <div class="horarios-linha">
          ${horariosHTML.length ? horariosHTML.join("") : "<em>—</em>"}
        </div>
        ${servico ? `<div class="servico-linha">${escapeHTML(servico)}</div>` : ""}
        ${obsLinhas.length ? `<div class="obs-linha">${escapeHTML(obsLinhas.join(" · "))}</div>` : ""}
      </div>

      <div class="ponto-resumo">
        <div><div class="label">Diária</div><div class="valor">${escapeHTML(l.hDiaria || "0:00")}</div></div>
        <div><div class="label">Extras</div><div class="valor">${escapeHTML(l.extras || "0:00")}</div></div>
        <div><div class="label">Sobra</div><div class="valor">${escapeHTML(calcularSobraExibir(l))}</div></div>
      </div>
      ${tagAcao}
      ${!l.origemId
        ? '<button type="button" class="btn-icone btn-excluir-ponto" title="Excluir lançamento e limpar remanejamentos" aria-label="Excluir lançamento">🗑️</button>' : ""}
    `;
    div.querySelector(".btn-excluir-ponto")?.addEventListener("click", async (event) => {
      event.stopPropagation();
      const origem = lancamentos.find((x) => x.id === (l.origemId || l.id));
      const dataOrigem = origem?.data || l.data;
      const ok = await confirmarModal("Excluir lançamento",
        `Excluir o lançamento de ${dataOrigem}? ` +
        "Todos os dias remanejados e o freelance gerados por ele também serão removidos.",
        "Excluir");
      if (!ok) return;
      try {
        await chamarApi(`/ponto/lancamentos/${l.origemId || l.id}`, { method: "DELETE" });
        mostrarMensagem("mensagem",
          "✅ Lançamento excluído, com os remanejamentos e freelance gerados.", "sucesso");
        await carregarTudo();
      } catch (err) {
        mostrarMensagem("mensagem", "❌ " + err.message, "erro");
      }
    });
    container.appendChild(div);
  });
}

function calcularSobraExibir(l) {
  if (l.acaoExtra === "Remanejar" && l.remanejarPara) {
    const destinos = String(l.remanejarPara)
      .split(",")
      .map(s => _sanitizarData(s.trim(), false))
      .filter(Boolean);
    if (destinos.length) return `→ ${destinos.join(", ")}`;
  }
  return "—";
}

/* Minha Jornada: SOMENTE LEITURA (colaborador e lider). Quem
   define e o lider, na Administracao > Jornadas da base. */
function abrirModalJornada() {
  const conteudo = document.getElementById("jornadaConteudo");
  const subtitulo = document.getElementById("jornadaSubtitulo");
  conteudo.replaceChildren();
  const linha = (rotulo, valor) => {
    const div = document.createElement("div");
    div.className = "jornada-linha";
    const r = document.createElement("span");
    r.className = "jornada-rotulo";
    r.textContent = rotulo;
    const v = document.createElement("strong");
    v.textContent = valor;
    div.append(r, v);
    conteudo.appendChild(div);
  };
  const texto = (classe, conteudoTexto) => {
    const p = document.createElement("p");
    p.className = classe;
    p.textContent = conteudoTexto;
    conteudo.appendChild(p);
  };

  if (!jornadaAtual) {
    subtitulo.textContent = "Jornada definida pelo líder da base.";
    texto("jornada-aguardando", colaboradorAtual.perfil === "LIDER"
      ? "⏳ Sua jornada ainda não foi definida. Defina a sua (e a dos colaboradores) na Administração, no card Jornadas da base."
      : "⏳ Aguardando o líder definir sua jornada. Assim que ele definir, ela aparece aqui.");
  } else if (jornadaAtual.tipo === "OUTRO") {
    subtitulo.textContent = "Jornada definida pelo líder da base.";
    linha("Tipo de jornada", "Outro");
    texto("jornada-descricao", jornadaAtual.descricao || "—");
    texto("modal-sub", "Parâmetros aplicados no cálculo do ponto:");
    linha("Entrada", jornadaAtual.segSexEntrada);
    linha("Saída", jornadaAtual.segSexSaida);
    linha("Intervalo padrão", `${jornadaAtual.intervaloPadraoMin} min`);
    linha("Base diária", `${fmtMinutosPonto(jornadaAtual.baseDiariaMin)}h`);
    linha("Limite extra dia útil", `${fmtMinutosPonto(jornadaAtual.limiteExtraDiaUtilMin)}h`);
    linha("Limite FDS/feriado", `${fmtMinutosPonto(jornadaAtual.limiteFdsFeriadoMin)}h`);
  } else {
    subtitulo.textContent = "Escala 5x2 — Segunda a Sexta são dias normais. Sábado, Domingo e Feriados, se trabalhados, entram como hora extra.";
    linha("Tipo de jornada", "5x2 (Seg a Sex)");
    linha("Seg–Sex entrada", jornadaAtual.segSexEntrada);
    linha("Seg–Sex saída", jornadaAtual.segSexSaida);
    linha("Intervalo padrão", `${jornadaAtual.intervaloPadraoMin} min`);
    linha("Base diária", `${fmtMinutosPonto(jornadaAtual.baseDiariaMin)}h`);
    linha("Limite extra dia útil", `${fmtMinutosPonto(jornadaAtual.limiteExtraDiaUtilMin)}h`);
    linha("Limite FDS/feriado", `${fmtMinutosPonto(jornadaAtual.limiteFdsFeriadoMin)}h`);
    linha("Máx. dias consecutivos", `${jornadaAtual.maxDiasConsecutivos} dias (depois ${jornadaAtual.diasFolgaConsecutivos} de folga)`);
  }
  document.getElementById("modalJornada").classList.remove("hidden");
}

function fecharModalJornada() {
  document.getElementById("modalJornada").classList.add("hidden");
}

function abrirModalLancamento() {
  if (!jornadaAtual) {
    mostrarMensagem("mensagem", colaboradorAtual.perfil === "LIDER"
      ? "Sua jornada ainda não foi definida. Defina na Administração, no card Jornadas da base."
      : "Aguardando o líder definir sua jornada para lançar o ponto.", "erro");
    return abrirModalJornada();
  }

  lancamentoRaizEditando = null;
  const hoje = new Date();
  const hojeISO = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;
  document.getElementById("lancData").value = hojeISO;

  const dataSaidaEl = document.getElementById("lancDataSaida");
  if (dataSaidaEl) {
    dataSaidaEl.value = hojeISO;
    dataSaidaEl.min = hojeISO;
  }

  document.getElementById("lancEntrada").value = "";
  document.getElementById("lancSaida").value = "";
  document.getElementById("lancNaoIntervalo").checked = false;
  document.getElementById("lancServico").value = "";
  document.getElementById("lancAcaoExtra").value = "Nenhuma";
  const chkTodas = document.getElementById("lancTodasExtrasFreelance");
  if (chkTodas) chkTodas.checked = false;
  document.getElementById("lancLocalFreelance").value = "";
  atualizarVisibilidadeLocalFreelance();
  document.getElementById("grupoRemanejar").classList.add("hidden");

  const chkFreela = document.getElementById("lancSobraFreela");
  if (chkFreela) chkFreela.checked = false;

  const listaDias = document.getElementById("listaDiasRemanejar");
  if (listaDias) listaDias.innerHTML = "";

  limparMensagem("mensagemLancamento");
  atualizarResumoRemanejamento();
  document.getElementById("modalLancamento").classList.remove("hidden");

  setTimeout(() => preencherModalComExistente(hojeISO), 100);
}

async function preencherModalComExistente(dataISO) {
  const dataBR = isoParaBR(dataISO);
  if (!dataBR) return;

  const doDia = lancamentos.find(l => String(l.data || "").trim() === dataBR);
  if (doDia && (doDia.origemId ||
      String(doDia.acaoExtra || "").trim().toLowerCase() === "remanejado")) {
    await confirmarModal("Dia remanejado",
      `O dia ${dataBR} recebeu remanejamento e não pode ser atualizado nem excluído. ` +
      "Atualize ou exclua o dia de origem.", "Entendi");
    fecharModalLancamento();
    return;
  }
  const existente = doDia;
  const btnExcluir = document.getElementById("btnExcluirLancamento");
  if (btnExcluir) {
    btnExcluir.classList.toggle("hidden", !existente);
    btnExcluir.dataset.id = existente?.id || "";
    btnExcluir.dataset.data = dataBR;
  }
  if (!existente) return;

  const querAtualizar = await confirmarModal(
    "⚠️ Lançamento já existe",
    `Já existe um lançamento em ${dataBR}.\n\nDeseja atualizar esse lançamento?`,
    "Atualizar"
  );

  if (!querAtualizar) {
    fecharModalLancamento();
    return;
  }

  lancamentoRaizEditando = { id: existente.id, dataISO };
  document.getElementById("lancEntrada").value =
    existente.entradaOriginal || existente.entrada1 || "";
  document.getElementById("lancSaida").value =
    existente.saidaOriginal || existente.saida1 || "";
  document.getElementById("lancNaoIntervalo").checked = existente.naoIntervalo === "Sim";
  document.getElementById("lancServico").value = existente.servicoNavio || "";
  document.getElementById("lancLocalFreelance").value = existente.localFreelance || "";

  const acao = existente.acaoExtra || "Nenhuma";
  const acaoEl = document.getElementById("lancAcaoExtra");
  if (["Nenhuma", "Remanejar", "Freelance"].includes(acao)) {
    acaoEl.value = acao;
  } else {
    acaoEl.value = "Nenhuma";
  }
  const chkTodas = document.getElementById("lancTodasExtrasFreelance");
  if (chkTodas) chkTodas.checked = Boolean(existente.todasExtrasFreelance);
  if (existente.todasExtrasFreelance) acaoEl.value = "Freelance";
  const chkSobraExistente = document.getElementById("lancSobraFreela");
  if (chkSobraExistente && acaoEl.value === "Remanejar" && existente.localFreelance) {
    chkSobraExistente.checked = true;
  }
  atualizarAjudaTodasExtras();
  atualizarVisibilidadeLocalFreelance();

  const dataSaidaEl = document.getElementById("lancDataSaida");
  if (dataSaidaEl && existente.dataSaida && existente.dataSaida !== existente.data) {
    dataSaidaEl.value = existente.dataSaida.split("/").reverse().join("-");
  } else if (dataSaidaEl) {
    dataSaidaEl.value = dataISO;
  }

  if (acaoEl.value === "Remanejar") {
    toggleRemanejar();
    setTimeout(() => {
      const destinos = String(existente.remanejarPara || "").split(",").map(s => s.trim()).filter(Boolean);
      document.querySelectorAll('#listaDiasRemanejar input[type="checkbox"]').forEach(cb => {
        if (destinos.includes(cb.value)) cb.checked = true;
      });
      atualizarResumoSelecaoRemanejamento();
    }, 50);
  }
}

function fecharModalLancamento() {
  lancamentoRaizEditando = null;
  document.getElementById("modalLancamento").classList.add("hidden");
}

function validarDataSaida() {
  const entradaISO = document.getElementById("lancData").value;
  const saidaEl = document.getElementById("lancDataSaida");
  if (!entradaISO || !saidaEl) return;
  saidaEl.min = entradaISO;
  if (!saidaEl.value || saidaEl.value < entradaISO) {
    saidaEl.value = entradaISO;
  }
}

function isoParaBR(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ""))) return "";
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

/* Filtro do Ponto por periodo 26->25: o seletor e o INICIO (so
   vale dia 26) e a tela mostra o fim (25 do mes seguinte).
   referencia = mes/ano do fim, p/ espelho (?mes=) e API
   (periodoReferencia) seguirem no formato que ja esperam. */
let ultimoPeriodoInicioValido = "";
let ultimoHistoricoInicioValido = "";

function obterPeriodoSelecionado() {
  return periodoPontoPorInicio(
    document.getElementById("filtroPeriodoInicio")?.value);
}

function textoPeriodo(periodo) {
  return periodo
    ? `Período: ${isoParaBRPonto(periodo.inicio)} a ${isoParaBRPonto(periodo.fim)}`
    : "";
}

function atualizarTextoPeriodo() {
  const el = document.getElementById("periodoSelecionadoTexto");
  if (el) el.textContent = textoPeriodo(obterPeriodoSelecionado());
}

function aoMudarFiltroPeriodo(evento) {
  const periodo = periodoPontoPorInicio(evento.target.value);
  if (!periodo) {
    evento.target.value = ultimoPeriodoInicioValido;
    atualizarTextoPeriodo();
    return mostrarMensagem("mensagem",
      "❌ Início inválido: o período do Ponto sempre começa no dia 26 "
      + "(ex.: 26/12/2026 a 25/01/2027). Escolha um dia 26.", "erro");
  }
  ultimoPeriodoInicioValido = periodo.inicio;
  atualizarTextoPeriodo();
  renderizarLista();
}

function obterPeriodoHistorico() {
  return periodoPontoPorInicio(
    document.getElementById("historicoPeriodoInicio")?.value);
}

function atualizarTextoPeriodoHistorico() {
  const el = document.getElementById("historicoPeriodoTexto");
  if (el) el.textContent = textoPeriodo(obterPeriodoHistorico());
}

function aoMudarHistoricoPeriodo(evento) {
  const periodo = periodoPontoPorInicio(evento.target.value);
  if (!periodo) {
    evento.target.value = ultimoHistoricoInicioValido;
    atualizarTextoPeriodoHistorico();
    return mostrarMensagem("mensagemHistorico",
      "❌ Início inválido: o período do Ponto sempre começa no dia 26 "
      + "(ex.: 26/12/2026 a 25/01/2027). Escolha um dia 26.", "erro");
  }
  ultimoHistoricoInicioValido = periodo.inicio;
  atualizarTextoPeriodoHistorico();
}

function dataJaRecebeuRemanejamento(dataBR, ignorarOrigemId = null) {
  return lancamentos.some(l =>
    String(l.acaoExtra || "").trim().toLowerCase() === "remanejado" &&
    String(l.data || "").trim() === dataBR &&
    !(ignorarOrigemId !== null && String(l.origemId) === String(ignorarOrigemId))
  );
}

/* Regra dos destinos do remanejamento:
   - feriado NUNCA é destino;
   - origem em fim de semana ou feriado só remaneja para fim de semana;
   - origem em dia normal só remaneja para dia normal não-feriado. */
function ehFeriadoISO(dataISO) {
  const dataBR = isoParaBR(dataISO);
  return feriados.some((f) => f.dataISO === dataISO || f.data === dataBR);
}

function tipoDiaRemanejamento(dataISO) {
  if (ehFeriadoISO(dataISO)) return "feriado";
  const diaSemana = new Date(`${dataISO}T12:00:00`).getDay();
  return (diaSemana === 0 || diaSemana === 6) ? "fds" : "normal";
}

function destinoRemanejamentoPermitido(origemISO, destinoISO) {
  const tipoDestino = tipoDiaRemanejamento(destinoISO);
  if (tipoDestino === "feriado") return false;
  const tipoOrigem = tipoDiaRemanejamento(origemISO);
  return tipoOrigem === "normal"
    ? tipoDestino === "normal"
    : tipoDestino === "fds";
}

function rotuloTipoDia(dataISO) {
  const tipo = tipoDiaRemanejamento(dataISO);
  return tipo === "feriado" ? "feriado" : tipo === "fds" ? "fim de semana" : "dia normal";
}

function validarDatasDaJornada(dataInicioISO, dataFimISO) {
  const periodo = obterPeriodoSelecionado();
  if (!periodo) return "Selecione o início do período (dia 26) antes de lançar o ponto.";
  if (dataInicioISO < periodo.inicio || dataInicioISO > periodo.fim ||
      dataFimISO < periodo.inicio || dataFimISO > periodo.fim) {
    return `A jornada precisa estar dentro do período do cartão (${isoParaBR(periodo.inicio)} a ${isoParaBR(periodo.fim)}).`;
  }

  const atual = new Date(`${dataInicioISO}T12:00:00`);
  const fim = new Date(`${dataFimISO}T12:00:00`);
  while (atual <= fim) {
    const iso = `${atual.getFullYear()}-${String(atual.getMonth() + 1).padStart(2, "0")}-${String(atual.getDate()).padStart(2, "0")}`;
    if (dataJaRecebeuRemanejamento(isoParaBR(iso))) {
      return `O dia ${isoParaBR(iso)} já recebeu um remanejamento e não pode receber uma nova jornada.`;
    }
    atual.setDate(atual.getDate() + 1);
  }
  return "";
}

async function salvarLancamento() {
  const dataISO = document.getElementById("lancData").value;
  const dataSaidaISO = document.getElementById("lancDataSaida")?.value || dataISO;

  if (!dataISO) return mostrarMensagem("mensagemLancamento", "Informe a data de entrada.", "erro");
  if (dataSaidaISO < dataISO) {
    return mostrarMensagem("mensagemLancamento", "A data de saída não pode ser anterior à data de entrada.", "erro");
  }

  const erroPeriodo = validarDatasDaJornada(dataISO, dataSaidaISO);
  if (erroPeriodo) return mostrarMensagem("mensagemLancamento", erroPeriodo, "erro");

  const periodoFolha = obterPeriodoSelecionado();

  const entrada = document.getElementById("lancEntrada").value.trim();
  const saida = document.getElementById("lancSaida").value.trim();
  if (!entrada || !saida) {
    return mostrarMensagem("mensagemLancamento", "Informe entrada e saída.", "erro");
  }

  const todasExtrasFreelance = Boolean(
    document.getElementById("lancTodasExtrasFreelance")?.checked);
  const acao = todasExtrasFreelance
    ? "Freelance" : document.getElementById("lancAcaoExtra").value;
  const previaGeral = calcularPreviaRemanejamento();
  if ((todasExtrasFreelance || acao === "Freelance") &&
      (!previaGeral || previaGeral.totalHE <= 0)) {
    return mostrarMensagem("mensagemLancamento",
      "Não há horas extras neste dia para enviar para a folha de freelance. Salve normalmente, sem selecionar Freelance.",
      "erro");
  }
  if (previaGeral && previaGeral.sobra > 0 && acao === "Nenhuma") {
    mostrarAvisoOperador(
      `Ei amigo! Você tem ${formatarMinutos(previaGeral.sobra)} de horas extras para distribuir ou remanejar. 👷`);
    return mostrarMensagem("mensagemLancamento",
      `Você tem ${formatarMinutos(previaGeral.sobra)} de sobra de HE. Escolha Remanejar ou Freelance antes de salvar.`,
      "erro");
  }
  const diasRemanejar = [];
  if (acao === "Remanejar") {
    document.querySelectorAll('#listaDiasRemanejar input[type="checkbox"]:checked').forEach(cb => {
      diasRemanejar.push(cb.value);
    });
    const previa = calcularPreviaRemanejamento();
    const chkFreelaValidacao = document.getElementById("lancSobraFreela");
    const enviarFreelance = Boolean(chkFreelaValidacao && chkFreelaValidacao.checked);

    if (previa && diasRemanejar.length > previa.diasNecessarios) {
      return mostrarMensagem("mensagemLancamento", `Você selecionou ${diasRemanejar.length} dias, mas a sobra comporta no máximo ${previa.diasNecessarios}.`, "erro");
    }

    const minutosDistribuidos = diasRemanejar.length * tetoRemanejarMin();
    const sobraDepoisDoRemanejamento = previa ? Math.max(0, previa.sobra - minutosDistribuidos) : 0;
    if (sobraDepoisDoRemanejamento > 0 && !enviarFreelance) {
      mostrarAvisoOperador(
        `Ei amigo! Você ainda tem ${formatarMinutos(sobraDepoisDoRemanejamento)} de horas extras para distribuir ou remanejar. 👷`);
      return mostrarMensagem(
        "mensagemLancamento",
        `Você selecionou ${diasRemanejar.length} ${diasRemanejar.length === 1 ? "dia" : "dias"}. Ainda restam ${formatarMinutos(sobraDepoisDoRemanejamento)}. Marque o envio dessa sobra para Freelance ou selecione mais dias.`,
        "erro"
      );
    }
    if (diasRemanejar.length === 0 && !enviarFreelance) {
      return mostrarMensagem("mensagemLancamento", "Selecione ao menos um dia para remanejar ou marque o envio de toda a sobra para Freelance.", "erro");
    }
  }

  // Destino fora da regra não salva, mesmo se a lista estiver antiga
  // (ex.: feriado cadastrado depois de abrir a tela).
  if (acao === "Remanejar") {
    const invalido = diasRemanejar.find((br) =>
      !destinoRemanejamentoPermitido(dataISO, br.split("/").reverse().join("-")));
    if (invalido) {
      return mostrarMensagem("mensagemLancamento",
        `O dia ${invalido} (${rotuloTipoDia(invalido.split("/").reverse().join("-"))}) não pode receber ` +
        `remanejamento de ${isoParaBR(dataISO)} (${rotuloTipoDia(dataISO)}). ` +
        "Feriado nunca é destino; fim de semana/feriado só remaneja para fim de semana; " +
        "dia normal só para dia normal não-feriado. Desmarque esse dia e tente de novo.",
        "erro");
    }
  }

  /* Atualização de dia raiz com remanejamento: confirma mostrando
     quantas horas vão para cada destino antes de salvar. */
  const raizExistente = lancamentos.find((l) =>
    l.data === isoParaBR(dataISO) && !l.origemId);
  if (raizExistente && acao === "Remanejar") {
    const previa = calcularPreviaRemanejamento();
    const sobra = previa ? previa.sobra : 0;
    let restante = sobra;
    const linhas = diasRemanejar.map((br) => {
      const minutos = Math.min(tetoRemanejarMin(), Math.max(0, restante));
      restante -= minutos;
      return `• ${br}: ${formatarMinutos(minutos)}`;
    });
    const enviarFreelance = Boolean(
      document.getElementById("lancSobraFreela")?.checked);
    if (restante > 0 && enviarFreelance) {
      linhas.push(`• Freelance: ${formatarMinutos(restante)}`);
      restante = 0;
    }
    const ok = await confirmarModal("Confirmar atualização do dia",
      `Atualizar o lançamento de ${isoParaBR(dataISO)} com remanejamento?\n\n` +
      `Sobra de HE para distribuir: ${formatarMinutos(sobra)}\n` +
      (linhas.length ? linhas.join("\n") : "• Nenhum dia de destino selecionado") +
      (restante > 0 ? `\n• Sobra não distribuída: ${formatarMinutos(restante)}` : "") +
      "\n\nOs dias remanejados gerados antes por este lançamento serão refeitos com essa distribuição.",
      "Salvar atualização");
    if (!ok) return;
  }

  const localFreelance = document.getElementById("lancLocalFreelance")?.value.trim() || "";
  const sobraFreelaMarcada = Boolean(document.getElementById("lancSobraFreela")?.checked);
  const restanteFreelance = previaGeral
    ? Math.max(0, previaGeral.sobra - diasRemanejar.length * tetoRemanejarMin()) : 0;
  const vaiGerarFreelance = todasExtrasFreelance
    || (acao === "Freelance" && previaGeral && previaGeral.sobra > 0)
    || (acao === "Remanejar" && sobraFreelaMarcada && restanteFreelance > 0);
  if (vaiGerarFreelance && !localFreelance) {
    atualizarVisibilidadeLocalFreelance();
    document.getElementById("lancLocalFreelance")?.focus();
    return mostrarMensagem("mensagemLancamento",
      "Informe o Local do serviço freelance para salvar. Ele aparece na coluna LOCAL da folha freelance.",
      "erro");
  }

  if (todasExtrasFreelance) {
    const tipo = tipoDiaRemanejamento(dataISO);
    const ok = await confirmarModal("Enviar todas as extras para freelance",
      `Enviar todas as ${formatarMinutos(previaGeral.totalHE)} de horas extras de ` +
      `${isoParaBR(dataISO)} para a folha freelance?\n\n` +
      (tipo === "normal"
        ? "No cartão fica só a jornada base, sem horas extras neste dia."
        : "O dia fica limpo no cartão, sem precisar remanejar para outro dia."),
      "Enviar para freelance");
    if (!ok) return;
  }

  const chkFreela = document.getElementById("lancSobraFreela");

  const payload = {
    data: dataISO,
    dataSaida: dataSaidaISO,
    periodoReferencia: periodoFolha.referencia.slice(0, 7),
    entrada,
    saida,
    naoIntervalo: document.getElementById("lancNaoIntervalo").checked,
    servicoNavio: document.getElementById("lancServico").value.trim(),
    acaoExtra: acao,
    diasRemanejar: diasRemanejar.map(br => br.split("/").reverse().join("-")),
    sobraFreela: !todasExtrasFreelance && chkFreela ? chkFreela.checked : false,
    todasExtrasFreelance,
    localFreelance: vaiGerarFreelance ? localFreelance : ""
  };

  const btn = document.getElementById("btnSalvarLancamento");
  btn.disabled = true; btn.textContent = "Salvando...";

  try {
    const res = await chamarApi("/ponto/lancamentos", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    fecharModalLancamento();
    const r = res.resumo;
    const acaoTxt = res.atualizado ? "atualizado" : "salvo";
    let msg = `✅ Lançamento ${acaoTxt}. Diária: ${_fmtMinutos(r.hDiariaMin)}, Extras: ${_fmtMinutos(r.extrasMin)}, Sobra: ${_fmtMinutos(r.sobraMin)}.`;
    if (r.distribuicao && r.distribuicao.length > 0) {
      msg += " Distribuição: " + r.distribuicao
        .map(x => `${x.data === "Freelance" ? "Freelance" : isoParaBR(x.data)} (${_fmtMinutos(x.minutos)})`)
        .join(", ") + ".";
    }
    if (r.sobraRestanteMin > 0) {
      msg += ` Sobra não distribuída: ${_fmtMinutos(r.sobraRestanteMin)}.`;
    }
    mostrarMensagem("mensagem", msg, "sucesso");
    await carregarTudo();
  } catch (err) {
    if (/dias trabalhados|dias consecutivos|folga/i.test(err.message)) {
      mostrarAvisoOperador(
        "Ei amigo! Esse dia fecharia 6 ou 7 dias seguidos. Remaneje para um dia livre do período ou lance na folha de freelance. 👷");
    }
    mostrarMensagem("mensagemLancamento", "❌ " + err.message, "erro");
  } finally {
    btn.disabled = false; btn.textContent = "Salvar";
  }
}

function atualizarAjudaTodasExtras() {
  const ajuda = document.getElementById("ajudaTodasExtras");
  const dataISO = document.getElementById("lancData")?.value;
  if (!ajuda) return;
  if (dataISO && tipoDiaRemanejamento(dataISO) !== "normal") {
    ajuda.textContent = "Fim de semana/feriado: marcando, todas as horas extras " +
      "vão para a folha freelance e o dia fica limpo no cartão, sem precisar remanejar.";
  } else {
    ajuda.textContent = "Dia normal: é opcional. Marcando, todas as horas extras " +
      "vão para a folha freelance e no cartão fica só a base. Sem marcar, vale a " +
      "regra atual (extras até o teto no cartão e sobra remanejada/freelance).";
  }
}

/* Campo Local: aparece so quando freelance esta selecionado (acao
   Freelance, todas as extras ou sobra do remanejamento p/ freelance). */
function atualizarVisibilidadeLocalFreelance() {
  const grupo = document.getElementById("grupoLocalFreelance");
  if (!grupo) return;
  const acao = document.getElementById("lancAcaoExtra")?.value;
  const mostrar = acao === "Freelance"
    || Boolean(document.getElementById("lancTodasExtrasFreelance")?.checked)
    || (acao === "Remanejar"
      && Boolean(document.getElementById("lancSobraFreela")?.checked));
  grupo.classList.toggle("hidden", !mostrar);
}

function aoAlternarTodasExtrasFreelance(evento) {
  if (evento.target.checked) {
    document.getElementById("lancAcaoExtra").value = "Freelance";
  }
  toggleRemanejar();
  atualizarAjudaTodasExtras();
  atualizarVisibilidadeLocalFreelance();
}

function toggleRemanejar() {
  const acao = document.getElementById("lancAcaoExtra").value;
  if (acao !== "Freelance") {
    const chkTodas = document.getElementById("lancTodasExtrasFreelance");
    if (chkTodas) chkTodas.checked = false;
  }
  atualizarAjudaTodasExtras();
  const grupo = document.getElementById("grupoRemanejar");
  if (acao === "Remanejar") {
    grupo.classList.remove("hidden");
    popularRemanejar();
  } else {
    grupo.classList.add("hidden");
    const listaDias = document.getElementById("listaDiasRemanejar");
    if (listaDias) listaDias.innerHTML = "";
    const chkFreela = document.getElementById("lancSobraFreela");
    if (chkFreela) chkFreela.checked = false;
  }
  atualizarVisibilidadeLocalFreelance();
}

function popularRemanejar() {
  const dataISO = document.getElementById("lancData")?.value;
  const box = document.getElementById("listaDiasRemanejar");
  if (!box) return;
  // Mantém os destinos já marcados que continuarem permitidos.
  const selecionadosAntes = new Set(
    [...box.querySelectorAll('input[type="checkbox"]:checked')].map((cb) => cb.value));
  box.innerHTML = "";
  if (!dataISO) {
    atualizarResumoRemanejamento();
    return;
  }

  validarDataSaida();
  const periodo = obterPeriodoSelecionado();
  if (!periodo) {
    box.innerHTML = '<p class="vazio">Selecione o início do período (dia 26) para listar os dias disponíveis.</p>';
    atualizarResumoRemanejamento();
    return;
  }

  if (dataISO < periodo.inicio || dataISO > periodo.fim) {
    box.innerHTML = `<p class="vazio">A data de origem precisa estar no período ${isoParaBR(periodo.inicio)} a ${isoParaBR(periodo.fim)}.</p>`;
    atualizarResumoRemanejamento();
    return;
  }

  const origem = new Date(`${dataISO}T12:00:00`);
  const inicio = new Date(`${periodo.inicio}T12:00:00`);
  const fim = new Date(`${periodo.fim}T12:00:00`);
  const nomes = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  const candidatos = [];
  // Ao atualizar o dia raiz, os dias gerados por ele voltam a ser
  // destino possível (senão o remanejamento some ao reabrir o dia).
  const origemEditandoId = lancamentoRaizEditando?.dataISO === dataISO
    ? lancamentoRaizEditando.id : null;

  for (const d = new Date(inicio); d <= fim; d.setDate(d.getDate() + 1)) {
    if (d.getTime() === origem.getTime()) continue;
    const destinoISO = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (!destinoRemanejamentoPermitido(dataISO, destinoISO)) continue;
    const dataBR = isoParaBR(destinoISO);
    if (dataJaRecebeuRemanejamento(dataBR, origemEditandoId)) continue;
    const ocupante = (lancamentos || []).find((l) => l.data === dataBR);
    if (ocupante && !(origemEditandoId !== null
        && String(ocupante.origemId) === String(origemEditandoId))) continue;
    candidatos.push({ data: dataBR, diaSemana: nomes[d.getDay()] });
  }

  if (candidatos.length === 0) {
    const tipoOrigem = tipoDiaRemanejamento(dataISO);
    box.innerHTML = '<p class="vazio">Não há dias disponíveis para remanejamento neste período do cartão. ' +
      (tipoOrigem === "normal"
        ? "Dia normal só remaneja para outro dia normal que não seja feriado."
        : "Origem em fim de semana/feriado só remaneja para fim de semana, e feriado nunca recebe remanejamento.") +
      "</p>";
    atualizarResumoRemanejamento();
    return;
  }

  box.innerHTML = candidatos.map((item, i) => `
    <label style="display:flex;align-items:center;gap:8px;padding:6px 2px;cursor:pointer;font-weight:500;border-bottom:1px solid #edf0f4;">
      <input type="checkbox" id="chkDia_${i}" value="${escapeHTML(item.data)}" style="width:auto;"
        ${selecionadosAntes.has(item.data) ? "checked" : ""}>
      <span>${escapeHTML(item.diaSemana)} - ${escapeHTML(item.data)}</span>
    </label>
  `).join("");
  atualizarResumoRemanejamento();
}

function tetoRemanejarMin() {
  return Number(jornadaAtual?.limiteExtraDiaUtilMin) || 120;
}

function minutosParaHora(minutos) {
  const m = Math.max(0, Math.round(minutos || 0));
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
}

function formatarMinutos(minutos) {
  return minutosParaHora(minutos);
}

function calcularPreviaRemanejamento() {
  if (!jornadaAtual) return null;
  const dataInicio = document.getElementById("lancData")?.value;
  const dataFim = document.getElementById("lancDataSaida")?.value || dataInicio;
  const entrada = document.getElementById("lancEntrada")?.value?.trim();
  const saida = document.getElementById("lancSaida")?.value?.trim();
  if (!dataInicio || !dataFim || !/^\d{2}:\d{2}$/.test(entrada || "") || !/^\d{2}:\d{2}$/.test(saida || "")) return null;

  const [hi, mi] = entrada.split(":").map(Number);
  const [hf, mf] = saida.split(":").map(Number);
  if (hi > 23 || hf > 23 || mi > 59 || mf > 59) return null;

  const inicio = new Date(`${dataInicio}T12:00:00`);
  const fim = new Date(`${dataFim}T12:00:00`);
  const diasDecorridos = Math.round((Date.UTC(fim.getFullYear(), fim.getMonth(), fim.getDate()) - Date.UTC(inicio.getFullYear(), inicio.getMonth(), inicio.getDate())) / 86400000);
  if (diasDecorridos < 0) return null;

  const entradaMin = hi * 60 + mi;
  const saidaMin = hf * 60 + mf;
  const bruto = diasDecorridos > 0
    ? diasDecorridos * 1440 + saidaMin - entradaMin
    : (saidaMin - entradaMin + 1440) % 1440;
  if (bruto <= 0) return null;

  const intervalo = Number(jornadaAtual.intervaloPadraoMin) || 120;
  const base = Number(jornadaAtual.baseDiariaMin) || 480;
  const quantidadeIntervalos = Math.max(1, diasDecorridos);
  const naoIntervalo = document.getElementById("lancNaoIntervalo")?.checked;

  const horasTrabalhadas = naoIntervalo
  ? bruto
  : Math.max(0, bruto - intervalo * quantidadeIntervalos);
  
  const diaSemana = inicio.getDay();
  const dataBR = isoParaBR(dataInicio);
  const ehFeriado = feriados.some(f => {
    const valor = typeof f === "string" ? f : (f?.data || f?.dataFeriado || f?.dia || "");
    return String(valor).trim() === dataBR;
  });
  const tipoNormal = diaSemana !== 0 && diaSemana !== 6 && !ehFeriado;

  let extras = 0;
  let sobra = 0;
  let complemento = 0;

  if (tipoNormal) {
    const diferenca = horasTrabalhadas - base;
    if (diferenca >= 0) {
      extras = Math.min(diferenca, Number(jornadaAtual.limiteExtraDiaUtilMin) || 120);
      sobra = Math.max(0, diferenca - extras);
    } else {
      complemento = Math.abs(diferenca);
      extras = 0;
      sobra = 0;
    }
  } else {
    const teto = Number(jornadaAtual.limiteFdsFeriadoMin) || 600;
    extras = Math.min(horasTrabalhadas, teto);
    sobra = Math.max(0, horasTrabalhadas - teto);
  }

  return {
    totalHE: extras + sobra,
    extras,
    sobra,
    complemento,
    diasNecessarios: Math.ceil(sobra / tetoRemanejarMin()),
    horasTrabalhadas,
    base,
    naoIntervalo
  };
}


/* Sem horas extras, Folha de Freelance nao pode ser selecionada
   no campo de selecao (nem o checkbox de todas as extras). */
function atualizarDisponibilidadeFreelance(previa) {
  const semExtras = !previa || previa.totalHE <= 0;
  const acaoEl = document.getElementById("lancAcaoExtra");
  for (const valor of ["Freelance", "Remanejar"]) {
    const opcao = acaoEl?.querySelector(`option[value="${valor}"]`);
    if (opcao) opcao.disabled = semExtras;
  }
  if (semExtras && acaoEl && acaoEl.value !== "Nenhuma") {
    acaoEl.value = "Nenhuma";
    toggleRemanejar();
  }
  const chkTodas = document.getElementById("lancTodasExtrasFreelance");
  if (chkTodas) {
    chkTodas.disabled = semExtras;
    if (semExtras && chkTodas.checked) {
      chkTodas.checked = false;
      atualizarAjudaTodasExtras();
      atualizarVisibilidadeLocalFreelance();
    }
  }
}

function atualizarResumoRemanejamento() {
  atualizarAjudaTodasExtras();
  const previa = calcularPreviaRemanejamento();
  atualizarDisponibilidadeFreelance(previa);
  const totalEl = document.getElementById("resumoTotalHE");
  const sobraEl = document.getElementById("resumoSobraHE");
  const diasEl = document.getElementById("resumoDiasNecessarios");
  const textoEl = document.getElementById("textoDistribuicaoHE");
  if (!totalEl || !sobraEl || !diasEl || !textoEl) return;

  if (!previa) {
    totalEl.textContent = "—";
    sobraEl.textContent = "—";
    diasEl.textContent = "—";
    textoEl.textContent = "Informe as datas e os horários para calcular automaticamente as horas extras e os dias necessários.";
    atualizarResumoSelecaoRemanejamento();
    return;
  }

  totalEl.textContent = minutosParaHora(previa.totalHE);
  sobraEl.textContent = minutosParaHora(previa.sobra);
  diasEl.textContent = `${previa.diasNecessarios} ${previa.diasNecessarios === 1 ? "dia" : "dias"}`;

  if (previa.sobra > 0) {
    const partes = [];
    let restante = previa.sobra;
    for (let i = 0; i < previa.diasNecessarios; i++) {
      const bloco = Math.min(tetoRemanejarMin(), restante);
      partes.push(`${i + 1}º dia: ${minutosParaHora(bloco)}`);
      restante -= bloco;
    }
    textoEl.textContent = `Distribuição sugerida: ${partes.join(" · ")}. Selecione ${previa.diasNecessarios} datas disponíveis.`;
  } else {
    textoEl.textContent = "Não há sobra acima do limite diário para remanejar nesta jornada.";
  }
  atualizarResumoSelecaoRemanejamento();
}

function atualizarResumoSelecaoRemanejamento(evento) {
  let selecionados = [...document.querySelectorAll('#listaDiasRemanejar input[type="checkbox"]:checked')];
  const previaAtual = calcularPreviaRemanejamento();
  if (previaAtual && evento?.target?.type === "checkbox" && evento.target.checked &&
      previaAtual.diasNecessarios > 0 && selecionados.length > previaAtual.diasNecessarios) {
    evento.target.checked = false;
    selecionados = selecionados.filter(cb => cb !== evento.target);
    const avisoLimite = document.getElementById("avisoSelecaoRemanejar");
    if (avisoLimite) avisoLimite.textContent = `Você precisa selecionar somente ${previaAtual.diasNecessarios} dias para distribuir ${minutosParaHora(previaAtual.sobra)}.`;
  }
  const total = document.getElementById("resumoDiasSelecionados");
  const aviso = document.getElementById("avisoSelecaoRemanejar");
  if (total) total.textContent = String(selecionados.length);
  const previa = calcularPreviaRemanejamento();
  if (!aviso) return;
  if (!previa || previa.diasNecessarios === 0) {
    aviso.textContent = "A quantidade de dias será calculada automaticamente conforme a sobra.";
    return;
  }
  const freelaMarcado = Boolean(document.getElementById("lancSobraFreela")?.checked);
  const minutosDistribuidos = selecionados.length * tetoRemanejarMin();
  const restante = Math.max(0, previa.sobra - minutosDistribuidos);
  if (restante === 0) {
    aviso.textContent = "Sobra totalmente distribuída nos dias selecionados.";
  } else if (freelaMarcado) {
    aviso.textContent = `${minutosParaHora(minutosDistribuidos)} serão remanejadas em ${selecionados.length} ${selecionados.length === 1 ? "dia" : "dias"}; ${minutosParaHora(restante)} serão enviadas para Freelance.`;
  } else {
    const faltam = Math.ceil(restante / tetoRemanejarMin());
    aviso.textContent = `Ainda restam ${minutosParaHora(restante)}. Selecione mais ${faltam} ${faltam === 1 ? "dia" : "dias"} ou marque o envio da sobra restante para Freelance.`;
  }
}

function abrirEspelho() {
  const periodo = obterPeriodoSelecionado();
  if (!periodo) {
    return mostrarMensagem("mensagem",
      "Selecione o início do período (dia 26) primeiro.", "erro");
  }
  /* Espelho espera ?mes= do fim do periodo (25): 26/12/2026 a
     25/01/2027 -> mes=2027-01, o mesmo cartao de sempre. */
  window.location.href = `./ponto-espelho.html?mes=${encodeURIComponent(periodo.referencia)}`;
}

function abrirFreelance() {
  window.location.href = `./ponto-freelance.html`;
}

function _fmtMinutos(min) {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  return `${h}:${String(r).padStart(2, "0")}`;
}

async function excluirLancamentoOrigem() {
  const btn = document.getElementById("btnExcluirLancamento");
  const id = btn?.dataset.id;
  if (!id) return;
  const ok = await confirmarModal("Excluir lançamento",
    `Excluir o lançamento de ${btn.dataset.data}? ` +
    "Todos os dias remanejados e o freelance gerados por ele também serão removidos.",
    "Excluir");
  if (!ok) return;
  try {
    await chamarApi(`/ponto/lancamentos/${id}`, { method: "DELETE" });
    fecharModalLancamento();
    mostrarMensagem("mensagem",
      "✅ Lançamento excluído, com os remanejamentos e freelance gerados.", "sucesso");
    await carregarTudo();
  } catch (err) {
    mostrarMensagem("mensagemLancamento", "❌ " + err.message, "erro");
  }
}

function abrirHistorico() {
  const el = document.getElementById("historicoPeriodoInicio");
  if (!periodoPontoPorInicio(el.value)) {
    el.value = obterPeriodoSelecionado()?.inicio
      || periodoPontoDaData(new Date())?.inicio || "";
  }
  ultimoHistoricoInicioValido = el.value;
  atualizarTextoPeriodoHistorico();
  document.getElementById("modalHistorico").classList.remove("hidden");
  buscarHistorico();
}
/* Historico CRU (27/12/2026): lancamento original do colaborador,
   entrada/saida hora+dia, jornada/HE/total crus vindos da API
   (historico_cru). Nao usa P1/P2 nem extras distribuidas: remanejar,
   freelance e teto seguem valendo no cartao, nao aqui. */
let historicoAtual = null; // { periodo, itens, somaJornada, somaHe, somaTotal }

function diaSemanaCurtoISO(iso) {
  const dias = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? "" : dias[d.getDay()];
}

function celulaHoraDiaHistorico(hora, iso) {
  return `${escapeHTML(hora || "—")}<small>${escapeHTML(isoParaBRPonto(iso))}`
    + `${diaSemanaCurtoISO(iso) ? ` · ${escapeHTML(diaSemanaCurtoISO(iso))}` : ""}</small>`;
}

function linhaHistoricoCru(l) {
  const cru = l.historicoCru;
  if (cru) {
    return {
      entradaHora: cru.entrada, entradaISO: cru.dataEntrada,
      saidaHora: cru.saida, saidaISO: cru.dataSaida,
      jornada: cru.jornadaMin, he: cru.extrasMin, total: cru.totalMin,
      multiDia: Boolean(cru.multiDia),
      diasAtravessados: cru.diasAtravessados || [],
      fonte: cru.fonte || "original",
      fds: cru.tipo === "FDS" || cru.tipo === "FERIADO",
    };
  }
  /* API antiga/sem cru (legado sem blocos): mantem a exibicao
     anterior a partir dos blocos, sem selo de original. */
  const min = (v) => { const [h, m] = String(v).split(":").map(Number); return (h || 0) * 60 + (m || 0); };
  const total = min(l.p1) + min(l.p2);
  const he = min(l.extras);
  return {
    entradaHora: l.entradaOriginal || l.entrada1, entradaISO: l.dataISO,
    saidaHora: l.saidaOriginal || l.saida2 || l.saida1,
    saidaISO: l.dataSaidaISO || l.dataISO,
    jornada: Math.max(0, total - he), he, total,
    multiDia: Boolean(l.dataSaidaISO && l.dataSaidaISO !== l.dataISO),
    diasAtravessados: [], fonte: "legado",
    fds: ["Sábado", "Domingo"].includes(l.diaSemana)
      || /feriado/i.test(l.tipoDia || ""),
  };
}

async function buscarHistorico() {
  const periodo = obterPeriodoHistorico();
  const box = document.getElementById("historicoConteudo");
  if (!periodo) {
    return mostrarMensagem("mensagemHistorico",
      "Selecione o início do período (dia 26) do histórico.", "erro");
  }
  atualizarTextoPeriodoHistorico();
  try {
    /* Periodo 26->25 na API e de novo na tela (API antiga ignorava
       inicio/fim e devolvia tudo: o filtro local segura a folha). */
    const res = await chamarApi(
      `/ponto/lancamentos?inicio=${periodo.inicio}&fim=${periodo.fim}`);
    // Só o dia raiz (lancamento original): remanejado/freelance
    // gerado nao entra de novo no historico cru.
    const itens = (res.lancamentos || []).map(mapearLancamento)
      .filter((l) => dataNoPeriodoPonto(l.dataISO, periodo))
      .filter((l) => !l.origemId && !/^remanejado/i.test(l.servicoNavio || ""))
      .sort((a, b) => String(a.dataISO).localeCompare(String(b.dataISO)))
      .map((l) => ({ lancamento: l, cru: linhaHistoricoCru(l) }));
    const somaJornada = itens.reduce((t, i) => t + i.cru.jornada, 0);
    const somaHe = itens.reduce((t, i) => t + i.cru.he, 0);
    const somaTotal = itens.reduce((t, i) => t + i.cru.total, 0);
    historicoAtual = { periodo, itens, somaJornada, somaHe, somaTotal };
    if (!itens.length) { box.innerHTML = `<p class="vazio">Nenhum lançamento neste período (${isoParaBRPonto(periodo.inicio)} a ${isoParaBRPonto(periodo.fim)}).</p>`; return; }
    const linhas = itens.map(({ lancamento: l, cru }) => {
      const dias = cru.multiDia && cru.diasAtravessados.length
        ? `<small class="historico-dias">Atravessa ${cru.diasAtravessados
          .map((d) => escapeHTML(isoParaBRPonto(d).slice(0, 5))).join(" → ")}</small>`
        : "";
      const selo = cru.fonte === "legado"
        ? '<small class="historico-selo historico-selo-legado">registro legado</small>'
        : '<small class="historico-selo">lançamento original</small>';
      return `<tr${cru.fds ? ' class="historico-fds"' : ""}>
        <td class="historico-hora-dia">${celulaHoraDiaHistorico(cru.entradaHora, cru.entradaISO)}</td>
        <td class="historico-hora-dia">${celulaHoraDiaHistorico(cru.saidaHora, cru.saidaISO)}${cru.multiDia ? '<small class="historico-multidia">multi-dia</small>' : ""}</td>
        <td class="historico-servico">${escapeHTML(l.servicoNavio || "Sem navio informado")}${selo}${dias}</td>
        <td>${fmtMinutosPonto(cru.jornada)}h</td>
        <td>${fmtMinutosPonto(cru.he)}h</td>
        <td class="historico-total"><strong>${fmtMinutosPonto(cru.total)}h</strong></td></tr>`;
    }).join("");
    box.innerHTML = `<table class="historico-tabela"><thead><tr>` +
      ["ENTRADA", "SAÍDA", "SERVIÇO / NAVIO", "JORNADA", "H. EXTRAS", "TOTAL"].map((c) =>
        `<th>${c}</th>`).join("") +
      `</tr></thead><tbody>${linhas}</tbody>
       <tfoot><tr>
         <td colspan="3">TOTAL DO PERÍODO (${itens.length} lançamento(s))</td>
         <td>${fmtMinutosPonto(somaJornada)}h</td>
         <td>${fmtMinutosPonto(somaHe)}h</td>
         <td class="historico-total"><strong>${fmtMinutosPonto(somaTotal)}h</strong></td>
       </tr></tfoot></table>`;
    box.scrollTop = 0;
  } catch (err) { mostrarMensagem("mensagemHistorico", "❌ " + err.message, "erro"); }
}

/* PDF do historico cru: folha A4 clara (impressao sempre clara,
   mesmo no tema noturno), entrada/saida hora+dia por lancamento. */
async function imprimirHistorico() {
  const periodo = obterPeriodoHistorico();
  if (!periodo) {
    return mostrarMensagem("mensagemHistorico",
      "Selecione o início do período (dia 26) do histórico.", "erro");
  }
  if (!historicoAtual || historicoAtual.periodo?.inicio !== periodo.inicio) {
    await buscarHistorico();
  }
  if (!historicoAtual || !historicoAtual.itens.length) {
    return mostrarMensagem("mensagemHistorico",
      "Nenhum lançamento neste período para gerar o PDF.", "erro");
  }
  const { itens, somaJornada, somaHe, somaTotal } = historicoAtual;
  const linhas = itens.map(({ lancamento: l, cru }) => `<tr>
      <td class="col-hora-dia">${escapeHTML(cru.entradaHora || "—")}<br>${escapeHTML(isoParaBRPonto(cru.entradaISO))}</td>
      <td class="col-hora-dia">${escapeHTML(cru.saidaHora || "—")}<br>${escapeHTML(isoParaBRPonto(cru.saidaISO))}${cru.multiDia ? "<br>multi-dia" : ""}</td>
      <td class="col-servico">${escapeHTML(l.servicoNavio || "Sem navio informado")}<br><em>${cru.fonte === "legado" ? "registro legado" : "lançamento original"}</em>${cru.multiDia && cru.diasAtravessados.length ? `<br>Atravessa ${cru.diasAtravessados.map((d) => escapeHTML(isoParaBRPonto(d))).join(" → ")}` : ""}</td>
      <td class="col-numero">${fmtMinutosPonto(cru.jornada)}h</td>
      <td class="col-numero">${fmtMinutosPonto(cru.he)}h</td>
      <td class="col-numero"><strong>${fmtMinutosPonto(cru.total)}h</strong></td>
    </tr>`).join("");
  document.getElementById("historicoPontoPrint").innerHTML = `
    <h1>⏰ Controle de Ponto — Histórico do lançamento original</h1>
    <p>Colaborador: ${escapeHTML(colaboradorAtual?.nome || "—")} · Matrícula: ${escapeHTML(colaboradorAtual?.codigo || "—")} · Período: ${escapeHTML(isoParaBRPonto(periodo.inicio))} a ${escapeHTML(isoParaBRPonto(periodo.fim))} · Emitido em ${escapeHTML(new Date().toLocaleString("pt-BR"))}</p>
    <p>Lançamento cru do colaborador (entrada/saída com hora e dia), sem a distribuição do cartão (P1/P2, teto, remanejamento e freelance seguem nas suas telas).</p>
    <table class="tabela-historico-ponto-print">
      <colgroup><col class="col-hora-dia"><col class="col-hora-dia"><col class="col-servico"><col class="col-numero"><col class="col-numero"><col class="col-numero"></colgroup>
      <thead><tr><th class="col-hora-dia">ENTRADA</th><th class="col-hora-dia">SAÍDA</th><th class="col-servico">SERVIÇO / NAVIO</th><th class="col-numero">JORNADA</th><th class="col-numero">H. EXTRAS</th><th class="col-numero">TOTAL</th></tr></thead>
      <tbody>${linhas}</tbody>
      <tfoot><tr><td colspan="3">TOTAL DO PERÍODO (${itens.length} lançamento(s))</td>
        <td class="col-numero">${fmtMinutosPonto(somaJornada)}h</td><td class="col-numero">${fmtMinutosPonto(somaHe)}h</td>
        <td class="col-numero"><strong>${fmtMinutosPonto(somaTotal)}h</strong></td></tr></tfoot>
    </table>`;
  window.print();
}

/* ============================================
   FERIADOS MANUAIS (item 3) — só o líder altera;
   colaborador só lê. API: GET/POST/PUT/DELETE
   /ponto/feriados (409 = data duplicada).
   ============================================ */
let feriadoEditandoId = null;

function ehLiderPonto() {
  return String(colaboradorAtual?.perfil || "").toUpperCase() === "LIDER";
}

function abrirFeriados() {
  document.getElementById("modalFeriados").classList.remove("hidden");
  document.getElementById("formFeriado").classList.toggle("hidden", !ehLiderPonto());
  document.getElementById("feriadosSub").textContent = ehLiderPonto()
    ? "Cadastre feriados locais/manuais da base. Dia de feriado trabalhado entra como hora extra."
    : "Feriados da base (somente leitura). Dia de feriado trabalhado entra como hora extra.";
  cancelarEdicaoFeriado();
  renderizarFeriados();
}

function renderizarFeriados() {
  const lista = document.getElementById("listaFeriados");
  const ordenados = [...feriados].sort((a, b) => a.dataISO.localeCompare(b.dataISO));
  if (!ordenados.length) {
    lista.innerHTML = '<p class="vazio">Nenhum feriado cadastrado.</p>';
    return;
  }
  lista.innerHTML = ordenados.map((f) => `
    <div class="feriado-item">
      <div class="feriado-info">
        <strong>${escapeHTML(f.data)}</strong>
        <span>${escapeHTML(f.nome || "Feriado")}</span>
        ${f.manual ? '<small class="feriado-tag">manual</small>' : ""}
      </div>
      ${ehLiderPonto() && f.manual ? `
      <div class="feriado-acoes">
        <button type="button" class="btn-icone" data-editar-feriado="${escapeHTML(f.id)}" title="Editar feriado" aria-label="Editar feriado de ${escapeHTML(f.data)}">✏️</button>
        <button type="button" class="btn-icone" data-excluir-feriado="${escapeHTML(f.id)}" title="Excluir feriado" aria-label="Excluir feriado de ${escapeHTML(f.data)}">🗑️</button>
      </div>` : ""}
    </div>`).join("");
  lista.querySelectorAll("[data-editar-feriado]").forEach((btn) => {
    btn.addEventListener("click", () => editarFeriado(btn.dataset.editarFeriado));
  });
  lista.querySelectorAll("[data-excluir-feriado]").forEach((btn) => {
    btn.addEventListener("click", () => excluirFeriado(btn.dataset.excluirFeriado));
  });
}

function editarFeriado(id) {
  const feriado = feriados.find((f) => String(f.id) === String(id));
  if (!feriado) return;
  feriadoEditandoId = feriado.id;
  document.getElementById("feriadoData").value = feriado.dataISO;
  document.getElementById("feriadoNome").value = feriado.nome || "";
  document.getElementById("btnSalvarFeriado").textContent = "Salvar feriado";
  document.getElementById("btnCancelarEdicaoFeriado").classList.remove("hidden");
  document.getElementById("feriadoNome").focus();
}

function cancelarEdicaoFeriado() {
  feriadoEditandoId = null;
  const data = document.getElementById("feriadoData");
  const nome = document.getElementById("feriadoNome");
  if (data) data.value = "";
  if (nome) nome.value = "";
  const btn = document.getElementById("btnSalvarFeriado");
  if (btn) btn.textContent = "Adicionar feriado";
  document.getElementById("btnCancelarEdicaoFeriado")?.classList.add("hidden");
}

function lancamentosNaData(dataISO) {
  const br = isoParaBRPonto(dataISO);
  return lancamentos.filter((l) => l.data === br).length;
}

async function salvarFeriado(event) {
  event.preventDefault();
  if (!ehLiderPonto()) return;
  const data = document.getElementById("feriadoData").value;
  const nome = document.getElementById("feriadoNome").value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    return mostrarMensagem("mensagemFeriados", "Informe a data do feriado.", "erro");
  }
  if (nome.length < 2) {
    return mostrarMensagem("mensagemFeriados", "Informe o nome do feriado.", "erro");
  }
  const afetados = lancamentosNaData(data);
  if (afetados > 0) {
    const ok = await confirmarModal("Recalcular lançamentos?",
      `Já existe lançamento em ${isoParaBRPonto(data)}. Ao salvar o feriado, ` +
      "as horas desse dia serão recalculadas como feriado (hora extra). Continuar?",
      "Salvar e recalcular");
    if (!ok) return;
  }
  const btn = document.getElementById("btnSalvarFeriado");
  btn.disabled = true;
  try {
    const res = feriadoEditandoId
      ? await chamarApi(`/ponto/feriados/${feriadoEditandoId}`, {
          method: "PUT", body: JSON.stringify({ data, nome }) })
      : await chamarApi("/ponto/feriados", {
          method: "POST", body: JSON.stringify({ data, nome }) });
    const totalAfetados = Number(res.lancamentosAfetados) || 0;
    cancelarEdicaoFeriado();
    await carregarTudo();
    renderizarFeriados();
    mostrarMensagem("mensagemFeriados",
      `✅ Feriado ${isoParaBRPonto(data)} salvo.` +
      (totalAfetados ? ` ${totalAfetados} lançamento(s) recalculado(s).` : ""),
      "sucesso");
  } catch (err) {
    mostrarMensagem("mensagemFeriados",
      err.status === 409
        ? `❌ Já existe um feriado em ${isoParaBRPonto(data)}. ${err.message}`
        : "❌ " + err.message,
      "erro");
  } finally {
    btn.disabled = false;
  }
}

async function excluirFeriado(id) {
  const feriado = feriados.find((f) => String(f.id) === String(id));
  if (!feriado) return;
  const afetados = lancamentosNaData(feriado.dataISO);
  const ok = await confirmarModal("Excluir feriado",
    `Excluir o feriado ${feriado.data} (${feriado.nome || "sem nome"})?` +
    (afetados ? " As horas lançadas nesse dia serão recalculadas como dia normal." : ""),
    "Excluir");
  if (!ok) return;
  try {
    const res = await chamarApi(`/ponto/feriados/${id}`, { method: "DELETE" });
    const totalAfetados = Number(res?.lancamentosAfetados) || 0;
    if (String(feriadoEditandoId) === String(id)) cancelarEdicaoFeriado();
    await carregarTudo();
    renderizarFeriados();
    mostrarMensagem("mensagemFeriados",
      "✅ Feriado excluído." +
      (totalAfetados ? ` ${totalAfetados} lançamento(s) recalculado(s).` : ""),
      "sucesso");
  } catch (err) {
    mostrarMensagem("mensagemFeriados", "❌ " + err.message, "erro");
  }
}
