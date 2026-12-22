import { CONFIG } from "./config.js";
import { exigirLogin } from "./auth.js";
import { escapeHTML, urlImagemSegura } from "./ui.js";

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
function dataPt(valor) {
  if (!valor) return "";
  const [ano, mes, dia] = String(valor).slice(0, 10).split("-");
  return dia ? `${dia}/${mes}/${ano}` : valor;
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
        statusSaldo: (resumo.saldoCentavos || 0) < 0 ? "EXTORNO" : "DEVOLVER",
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
      body: JSON.stringify({ pdfBase64 }),
    });
    mostrarMensagemEnvio("✅ E-mail enviado com PDF em anexo!", "sucesso");
    setTimeout(fecharModalEnvio, 1800);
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

function fmtNum(v) {
  return Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function mostrarMensagem(texto, tipo) {
  const el = document.getElementById("mensagemRelatorio");
  el.textContent = texto;
  el.className = "mensagem " + tipo;
  setTimeout(() => { el.className = "mensagem"; }, 5000);
}