import { CONFIG } from "./config.js";
import { exigirLogin } from "./auth.js";
import { escapeHTML } from "./ui.js";

async function chamarApi(caminho, opcoes = {}, tentativa = 0) {
  let res;
  try {
    res = await fetch(`${CONFIG.API_BASE}${caminho}`, {
      ...opcoes,
      headers: {
        ...(opcoes.body ? { "Content-Type": "application/json" } : {}),
        Authorization: `Bearer ${colaboradorAtual.token}`,
        ...(opcoes.headers || {}),
      },
    });
  } catch (err) {
    if (tentativa < 1) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      return chamarApi(caminho, opcoes, tentativa + 1);
    }
    throw new Error("API acordando ou sem conexão. Aguarde alguns segundos e tente novamente.");
  }
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(dados.mensagem || dados.erro || `Erro ${res.status}`);
  return dados;
}

function isoParaBRPonto(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ""))) return "";
  const [ano, mes, dia] = String(iso).split("-");
  return `${dia}/${mes}/${ano}`;
}

function fmtMinutosPonto(min) {
  const m = Math.max(0, Math.round(Number(min) || 0));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

function mapearJornada(j) {
  if (!j) return null;
  return {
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
    remanejarPara: destinos.join(", "),
    observacao: l.observacao || "",
  };
}

function mapearFeriado(f) {
  return { data: isoParaBRPonto(f.data), descricao: f.descricao || "" };
}

let colaboradorAtual = null;
let jornada = null;
let feriados = [];
let lancamentos = [];

window.addEventListener("DOMContentLoaded", async () => {
  colaboradorAtual = exigirLogin("../../index.html");
  if (!colaboradorAtual) return;

  document.getElementById("btnImprimir").addEventListener("click", () => window.print());

  const params = new URLSearchParams(window.location.search);
  const mesParam = params.get("mes");

  const hoje = new Date();
  let ano, mes;
  if (mesParam && /^\d{4}-\d{2}$/.test(mesParam)) {
    [ano, mes] = mesParam.split("-").map(Number);
  } else {
    ano = hoje.getFullYear();
    mes = hoje.getMonth() + 1;
  }

  await carregarDados(ano, mes);
});

async function carregarDados(ano, mes) {
  try {
    const [jRes, pRes, fRes] = await Promise.all([
      chamarApi("/ponto/jornada"),
      chamarApi("/ponto/lancamentos"),
      chamarApi("/ponto/feriados")
    ]);

    jornada = mapearJornada(jRes.jornada);
    lancamentos = (pRes.lancamentos || []).map(mapearLancamento);
    feriados = (fRes.feriados || []).map(mapearFeriado);

    renderizarEspelho(ano, mes);
  } catch (err) {
    const el = document.getElementById("mensagemRelatorio");
    el.textContent = "❌ Erro: " + err.message;
    el.className = "mensagem erro";
  }
}

function renderizarEspelho(ano, mes) {
  const container = document.getElementById("espelhoContainer");
  container.innerHTML = "";

  const mesAnt = mes === 1 ? 12 : mes - 1;
  const anoAnt = mes === 1 ? ano - 1 : ano;

  const inicio = new Date(anoAnt, mesAnt - 1, 26);
  const fim = new Date(ano, mes - 1, 25);

  const dias = gerarDiasPeriodo(inicio, fim);

  const sec = document.createElement("section");
  sec.className = "page";

  const mesNome = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"][mes - 1];
  const mesAntNome = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"][mesAnt - 1];

  const periodoTexto = `26/${String(mesAnt).padStart(2,"0")}/${anoAnt} a 25/${String(mes).padStart(2,"0")}/${ano} (${mesAntNome}/${mesNome})`;

  const horarioTexto = jornada
    ? `SEGUNDA A SEXTA: ${escapeHTML(jornada.segSexEntrada)}–${escapeHTML(jornada.segSexSaida)} COM ${Math.floor((jornada.intervaloPadraoMin||120)/60)}H DE INTERVALO DE ALMOÇO · SÁBADO, DOMINGO E FERIADOS: EXTRA 100% (TETO ${Math.floor((jornada.limiteFdsFeriadoMin || 600) / 60)}H/DIA)`
    : "—";

  let linhasHTML = "";
  dias.forEach(dia => {
    const dataStr = `${String(dia.getDate()).padStart(2,"0")}/${String(dia.getMonth()+1).padStart(2,"0")}/${dia.getFullYear()}`;
    const diaSem = ["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"][dia.getDay()];
    const feriado = feriados.find(f => f.data === dataStr);
    let tipo = "Normal";
    if (feriado) tipo = "Feriado";
    else if (dia.getDay() === 0) tipo = "Domingo";
    else if (dia.getDay() === 6) tipo = "Sabado";

    const lanc = lancamentos.find(l => l.data === dataStr);

    linhasHTML += `
      <tr class="tipo-${tipo}">
        <td class="col-dia">
          <div class="dia-num">${dia.getDate()}</div>
          <div class="dia-sem">${diaSem}</div>
        </td>
        <td class="col-normal">${lanc && lanc.entrada1 ? escapeHTML(lanc.entrada1) : "-"}</td>
        <td class="col-normal">${lanc && lanc.saida1 ? escapeHTML(lanc.saida1) : "-"}</td>
        <td class="col-normal">${lanc && lanc.entrada2 ? escapeHTML(lanc.entrada2) : "-"}</td>
        <td class="col-normal">${lanc && lanc.saida2 ? escapeHTML(lanc.saida2) : "-"}</td>
        <td class="col-just">${lanc && lanc.servicoNavio ? escapeHTML(lanc.servicoNavio) : ""}</td>
        <td class="col-nao-int">${lanc && lanc.naoIntervalo === "Sim" ? "X" : ""}</td>
        <td class="col-hora">${lanc && lanc.hDiaria && lanc.hDiaria !== "0:00" ? escapeHTML(lanc.hDiaria) : "-"}</td>
        <td class="col-hora">${lanc && lanc.extras && lanc.extras !== "0:00" ? escapeHTML(lanc.extras) : "-"}</td>
        <td class="col-hora">${lanc && lanc.p1 && lanc.p1 !== "0:00" ? escapeHTML(lanc.p1) : "-"}</td>
        <td class="col-hora">${lanc && lanc.p2 && lanc.p2 !== "0:00" ? escapeHTML(lanc.p2) : "-"}</td>
        <td class="col-hora">${lanc ? (lanc.naoIntervalo === "Sim" ? "N/I" : escapeHTML(lanc.intervalo || "-")) : "-"}</td>
      </tr>
    `;
  });

  const nomeColab = colaboradorAtual.nome || "—";
  const perfilColab = colaboradorAtual.funcao || colaboradorAtual.perfil || "";

  sec.innerHTML = `
    <div class="cabecalho-espelho">
      <div class="linha">
        <span><strong>FUNCIONÁRIO:</strong> ${escapeHTML(nomeColab)}${perfilColab ? ` — FUNÇÃO: ${escapeHTML(perfilColab)}` : ""}</span>
        <span>HORÁRIO: ${horarioTexto}</span>
      </div>
      <div class="periodo">CARTÃO PONTO - ${periodoTexto}</div>
    </div>

    <table class="espelho">
      <thead>
        <tr>
          <th rowspan="2" class="col-dia">DIA</th>
          <th colspan="4">HORÁRIO NORMAL</th>
          <th rowspan="2" class="col-just">JUSTIFICATIVA DO HORÁRIO EXTRA</th>
          <th rowspan="2" class="col-nao-int">[X] PARA NÃO INTERVALO</th>
          <th rowspan="2" class="col-hora">H. DIÁRIA</th>
          <th rowspan="2" class="col-hora">Total Horas Extras</th>
          <th rowspan="2" class="col-hora">P1 - Hora</th>
          <th rowspan="2" class="col-hora">P2 - Hora</th>
          <th rowspan="2" class="col-hora">INT - Hora</th>
        </tr>
        <tr>
          <th class="col-normal">ENTRADA</th>
          <th class="col-normal">SAÍDA</th>
          <th class="col-normal">ENTRADA</th>
          <th class="col-normal">SAÍDA</th>
        </tr>
      </thead>
      <tbody>
        ${linhasHTML}
      </tbody>
    </table>

    <div class="legenda">
      <div class="item"><div class="box" style="background:#ffff00;"></div> DOMINGO</div>
      <div class="item"><div class="box" style="background:#ff8a80;"></div> FERIADOS</div>
      <div class="item"><div class="box" style="background:#000;"></div> FOLGA</div>
      <div class="item"><div class="box" style="background:#ff4500;"></div> AJUSTE NECESSÁRIO</div>
    </div>
  `;

  container.appendChild(sec);
}

function gerarDiasPeriodo(inicio, fim) {
  const dias = [];
  const cursor = new Date(inicio);
  while (cursor <= fim) {
    dias.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return dias;
}