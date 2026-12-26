import { exigirLogin, limparSessao, apiFetch } from "./auth.js";
import { mostrarMensagem, limparMensagem, renderizarPerfil, escapeHTML, mostrarAvisoOperador, urlSegura, urlImagemSegura, hojeLocalISO } from "./ui.js";

/* Chamada central (auth.js): 401 -> login, spinner, retry de rede. */
async function chamarApi(caminho, opcoes = {}) {
  return apiFetch(caminho, opcoes);
}
function mapearServico(s) {
  return {
    idServico: s.id,
    embarcacao: s.embarcacao_operacao,
    local: s.local || "",
    dataInicio: s.data_inicio,
    dataFim: s.data_fim,
    status: s.status === "FECHADO" ? "Fechado" : "Aberto",
    numeroRelatorio: s.numero_relatorio || "",
    arquivado: !!s.arquivado,
  };
}
function mapearLancamento(i) {
  return {
    id: i.id,
    data: i.data, descricao: i.descricao, local: i.local || "",
    unidade: i.unidade || "1", valor: (i.valor_centavos || 0) / 100,
    comprovante: i.comprovante_url || "",
  };
}

let colaboradorAtual = null;
let servicoAtual = null;
let servicos = [];
let modoLancamento = null;
let lancamentoEditando = null;
let lancamentosAtuais = { adiantamentos: [], despesas: [] };
let acaoConfirmada = null;
let caixaRpc = null; // GET /rpc/caixa {saldoCaixaCentavos,podeRessarcir,ultimoRessarcimento}

window.addEventListener("DOMContentLoaded", () => {
  colaboradorAtual = exigirLogin("../../index.html");
  if (!colaboradorAtual) return;

  renderizarPerfil(colaboradorAtual);
  if (colaboradorAtual.perfil !== "LIDER") {
    setTimeout(() => mostrarAvisoOperador(
      "Precisa excluir algum dado? Fale com seu líder. 👷", { modulo: "RPC" }), 800);
  }
  carregarServicos();

  document.getElementById("btnNovoServico").addEventListener("click", abrirModalNovoServico);
  document.getElementById("btnRessarcido").addEventListener("click", confirmarRessarcido);
  carregarCaixaRpc();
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

  document.getElementById("filtroServicos").addEventListener("change", carregarServicos);
  document.getElementById("btnDadosBancarios").addEventListener("click", abrirModalDadosBancarios);
  document.getElementById("btnCancelarDadosBancarios").addEventListener("click", fecharModalDadosBancarios);
  document.getElementById("btnSalvarDadosBancarios").addEventListener("click", salvarDadosBancarios);
});

