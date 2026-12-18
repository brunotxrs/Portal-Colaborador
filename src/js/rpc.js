import { CONFIG } from "./config.js";
import { exigirLogin, limparSessao } from "./auth.js";
import { mostrarMensagem, limparMensagem, renderizarPerfil } from "./ui.js";

const API_URL = CONFIG.API_RPC;

let colaboradorAtual = null;
let servicoAtual = null;
let servicos = [];
let modoLancamento = null;
let acaoConfirmada = null;

window.addEventListener("DOMContentLoaded", () => {
  colaboradorAtual = exigirLogin("../../index.html");
  if (!colaboradorAtual) return;

  renderizarPerfil(colaboradorAtual);
  carregarServicos();

  document.getElementById("btnNovoServico").addEventListener("click", abrirModalNovoServico);
  document.getElementById("btnCancelarNovoServico").addEventListener("click", fecharModalNovoServico);
  document.getElementById("btnSalvarNovoServico").addEventListener("click", salvarNovoServico);

  document.getElementById("btnLancarAdiantamento").addEventListener("click", () => abrirModalLancamento("adiantamento"));
  document.getElementById("btnLancarDespesa").addEventListener("click", () => abrirModalLancamento("despesa"));
  document.getElementById("btnCancelarLancamento").addEventListener("click", fecharModalLancamento);
  document.getElementById("btnSalvarLancamento").addEventListener("click", salvarLancamento);

  document.getElementById("btnFecharServico").addEventListener("click", fecharServico);
  document.getElementById("btnVerRelatorio").addEventListener("click", () => {
    if (!servicoAtual) return;
    window.location.href = `./rpc-relatorio.html?idServico=${encodeURIComponent(servicoAtual.idServico)}`;
  });

  document.getElementById("btnCancelarConfirmacao").addEventListener("click", fecharConfirmacao);
  document.getElementById("btnOkConfirmacao").addEventListener("click", confirmarOk);

  document.getElementById("btnDadosBancarios").addEventListener("click", abrirModalDadosBancarios);
  document.getElementById("btnCancelarDadosBancarios").addEventListener("click", fecharModalDadosBancarios);
  document.getElementById("btnSalvarDadosBancarios").addEventListener("click", salvarDadosBancarios);
});

// ============================================
// SERVIÇOS
// ============================================
async function carregarServicos() {
  const container = document.getElementById("listaServicos");
  container.innerHTML = `<p class="vazio">Carregando serviços...</p>`;

  try {
    const res = await fetch(`${API_URL}?acao=listarServicos&codigo=${encodeURIComponent(colaboradorAtual.codigo)}`).then(r => r.json());
    if (!res.sucesso) {
      container.innerHTML = `<p class="vazio">Erro: ${res.erro}</p>`;
      return;
    }

    servicos = res.servicos;
    if (servicos.length === 0) {
      container.innerHTML = `<p class="vazio">Nenhum serviço cadastrado ainda. Clique em "+ Novo Serviço".</p>`;
      return;
    }

    container.innerHTML = "";
    servicos.forEach(srv => {
      const fechado = srv.status === "Fechado";
      const div = document.createElement("div");
      div.className = "servico-item" + (fechado ? " fechado" : "");

      div.innerHTML = `
        <div style="flex:1; cursor:pointer;">
          <div class="serv-titulo">${srv.embarcacao} — ${srv.local}</div>
          <div class="serv-sub">${srv.idServico} · Início: ${formatarDataPt(srv.dataInicio)}${srv.dataFim ? " · Fim: " + formatarDataPt(srv.dataFim) : ""}</div>
        </div>
        <span class="status-servico status-${srv.status}">${srv.status}</span>
        <button class="btn-relatorio" title="Ver relatório">📄 Relatório</button>
      `;

      div.querySelector("div").addEventListener("click", () => selecionarServico(srv));
      div.querySelector(".btn-relatorio").addEventListener("click", (e) => {
        e.stopPropagation();
        window.location.href = `./rpc-relatorio.html?idServico=${encodeURIComponent(srv.idServico)}`;
      });

      container.appendChild(div);
    });
  } catch (err) {
    container.innerHTML = `<p class="vazio">Erro de conexão: ${err.message}</p>`;
  }
}

