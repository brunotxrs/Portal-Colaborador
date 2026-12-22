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
let freelances = [];

window.addEventListener("DOMContentLoaded", async () => {
  colaboradorAtual = exigirLogin("../../index.html");
  if (!colaboradorAtual) return;

  document.getElementById("btnImprimir").addEventListener("click", () => window.print());

  await carregarFreelance();
});

async function carregarFreelance() {
  try {
    const res = await chamarApi("/ponto/freelance");
    freelances = (res.freelance || []).map(f => ({
      periodoInicio: isoParaBRPonto(f.periodo_inicio_iso),
      periodoFim: isoParaBRPonto(f.periodo_fim_iso),
      dataRef: isoParaBRPonto(f.data_ref_iso),
      horario: f.horario_formatado || "",
      local: f.local || "",
      servicoNavio: f.servico_navio || "",
    }));
    renderizar();
  } catch (err) {
    const el = document.getElementById("mensagemRelatorio");
    el.textContent = "❌ Erro: " + err.message;
    el.className = "mensagem erro";
  }
}

function renderizar() {
  const container = document.getElementById("freelaContainer");
  container.innerHTML = "";

  let periodoInicio = "—";
  let periodoFim = "—";
  if (freelances.length > 0) {
    periodoInicio = freelances[0].dataRef || "—";
    periodoFim = freelances[freelances.length - 1].dataRef || "—";
  }

  const sec = document.createElement("section");
  sec.className = "page";

  let linhas = "";
  freelances.forEach(f => {
    linhas += `
      <tr>
        <td class="col-dia">${escapeHTML(f.dataRef)}</td>
        <td class="col-horario horario">${escapeHTML(f.horario)}</td>
        <td class="col-local">${escapeHTML(f.local || "")}</td>
        <td class="col-servico">${escapeHTML(f.servicoNavio || "")}</td>
      </tr>
    `;
  });

  sec.innerHTML = `
    <div class="cabecalho-freela">
      <h1>Folha de Ponto Serviços Freelance</h1>
      <div class="row">
        <span><strong>EMPRESA:</strong> EQUATORIAL MARITIME SERVIÇOS LTDA-ME</span>
      </div>
      <div class="row">
        <span><strong>FUNCIONÁRIO:</strong> <span class="nome-colab">${escapeHTML(colaboradorAtual.nome)}</span></span>
      </div>
      <div class="row">
        <span><strong>PERÍODO:</strong> ${escapeHTML(periodoInicio)} à ${escapeHTML(periodoFim)}</span>
      </div>
    </div>

    <table class="freela">
      <thead>
        <tr>
          <th class="col-dia">DIA</th>
          <th class="col-horario">HORÁRIO</th>
          <th class="col-local">LOCAL</th>
          <th class="col-servico">SERVIÇO E NAVIO</th>
        </tr>
      </thead>
      <tbody>
        ${linhas || `<tr><td colspan="4">Nenhum lançamento de freelance.</td></tr>`}
      </tbody>
    </table>
  `;

  container.appendChild(sec);
}