async function carregarServicos() {
  const container = document.getElementById("listaServicos");
  container.innerHTML = `<p class="vazio">Carregando serviços...</p>`;

  try {
    const res = await chamarApi("/rpc/servicos");
    const filtro = document.getElementById("filtroServicos")?.value || "ativos";
    servicos = (res.servicos || []).map(mapearServico).filter((srv) =>
      filtro === "todos" ? true : filtro === "arquivados" ? srv.arquivado : !srv.arquivado);
    if (servicos.length === 0) {
      container.innerHTML = `<p class="vazio">Nenhum serviço neste filtro.</p>`;
      return;
    }

    container.innerHTML = "";
    servicos.forEach(srv => {
      const fechado = srv.status === "Fechado";
      const div = document.createElement("div");
      div.className = "servico-item" + (fechado ? " fechado" : "");

      div.innerHTML = `
        <div class="servico-linha">
          <div class="servico-resumo" style="flex:1; cursor:pointer;" title="Abrir serviço">
            <div class="serv-titulo">${escapeHTML(srv.embarcacao)} — ${escapeHTML(srv.local)}</div>
            <div class="serv-sub">${escapeHTML(srv.numeroRelatorio || srv.idServico)} · Início: ${escapeHTML(formatarDataPt(srv.dataInicio))}${srv.dataFim ? " · Fim: " + escapeHTML(formatarDataPt(srv.dataFim)) : ""}</div>
          </div>
          <span class="status-servico status-${escapeHTML(String(srv.status || "").replace(/[^a-zA-Z0-9-]/g, ""))}">${escapeHTML(srv.status)}</span>
          ${srv.arquivado ? '<span class="status-servico">Arquivado</span>' : ""}
          <button type="button" class="btn-icone btn-expandir-servico" aria-expanded="false"
            title="Expandir detalhes do serviço" aria-label="Expandir detalhes de ${escapeHTML(srv.embarcacao)}">🔽</button>
        </div>
        <div class="servico-detalhes-acoes">
          <button class="btn-relatorio" title="Ver relatório">📄 Relatório</button>
          <button class="btn-icone btn-arquivar" title="${srv.arquivado ? "Desarquivar" : "Arquivar"}">${srv.arquivado ? "📤" : "🗄️"}</button>
          ${colaboradorAtual.perfil === "LIDER" ? '<button class="btn-icone btn-excluir-servico" title="Excluir serviço">🗑️</button>' : ""}
        </div>
      `;

      div.dataset.idServico = srv.idServico;
      // 🔽/🔼 e titulo controlam O MESMO detalhe: o painel
      // do servico (#areaServico). Recolher fecha SO esse
      // painel; o card continua na lista com titulo, status,
      // relatorio/inicio e botoes. Um expandido por vez.
      const alternarServico = () => {
        const area = document.getElementById("areaServico");
        const jaAberto = servicoAtual?.idServico === srv.idServico
          && !area.classList.contains("hidden");
        if (jaAberto) recolherServico();
        else selecionarServico(srv);
      };
      div.querySelector(".servico-resumo").addEventListener("click", alternarServico);
      div.querySelector(".btn-expandir-servico").addEventListener("click", (e) => {
        e.stopPropagation();
        alternarServico();
      });
      div.querySelector(".btn-relatorio").addEventListener("click", (e) => {
        e.stopPropagation();
        window.location.href = `./rpc-relatorio.html?idServico=${encodeURIComponent(srv.idServico)}`;
      });
      div.querySelector(".btn-arquivar").addEventListener("click", async (e) => {
        e.stopPropagation();
        await chamarApi(`/rpc/servicos/${srv.idServico}/arquivar`, {
          method: "POST",
          body: JSON.stringify({ arquivado: !srv.arquivado }),
        });
        await carregarServicos();
      });

      const btnExcluir = div.querySelector(".btn-excluir-servico");
      if (btnExcluir) {
        btnExcluir.addEventListener("click", (e) => {
          e.stopPropagation();
          abrirConfirmacao("Excluir serviço",
            `Excluir o serviço ${srv.embarcacao} e todos os lançamentos dele?`,
            async () => {
              try {
                await chamarApi(`/rpc/servicos/${srv.idServico}`, { method: "DELETE" });
                mostrarMensagem("mensagem", "✅ Serviço excluído.", "sucesso");
                await carregarServicos();
              } catch (err) {
                mostrarMensagem("mensagem", "❌ " + err.message, "erro");
              }
            });
        });
      }
      container.appendChild(div);
    });
    // Servico aberto saiu da lista (arquivado/excluido/filtro):
    // recolhe o painel orfao, sem tocar nos cards restantes.
    if (servicoAtual && !servicos.some(
      (srv) => srv.idServico === servicoAtual.idServico)) recolherServico();
    else sincronizarBotoesExpandir();
  } catch (err) {
    container.innerHTML = `<p class="vazio">Erro de conexão: ${escapeHTML(err.message)}</p>`;
  }
}

/* Caixa do RPC: botao Ressarcido so habilita com saldo a
   ressarcir (GET /rpc/caixa). Confirmacao em modal proprio
   com o valor; POST /rpc/ressarcido; sucesso 5s e recarrega
   lista + caixa. Erro claro (409 SEM_SALDO_A_RESSARCIR etc). */
async function carregarCaixaRpc() {
  const btn = document.getElementById("btnRessarcido");
  if (!btn) return;
  try {
    caixaRpc = await chamarApi("/rpc/caixa", { semSpinner: true });
    const saldo = (Number(caixaRpc.saldoCaixaCentavos) || 0) / 100;
    btn.disabled = !caixaRpc.podeRessarcir;
    btn.title = caixaRpc.podeRessarcir
      ? `Marcar ${formatarMoeda(saldo)} como ressarcido`
      : "Sem saldo a ressarcir no momento";
  } catch (err) {
    caixaRpc = null;
    btn.disabled = true;
    btn.title = "Não foi possível verificar o saldo em caixa: " + err.message;
  }
}

