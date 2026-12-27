import { exigirLogin, apiFetch } from "./auth.js";
import { escapeHTML, mostrarMensagem } from "./ui.js";

/* Folha de ponto freelance no modelo da empresa:
   título cinza centralizado, EMPRESA/FUNCIONÁRIO/PERÍODO (cinza) e
   tabela DIA | HORÁRIO | LOCAL | SERVIÇO E NAVIO com uma linha por
   dia do período 26–25, preenchida com os dados freelance da API.
   GET /ponto/freelance -> { freelance: [{ periodo_inicio_iso,
   periodo_fim_iso, data_ref_iso, horario_formatado, local,
   servico_navio }] } (campos alternativos aceitos por segurança). */

let colaboradorAtual = null;
let freelances = [];
let periodoApi = null;

function isoValido(iso) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(iso || "").slice(0, 10))
    ? String(iso).slice(0, 10) : "";
}

function isoParaBR(iso) {
  const v = isoValido(iso);
  if (!v) return "—";
  const [ano, mes, dia] = v.split("-");
  return `${dia}/${mes}/${ano}`;
}

function paraISO(data) {
  const p = (n) => String(n).padStart(2, "0");
  return `${data.getFullYear()}-${p(data.getMonth() + 1)}-${p(data.getDate())}`;
}

/* Período 26–25 que contém a data informada. */
function periodoDaData(data) {
  const inicio = data.getDate() >= 26
    ? new Date(data.getFullYear(), data.getMonth(), 26)
    : new Date(data.getFullYear(), data.getMonth() - 1, 26);
  const fim = new Date(inicio.getFullYear(), inicio.getMonth() + 1, 25);
  return { inicio: paraISO(inicio), fim: paraISO(fim) };
}

function diasDoPeriodo(inicioISO, fimISO) {
  const dias = [];
  const atual = new Date(`${inicioISO}T12:00:00`);
  const fim = new Date(`${fimISO}T12:00:00`);
  while (atual <= fim && dias.length < 62) {
    dias.push(paraISO(atual));
    atual.setDate(atual.getDate() + 1);
  }
  return dias;
}

window.addEventListener("DOMContentLoaded", async () => {
  colaboradorAtual = exigirLogin("../../index.html");
  if (!colaboradorAtual) return;
  document.getElementById("btnImprimir")
    .addEventListener("click", () => window.print());
  await carregarFreelance();
});

async function carregarFreelance() {
  try {
    const res = await apiFetch("/ponto/freelance");
    const lista = res.freelance || res.freelances || res.itens || [];
    freelances = lista.map((f) => ({
      periodoInicio: isoValido(f.periodo_inicio_iso || f.periodoInicioIso || f.periodo_inicio),
      periodoFim: isoValido(f.periodo_fim_iso || f.periodoFimIso || f.periodo_fim),
      dataRef: isoValido(f.data_ref_iso || f.dataRefIso || f.data_iso || f.data),
      horario: f.horario_formatado || f.horario || "",
      minutos: Number.isFinite(f.minutos) ? f.minutos : null,
      local: f.local || "",
      servicoNavio: f.servico_navio || f.servicoNavio || "",
    })).filter((f) => f.dataRef);
    const inicioApi = isoValido(res.periodo_inicio_iso || res.periodoInicioIso
      || res.periodo?.inicio_iso || res.periodo?.inicio);
    const fimApi = isoValido(res.periodo_fim_iso || res.periodoFimIso
      || res.periodo?.fim_iso || res.periodo?.fim);
    periodoApi = inicioApi && fimApi ? { inicio: inicioApi, fim: fimApi } : null;
    renderizar();
  } catch (err) {
    renderizar();
    mostrarMensagem("mensagemRelatorio",
      "❌ Não foi possível carregar a folha freelance: " + err.message, "erro");
  }
}

/* Agrupa por período (26–25): uma folha A4 por período com lançamento;
   sem lançamento, folha em branco do período atual. */