function selecionarServico(srv) {
  servicoAtual = srv;

  document.querySelectorAll(".servico-item").forEach(el => el.classList.remove("selecionado"));
  const itens = document.querySelectorAll(".servico-item");
  servicos.forEach((s, i) => {
    if (s.idServico === srv.idServico) itens[i].classList.add("selecionado");
  });

  document.getElementById("areaServico").classList.remove("hidden");
  document.getElementById("servicoTitulo").textContent = `${srv.embarcacao} — ${srv.local}`;
  const statusEl = document.getElementById("servicoStatus");
  statusEl.textContent = srv.status;
  statusEl.className = "status-servico status-" + srv.status;
  document.getElementById("servicoInfo").textContent =
    `Serviço ${srv.idServico} · Início: ${formatarDataPt(srv.dataInicio)}${srv.dataFim ? " · Fim: " + formatarDataPt(srv.dataFim) : ""}`;

  atualizarResumo();
  carregarLancamentos();
}

// ============================================
// RESUMO (CAIXA)
// ============================================
async function atualizarResumo() {
  if (!servicoAtual) return;
  try {
    const res = await fetch(`${API_URL}?acao=resumoServico&idServico=${encodeURIComponent(servicoAtual.idServico)}`).then(r => r.json());
    if (!res.sucesso) return;

    const { totalAdiantado, totalDespesas, saldoAnterior, saldo, statusSaldo } = res.caixa;
    document.getElementById("totalAdiantado").textContent = formatarMoeda(totalAdiantado);
    document.getElementById("totalDespesas").textContent = formatarMoeda(totalDespesas);
    document.getElementById("saldoCaixa").textContent = formatarMoeda(saldo);

    const caixaResultado = document.getElementById("caixaResultado");
    caixaResultado.classList.remove("devolver", "extorno");
    caixaResultado.classList.add(statusSaldo === "EXTORNO" ? "extorno" : "devolver");

    const labelEl = caixaResultado.querySelector("span");
    if (labelEl) {
      labelEl.textContent = (Number(saldoAnterior) || 0) !== 0
        ? `Saldo em Caixa (anterior: ${formatarMoeda(saldoAnterior)})`
        : "Saldo em Caixa";
    }
  } catch (err) {
    console.error(err);
  }
}

// ============================================
// LANÇAMENTOS
// ============================================
async function carregarLancamentos() {
  if (!servicoAtual) return;
  document.getElementById("listaAdiantamentos").innerHTML = `<p class="vazio">Carregando...</p>`;
  document.getElementById("listaDespesas").innerHTML = `<p class="vazio">Carregando...</p>`;

  try {
    const res = await fetch(`${API_URL}?acao=listarLancamentos&idServico=${encodeURIComponent(servicoAtual.idServico)}`).then(r => r.json());
    if (!res.sucesso) return;

    renderTabelaAdiantamentos(res.adiantamentos);
    renderTabelaDespesas(res.despesas);
  } catch (err) {
    console.error(err);
  }
}

function renderTabelaAdiantamentos(lista) {
  const el = document.getElementById("listaAdiantamentos");
  if (!lista || lista.length === 0) {
    el.innerHTML = `<p class="vazio">Nenhum adiantamento lançado.</p>`;
    return;
  }
  let html = `<table><thead><tr><th>Data</th><th>Descrição</th><th>Valor</th><th>Comprovante</th></tr></thead><tbody>`;
  lista.forEach(i => {
    html += `<tr>
      <td>${formatarDataPt(i.data)}</td>
      <td>${i.descricao}</td>
      <td>${formatarMoeda(i.valor)}</td>
      <td>${i.comprovante ? `<a href="${i.comprovante}" target="_blank" rel="noopener">Ver</a>` : "—"}</td>
    </tr>`;
  });
  html += `</tbody></table>`;
  el.innerHTML = html;
}

function renderTabelaDespesas(lista) {
  const el = document.getElementById("listaDespesas");
  if (!lista || lista.length === 0) {
    el.innerHTML = `<p class="vazio">Nenhuma despesa lançada.</p>`;
    return;
  }
  let html = `<table><thead><tr><th>Data</th><th>Descrição</th><th>Local</th><th>Valor</th><th>Comprovante</th></tr></thead><tbody>`;
  lista.forEach(i => {
    html += `<tr>
      <td>${formatarDataPt(i.data)}</td>
      <td>${i.descricao}</td>
      <td>${i.local}</td>
      <td>${formatarMoeda(i.valor)}</td>
      <td>${i.comprovante ? `<a href="${i.comprovante}" target="_blank" rel="noopener">Ver</a>` : "—"}</td>
    </tr>`;
  });
  html += `</tbody></table>`;
  el.innerHTML = html;
}

