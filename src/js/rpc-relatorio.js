import { exigirLogin, apiFetch } from "./auth.js";
import { escapeHTML, urlImagemSegura, mostrarEnvioNavio, ocultarEnvioNavio, formatarDataSomenteDia } from "./ui.js";

/* Chamada central (auth.js): 401 -> login, spinner, retry de rede. */
async function chamarApi(caminho, opcoes = {}) {
  return apiFetch(caminho, opcoes);
}
function dataPt(valor) {
  return formatarDataSomenteDia(valor);
}

let colaboradorAtual = null;
let servicoAtual = null;
let dadosRelatorio = null;

window.addEventListener("DOMContentLoaded", async () => {
  colaboradorAtual = exigirLogin("../../index.html");
  if (!colaboradorAtual) return;

  const params = new URLSearchParams(window.location.search);
  const idServico = params.get("idServico");
  if (!idServico) {
    mostrarMensagem("ID do serviço não informado na URL.", "erro");
    return;
  }

  document.getElementById("btnImprimir").addEventListener("click", () => window.print());
  document.getElementById("btnEnviarEmail").addEventListener("click", abrirModalEnvio);
  document.getElementById("btnCancelarEnvio").addEventListener("click", fecharModalEnvio);
  document.getElementById("btnConfirmarEnvio").addEventListener("click", confirmarEnvio);

  await carregarRelatorio(idServico);
});

async function carregarRelatorio(idServico) {
  try {
    const resumo = await chamarApi(`/rpc/servicos/${idServico}/resumo`);
    const resDB = await chamarApi("/rpc/dados-bancarios");
    const db = resDB.dadosBancarios || { nome: colaboradorAtual.nome, cpf: "", banco: "", agencia: "", conta: "", pix: "" };
    const servico = {
      idServico: resumo.servico.id,
      numeroRelatorio: resumo.servico.numero_relatorio || "",
      embarcacao: resumo.servico.embarcacao_operacao,
      local: resumo.servico.local || "",
      dataInicio: dataPt(resumo.servico.data_inicio),
      dataFim: dataPt(resumo.servico.data_fim),
      nomeColab: colaboradorAtual.nome,
      codigoColab: colaboradorAtual.codigo,
      status: resumo.servico.status,
    };
    const mapear = (i) => ({
      data: dataPt(i.data), descricao: i.descricao, local: i.local || "",
      unidade: i.unidade || "1", valor: (i.valor_centavos || 0) / 100,
      comprovante: i.comprovante_url || "",
    });
    servicoAtual = servico;
    dadosRelatorio = {
      servico,
      caixa: {
        totalAdiantado: (resumo.totalAdiantamentosCentavos || 0) / 100,
        totalDespesas: (resumo.totalDespesasCentavos || 0) / 100,
        saldoAnterior: (resumo.saldoAnteriorCentavos || 0) / 100,
        saldo: (resumo.saldoCentavos || 0) / 100,
        statusSaldo: (resumo.saldoCentavos || 0) < 0 ? "REEMBOLSO" : "DEVOLVER",
      },
      adiantamentos: (resumo.adiantamentos || []).map(mapear),
      despesas: (resumo.despesas || []).map(mapear),
      db: { ...db, nome: db.nome || colaboradorAtual.nome },
    };

    renderizarRelatorio(dadosRelatorio);
  } catch (err) {
    mostrarMensagem("Erro de conexão: " + err.message, "erro");
  }
}

function linhasSaldoRpc(saldo) {
  if (saldo < 0) return { label: "Reembolso", valor: `R$ ${fmtNum(Math.abs(saldo))}`, caixa: `-R$ ${fmtNum(Math.abs(saldo))}` };
  return { label: "Extorno", valor: "", caixa: `R$ ${fmtNum(saldo)}` };
}