function confirmarRessarcido() {
  if (!caixaRpc?.podeRessarcir) return;
  const saldo = (Number(caixaRpc.saldoCaixaCentavos) || 0) / 100;
  abrirConfirmacao(
    "Confirmar ressarcimento",
    `Marcar ${formatarMoeda(saldo)} como ressarcido? O saldo em caixa atual será zerado como ressarcido.`,
    async () => {
      const btn = document.getElementById("btnRessarcido");
      btn.disabled = true;
      try {
        await chamarApi("/rpc/ressarcido", { method: "POST", body: "{}", semRetry: true });
        mostrarMensagem("mensagemRpc",
          `✅ Ressarcimento de ${formatarMoeda(saldo)} registrado.`, "sucesso");
        await carregarServicos();
        await carregarCaixaRpc();
      } catch (err) {
        const codigo = err?.dados?.codigo || err?.dados?.erro || err?.message;
        mostrarMensagem("mensagemRpc",
          codigo === "SEM_SALDO_A_RESSARCIR"
            ? "❌ Não há saldo a ressarcir no momento. O caixa foi atualizado."
            : "❌ Não foi possível registrar o ressarcimento: " + err.message,
          "erro");
        await carregarCaixaRpc();
      }
    },
    "Ressarcido ✓"
  );
}

/* Recolhe SO o painel de detalhe do servico aberto.
   A lista e os cards (titulo, status, relatorio/inicio,
   botoes Relatorio/arquivar/excluir) continuam visiveis. */
function recolherServico() {
  document.getElementById("areaServico").classList.add("hidden");
  document.querySelectorAll(".servico-item.selecionado")
    .forEach(el => el.classList.remove("selecionado"));
  servicoAtual = null;
  sincronizarBotoesExpandir();
}

function sincronizarBotoesExpandir() {
  const areaAberta = !document.getElementById("areaServico")
    .classList.contains("hidden");
  document.querySelectorAll(".servico-item").forEach((item) => {
    const aberto = areaAberta
      && String(servicoAtual?.idServico) === item.dataset.idServico;
    const btn = item.querySelector(".btn-expandir-servico");
    if (!btn) return;
    btn.textContent = aberto ? "🔼" : "🔽";
    btn.setAttribute("aria-expanded", String(aberto));
    btn.title = aberto
      ? "Recolher detalhes do serviço"
      : "Expandir detalhes do serviço";
  });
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
  statusEl.className = "status-servico status-" + String(srv.status || "").replace(/[^a-zA-Z0-9-]/g, "");
  document.getElementById("servicoInfo").textContent =
    `Relatório ${srv.numeroRelatorio || ""} · Início: ${formatarDataPt(srv.dataInicio)}${srv.dataFim ? " · Fim: " + formatarDataPt(srv.dataFim) : ""}`;
  const fechado = srv.status === "Fechado";
  document.getElementById("btnFecharServico").style.display = fechado ? "none" : "";
  document.getElementById("btnLancarAdiantamento").style.display = fechado ? "none" : "";
  document.getElementById("btnLancarDespesa").style.display = fechado ? "none" : "";

  sincronizarBotoesExpandir();
  atualizarResumo();
  carregarLancamentos();
}

