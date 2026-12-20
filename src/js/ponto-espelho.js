import { CONFIG } from "./config.js";
import { exigirLogin } from "./auth.js";

const API_URL = CONFIG.API_PONTO;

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
    const base = encodeURIComponent(colaboradorAtual.base || "");
    const [jRes, pRes, fRes] = await Promise.all([
      fetch(`${API_URL}?acao=obterJornada&codigo=${encodeURIComponent(colaboradorAtual.codigo)}&base=${base}`).then(r => r.json()),
      fetch(`${API_URL}?acao=listarPontoMes&codigo=${encodeURIComponent(colaboradorAtual.codigo)}&base=${base}`).then(r => r.json()),
      fetch(`${API_URL}?acao=listarFeriados&base=${base}`).then(r => r.json())
    ]);

    jornada = jRes.sucesso ? jRes.jornada : null;
    lancamentos = (pRes.sucesso && pRes.ponto) ? pRes.ponto : [];
    feriados = (fRes.sucesso && fRes.feriados) ? fRes.feriados : [];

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
    ? `SEGUNDA A SEXTA: ${jornada.segSexEntrada}–${jornada.segSexSaida} COM ${Math.floor((jornada.intervaloPadraoMin||120)/60)}H DE INTERVALO DE ALMOÇO · SÁBADO, DOMINGO E FERIADOS: EXTRA 100% (TETO 10H/DIA)`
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
        <td class="col-normal">${lanc && lanc.entrada1 ? lanc.entrada1 : "-"}</td>
        <td class="col-normal">${lanc && lanc.saida1 ? lanc.saida1 : "-"}</td>
        <td class="col-normal">${lanc && lanc.entrada2 ? lanc.entrada2 : "-"}</td>
        <td class="col-normal">${lanc && lanc.saida2 ? lanc.saida2 : "-"}</td>
        <td class="col-just">${lanc && lanc.servicoNavio ? lanc.servicoNavio : ""}</td>
        <td class="col-nao-int">${lanc && lanc.naoIntervalo === "Sim" ? "X" : ""}</td>
        <td class="col-hora">${lanc && lanc.hDiaria && lanc.hDiaria !== "0:00" ? lanc.hDiaria : "-"}</td>
        <td class="col-hora">${lanc && lanc.extras && lanc.extras !== "0:00" ? lanc.extras : "-"}</td>
        <td class="col-hora">${lanc && lanc.p1 && lanc.p1 !== "0:00" ? lanc.p1 : "-"}</td>
        <td class="col-hora">${lanc && lanc.p2 && lanc.p2 !== "0:00" ? lanc.p2 : "-"}</td>
        <td class="col-hora">${lanc ? (lanc.naoIntervalo === "Sim" ? "N/I" : lanc.intervalo || "-") : "-"}</td>
      </tr>
    `;
  });

  const nomeColab = colaboradorAtual.nome || "—";
  const perfilColab = colaboradorAtual.perfil || "";

  sec.innerHTML = `
    <div class="cabecalho-espelho">
      <div class="linha">
        <span><strong>FUNCIONÁRIO:</strong> ${nomeColab}${perfilColab ? ` — FUNÇÃO: ${perfilColab}` : ""}</span>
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