function periodosParaRenderizar() {
  const mapa = new Map();
  for (const f of freelances) {
    const periodo = (f.periodoInicio && f.periodoFim
      && f.periodoInicio !== f.periodoFim)
      ? { inicio: f.periodoInicio, fim: f.periodoFim }
      : periodoDaData(new Date(`${f.dataRef}T12:00:00`));
    const chave = `${periodo.inicio}_${periodo.fim}`;
    if (!mapa.has(chave)) mapa.set(chave, { ...periodo, porDia: new Map() });
    const grupo = mapa.get(chave);
    if (!grupo.porDia.has(f.dataRef)) grupo.porDia.set(f.dataRef, []);
    grupo.porDia.get(f.dataRef).push(f);
  }
  if (!mapa.size) {
    const periodo = periodoApi || periodoDaData(new Date());
    mapa.set(`${periodo.inicio}_${periodo.fim}`, { ...periodo, porDia: new Map() });
  }
  return [...mapa.values()].sort((a, b) => a.inicio.localeCompare(b.inicio));
}

/* Coluna HORARIO: dia da semana abreviado + " - " + total de hora
   extra freelance do dia, ex. "Sáb. - 09:00", sem intervalo
   entrada-saida. Linha antiga so com total ("13:00") ou com dia
   por extenso ("Sábado - 3:00") recupera o dia abreviado pela
   data da linha; com minutos da API, o total vem dos minutos. */
const DIA_ABREVIADO = ["Dom.", "Seg.", "Ter.", "Qua.", "Qui.", "Sex.", "Sáb."];

function normalizarHorario(f, diaISO) {
  const dataRef = isoValido(f?.dataRef) || isoValido(diaISO);
  const abreviado = dataRef
    ? DIA_ABREVIADO[new Date(`${dataRef}T12:00:00`).getDay()] : "";
  const formatar = (minutos) => {
    const m = Math.max(0, Math.round(minutos));
    const total = `${String(Math.floor(m / 60)).padStart(2, "0")}:`
      + String(m % 60).padStart(2, "0");
    return abreviado ? `${abreviado} - ${total}` : total;
  };
  if (Number.isFinite(f?.minutos)) return formatar(f.minutos);
  const texto = String(f?.horario || "").trim();
  const total = /^(?:(?:Domingo|Segunda|Terça|Quarta|Quinta|Sexta|Sábado|Dom\.|Seg\.|Ter\.|Qua\.|Qui\.|Sex\.|Sáb\.)\s*-\s*)?(\d+):(\d{2})$/.exec(texto);
  if (total) return formatar((+total[1]) * 60 + (+total[2]));
  return texto;
}

function celula(valores) {
  return valores.map((v) => escapeHTML(v || "")).join("<br>");
}

function renderizar() {
  const container = document.getElementById("freelaContainer");
  container.innerHTML = periodosParaRenderizar().map((periodo) => {
    const linhas = diasDoPeriodo(periodo.inicio, periodo.fim).map((diaISO) => {
      const doDia = periodo.porDia.get(diaISO) || [];
      return `<tr>
        <td class="col-dia">${escapeHTML(isoParaBR(diaISO))}</td>
        <td class="col-horario horario">${celula(doDia.map((f) => normalizarHorario(f, diaISO)))}</td>
        <td class="col-local">${celula(doDia.map((f) => f.local))}</td>
        <td class="col-servico">${celula(doDia.map((f) => f.servicoNavio))}</td>
      </tr>`;
    }).join("");
    return `<section class="page">
      <div class="cabecalho-freela">
        <h1>FOLHA DE PONTO-SERVIÇOS FREELANCER</h1>
        <div class="row"><strong>EMPRESA:</strong>&nbsp;EQUATORIAL MARITIME</div>
        <div class="row"><strong>FUNCIONÁRIO:</strong>&nbsp;${escapeHTML(colaboradorAtual?.nome || "—")}</div>
        <div class="row periodo"><strong>PERÍODO:</strong>&nbsp;${escapeHTML(isoParaBR(periodo.inicio))} A ${escapeHTML(isoParaBR(periodo.fim))}</div>
      </div>
      <table class="freela">
        <thead><tr>
          <th class="col-dia">DIA</th>
          <th class="col-horario">HORÁRIO</th>
          <th class="col-local">LOCAL</th>
          <th class="col-servico">SERVIÇO E NAVIO</th>
        </tr></thead>
        <tbody>${linhas}</tbody>
      </table>
    </section>`;
  }).join("");
}
