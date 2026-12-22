import { CONFIG } from "./config.js";
import { exigirLogin, limparSessao } from "./auth.js";
import { mostrarMensagem, limparMensagem, renderizarPerfil, escapeHTML } from "./ui.js";

const API_URL = CONFIG.API_EPI;

let colaboradorAtual = null;
let epis = [];
let itensParaConfirmar = [];

window.addEventListener("DOMContentLoaded", () => {
  colaboradorAtual = exigirLogin("../../index.html");
  if (!colaboradorAtual) return;

  renderizarPerfil(colaboradorAtual);
  carregarEpis();

  document.getElementById("btnEnviar").addEventListener("click", enviar);
  document.getElementById("btnHistorico").addEventListener("click", abrirHistorico);
  document.getElementById("btnCancelarModal").addEventListener("click", fecharModal);
  document.getElementById("btnConfirmarEnvio").addEventListener("click", confirmarEnvio);
  document.getElementById("btnFecharHistorico").addEventListener("click", fecharHistorico);

  // 🔁 Ao trocar o tipo (Retirada/Devolução), re-renderiza a lista
  const selTipo = document.getElementById("tipo");
  if (selTipo) {
    selTipo.addEventListener("change", () => {
      limparMensagem("mensagem");
      renderEpis(epis);
    });
  }
});

async function carregarEpis() {
  try {
    const base = encodeURIComponent(colaboradorAtual.base || "");
    // no-store + _t evita cache do navegador e garante estoque atualizado
    const url = `${API_URL}?acao=epis&base=${base}&_t=${Date.now()}`;
    const res = await fetch(url, { cache: "no-store" }).then(r => r.json());

    if (res.sucesso) {
      epis = res.epis || [];
      renderEpis(epis);
    } else {
      mostrarMensagem("mensagem", "Erro ao carregar EPIs: " + (res.erro || "desconhecido"), "erro");
    }
  } catch (err) {
    mostrarMensagem("mensagem", "Erro ao carregar EPIs: " + err.message, "erro");
  }
}

function renderEpis(lista) {
  epis = lista;
  const tipo = document.getElementById("tipo").value;
  const ehDevolucao = tipo === "Devolução";
  const container = document.getElementById("epiList");
  container.innerHTML = "";

  lista.forEach((epi, idx) => {
    const estoque = Number(epi.estoqueAtual) || 0;
    const semEstoque = estoque <= 0;

    // RETIRADA: bloqueia quem está sem estoque.
    // DEVOLUÇÃO: habilita todos (mesmo com estoque 0).
    const bloqueado = !ehDevolucao && semEstoque;

    const div = document.createElement("div");
    // A classe visual .sem-estoque só entra quando REALMENTE bloqueado (Retirada).
    // Na Devolução com estoque 0 o item fica clicável e com aparência normal,
    // mas ainda mostra o badge "SEM ESTOQUE" para informar.
    div.className = "epi-item" + (bloqueado ? " sem-estoque" : "");
    div.innerHTML = `
      <input type="checkbox" id="chk_${idx}" ${bloqueado ? "disabled" : ""}>
      <div class="epi-info">
        <span class="codigo">${escapeHTML(epi.codigo)}</span> - ${escapeHTML(epi.nome)}
        ${semEstoque
          ? `<span class="badge-sem-estoque">SEM ESTOQUE</span>`
          : `<span class="badge-estoque">Estoque: ${estoque}</span>`}
      </div>
      <input type="number" id="qtd_${idx}" min="1" max="${semEstoque ? 1 : estoque}" value="1" disabled>
    `;
    container.appendChild(div);

    const chk = document.getElementById(`chk_${idx}`);
    chk.disabled = bloqueado;
    if (!bloqueado) {
      chk.addEventListener("change", () => toggleQtd(idx));
    }
  });
}

function toggleQtd(idx) {
  const chk = document.getElementById(`chk_${idx}`);
  const qtd = document.getElementById(`qtd_${idx}`);
  if (!chk || !qtd) return;
  qtd.disabled = !chk.checked;
  if (chk.checked && (!qtd.value || qtd.value < 1)) qtd.value = 1;
}

