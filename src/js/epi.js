import { exigirLogin, encerrarSessao, apiFetch } from "./auth.js";
import { mostrarMensagem, limparMensagem, renderizarPerfil, escapeHTML, mostrarAvisoOperador, comEnvioNavio, formatarDataHoraLocal } from "./ui.js";

/* Chamada central (auth.js): 401 -> login, spinner, retry de rede. */
async function chamarApi(caminho, opcoes = {}) {
  return apiFetch(caminho, opcoes);
}

let colaboradorAtual = null;
let epis = [];
let itensParaConfirmar = [];
let idSubmissaoPendente = ""; // reutilizado no retry: nao duplica (item 6)

window.addEventListener("DOMContentLoaded", () => {
  colaboradorAtual = exigirLogin("../../index.html");
  if (!colaboradorAtual) return;

  renderizarPerfil(colaboradorAtual);
  if (colaboradorAtual.perfil !== "LIDER") {
    setTimeout(() => mostrarAvisoOperador(
      "Precisa excluir algum dado? Fale com seu líder. 👷", { modulo: "EPI" }), 800);
  }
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
    const res = await chamarApi("/epi");
    epis = res.epis || [];
    renderEpis(epis);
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
    // Na Devolução os badges de estoque ficam invisíveis (não fazem sentido).
    div.className = "epi-item" + (bloqueado ? " sem-estoque" : "");
    div.innerHTML = `
      <input type="checkbox" id="chk_${idx}" ${bloqueado ? "disabled" : ""}>
      <div class="epi-info">
        <span class="codigo">${escapeHTML(epi.codigo)}</span> - ${escapeHTML(epi.nome)}
        ${ehDevolucao ? "" : (semEstoque
          ? `<span class="badge-sem-estoque">SEM ESTOQUE</span>`
          : `<span class="badge-estoque">Estoque: ${estoque}</span>`)}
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
  document.getElementById("modalAvisoDevolucao")?.classList.toggle("hidden", tipo !== "Devolução");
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

  const btn = document.getElementById("btnConfirmarEnvio");
  btn.disabled = false;
  btn.textContent = "✅ Confirmar e Enviar";
  document.getElementById("modalConfirmacao").classList.remove("hidden");
}

function fecharModal() {
  document.getElementById("modalConfirmacao").classList.add("hidden");
  itensParaConfirmar = [];
  idSubmissaoPendente = "";
}

async function confirmarEnvio() {
  const tipo = document.getElementById("tipo").value;
  const btn = document.getElementById("btnConfirmarEnvio");
  if (btn.disabled) return;
  btn.disabled = true;
  btn.textContent = "Enviando...";
  if (!idSubmissaoPendente) {
    idSubmissaoPendente = crypto.randomUUID().slice(0, 8).toUpperCase();
  }

  try {
    const res = await comEnvioNavio(() => chamarApi("/epi/movimentacoes", {
      method: "POST",
      semRetry: true,
      body: JSON.stringify({
        tipo: tipo === "Devolução" ? "Devolucao" : tipo,
        itens: itensParaConfirmar.map((i) => ({ codigo: i.codigo, quantidade: i.quantidade })),
        idSubmissao: idSubmissaoPendente,
      }),
    }), "Enviando relatório...");
    fecharModal();
    mostrarMensagem("mensagem",
      `✅ Movimentação registrada! ID: ${res.idSubmissao}` +
      (res.email?.enviado ? " ✅ E-mail enviado com sucesso!"
        : res.email && !res.email.enviado
          ? " E-mail não enviado: líder precisa habilitar o e-mail da base." : ""),
      "sucesso");
    await carregarEpis();
  } catch (err) {
    // Modal fica aberto p/ tentar de novo com o mesmo idSubmissao.
    mostrarMensagem("mensagem",
      "❌ Erro ao enviar: " + err.message + " Toque em Tentar novamente.", "erro");
    btn.disabled = false;
    btn.textContent = "Tentar novamente";
    return;
  }
  btn.disabled = false;
  btn.textContent = "✅ Confirmar e Enviar";
}

async function abrirHistorico() {
  if (!colaboradorAtual) return mostrarMensagem("mensagem", "Sessão expirada. Faça login novamente.", "erro");
  document.getElementById("histColabInfo").textContent =
    `${colaboradorAtual.nome} (Matrícula: ${colaboradorAtual.codigo})`;
  document.getElementById("histConteudo").innerHTML = `<p style="color:#777;">Carregando...</p>`;
  document.getElementById("modalHistorico").classList.remove("hidden");

  try {
    const res = await chamarApi("/epi/historico");
    const historico = (res.historico || []).map((h) => ({
      id: h.id,
      idSubmissao: h.id_submissao,
      tipo: h.tipo === "Devolucao" ? "Devolução" : h.tipo,
      data: formatarDataHoraLocal(h.criado_em, {
        day: "2-digit", month: "2-digit", year: "numeric",
        hour: "2-digit", minute: "2-digit",
      }),
      itens: (h.itens || []).map((i) => `${i.codigo} - ${i.nome} = ${i.quantidade} un`).join("\n"),
    }));

    if (historico.length === 0) {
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
            ${colaboradorAtual.perfil === "LIDER" ? "<th>Ações</th>" : ""}
          </tr>
        </thead>
        <tbody>
    `;
    historico.forEach(h => {
      const emoji = h.tipo === "Retirada" ? "🔴" : "🟢";
      html += `
        <tr>
          <td>${escapeHTML(h.data)}</td>
          <td>${emoji} ${escapeHTML(h.tipo)}</td>
          <td>${escapeHTML(h.itens)}</td>
          <td>${escapeHTML(h.idSubmissao)}</td>
          ${colaboradorAtual.perfil === "LIDER" ? `<td><button type="button" class="btn-icone btn-excluir-movimentacao" data-id="${escapeHTML(h.id)}" data-tipo="${escapeHTML(h.tipo)}" title="Deletar movimentação">🗑️</button></td>` : ""}
        </tr>
      `;
    });
    html += `</tbody></table>`;
    document.getElementById("histConteudo").innerHTML = html;
    document.querySelectorAll(".btn-excluir-movimentacao").forEach((btn) => {
      btn.addEventListener("click", () => excluirMovimentacao(btn.dataset.id, btn.dataset.tipo));
    });
  } catch (err) {
    document.getElementById("histConteudo").innerHTML = `<p style="color:#c5221f;">Erro ao carregar histórico: ${escapeHTML(err.message)}</p>`;
  }
}