// ============================================
// NOVO SERVIÇO
// ============================================
function abrirModalNovoServico() {
  document.getElementById("embarcacao").value = "";
  document.getElementById("local").value = "";
  document.getElementById("dataInicio").value = new Date().toISOString().split("T")[0];
  limparMensagem("mensagemNovoServico");
  document.getElementById("modalNovoServico").classList.remove("hidden");
}
function fecharModalNovoServico() {
  document.getElementById("modalNovoServico").classList.add("hidden");
}

async function salvarNovoServico() {
  const embarcacao = document.getElementById("embarcacao").value.trim();
  const local = document.getElementById("local").value.trim();
  const dataInicio = document.getElementById("dataInicio").value;

  if (!embarcacao || !local || !dataInicio) {
    return mostrarMensagem("mensagemNovoServico", "Preencha todos os campos.", "erro");
  }

  const btn = document.getElementById("btnSalvarNovoServico");
  btn.disabled = true; btn.textContent = "Criando...";

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        acao: "criarServico",
        codigoColaborador: colaboradorAtual.codigo,
        embarcacao, local, dataInicio
      })
    }).then(r => r.json());

    if (res.sucesso) {
      fecharModalNovoServico();
      await carregarServicos();
    } else {
      mostrarMensagem("mensagemNovoServico", "❌ " + res.erro, "erro");
    }
  } catch (err) {
    mostrarMensagem("mensagemNovoServico", "❌ Erro de conexão: " + err.message, "erro");
  } finally {
    btn.disabled = false; btn.textContent = "Criar Serviço";
  }
}

// ============================================
// LANÇAMENTO
// ============================================
function abrirModalLancamento(tipo) {
  if (!servicoAtual) return;
  modoLancamento = tipo;
  document.getElementById("modalLancamentoTitulo").textContent =
    tipo === "adiantamento" ? "➕ Novo Adiantamento" : "➕ Nova Despesa";
  document.getElementById("lancData").value = new Date().toISOString().split("T")[0];
  document.getElementById("lancDescricao").value = "";
  document.getElementById("lancLocal").value = "";
  document.getElementById("lancValor").value = "";
  document.getElementById("lancComprovante").value = "";
  limparMensagem("mensagemLancamento");
  document.getElementById("modalLancamento").classList.remove("hidden");
}
function fecharModalLancamento() {
  document.getElementById("modalLancamento").classList.add("hidden");
  modoLancamento = null;
}

async function salvarLancamento() {
  if (!modoLancamento || !servicoAtual) return;
  const data = document.getElementById("lancData").value;
  const descricao = document.getElementById("lancDescricao").value.trim();
  const local = document.getElementById("lancLocal").value.trim();
  const valor = parseFloat(document.getElementById("lancValor").value);
  const fileInput = document.getElementById("lancComprovante");

  if (!data || !descricao || !valor || valor <= 0) {
    return mostrarMensagem("mensagemLancamento", "Preencha data, descrição e valor.", "erro");
  }

  const btn = document.getElementById("btnSalvarLancamento");
  btn.disabled = true; btn.textContent = "Salvando...";

  try {
    let comprovanteBase64 = "";
    let comprovanteNome = "";
    if (fileInput.files && fileInput.files[0]) {
      const file = fileInput.files[0];
      comprovanteNome = file.name;
      comprovanteBase64 = await lerComoBase64(file);
    }

    const payload = {
      acao: modoLancamento === "adiantamento" ? "lancarAdiantamento" : "lancarDespesa",
      idServico: servicoAtual.idServico,
      data, descricao, valor,
      comprovanteBase64, comprovanteNome
    };
    if (modoLancamento === "despesa") {
      payload.local = local;
      payload.unidade = "1";
    }

    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    }).then(r => r.json());

    if (res.sucesso) {
      fecharModalLancamento();
      atualizarResumo();
      carregarLancamentos();
    } else {
      mostrarMensagem("mensagemLancamento", "❌ " + res.erro, "erro");
    }
  } catch (err) {
    mostrarMensagem("mensagemLancamento", "❌ Erro de conexão: " + err.message, "erro");
  } finally {
    btn.disabled = false; btn.textContent = "Salvar";
  }
}

function lerComoBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ============================================
// MODAL DE CONFIRMAÇÃO
// ============================================
function abrirConfirmacao(titulo, texto, callback) {
  document.getElementById("modalConfirmacaoTitulo").textContent = titulo;
  document.getElementById("modalConfirmacaoTexto").textContent = texto;
  document.getElementById("modalConfirmacao").classList.remove("hidden");
  acaoConfirmada = callback;
}
function fecharConfirmacao() {
  document.getElementById("modalConfirmacao").classList.add("hidden");
  acaoConfirmada = null;
}
function confirmarOk() {
  const cb = acaoConfirmada;
  fecharConfirmacao();
  if (typeof cb === "function") cb();
}