async function atualizarResumo() {
  if (!servicoAtual) return;
  try {
    const res = await chamarApi(`/rpc/servicos/${servicoAtual.idServico}/resumo`);
    const totalAdiantado = (res.totalAdiantamentosCentavos || 0) / 100;
    const totalDespesas = (res.totalDespesasCentavos || 0) / 100;
    const saldoAnterior = (res.saldoAnteriorCentavos || 0) / 100;
    const saldo = (res.saldoCentavos || 0) / 100;
    const statusSaldo = saldo < 0 ? "EXTORNO" : "DEVOLVER";
    document.getElementById("totalAdiantado").textContent = formatarMoeda(totalAdiantado + saldoAnterior);
    document.getElementById("totalDespesas").textContent = formatarMoeda(totalDespesas);
    document.getElementById("saldoCaixa").textContent = formatarMoeda(saldo);

    const caixaResultado = document.getElementById("caixaResultado");
    caixaResultado.classList.remove("devolver", "extorno");
    caixaResultado.classList.add(statusSaldo === "EXTORNO" ? "extorno" : "devolver");

    carregarCaixaRpc();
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

async function carregarLancamentos() {
  if (!servicoAtual) return;
  document.getElementById("listaAdiantamentos").innerHTML = `<p class="vazio">Carregando...</p>`;
  document.getElementById("listaDespesas").innerHTML = `<p class="vazio">Carregando...</p>`;

  try {
    const res = await chamarApi(`/rpc/servicos/${servicoAtual.idServico}/resumo`);
    lancamentosAtuais = {
      adiantamentos: (res.adiantamentos || []).map(mapearLancamento),
      despesas: (res.despesas || []).map(mapearLancamento),
    };
    renderTabelaAdiantamentos(lancamentosAtuais.adiantamentos);
    renderTabelaDespesas(lancamentosAtuais.despesas);
  } catch (err) {
    console.error(err);
  }
}

function previewComprovante(comprovante) {
  const src = urlImagemSegura(comprovante);
  if (!src) return "—";
  return `<button type="button" class="btn-preview-comprovante" title="Visualizar comprovante"
      data-comprovante="${escapeHTML(src)}" style="border:0;background:transparent;padding:0;cursor:pointer">
    <img src="${escapeHTML(src)}" alt="Comprovante" style="width:56px;height:56px;object-fit:cover;border-radius:8px;border:1px solid #ddd">
  </button>`;
}

function acoesLancamento(tipo, item) {
  if (servicoAtual?.status === "Fechado") return "—";
  return `<div class="acoes-tabela"><button type="button" class="btn-icone" title="Atualizar" data-acao="editar" data-tipo="${tipo}" data-id="${escapeHTML(item.id)}">🔄</button>
    <button type="button" class="btn-icone" title="Deletar" data-acao="excluir" data-tipo="${tipo}" data-id="${escapeHTML(item.id)}">🗑️</button></div>`;
}

function renderTabelaAdiantamentos(lista) {
  const el = document.getElementById("listaAdiantamentos");
  if (!lista || lista.length === 0) {
    el.innerHTML = `<p class="vazio">Nenhum adiantamento lançado.</p>`;
    return;
  }
  let html = `<table><thead><tr><th>Data</th><th>Descrição</th><th>Valor</th><th>Comprovante</th><th>Ações</th></tr></thead><tbody>`;
  lista.forEach(i => {
    html += `<tr>
      <td>${escapeHTML(formatarDataPt(i.data))}</td>
      <td>${escapeHTML(i.descricao)}</td>
      <td>${escapeHTML(formatarMoeda(i.valor))}</td>
      <td>${previewComprovante(i.comprovante)}</td>
      <td>${acoesLancamento("adiantamentos", i)}</td>
    </tr>`;
  });
  html += `</tbody></table>`;
  el.innerHTML = html;
  ligarAcoesLancamento(el);
}

function renderTabelaDespesas(lista) {
  const el = document.getElementById("listaDespesas");
  if (!lista || lista.length === 0) {
    el.innerHTML = `<p class="vazio">Nenhuma despesa lançada.</p>`;
    return;
  }
  let html = `<table><thead><tr><th>Data</th><th>Descrição</th><th>Local</th><th>Valor</th><th>Comprovante</th><th>Ações</th></tr></thead><tbody>`;
  lista.forEach(i => {
    html += `<tr>
      <td>${escapeHTML(formatarDataPt(i.data))}</td>
      <td>${escapeHTML(i.descricao)}</td>
      <td>${escapeHTML(i.local)}</td>
      <td>${escapeHTML(formatarMoeda(i.valor))}</td>
      <td>${previewComprovante(i.comprovante)}</td>
      <td>${acoesLancamento("despesas", i)}</td>
    </tr>`;
  });
  html += `</tbody></table>`;
  el.innerHTML = html;
  ligarAcoesLancamento(el);
}

function abrirModalNovoServico() {
  document.getElementById("embarcacao").value = "";
  document.getElementById("local").value = "";
  document.getElementById("dataInicio").value = hojeLocalISO();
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
    await chamarApi("/rpc/servicos", {
      method: "POST",
      body: JSON.stringify({ embarcacaoOperacao: embarcacao, local, dataInicio }),
    });
    fecharModalNovoServico();
    await carregarServicos();
  } catch (err) {
    mostrarMensagem("mensagemNovoServico", "❌ Erro de conexão: " + err.message, "erro");
  } finally {
    btn.disabled = false; btn.textContent = "Criar Serviço";
  }
}

function abrirModalLancamento(tipo) {
  if (!servicoAtual) return;
  lancamentoEditando = null;
  modoLancamento = tipo;
  document.getElementById("modalLancamentoTitulo").textContent =
    tipo === "adiantamento" ? "➕ Novo Adiantamento" : "➕ Nova Despesa";
  document.getElementById("lancData").value = hojeLocalISO();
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
      const comprovante = await prepararComprovante(fileInput.files[0]);
      comprovanteNome = comprovante.nome;
      comprovanteBase64 = comprovante.base64;
    }

    const payload = { data, descricao, valor };
    if (comprovanteBase64) payload.comprovanteUrl = comprovanteBase64;
    if (modoLancamento === "despesa") {
      payload.local = local;
      payload.unidade = "1";
    }
    const tipo = modoLancamento === "adiantamento" ? "adiantamentos" : "despesas";
    if (lancamentoEditando) {
      await chamarApi(`/rpc/servicos/${servicoAtual.idServico}/${tipo}/${lancamentoEditando.id}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      lancamentoEditando = null;
    } else {
      await chamarApi(`/rpc/servicos/${servicoAtual.idServico}/${tipo}`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
    }
    fecharModalLancamento();
    atualizarResumo();
    carregarLancamentos();
  } catch (err) {
    const prefixo = err && err.isComprovante ? "❌ " : "❌ Erro de conexão: ";
    mostrarMensagem("mensagemLancamento", prefixo + err.message, "erro");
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

function erroComprovante(mensagem) {
  const erro = new Error(mensagem);
  erro.isComprovante = true;
  return erro;
}

async function prepararComprovante(file) {
  const TAMANHO_MAXIMO_ORIGINAL = 15 * 1024 * 1024;
  const TAMANHO_MAXIMO_SEM_COMPRESSAO = 3 * 1024 * 1024;
  const DIMENSAO_MAXIMA = 1600;

  if (!file.type || !file.type.startsWith("image/")) {
    throw erroComprovante("O comprovante precisa ser uma imagem.");
  }
  if (file.size > TAMANHO_MAXIMO_ORIGINAL) {
    throw erroComprovante("A imagem do comprovante deve ter no máximo 15 MB.");
  }

  let bitmap = null;
  let objectUrl = "";
  try {
    if ("createImageBitmap" in window) {
      bitmap = await createImageBitmap(file);
    } else {
      objectUrl = URL.createObjectURL(file);
      bitmap = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = objectUrl;
      });
    }

    const larguraOriginal = bitmap.width || bitmap.naturalWidth;
    const alturaOriginal = bitmap.height || bitmap.naturalHeight;
    const escala = Math.min(1, DIMENSAO_MAXIMA / Math.max(larguraOriginal, alturaOriginal));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(larguraOriginal * escala));
    canvas.height = Math.max(1, Math.round(alturaOriginal * escala));

    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const nomeBase = file.name.replace(/\.[^.]+$/, "") || "comprovante";
    return {
      nome: `${nomeBase}.jpg`,
      base64: canvas.toDataURL("image/jpeg", 0.82)
    };
  } catch (err) {
    if (err && err.isComprovante) throw err;
    if (file.size > TAMANHO_MAXIMO_SEM_COMPRESSAO) {
      throw erroComprovante("Não foi possível processar esta imagem. Envie uma foto menor ou em JPG/PNG.");
    }
    return { nome: file.name, base64: await lerComoBase64(file) };
  } finally {
    if (bitmap && typeof bitmap.close === "function") bitmap.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

function abrirConfirmacao(titulo, texto, callback, rotuloOk = "OK") {
  document.getElementById("modalConfirmacaoTitulo").textContent = titulo;
  document.getElementById("modalConfirmacaoTexto").textContent = texto;
  document.getElementById("btnOkConfirmacao").textContent = rotuloOk;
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

function fecharServico() {
  if (!servicoAtual) return;
  if (servicoAtual.status === "Fechado") {
    return mostrarMensagem("mensagem", "Este serviço já está fechado.", "erro");
  }

  abrirConfirmacao(
    "Fechar Serviço",
    `Atenção: isto FECHA o serviço ${servicoAtual.idServico} (${servicoAtual.embarcacao}) de verdade — não é só fechar esta janela. Depois de fechado, não será possível lançar, editar ou excluir adiantamentos e despesas dele; ficará disponível apenas o relatório. Confirma o fechamento do serviço?`,
    async () => {
      try {
        await chamarApi(`/rpc/servicos/${servicoAtual.idServico}/fechar`, {
          method: "POST", body: "{}",
        });
        mostrarMensagem("mensagem", "✅ Serviço fechado. Abrindo relatório...", "sucesso");
        await carregarServicos();
        setTimeout(() => {
          window.location.href = `./rpc-relatorio.html?idServico=${encodeURIComponent(servicoAtual.idServico)}`;
        }, 800);
      } catch (err) {
        mostrarMensagem("mensagem", "❌ Erro de conexão: " + err.message, "erro");
      }
    },
    "Sim, fechar serviço"
  );
}

async function abrirModalDadosBancarios() {
  limparMensagem("mensagemDadosBancarios");
  document.getElementById("modalDadosBancarios").classList.remove("hidden");

  try {
    const res = await chamarApi("/rpc/dados-bancarios");
    if (res.dadosBancarios) {
      document.getElementById("dbNome").value = res.dadosBancarios.nome || colaboradorAtual.nome;
      document.getElementById("dbCpf").value = res.dadosBancarios.cpf || "";
      document.getElementById("dbBanco").value = res.dadosBancarios.banco || "";
      document.getElementById("dbAgencia").value = res.dadosBancarios.agencia || "";
      document.getElementById("dbConta").value = res.dadosBancarios.conta || "";
      document.getElementById("dbPix").value = res.dadosBancarios.pix || "";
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
    await chamarApi("/rpc/dados-bancarios", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    fecharModalDadosBancarios();
    mostrarMensagem("mensagem", "✅ Dados bancários salvos.", "sucesso");
  } catch (err) {
    mostrarMensagem("mensagemDadosBancarios", "❌ Erro de conexão: " + err.message, "erro");
  } finally {
    btn.disabled = false; btn.textContent = "Salvar";
  }
}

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

function ligarAcoesLancamento(container) {
  container.querySelectorAll("[data-acao]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tipo = btn.dataset.tipo;
      const item = lancamentosAtuais[tipo].find((i) => String(i.id) === btn.dataset.id);
      if (!item) return;
      if (btn.dataset.acao === "editar") editarLancamento(tipo, item);
      else excluirLancamento(tipo, item);
    });
  });
}

function editarLancamento(tipo, item) {
  lancamentoEditando = { tipo, id: item.id };
  modoLancamento = tipo === "adiantamentos" ? "adiantamento" : "despesa";
  document.getElementById("modalLancamentoTitulo").textContent =
    tipo === "adiantamentos" ? "🔄 Atualizar Adiantamento" : "🔄 Atualizar Despesa";
  document.getElementById("lancData").value = String(item.data || "").slice(0, 10);
  document.getElementById("lancDescricao").value = item.descricao || "";
  document.getElementById("lancLocal").value = item.local || "";
  document.getElementById("lancValor").value = item.valor;
  document.getElementById("lancComprovante").value = "";
  limparMensagem("mensagemLancamento");
  document.getElementById("modalLancamento").classList.remove("hidden");
}

function excluirLancamento(tipo, item) {
  abrirConfirmacao(
    tipo === "adiantamentos" ? "Deletar adiantamento" : "Deletar despesa",
    `Deletar "${item.descricao}" de ${formatarMoeda(item.valor)}?`,
    async () => {
      try {
        await chamarApi(`/rpc/servicos/${servicoAtual.idServico}/${tipo}/${item.id}`,
          { method: "DELETE" });
        mostrarMensagem("mensagem", "✅ Lançamento deletado.", "sucesso");
        atualizarResumo();
        carregarLancamentos();
      } catch (err) {
        mostrarMensagem("mensagem", "❌ " + err.message, "erro");
      }
    },
  );
}


function abrirModalComprovante(src) {
  let modal = document.getElementById("modalComprovante");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "modalComprovante";
    modal.className = "modal-overlay hidden";
    modal.innerHTML = `<div class="modal-box" style="max-width:min(92vw,720px)">
      <h3>🧾 Comprovante</h3>
      <img id="comprovanteAmpliado" alt="Comprovante" style="width:100%;max-height:75vh;object-fit:contain;border-radius:8px">
      <div class="modal-acoes">
        <button class="btn btn-secundario" id="btnFecharComprovante" type="button">Fechar</button>
      </div>
    </div>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", (event) => {
      if (event.target === modal) modal.classList.add("hidden");
    });
    document.getElementById("btnFecharComprovante").addEventListener("click", () => {
      modal.classList.add("hidden");
    });
  }
  document.getElementById("comprovanteAmpliado").src = src;
  modal.classList.remove("hidden");
}
document.addEventListener("click", (event) => {
  const btn = event.target.closest(".btn-preview-comprovante");
  if (btn) abrirModalComprovante(btn.dataset.comprovante);
});
