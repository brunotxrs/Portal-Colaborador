import { CONFIG } from "./config.js";
import { exigirLogin } from "./auth.js";

const API_URL = CONFIG.API_RPC;

let servicoAtual = null;
let dadosRelatorio = null;

window.addEventListener("DOMContentLoaded", async () => {
  const colab = exigirLogin("../../index.html");
  if (!colab) return;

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

// ============================================
// CARREGAR DADOS (com comprovantes em Base64)
// ============================================
async function carregarRelatorio(idServico) {
  try {
    const [resumo, lanc] = await Promise.all([
      fetch(`${API_URL}?acao=resumoServico&idServico=${encodeURIComponent(idServico)}`).then(r => r.json()),
      fetch(`${API_URL}?acao=listarLancamentos&idServico=${encodeURIComponent(idServico)}&base64=1`).then(r => r.json())
    ]);

    if (!resumo.sucesso) return mostrarMensagem("Erro ao carregar serviço: " + resumo.erro, "erro");
    if (!lanc.sucesso) return mostrarMensagem("Erro ao carregar lançamentos: " + lanc.erro, "erro");

    const resDB = await fetch(`${API_URL}?acao=obterDadosBancarios&codigo=${encodeURIComponent(resumo.servico.codigoColab)}`).then(r => r.json());
    const db = (resDB.sucesso && resDB.dados)
      ? resDB.dados
      : { nome: resumo.servico.nomeColab, cpf: "", banco: "", agencia: "", conta: "", pix: "" };

    servicoAtual = resumo.servico;
    dadosRelatorio = {
      servico: resumo.servico,
      caixa: resumo.caixa,
      adiantamentos: lanc.adiantamentos,
      despesas: lanc.despesas,
      db
    };

    renderizarRelatorio(dadosRelatorio);
  } catch (err) {
    mostrarMensagem("Erro de conexão: " + err.message, "erro");
  }
}

// ============================================
// RENDERIZAÇÃO
// ============================================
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
  document.getElementById("relNumero").textContent = srv.idServico;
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
        <td class="center">${a.data}</td>
        <td>${a.descricao}</td>
        <td></td>
        <td></td>
        <td class="right">R$&nbsp;&nbsp;&nbsp; ${fmtNum(a.valor)}</td>
      </tr>`;
  });

  const vaziasAd = Math.max(0, 3 - d.adiantamentos.length);
  document.getElementById("linhasAdiantamentosVazias").innerHTML =
    Array.from({ length: vaziasAd }).map(() =>
      `<tr class="h8"><td></td><td></td><td></td><td></td><td></td></tr>`).join("");

  // Caixa total disponível = saldo anterior (serviços fechados) + adiantamentos deste serviço
  const saldoAnterior = Number(d.caixa.saldoAnterior) || 0;
  const adiantamentosServico = Number(d.caixa.totalAdiantado) || 0;
  const totalDisponivel = saldoAnterior + adiantamentosServico;

  document.getElementById("totalAdiantado").textContent = `R$ ${fmtNum(totalDisponivel)}`;

  const tbodyDesp = document.getElementById("linhasDespesas");
  tbodyDesp.innerHTML = "";
  d.despesas.forEach(x => {
    tbodyDesp.innerHTML += `
      <tr class="h12">
        <td class="center">${x.data}</td>
        <td class="blue">${x.descricao}</td>
        <td class="center">${x.local}</td>
        <td class="center">${x.unidade || "1"}</td>
        <td class="blue right">R$&nbsp;&nbsp;&nbsp; ${fmtNum(x.valor)}</td>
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

  const isExtorno = d.caixa.statusSaldo === "EXTORNO";
  document.getElementById("labelSaldo").textContent = isExtorno ? "Extorno" : "Devolver";
  document.getElementById("valorSaldo").textContent = `R$ ${fmtNum(Math.abs(d.caixa.saldo))}`;
  document.getElementById("valorDiferenca").textContent = `R$ ${fmtNum(Math.abs(d.caixa.saldo))}`;

  renderizarComprovantes(d);
}

function renderizarComprovantes(d) {
  const gridAd = document.getElementById("gridAdiantamentos");
  const gridDesp = document.getElementById("gridDespesas");

  const compAd = d.adiantamentos.filter(a => a.comprovante).map(a => a.comprovante);
  const compDesp = d.despesas.filter(x => x.comprovante).map(x => x.comprovante);

  gridAd.innerHTML = compAd.length > 0
    ? compAd.map(src => `<div class="receipt-cell"><img src="${src}" alt="Comprovante"></div>`).join("")
    : `<div class="cell-vazia">Nenhum comprovante de adiantamento anexado.</div>`;

  gridDesp.innerHTML = compDesp.length > 0
    ? compDesp.map(src => `<div class="receipt-cell"><img src="${src}" alt="Comprovante"></div>`).join("")
    : `<div class="cell-vazia">Nenhum comprovante de despesa anexado.</div>`;
}

// ============================================
// MODAL DE CONFIRMAÇÃO (DOUBLE CHECK)
// ============================================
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
}

function limparMensagemEnvio() {
  const el = document.getElementById("mensagemEnvioEmail");
  if (!el) return;
  el.textContent = "";
  el.className = "mensagem";
}

// ============================================
// GERAR PDF E ENVIAR (DESTINATÁRIOS PADRÃO DO BACKEND)
// ============================================
async function confirmarEnvio() {
  const btn = document.getElementById("btnConfirmarEnvio");
  btn.disabled = true;
  btn.textContent = "Gerando PDF...";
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
      const canvas = await html2canvas(paginas[i], {
        scale: 2,
        useCORS: true,
        backgroundColor: "#ffffff",
        logging: false
      });
      const imgData = canvas.toDataURL("image/jpeg", 0.95);
      if (i > 0) pdf.addPage();
      pdf.addImage(imgData, "JPEG", 0, 0, 210, 297);
    }

    const dataUri = pdf.output("datauristring");
    const pdfBase64 = dataUri.split(",")[1];

    btn.textContent = "Enviando...";

    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        acao: "enviarRelatorioEmail",
        idServico: servicoAtual.idServico,
        pdfBase64: pdfBase64
      })
    }).then(r => r.json());

    if (res.sucesso) {
      mostrarMensagemEnvio("✅ E-mail enviado com PDF em anexo!", "sucesso");
      setTimeout(fecharModalEnvio, 1800);
    } else {
      mostrarMensagemEnvio("❌ Erro ao enviar: " + res.erro, "erro");
      btn.disabled = false;
      btn.textContent = "Confirmar Envio";
    }
  } catch (err) {
    mostrarMensagemEnvio("❌ Erro ao gerar/enviar PDF: " + err.message, "erro");
    btn.disabled = false;
    btn.textContent = "Confirmar Envio";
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

// ============================================
// HELPERS
// ============================================
function fmtNum(v) {
  return Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function mostrarMensagem(texto, tipo) {
  const el = document.getElementById("mensagemRelatorio");
  el.textContent = texto;
  el.className = "mensagem " + tipo;
  setTimeout(() => { el.className = "mensagem"; }, 5000);
}