function fecharHistorico() {
  document.getElementById("modalHistorico").classList.add("hidden");
}

async function sair() {
  await encerrarSessao("colaborador");
  window.location.href = "../../index.html";
}

function excluirMovimentacao(id, tipo) {
  let modal = document.getElementById("modalConfirmarExcluirMovimentacao");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "modalConfirmarExcluirMovimentacao";
    modal.className = "modal-overlay hidden";
    modal.innerHTML = `<div class="modal-box">
      <h3>🗑️ Deletar movimentação</h3>
      <p id="textoExcluirMovimentacao"></p>
      <div class="modal-acoes">
        <button class="btn btn-secundario" id="btnCancelarExcluirMovimentacao" type="button">Cancelar</button>
        <button class="btn" id="btnConfirmarExcluirMovimentacao" type="button">Deletar</button>
      </div>
    </div>`;
    document.body.appendChild(modal);
    document.getElementById("btnCancelarExcluirMovimentacao").addEventListener("click", () => {
      modal.classList.add("hidden");
    });
    modal.addEventListener("click", (event) => {
      if (event.target === modal) modal.classList.add("hidden");
    });
  }
  document.getElementById("textoExcluirMovimentacao").textContent =
    tipo === "Devolução"
      ? "Deletar esta devolução? Ela sai do histórico; o estoque não muda (devolução não entra no saldo)."
      : `Deletar esta movimentação de ${tipo}? O estoque volta ao valor anterior.`;
  modal.classList.remove("hidden");
  document.getElementById("btnConfirmarExcluirMovimentacao").onclick = async () => {
    try {
      await chamarApi(`/epi/movimentacoes/${id}`, { method: "DELETE" });
      modal.classList.add("hidden");
      mostrarMensagem("mensagem", "✅ Movimentação deletada. Estoque atualizado.", "sucesso");
      await carregarEpis();
      await abrirHistorico();
    } catch (err) {
      mostrarMensagem("mensagem", "❌ " + err.message, "erro");
    }
  };
}
