import { CONFIG } from "./config.js";
import { exigirLogin, limparSessao } from "./auth.js";
import { mostrarMensagem, limparMensagem, renderizarPerfil } from "./ui.js";

const API_URL = CONFIG.API_EPI;

let colaboradorAtual = null;
let epis = [];
let itensParaConfirmar = [];

// ============================================
// INICIALIZAÇÃO
// ============================================
window.addEventListener("DOMContentLoaded", () => {
  colaboradorAtual = exigirLogin("../../index.html");
  if (!colaboradorAtual) return;

  renderizarPerfil(colaboradorAtual);
  carregarEpis();

  document.getElementById("btnEnviar").addEventListener("click", enviar);
  document.getElementById("btnHistorico").addEventListener("click", abrirHistorico);
  document.getElementById("btnSair").addEventListener("click", sair);
  document.getElementById("btnCancelarModal").addEventListener("click", fecharModal);
  document.getElementById("btnConfirmarEnvio").addEventListener("click", confirmarEnvio);
  document.getElementById("btnFecharHistorico").addEventListener("click", fecharHistorico);
});

// ============================================
// CARREGAR EPIs
// ============================================
async function carregarEpis() {
  try {
    const res = await fetch(`${API_URL}?acao=epis`).then(r => r.json());
    if (res.sucesso) renderEpis(res.epis);
    else mostrarMensagem("Erro ao carregar EPIs: " + res.erro, "erro");
  } catch (err) {
    mostrarMensagem("Erro ao carregar EPIs: " + err.message, "erro");
  }
}

function renderEpis(lista) {
  epis = lista;
  const container = document.getElementById("epiList");
  container.innerHTML = "";

  lista.forEach((epi, idx) => {
    const semEstoque = Number(epi.estoqueAtual) <= 0;
    const div = document.createElement("div");
    div.className = "epi-item" + (semEstoque ? " sem-estoque" : "");
    div.innerHTML = `
      <input type="checkbox" id="chk_${idx}" ${semEstoque ? "disabled" : ""}>
      <div class="epi-info">
        <span class="codigo">${epi.codigo}</span> - ${epi.nome}
        ${semEstoque 
          ? `<span class="badge-sem-estoque">SEM ESTOQUE</span>` 
          : `<span class="badge-estoque">Estoque: ${epi.estoqueAtual}</span>`}
      </div>
      <input type="number" id="qtd_${idx}" min="1" max="${semEstoque ? 0 : epi.estoqueAtual}" value="1" disabled>
    `;
    container.appendChild(div);

    document.getElementById(`chk_${idx}`).addEventListener("change", () => toggleQtd(idx));
  });
}

function toggleQtd(idx) {
  const chk = document.getElementById(`chk_${idx}`);
  const qtd = document.getElementById(`qtd_${idx}`);
  qtd.disabled = !chk.checked;
  if (chk.checked && (!qtd.value || qtd.value < 1)) qtd.value = 1;
}

// ============================================
// ENVIAR (ABRE MODAL DE CONFIRMAÇÃO)
// ============================================
function enviar() {
  if (!colaboradorAtual) return mostrarMensagem("Sessão expirada. Faça login novamente.", "erro");
  const tipo = document.getElementById("tipo").value;
  const itens = [];

  for (let idx = 0; idx < epis.length; idx++) {
    const epi = epis[idx];
    const chk = document.getElementById(`chk_${idx}`);
    const qtd = document.getElementById(`qtd_${idx}`);
    if (chk.checked) {
      const q = parseInt(qtd.value) || 0;
      if (q < 1 || q > 100) return mostrarMensagem(`Quantidade inválida para ${epi.codigo}.`, "erro");
      if (tipo === "Retirada" && q > (epi.estoqueAtual || 0)) {
        return mostrarMensagem(`Quantidade solicitada (${q}) maior que o estoque de ${epi.codigo} (${epi.estoqueAtual}).`, "erro");
      }
      itens.push({ codigo: epi.codigo, nome: epi.nome, quantidade: q });
    }
  }

  if (itens.length === 0) return mostrarMensagem("Selecione pelo menos um EPI.", "erro");

  itensParaConfirmar = itens;
  document.getElementById("modalTipo").textContent = tipo === "Retirada" ? "🔴 Retirada" : "🟢 Devolução";
  document.getElementById("modalColab").textContent = `${colaboradorAtual.nome} (Matrícula: ${colaboradorAtual.codigo})`;

  const tbody = document.getElementById("modalItens");
  tbody.innerHTML = "";
  itens.forEach(i => {
    tbody.innerHTML += `
      <tr>
        <td>${i.codigo}</td>
        <td>${i.nome}</td>
        <td style="text-align:center;"><strong>${i.quantidade}</strong></td>
      </tr>
    `;
  });

  document.getElementById("modalConfirmacao").classList.remove("hidden");
}

