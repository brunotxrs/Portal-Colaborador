import { CONFIG } from "./config.js";
import { exigirLogin } from "./auth.js";

const API_URL = CONFIG.API_PONTO;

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
    const base = encodeURIComponent(colaboradorAtual.base || "");
    const res = await fetch(`${API_URL}?acao=listarFreelance&codigo=${encodeURIComponent(colaboradorAtual.codigo)}&base=${base}`).then(r => r.json());
    freelances = (res.sucesso && res.freelance) ? res.freelance : [];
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
        <td class="col-dia">${f.dataRef}</td>
        <td class="col-horario horario">${f.horario}</td>
        <td class="col-local">${f.local || ""}</td>
        <td class="col-servico">${f.servicoNavio || ""}</td>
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
        <span><strong>FUNCIONÁRIO:</strong> <span class="nome-colab">${colaboradorAtual.nome}</span></span>
      </div>
      <div class="row">
        <span><strong>PERÍODO:</strong> ${periodoInicio} à ${periodoFim}</span>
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