function renderizarRelatorio(d) {
  const srv = d.servico;
  const db = d.db;

  const dataRef = srv.dataFim || srv.dataInicio || "";
  let mesAno = "";
  try {
    const [, mes, ano] = dataRef.split("/");
    const meses = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
    mesAno = `${meses[parseInt(mes, 10) - 1]}.-${ano.slice(2)}`;
  } catch { mesAno = dataRef; }

  document.getElementById("relNome").textContent = (db.nome || srv.nomeColab || "").toUpperCase();
  document.getElementById("relCpf").textContent = db.cpf || "—";
  document.getElementById("relMes").textContent = mesAno || "—";
  document.getElementById("relNumero").textContent = srv.numeroRelatorio || srv.idServico;
  document.getElementById("relBanco").textContent =
    `BANCO: ${db.banco || "—"} - CONTA N° ${db.conta || "—"} - AG: ${db.agencia || "—"}`;
  document.getElementById("relPix").textContent =
    `${db.pix || "—"} - ${db.nome || ""} - ${db.banco || ""}`;

  document.getElementById("tituloComprovantes").textContent = `RPC - ${srv.embarcacao}`;

  const tbodyAd = document.getElementById("linhasAdiantamentos");
  tbodyAd.innerHTML = "";
  d.adiantamentos.forEach((a, i) => {
    tbodyAd.innerHTML += `
      <tr class="${i === 0 ? "h18" : "h12"}">
        <td class="center">${escapeHTML(a.data)}</td>
        <td>${escapeHTML(a.descricao)}</td>
        <td></td>
        <td></td>
        <td class="right">R$&nbsp;&nbsp;&nbsp; ${escapeHTML(fmtNum(a.valor))}</td>
      </tr>`;
  });

  const vaziasAd = Math.max(0, 3 - d.adiantamentos.length);
  document.getElementById("linhasAdiantamentosVazias").innerHTML =
    Array.from({ length: vaziasAd }).map(() =>
      `<tr class="h8"><td></td><td></td><td></td><td></td><td></td></tr>`).join("");

  const saldoAnterior = Number(d.caixa.saldoAnterior) || 0;
  const adiantamentosServico = Number(d.caixa.totalAdiantado) || 0;
  const totalDisponivel = saldoAnterior + adiantamentosServico;

  document.getElementById("totalAdiantado").textContent = `R$ ${fmtNum(totalDisponivel)}`;

  const tbodyDesp = document.getElementById("linhasDespesas");
  tbodyDesp.innerHTML = "";
  d.despesas.forEach(x => {
    tbodyDesp.innerHTML += `
      <tr class="h12">
        <td class="center">${escapeHTML(x.data)}</td>
        <td class="blue">${escapeHTML(x.descricao)}</td>
        <td class="center">${escapeHTML(x.local)}</td>
        <td class="center">${escapeHTML(x.unidade || "1")}</td>
        <td class="blue right">R$&nbsp;&nbsp;&nbsp; ${escapeHTML(fmtNum(x.valor))}</td>
      </tr>`;
  });

  const vaziasDesp = Math.max(0, 5 - d.despesas.length);
  document.getElementById("linhasDespesasVazias").innerHTML =
    Array.from({ length: vaziasDesp }).map(() =>
      `<tr class="h8"><td></td><td class="blue"></td><td></td><td></td><td class="blue"></td></tr>`).join("");

  document.getElementById("totalDespesas").textContent = `R$ ${fmtNum(d.caixa.totalDespesas)}`;

  const saldoAntEl = document.getElementById("saldoAnterior");
  if (saldoAntEl) {
    saldoAntEl.textContent = `R$ ${fmtNum(Number(d.caixa.saldoAnterior) || 0)}`;
  }

  /* Reembolso x CAIXA (ajuste 29/12/2026): saldo negativo vira
     Reembolso com o valor repetido no CAIXA de forma negativa
     (Reembolso R$ 170,55 e CAIXA -R$ 170,55); saldo positivo fica
     Extorno em branco e CAIXA positivo; zero: CAIXA R$ 0,00. */
  const linhas = linhasSaldoRpc(Number(d.caixa.saldo) || 0);
  document.getElementById("labelSaldo").textContent = linhas.label;
  document.getElementById("valorSaldo").textContent = linhas.valor;
  document.getElementById("valorDiferenca").textContent = linhas.caixa;

  renderizarComprovantes(d);
}

function renderizarComprovantes(d) {
  const gridAd = document.getElementById("gridAdiantamentos");
  const gridDesp = document.getElementById("gridDespesas");

  const compAd = d.adiantamentos.filter(a => a.comprovante).map(a => a.comprovante);
  const compDesp = d.despesas.filter(x => x.comprovante).map(x => x.comprovante);

  gridAd.innerHTML = compAd.length > 0
    ? compAd.map(src => urlImagemSegura(src)).filter(Boolean).map(src => `<div class="receipt-cell"><img src="${escapeHTML(src)}" alt="Comprovante"></div>`).join("")
    : `<div class="cell-vazia">Nenhum comprovante de adiantamento anexado.</div>`;

  gridDesp.innerHTML = compDesp.length > 0
    ? compDesp.map(src => urlImagemSegura(src)).filter(Boolean).map(src => `<div class="receipt-cell"><img src="${escapeHTML(src)}" alt="Comprovante"></div>`).join("")
    : `<div class="cell-vazia">Nenhum comprovante de despesa anexado.</div>`;
}