function fecharModal() {
  document.getElementById("modalConfirmacao").classList.add("hidden");
  itensParaConfirmar = [];
}

async function confirmarEnvio() {
  const tipo = document.getElementById("tipo").value;
  const btn = document.getElementById("btnConfirmarEnvio");
  btn.disabled = true;
  btn.textContent = "Enviando...";

  try {
    const payload = {
      tipo,
      codigoColaborador: colaboradorAtual.codigo,
      nomeColaborador: colaboradorAtual.nome,
      itens: itensParaConfirmar
    };
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    }).then(r => r.json());

    if (res.sucesso) {
      fecharModal();
      mostrarMensagem(`✅ Movimentação registrada! ID: ${res.idSubmissao}`, "sucesso");
      epis.forEach((_, idx) => {
        document.getElementById(`chk_${idx}`).checked = false;
        toggleQtd(idx);
      });
    } else {
      mostrarMensagem("❌ Erro: " + res.erro, "erro");
      fecharModal();
    }
  } catch (err) {
    mostrarMensagem("❌ Erro de conexão: " + err.message, "erro");
    fecharModal();
  } finally {
    btn.disabled = false;
    btn.textContent = "✅ Confirmar e Enviar";
  }
}

// ============================================
// HISTÓRICO
// ============================================
async function abrirHistorico() {
  if (!colaboradorAtual) return mostrarMensagem("Sessão expirada. Faça login novamente.", "erro");
  document.getElementById("histColabInfo").textContent =
    `${colaboradorAtual.nome} (Matrícula: ${colaboradorAtual.codigo})`;
  document.getElementById("histConteudo").innerHTML = `<p style="color:#777;">Carregando...</p>`;
  document.getElementById("modalHistorico").classList.remove("hidden");

  try {
    const res = await fetch(`${API_URL}?acao=historico&codigo=${encodeURIComponent(colaboradorAtual.codigo)}`).then(r => r.json());

    if (!res.sucesso || !res.historico || res.historico.length === 0) {
      document.getElementById("histConteudo").innerHTML = `<p style="color:#777;">Nenhuma movimentação registrada ainda.</p>`;
      return;
    }

    let html = `
      <table class="modal-tabela">
        <thead>
          <tr>
            <th>Data</th>
            <th>Tipo</th>
            <th>Itens</th>
            <th>ID</th>
          </tr>
        </thead>
        <tbody>
    `;
    res.historico.forEach(h => {
      const emoji = h.tipo === "Retirada" ? "🔴" : "🟢";
      html += `
        <tr>
          <td>${h.data}</td>
          <td>${emoji} ${h.tipo}</td>
          <td>${h.itens}</td>
          <td>${h.id}</td>
        </tr>
      `;
    });
    html += `</tbody></table>`;
    document.getElementById("histConteudo").innerHTML = html;
  } catch (err) {
    document.getElementById("histConteudo").innerHTML = `<p style="color:#c5221f;">Erro ao carregar histórico: ${err.message}</p>`;
  }
}

function fecharHistorico() {
  document.getElementById("modalHistorico").classList.add("hidden");
}

// ============================================
// SAIR / TROCAR COLABORADOR
// ============================================
function sair() {
  limparSessao();
  window.location.href = "../../index.html";
}