function enviar() {
  if (!colaboradorAtual) return mostrarMensagem("mensagem", "Sessão expirada. Faça login novamente.", "erro");
  const tipo = document.getElementById("tipo").value;
  const itens = [];

  for (let idx = 0; idx < epis.length; idx++) {
    const epi = epis[idx];
    const chk = document.getElementById(`chk_${idx}`);
    const qtd = document.getElementById(`qtd_${idx}`);
    if (chk && chk.checked) {
      const q = parseInt(qtd.value) || 0;
      if (q < 1 || q > 100) return mostrarMensagem("mensagem", `Quantidade inválida para ${epi.codigo}.`, "erro");
      if (tipo === "Retirada" && q > (epi.estoqueAtual || 0)) {
        return mostrarMensagem("mensagem", `Quantidade solicitada (${q}) maior que o estoque de ${epi.codigo} (${epi.estoqueAtual}).`, "erro");
      }
      itens.push({ codigo: epi.codigo, nome: epi.nome, quantidade: q });
    }
  }

  if (itens.length === 0) return mostrarMensagem("mensagem", "Selecione pelo menos um EPI.", "erro");

  itensParaConfirmar = itens;
  document.getElementById("modalTipo").textContent = tipo === "Retirada" ? "🔴 Retirada" : "🟢 Devolução";
  document.getElementById("modalColab").textContent = `${colaboradorAtual.nome} (Matrícula: ${colaboradorAtual.codigo})`;

  const tbody = document.getElementById("modalItens");
  tbody.innerHTML = "";
  itens.forEach(i => {
    tbody.innerHTML += `
      <tr>
        <td>${escapeHTML(i.codigo)}</td>
        <td>${escapeHTML(i.nome)}</td>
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
      itens: itensParaConfirmar,
      base: colaboradorAtual.base
    };
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    }).then(r => r.json());

    if (res.sucesso) {
      fecharModal();
      mostrarMensagem("mensagem", `✅ Movimentação registrada! ID: ${res.idSubmissao}`, "sucesso");

      // 🔄 Recarrega EPIs do backend (sem cache) para refletir o novo estoque
      await carregarEpis();
    } else {
      mostrarMensagem("mensagem", "❌ Erro: " + (res.erro || "desconhecido"), "erro");
      fecharModal();
    }
  } catch (err) {
    mostrarMensagem("mensagem", "❌ Erro de conexão: " + err.message, "erro");
    fecharModal();
  } finally {
    btn.disabled = false;
    btn.textContent = "✅ Confirmar e Enviar";
  }
}

async function abrirHistorico() {
  if (!colaboradorAtual) return mostrarMensagem("mensagem", "Sessão expirada. Faça login novamente.", "erro");
  document.getElementById("histColabInfo").textContent =
    `${colaboradorAtual.nome} (Matrícula: ${colaboradorAtual.codigo})`;
  document.getElementById("histConteudo").innerHTML = `<p style="color:#777;">Carregando...</p>`;
  document.getElementById("modalHistorico").classList.remove("hidden");

  try {
    const base = encodeURIComponent(colaboradorAtual.base || "");
    const url = `${API_URL}?acao=historico&codigo=${encodeURIComponent(colaboradorAtual.codigo)}&base=${base}&_t=${Date.now()}`;
    const res = await fetch(url, { cache: "no-store" }).then(r => r.json());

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
          <td>${escapeHTML(h.data)}</td>
          <td>${emoji} ${escapeHTML(h.tipo)}</td>
          <td>${escapeHTML(h.itens)}</td>
          <td>${escapeHTML(h.id)}</td>
        </tr>
      `;
    });
    html += `</tbody></table>`;
    document.getElementById("histConteudo").innerHTML = html;
  } catch (err) {
    document.getElementById("histConteudo").innerHTML = `<p style="color:#c5221f;">Erro ao carregar histórico: ${escapeHTML(err.message)}</p>`;
  }
}

function fecharHistorico() {
  document.getElementById("modalHistorico").classList.add("hidden");
}

function sair() {
  limparSessao();
  window.location.href = "../../index.html";
}