function abrirModalEnvio() {
  if (!servicoAtual || !dadosRelatorio) {
    return mostrarMensagem("Relatório ainda não foi carregado.", "erro");
  }
  limparMensagemEnvio();
  document.getElementById("modalEnviarEmail").classList.remove("hidden");
}

function fecharModalEnvio() {
  document.getElementById("modalEnviarEmail").classList.add("hidden");
  const btn = document.getElementById("btnConfirmarEnvio");
  if (btn) {
    btn.disabled = false;
    btn.textContent = "Confirmar Envio";
  }
}

function mostrarMensagemEnvio(texto, tipo) {
  const el = document.getElementById("mensagemEnvioEmail");
  el.textContent = texto;
  el.className = "mensagem " + tipo;
  clearTimeout(el._mensagemTimer);
  el._mensagemTimer = setTimeout(() => limparMensagemEnvio(), 5000);
}

function limparMensagemEnvio() {
  const el = document.getElementById("mensagemEnvioEmail");
  if (!el) return;
  el.textContent = "";
  el.className = "mensagem";
}

async function confirmarEnvio() {
  const btn = document.getElementById("btnConfirmarEnvio");
  if (btn.disabled) return;
  btn.disabled = true;
  btn.textContent = "Gerando PDF...";
  mostrarEnvioNavio("Enviando relatório...");
  limparMensagemEnvio();

  try {
    const paginas = [
      document.getElementById("paginaRelatorio"),
      document.getElementById("paginaComprovantes")
    ];

    for (const p of paginas) {
      await aguardarImagens(p);
    }

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

    for (let i = 0; i < paginas.length; i++) {
      // Formato unico A4 desktop: renderiza clone em largura fixa,
      // sem sofrer layout de celular/tablet.
      const clone = paginas[i].cloneNode(true);
      clone.style.width = "794px";
      clone.style.minWidth = "794px";
      clone.style.maxWidth = "794px";
      // Neutraliza a escala responsiva da tela (.page usa zoom em
      // telas menores) e a margem/sombra da visualizacao, para o
      // clone sair identico ao desktop em qualquer aparelho.
      clone.style.zoom = "1";
      clone.style.margin = "0";
      clone.style.boxShadow = "none";
      clone.style.transform = "none";
      const palco = document.createElement("div");
      palco.style.cssText = "position:fixed;left:-10000px;top:0;width:794px;background:#fff;";
      palco.appendChild(clone);
      document.body.appendChild(palco);
      let canvas;
      try {
        canvas = await html2canvas(clone, {
          scale: 2,
          width: 794,
          windowWidth: 1200,
          scrollX: 0,
          scrollY: 0,
          useCORS: true,
          backgroundColor: "#ffffff",
          logging: false
        });
      } finally {
        palco.remove();
      }
      const imgData = canvas.toDataURL("image/jpeg", 0.95);
      if (i > 0) pdf.addPage();
      pdf.addImage(imgData, "JPEG", 0, 0, 210, 297);
    }

    const dataUri = pdf.output("datauristring");
    const pdfBase64 = dataUri.split(",")[1];

    btn.textContent = "Enviando...";

    await chamarApi(`/rpc/servicos/${servicoAtual.idServico}/relatorio/email`, {
      method: "POST",
      semRetry: true,
      body: JSON.stringify({ pdfBase64 }),
    });
    ocultarEnvioNavio();
    mostrarMensagemEnvio("✅ E-mail enviado com sucesso! PDF em anexo.", "sucesso");
    setTimeout(fecharModalEnvio, 1800);
  } catch (err) {
    ocultarEnvioNavio();
    mostrarMensagemEnvio(
      "❌ Erro ao gerar/enviar PDF: " + err.message + " Toque em Tentar novamente.", "erro");
    btn.disabled = false;
    btn.textContent = "Tentar novamente";
  }
}

function aguardarImagens(container) {
  const imgs = Array.from(container.querySelectorAll("img"));
  return Promise.all(imgs.map(img => {
    if (img.complete && img.naturalHeight !== 0) return Promise.resolve();
    return new Promise(resolve => {
      img.onload = resolve;
      img.onerror = resolve;
    });
  }));
}

function fmtNum(v) {
  return Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function mostrarMensagem(texto, tipo) {
  const el = document.getElementById("mensagemRelatorio");
  el.textContent = texto;
  el.className = "mensagem " + tipo;
  setTimeout(() => { el.className = "mensagem"; }, 5000);
}