// ============================================
// FECHAR SERVIÇO
// ============================================
function fecharServico() {
  if (!servicoAtual) return;
  if (servicoAtual.status === "Fechado") {
    return mostrarMensagem("mensagem", "Este serviço já está fechado.", "erro");
  }

  abrirConfirmacao(
    "Fechar Serviço",
    `Deseja fechar o serviço ${servicoAtual.idServico} (${servicoAtual.embarcacao})?`,
    async () => {
      try {
        const res = await fetch(API_URL, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ acao: "fecharServico", idServico: servicoAtual.idServico })
        }).then(r => r.json());

        if (res.sucesso) {
          mostrarMensagem("mensagem", "✅ Serviço fechado. Abrindo relatório...", "sucesso");
          await carregarServicos();
          setTimeout(() => {
            window.location.href = `./rpc-relatorio.html?idServico=${encodeURIComponent(servicoAtual.idServico)}`;
          }, 800);
        } else {
          mostrarMensagem("mensagem", "❌ " + res.erro, "erro");
        }
      } catch (err) {
        mostrarMensagem("mensagem", "❌ Erro de conexão: " + err.message, "erro");
      }
    }
  );
}

// ============================================
// DADOS BANCÁRIOS
// ============================================
async function abrirModalDadosBancarios() {
  limparMensagem("mensagemDadosBancarios");
  document.getElementById("modalDadosBancarios").classList.remove("hidden");

  try {
    const res = await fetch(`${API_URL}?acao=obterDadosBancarios&codigo=${encodeURIComponent(colaboradorAtual.codigo)}`).then(r => r.json());
    if (res.sucesso && res.dados) {
      document.getElementById("dbNome").value = res.dados.nome || "";
      document.getElementById("dbCpf").value = res.dados.cpf || "";
      document.getElementById("dbBanco").value = res.dados.banco || "";
      document.getElementById("dbAgencia").value = res.dados.agencia || "";
      document.getElementById("dbConta").value = res.dados.conta || "";
      document.getElementById("dbPix").value = res.dados.pix || "";
    } else {
      document.getElementById("dbNome").value = colaboradorAtual.nome;
    }
  } catch (err) {
    mostrarMensagem("mensagemDadosBancarios", "Erro ao carregar dados: " + err.message, "erro");
  }
}

function fecharModalDadosBancarios() {
  document.getElementById("modalDadosBancarios").classList.add("hidden");
}

async function salvarDadosBancarios() {
  const payload = {
    acao: "salvarDadosBancarios",
    codigo: colaboradorAtual.codigo,
    nome: document.getElementById("dbNome").value.trim(),
    cpf: document.getElementById("dbCpf").value.trim(),
    banco: document.getElementById("dbBanco").value.trim(),
    agencia: document.getElementById("dbAgencia").value.trim(),
    conta: document.getElementById("dbConta").value.trim(),
    pix: document.getElementById("dbPix").value.trim()
  };

  if (!payload.nome || !payload.cpf || !payload.pix) {
    return mostrarMensagem("mensagemDadosBancarios", "Nome, CPF e PIX são obrigatórios.", "erro");
  }

  const btn = document.getElementById("btnSalvarDadosBancarios");
  btn.disabled = true; btn.textContent = "Salvando...";

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    }).then(r => r.json());

    if (res.sucesso) {
      fecharModalDadosBancarios();
      mostrarMensagem("mensagem", "✅ " + res.mensagem, "sucesso");
    } else {
      mostrarMensagem("mensagemDadosBancarios", "❌ " + res.erro, "erro");
    }
  } catch (err) {
    mostrarMensagem("mensagemDadosBancarios", "❌ Erro de conexão: " + err.message, "erro");
  } finally {
    btn.disabled = false; btn.textContent = "Salvar";
  }
}

// ============================================
// HELPERS
// ============================================
function formatarMoeda(v) {
  return Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatarDataPt(valor) {
  if (!valor) return "";
  if (/^\d{2}\/\d{2}\/\d{4}/.test(valor)) return valor;
  const d = new Date(valor);
  if (isNaN(d.getTime())) return valor;
  const dia = String(d.getDate()).padStart(2, "0");
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const ano = d.getFullYear();
  return `${dia}/${mes}/${ano}`;
}