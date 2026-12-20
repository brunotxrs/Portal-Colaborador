import { CONFIG } from "./config.js";
import { exigirLogin } from "./auth.js";
import { mostrarMensagem, limparMensagem, renderizarPerfil } from "./ui.js";

const API_URL = CONFIG.API_PONTO;

let colaboradorAtual = null;
let jornadaAtual = null;
let feriados = [];
let lancamentos = [];

window.addEventListener("DOMContentLoaded", async () => {
  colaboradorAtual = exigirLogin("../../index.html");
  if (!colaboradorAtual) return;

  renderizarPerfil(colaboradorAtual);

  const hoje = new Date();
  const mesAtual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
  const filtroMesEl = document.getElementById("filtroMes");
  if (filtroMesEl) filtroMesEl.value = mesAtual;

  bind("btnJornada", "click", abrirModalJornada);
  bind("btnNovoLancamento", "click", abrirModalLancamento);
  bind("btnCancelarJornada", "click", fecharModalJornada);
  bind("btnSalvarJornada", "click", salvarJornada);
  bind("btnCancelarLancamento", "click", fecharModalLancamento);
  bind("btnSalvarLancamento", "click", salvarLancamento);
  bind("filtroMes", "change", renderizarLista);
  bind("btnVerEspelho", "click", abrirEspelho);
  bind("btnVerFreelance", "click", abrirFreelance);
  bind("lancAcaoExtra", "change", toggleRemanejar);
  bind("lancData", "change", () => { popularRemanejar(); });
  bind("lancDataSaida", "change", () => { validarDataSaida(); atualizarResumoRemanejamento(); });
  bind("lancEntrada", "input", atualizarResumoRemanejamento);
  bind("lancSaida", "input", atualizarResumoRemanejamento);
  bind("lancNaoIntervalo", "change", atualizarResumoRemanejamento);
  bind("listaDiasRemanejar", "change", (evento) => atualizarResumoSelecaoRemanejamento(evento));
  bind("lancSobraFreela", "change", () => atualizarResumoSelecaoRemanejamento());

  await carregarTudo();
});

function bind(id, evento, fn) {
  const el = document.getElementById(id);
  if (el) el.addEventListener(evento, fn);
}

// ============================================
// MODAL DE CONFIRMAÇÃO (substitui window.confirm)
// ============================================
function confirmarModal(titulo, texto, textoOk = "Confirmar") {
  return new Promise((resolve) => {
    const modal = document.getElementById("modalConfirmacao");
    const tituloEl = document.getElementById("modalConfTitulo");
    const textoEl = document.getElementById("modalConfTexto");
    const btnCancelar = document.getElementById("btnModalConfCancelar");
    const btnOk = document.getElementById("btnModalConfOk");

    tituloEl.textContent = titulo;
    textoEl.textContent = texto;
    btnOk.textContent = textoOk;

    const fechar = (resultado) => {
      modal.classList.add("hidden");
      btnCancelar.onclick = null;
      btnOk.onclick = null;
      resolve(resultado);
    };

    btnCancelar.onclick = () => fechar(false);
    btnOk.onclick = () => fechar(true);

    modal.classList.remove("hidden");
  });
}

async function carregarTudo() {
  try {
    const base = encodeURIComponent(colaboradorAtual.base || "");
    const [jRes, pRes, fRes] = await Promise.all([
      fetch(`${API_URL}?acao=obterJornada&codigo=${encodeURIComponent(colaboradorAtual.codigo)}&base=${base}`).then(r => r.json()),
      fetch(`${API_URL}?acao=listarPontoMes&codigo=${encodeURIComponent(colaboradorAtual.codigo)}&base=${base}`).then(r => r.json()),
      fetch(`${API_URL}?acao=listarFeriados&base=${base}`).then(r => r.json())
    ]);

    jornadaAtual = (jRes && jRes.sucesso) ? jRes.jornada : null;
    lancamentos = (pRes && pRes.sucesso && pRes.ponto) ? pRes.ponto : [];
    feriados = (fRes && fRes.sucesso && fRes.feriados) ? fRes.feriados : [];

    if (pRes && !pRes.sucesso) {
      mostrarMensagem("mensagem", "❌ Erro ao listar ponto: " + (pRes.erro || "desconhecido"), "erro");
    }

    if (!jornadaAtual) {
      setTimeout(() => {
        mostrarMensagem("mensagem", "⚠️ Configure sua jornada antes de lançar o ponto.", "erro");
        abrirModalJornada();
      }, 400);
    }

    renderizarLista();
  } catch (err) {
    mostrarMensagem("mensagem", "❌ Erro ao carregar: " + err.message, "erro");
    renderizarLista();
  }
}

function _sanitizarData(valor, comHora = false) {
  if (!valor) return "";
  if (valor instanceof Date && !isNaN(valor.getTime())) {
    const d = String(valor.getDate()).padStart(2, "0");
    const m = String(valor.getMonth() + 1).padStart(2, "0");
    const a = valor.getFullYear();
    if (!comHora) return `${d}/${m}/${a}`;
    const hh = String(valor.getHours()).padStart(2, "0");
    const mm = String(valor.getMinutes()).padStart(2, "0");
    return `${d}/${m}/${a} ${hh}:${mm}`;
  }
  let s = String(valor).trim();
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime()) && /GMT|UTC|^\w{3}\s+\w{3}/.test(s)) {
    const d = String(parsed.getDate()).padStart(2, "0");
    const m = String(parsed.getMonth() + 1).padStart(2, "0");
    const a = parsed.getFullYear();
    if (!comHora) return `${d}/${m}/${a}`;
    const hh = String(parsed.getHours()).padStart(2, "0");
    const mm = String(parsed.getMinutes()).padStart(2, "0");
    return `${d}/${m}/${a} ${hh}:${mm}`;
  }
  if (/^\d{2}\/\d{2}\/\d{4}/.test(s)) {
    return comHora ? s : s.substring(0, 10);
  }
  return s;
}

function renderizarLista() {
  const container = document.getElementById("listaPonto");
  const mesFiltro = document.getElementById("filtroMes")?.value;

  if (!container) return;

  if (!mesFiltro) {
    container.innerHTML = `<p class="vazio">Selecione um mês para filtrar.</p>`;
    return;
  }

  const [anoF, mesF] = mesFiltro.split("-").map(Number);

  const filtrados = lancamentos.filter(l => {
    const m = String(l.data || "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!m) return false;
    return Number(m[2]) === mesF && Number(m[3]) === anoF;
  }).sort((a, b) => {
    const parse = s => {
      const [d, m, a] = String(s).split("/");
      return new Date(Number(a), Number(m) - 1, Number(d)).getTime();
    };
    return parse(a.data) - parse(b.data);
  });

  if (filtrados.length === 0) {
    container.innerHTML = `<p class="vazio">Nenhum lançamento neste mês.</p>`;
    return;
  }

  container.innerHTML = "";
  filtrados.forEach(l => {
    const div = document.createElement("div");
    div.className = "ponto-item tipo-" + (l.tipoDia || "Normal");

    const tagAcao = l.acaoExtra && l.acaoExtra !== "Nenhuma"
      ? `<span class="ponto-tag ${String(l.acaoExtra).toLowerCase()}">${l.acaoExtra}</span>` : "";

    const horariosHTML = [];
    if (l.entrada1) horariosHTML.push(`<span class="horario-chip">${l.entrada1}→${l.saida1 || "?"}</span>`);
    if (l.entrada2) horariosHTML.push(`<span class="horario-chip">${l.entrada2}→${l.saida2 || "?"}</span>`);

    const servico = String(l.servicoNavio || "").trim();

    let obsLimpa = String(l.observacao || "")
      .replace(/Turno:\s*\d{2}\/\d{2}\/\d{4}[^|]*/gi, "")
      .replace(/\b\w{3}\s+\w{3}\s+\d{2}\s+\d{4}[^|]*GMT[^|]*/gi, "")
      .replace(/\s+/g, " ")
      .trim();

    const obsLinhas = obsLimpa
      ? obsLimpa.split("|").map(t => t.trim()).filter(Boolean)
      : [];

    div.innerHTML = `
      <div class="ponto-data">
        ${l.data || "—"}
        <div class="dia-semana">${l.diaSemana || ""}</div>
      </div>

      <div class="ponto-horarios">
        <div class="horarios-linha">
          ${horariosHTML.length ? horariosHTML.join("") : "<em>—</em>"}
        </div>
        ${servico ? `<div class="servico-linha">${servico}</div>` : ""}
        ${obsLinhas.length ? `<div class="obs-linha">${obsLinhas.join(" · ")}</div>` : ""}
      </div>

      <div class="ponto-resumo">
        <div><div class="label">Diária</div><div class="valor">${l.hDiaria || "0:00"}</div></div>
        <div><div class="label">Extras</div><div class="valor">${l.extras || "0:00"}</div></div>
        <div><div class="label">Sobra</div><div class="valor">${calcularSobraExibir(l)}</div></div>
      </div>
      ${tagAcao}
    `;
    container.appendChild(div);
  });
}

function calcularSobraExibir(l) {
  if (l.acaoExtra === "Remanejar" && l.remanejarPara) {
    const destinos = String(l.remanejarPara)
      .split(",")
      .map(s => _sanitizarData(s.trim(), false))
      .filter(Boolean);
    if (destinos.length) return `→ ${destinos.join(", ")}`;
  }
  return "—";
}

function abrirModalJornada() {
  limparMensagem("mensagemJornada");

  if (jornadaAtual) {
    document.getElementById("jornEscala").value = jornadaAtual.escala || "5x2";
    document.getElementById("jornSegEnt").value = jornadaAtual.segSexEntrada || "08:00";
    document.getElementById("jornSegSai").value = jornadaAtual.segSexSaida || "18:00";
    document.getElementById("jornIntervalo").value = jornadaAtual.intervaloPadraoMin || 120;
    document.getElementById("jornBase").value = jornadaAtual.baseDiariaMin || 504;
    document.getElementById("jornLimExtra").value = jornadaAtual.limiteExtraDiaUtilMin || 120;
    document.getElementById("jornLimFds").value = jornadaAtual.limiteFdsFeriadoMin || 600;
  } else {
    document.getElementById("jornEscala").value = "5x2";
    document.getElementById("jornSegEnt").value = "08:00";
    document.getElementById("jornSegSai").value = "18:00";
    document.getElementById("jornIntervalo").value = 120;
    document.getElementById("jornBase").value = 504;
    document.getElementById("jornLimExtra").value = 120;
    document.getElementById("jornLimFds").value = 600;
  }

  document.getElementById("modalJornada").classList.remove("hidden");
}

function fecharModalJornada() {
  document.getElementById("modalJornada").classList.add("hidden");
}

async function salvarJornada() {
  const payload = {
    acao: "salvarJornada",
    base: colaboradorAtual.base,
    codigo: colaboradorAtual.codigo,
    nome: colaboradorAtual.nome,
    escala: document.getElementById("jornEscala").value,
    segSexEntrada: document.getElementById("jornSegEnt").value.trim(),
    segSexSaida: document.getElementById("jornSegSai").value.trim(),
    intervaloPadraoMin: Number(document.getElementById("jornIntervalo").value) || 120,
    baseDiariaMin: Number(document.getElementById("jornBase").value) || 504,
    limiteExtraDiaUtilMin: Number(document.getElementById("jornLimExtra").value) || 120,
    limiteFdsFeriadoMin: Number(document.getElementById("jornLimFds").value) || 600
  };

  if (!payload.segSexEntrada || !payload.segSexSaida) {
    return mostrarMensagem("mensagemJornada", "Preencha entrada e saída Seg–Sex.", "erro");
  }

  const btn = document.getElementById("btnSalvarJornada");
  btn.disabled = true; btn.textContent = "Salvando...";

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    }).then(r => r.json());

    if (res.sucesso) {
      fecharModalJornada();
      mostrarMensagem("mensagem", "✅ " + res.mensagem, "sucesso");
      await carregarTudo();
    } else {
      mostrarMensagem("mensagemJornada", "❌ " + res.erro, "erro");
    }
  } catch (err) {
    mostrarMensagem("mensagemJornada", "❌ Erro de conexão: " + err.message, "erro");
  } finally {
    btn.disabled = false; btn.textContent = "Salvar Jornada";
  }
}

function abrirModalLancamento() {
  if (!jornadaAtual) {
    mostrarMensagem("mensagem", "Configure sua jornada antes de lançar.", "erro");
    return abrirModalJornada();
  }

  const hoje = new Date();
  const hojeISO = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;
  document.getElementById("lancData").value = hojeISO;

  const dataSaidaEl = document.getElementById("lancDataSaida");
  if (dataSaidaEl) {
    dataSaidaEl.value = hojeISO;
    dataSaidaEl.min = hojeISO;
  }

  document.getElementById("lancEntrada").value = "";
  document.getElementById("lancSaida").value = "";
  document.getElementById("lancNaoIntervalo").checked = false;
  document.getElementById("lancServico").value = "";
  document.getElementById("lancAcaoExtra").value = "Nenhuma";
  document.getElementById("lancObservacao").value = "";
  document.getElementById("grupoRemanejar").classList.add("hidden");

  const chkFreela = document.getElementById("lancSobraFreela");
  if (chkFreela) chkFreela.checked = false;

  const listaDias = document.getElementById("listaDiasRemanejar");
  if (listaDias) listaDias.innerHTML = "";

  limparMensagem("mensagemLancamento");
  atualizarResumoRemanejamento();
  document.getElementById("modalLancamento").classList.remove("hidden");

  setTimeout(() => preencherModalComExistente(hojeISO), 100);
}

async function preencherModalComExistente(dataISO) {
  const dataBR = isoParaBR(dataISO);
  if (!dataBR) return;

  const existente = lancamentos.find(l =>
    String(l.data || "").trim() === dataBR &&
    String(l.acaoExtra || "").trim().toLowerCase() !== "remanejado"
  );

  if (!existente) return;

  const querAtualizar = await confirmarModal(
    "⚠️ Lançamento já existe",
    `Já existe o lançamento ${existente.id} em ${dataBR}.\n\nDeseja atualizar esse lançamento?`,
    "Atualizar"
  );

  if (!querAtualizar) {
    fecharModalLancamento();
    return;
  }

  document.getElementById("lancEntrada").value = existente.entrada1 || "";
  document.getElementById("lancSaida").value = existente.saida1 || "";
  document.getElementById("lancNaoIntervalo").checked = existente.naoIntervalo === "Sim";
  document.getElementById("lancServico").value = existente.servicoNavio || "";
  document.getElementById("lancObservacao").value = existente.observacao || "";

  const acao = existente.acaoExtra || "Nenhuma";
  const acaoEl = document.getElementById("lancAcaoExtra");
  if (["Nenhuma", "Remanejar", "Freelance"].includes(acao)) {
    acaoEl.value = acao;
  } else {
    acaoEl.value = "Nenhuma";
  }

  const dataSaidaEl = document.getElementById("lancDataSaida");
  if (dataSaidaEl && existente.dataSaida && existente.dataSaida !== existente.data) {
    dataSaidaEl.value = existente.dataSaida.split("/").reverse().join("-");
  } else if (dataSaidaEl) {
    dataSaidaEl.value = dataISO;
  }

  if (acaoEl.value === "Remanejar") {
    toggleRemanejar();
    setTimeout(() => {
      const destinos = String(existente.remanejarPara || "").split(",").map(s => s.trim()).filter(Boolean);
      document.querySelectorAll('#listaDiasRemanejar input[type="checkbox"]').forEach(cb => {
        if (destinos.includes(cb.value)) cb.checked = true;
      });
      atualizarResumoSelecaoRemanejamento();
    }, 50);
  }
}

function fecharModalLancamento() {
  document.getElementById("modalLancamento").classList.add("hidden");
}

function validarDataSaida() {
  const entradaISO = document.getElementById("lancData").value;
  const saidaEl = document.getElementById("lancDataSaida");
  if (!entradaISO || !saidaEl) return;
  saidaEl.min = entradaISO;
  if (!saidaEl.value || saidaEl.value < entradaISO) {
    saidaEl.value = entradaISO;
  }
}

function isoParaBR(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ""))) return "";
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

function obterPeriodoSelecionado() {
  const mesFiltro = document.getElementById("filtroMes")?.value;
  if (!/^\d{4}-\d{2}$/.test(String(mesFiltro || ""))) return null;
  const [ano, mes] = mesFiltro.split("-").map(Number);
  const inicio = new Date(ano, mes - 2, 26);
  const fim = new Date(ano, mes - 1, 25);
  const paraISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const referencia = `${ano}-${String(mes).padStart(2, "0")}-01`;
  return { inicio: paraISO(inicio), fim: paraISO(fim), referencia };
}

function dataJaRecebeuRemanejamento(dataBR) {
  return lancamentos.some(l =>
    String(l.acaoExtra || "").trim().toLowerCase() === "remanejado" &&
    String(l.data || "").trim() === dataBR
  );
}

function validarDatasDaJornada(dataInicioISO, dataFimISO) {
  const periodo = obterPeriodoSelecionado();
  if (!periodo) return "Selecione o mês do cartão antes de lançar o ponto.";
  if (dataInicioISO < periodo.inicio || dataInicioISO > periodo.fim ||
      dataFimISO < periodo.inicio || dataFimISO > periodo.fim) {
    return `A jornada precisa estar dentro do período do cartão (${isoParaBR(periodo.inicio)} a ${isoParaBR(periodo.fim)}).`;
  }

  const atual = new Date(`${dataInicioISO}T12:00:00`);
  const fim = new Date(`${dataFimISO}T12:00:00`);
  while (atual <= fim) {
    const iso = `${atual.getFullYear()}-${String(atual.getMonth() + 1).padStart(2, "0")}-${String(atual.getDate()).padStart(2, "0")}`;
    if (dataJaRecebeuRemanejamento(isoParaBR(iso))) {
      return `O dia ${isoParaBR(iso)} já recebeu um remanejamento e não pode receber uma nova jornada.`;
    }
    atual.setDate(atual.getDate() + 1);
  }
  return "";
}

async function salvarLancamento() {
  const dataISO = document.getElementById("lancData").value;
  const dataSaidaISO = document.getElementById("lancDataSaida")?.value || dataISO;

  if (!dataISO) return mostrarMensagem("mensagemLancamento", "Informe a data de entrada.", "erro");
  if (dataSaidaISO < dataISO) {
    return mostrarMensagem("mensagemLancamento", "A data de saída não pode ser anterior à data de entrada.", "erro");
  }

  const erroPeriodo = validarDatasDaJornada(dataISO, dataSaidaISO);
  if (erroPeriodo) return mostrarMensagem("mensagemLancamento", erroPeriodo, "erro");

  const periodoFolha = obterPeriodoSelecionado();
  const [a, m, d] = dataISO.split("-");
  const data = `${d}/${m}/${a}`;

  const [as, ms, ds] = dataSaidaISO.split("-");
  const dataSaida = `${ds}/${ms}/${as}`;

  const entrada = document.getElementById("lancEntrada").value.trim();
  const saida = document.getElementById("lancSaida").value.trim();
  if (!entrada || !saida) {
    return mostrarMensagem("mensagemLancamento", "Informe entrada e saída.", "erro");
  }

  const acao = document.getElementById("lancAcaoExtra").value;
  const diasRemanejar = [];
  if (acao === "Remanejar") {
    document.querySelectorAll('#listaDiasRemanejar input[type="checkbox"]:checked').forEach(cb => {
      diasRemanejar.push(cb.value);
    });
    const previa = calcularPreviaRemanejamento();
    const chkFreelaValidacao = document.getElementById("lancSobraFreela");
    const enviarFreelance = Boolean(chkFreelaValidacao && chkFreelaValidacao.checked);

    if (previa && diasRemanejar.length > previa.diasNecessarios) {
      return mostrarMensagem("mensagemLancamento", `Você selecionou ${diasRemanejar.length} dias, mas a sobra comporta no máximo ${previa.diasNecessarios}.`, "erro");
    }

    const minutosDistribuidos = diasRemanejar.length * 120;
    const sobraDepoisDoRemanejamento = previa ? Math.max(0, previa.sobra - minutosDistribuidos) : 0;
    if (sobraDepoisDoRemanejamento > 0 && !enviarFreelance) {
      return mostrarMensagem(
        "mensagemLancamento",
        `Você selecionou ${diasRemanejar.length} ${diasRemanejar.length === 1 ? "dia" : "dias"}. Ainda restam ${formatarMinutos(sobraDepoisDoRemanejamento)}. Marque o envio dessa sobra para Freelance ou selecione mais dias.`,
        "erro"
      );
    }
    if (diasRemanejar.length === 0 && !enviarFreelance) {
      return mostrarMensagem("mensagemLancamento", "Selecione ao menos um dia para remanejar ou marque o envio de toda a sobra para Freelance.", "erro");
    }
  }

  const chkFreela = document.getElementById("lancSobraFreela");

  const payload = {
    acao: "salvarLancamentoPonto",
    base: colaboradorAtual.base,
    codigoColab: colaboradorAtual.codigo,
    nomeColab: colaboradorAtual.nome,
    data,
    dataSaida,
    periodoReferencia: isoParaBR(periodoFolha.referencia),
    entrada,
    saida,
    naoIntervalo: document.getElementById("lancNaoIntervalo").checked ? "Sim" : "Não",
    servicoNavio: document.getElementById("lancServico").value.trim(),
    acaoExtra: acao,
    diasRemanejar: diasRemanejar,
    sobraFreela: chkFreela ? chkFreela.checked : false,
    observacao: document.getElementById("lancObservacao").value.trim()
  };

  const btn = document.getElementById("btnSalvarLancamento");
  btn.disabled = true; btn.textContent = "Salvando...";

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    }).then(r => r.json());

    if (res.sucesso) {
      fecharModalLancamento();
      const r = res.resumo;
      const acaoTxt = res.atualizado ? "atualizado" : "salvo";
      let msg = `✅ Lançamento ${res.idLancamento} ${acaoTxt}. Diária: ${r.hDiaria}, Extras: ${r.extrasDia}, Sobra: ${r.sobra}.`;
      if (r.distribuicao && r.distribuicao.length > 0) {
        msg += " Distribuição: " + r.distribuicao.map(x => `${x.dia} (${_fmtMinutos(x.minutos)})`).join(", ") + ".";
      }
      if (r.sobraRestante && r.sobraRestante !== "0:00") {
        msg += ` Sobra não distribuída: ${r.sobraRestante}.`;
      }
      mostrarMensagem("mensagem", msg, "sucesso");
      await carregarTudo();
    } else {
      mostrarMensagem("mensagemLancamento", "❌ " + res.erro, "erro");
    }
  } catch (err) {
    mostrarMensagem("mensagemLancamento", "❌ Erro de conexão: " + err.message, "erro");
  } finally {
    btn.disabled = false; btn.textContent = "Salvar";
  }
}

function toggleRemanejar() {
  const acao = document.getElementById("lancAcaoExtra").value;
  const grupo = document.getElementById("grupoRemanejar");
  if (acao === "Remanejar") {
    grupo.classList.remove("hidden");
    popularRemanejar();
  } else {
    grupo.classList.add("hidden");
    const listaDias = document.getElementById("listaDiasRemanejar");
    if (listaDias) listaDias.innerHTML = "";
    const chkFreela = document.getElementById("lancSobraFreela");
    if (chkFreela) chkFreela.checked = false;
  }
}

function popularRemanejar() {
  const dataISO = document.getElementById("lancData")?.value;
  const box = document.getElementById("listaDiasRemanejar");
  if (!box) return;
  box.innerHTML = "";
  if (!dataISO) {
    atualizarResumoRemanejamento();
    return;
  }

  validarDataSaida();
  const periodo = obterPeriodoSelecionado();
  if (!periodo) {
    box.innerHTML = '<p class="vazio">Selecione o mês do cartão para listar os dias disponíveis.</p>';
    atualizarResumoRemanejamento();
    return;
  }

  if (dataISO < periodo.inicio || dataISO > periodo.fim) {
    box.innerHTML = `<p class="vazio">A data de origem precisa estar no período ${isoParaBR(periodo.inicio)} a ${isoParaBR(periodo.fim)}.</p>`;
    atualizarResumoRemanejamento();
    return;
  }

  const origem = new Date(`${dataISO}T12:00:00`);
  const tipoOrigem = (origem.getDay() === 0 || origem.getDay() === 6) ? "fds" : "normal";
  const inicio = new Date(`${periodo.inicio}T12:00:00`);
  const fim = new Date(`${periodo.fim}T12:00:00`);
  const nomes = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  const candidatos = [];

  for (const d = new Date(inicio); d <= fim; d.setDate(d.getDate() + 1)) {
    if (d <= origem) continue;
    const dow = d.getDay();
    const tipoDestino = (dow === 0 || dow === 6) ? "fds" : "normal";
    if (tipoDestino !== tipoOrigem) continue;
    const dataBR = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
    if (dataJaRecebeuRemanejamento(dataBR)) continue;
    candidatos.push({ data: dataBR, diaSemana: nomes[dow] });
  }

  if (candidatos.length === 0) {
    box.innerHTML = '<p class="vazio">Não há dias disponíveis para remanejamento neste período do cartão.</p>';
    atualizarResumoRemanejamento();
    return;
  }

  box.innerHTML = candidatos.map((item, i) => `
    <label style="display:flex;align-items:center;gap:8px;padding:6px 2px;cursor:pointer;font-weight:500;border-bottom:1px solid #edf0f4;">
      <input type="checkbox" id="chkDia_${i}" value="${item.data}" style="width:auto;">
      <span>${item.diaSemana} - ${item.data}</span>
    </label>
  `).join("");
  atualizarResumoRemanejamento();
}

function minutosParaHora(minutos) {
  const m = Math.max(0, Math.round(minutos || 0));
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
}

function formatarMinutos(minutos) {
  return minutosParaHora(minutos);
}

function calcularPreviaRemanejamento() {
  if (!jornadaAtual) return null;
  const dataInicio = document.getElementById("lancData")?.value;
  const dataFim = document.getElementById("lancDataSaida")?.value || dataInicio;
  const entrada = document.getElementById("lancEntrada")?.value?.trim();
  const saida = document.getElementById("lancSaida")?.value?.trim();
  if (!dataInicio || !dataFim || !/^\d{2}:\d{2}$/.test(entrada || "") || !/^\d{2}:\d{2}$/.test(saida || "")) return null;

  const [hi, mi] = entrada.split(":").map(Number);
  const [hf, mf] = saida.split(":").map(Number);
  if (hi > 23 || hf > 23 || mi > 59 || mf > 59) return null;

  const inicio = new Date(`${dataInicio}T12:00:00`);
  const fim = new Date(`${dataFim}T12:00:00`);
  const diasDecorridos = Math.round((Date.UTC(fim.getFullYear(), fim.getMonth(), fim.getDate()) - Date.UTC(inicio.getFullYear(), inicio.getMonth(), inicio.getDate())) / 86400000);
  if (diasDecorridos < 0) return null;

  const entradaMin = hi * 60 + mi;
  const saidaMin = hf * 60 + mf;
  const bruto = diasDecorridos > 0
    ? diasDecorridos * 1440 + saidaMin - entradaMin
    : (saidaMin - entradaMin + 1440) % 1440;
  if (bruto <= 0) return null;

  const intervalo = Number(jornadaAtual.intervaloPadraoMin) || 120;
  const base = Number(jornadaAtual.baseDiariaMin) || 504;
  const quantidadeIntervalos = Math.max(1, diasDecorridos);
  const naoIntervalo = document.getElementById("lancNaoIntervalo")?.checked;

  const horasTrabalhadas = naoIntervalo
  ? bruto
  : Math.max(0, bruto - intervalo * quantidadeIntervalos);
  
  const diaSemana = inicio.getDay();
  const dataBR = isoParaBR(dataInicio);
  const ehFeriado = feriados.some(f => {
    const valor = typeof f === "string" ? f : (f?.data || f?.dataFeriado || f?.dia || "");
    return String(valor).trim() === dataBR;
  });
  const tipoNormal = diaSemana !== 0 && diaSemana !== 6 && !ehFeriado;

  let extras = 0;
  let sobra = 0;
  let complemento = 0;

  if (tipoNormal) {
    const diferenca = horasTrabalhadas - base;
    if (diferenca >= 0) {
      extras = Math.min(diferenca, Number(jornadaAtual.limiteExtraDiaUtilMin) || 120);
      sobra = Math.max(0, diferenca - extras);
    } else {
      complemento = Math.abs(diferenca);
      extras = 0;
      sobra = 0;
    }
  } else {
    const teto = Number(jornadaAtual.limiteFdsFeriadoMin) || 600;
    extras = Math.min(horasTrabalhadas, teto);
    sobra = Math.max(0, horasTrabalhadas - teto);
  }

  return {
    totalHE: extras + sobra,
    extras,
    sobra,
    complemento,
    diasNecessarios: Math.ceil(sobra / 120),
    horasTrabalhadas,
    base,
    naoIntervalo
  };
}

function atualizarResumoRemanejamento() {
  const previa = calcularPreviaRemanejamento();
  const totalEl = document.getElementById("resumoTotalHE");
  const sobraEl = document.getElementById("resumoSobraHE");
  const diasEl = document.getElementById("resumoDiasNecessarios");
  const textoEl = document.getElementById("textoDistribuicaoHE");
  if (!totalEl || !sobraEl || !diasEl || !textoEl) return;

  if (!previa) {
    totalEl.textContent = "—";
    sobraEl.textContent = "—";
    diasEl.textContent = "—";
    textoEl.textContent = "Informe as datas e os horários para calcular automaticamente as horas extras e os dias necessários.";
    atualizarResumoSelecaoRemanejamento();
    return;
  }

  totalEl.textContent = minutosParaHora(previa.totalHE);
  sobraEl.textContent = minutosParaHora(previa.sobra);
  diasEl.textContent = `${previa.diasNecessarios} ${previa.diasNecessarios === 1 ? "dia" : "dias"}`;

  if (previa.sobra > 0) {
    const partes = [];
    let restante = previa.sobra;
    for (let i = 0; i < previa.diasNecessarios; i++) {
      const bloco = Math.min(120, restante);
      partes.push(`${i + 1}º dia: ${minutosParaHora(bloco)}`);
      restante -= bloco;
    }
    textoEl.textContent = `Distribuição sugerida: ${partes.join(" · ")}. Selecione ${previa.diasNecessarios} datas disponíveis.`;
  } else {
    textoEl.textContent = "Não há sobra acima do limite diário para remanejar nesta jornada.";
  }
  atualizarResumoSelecaoRemanejamento();
}

function atualizarResumoSelecaoRemanejamento(evento) {
  let selecionados = [...document.querySelectorAll('#listaDiasRemanejar input[type="checkbox"]:checked')];
  const previaAtual = calcularPreviaRemanejamento();
  if (previaAtual && evento?.target?.type === "checkbox" && evento.target.checked &&
      previaAtual.diasNecessarios > 0 && selecionados.length > previaAtual.diasNecessarios) {
    evento.target.checked = false;
    selecionados = selecionados.filter(cb => cb !== evento.target);
    const avisoLimite = document.getElementById("avisoSelecaoRemanejar");
    if (avisoLimite) avisoLimite.textContent = `Você precisa selecionar somente ${previaAtual.diasNecessarios} dias para distribuir ${minutosParaHora(previaAtual.sobra)}.`;
  }
  const total = document.getElementById("resumoDiasSelecionados");
  const aviso = document.getElementById("avisoSelecaoRemanejar");
  if (total) total.textContent = String(selecionados.length);
  const previa = calcularPreviaRemanejamento();
  if (!aviso) return;
  if (!previa || previa.diasNecessarios === 0) {
    aviso.textContent = "A quantidade de dias será calculada automaticamente conforme a sobra.";
    return;
  }
  const freelaMarcado = Boolean(document.getElementById("lancSobraFreela")?.checked);
  const minutosDistribuidos = selecionados.length * 120;
  const restante = Math.max(0, previa.sobra - minutosDistribuidos);
  if (restante === 0) {
    aviso.textContent = "Sobra totalmente distribuída nos dias selecionados.";
  } else if (freelaMarcado) {
    aviso.textContent = `${minutosParaHora(minutosDistribuidos)} serão remanejadas em ${selecionados.length} ${selecionados.length === 1 ? "dia" : "dias"}; ${minutosParaHora(restante)} serão enviadas para Freelance.`;
  } else {
    const faltam = Math.ceil(restante / 120);
    aviso.textContent = `Ainda restam ${minutosParaHora(restante)}. Selecione mais ${faltam} ${faltam === 1 ? "dia" : "dias"} ou marque o envio da sobra restante para Freelance.`;
  }
}

function abrirEspelho() {
  const mesFiltro = document.getElementById("filtroMes").value;
  if (!mesFiltro) return mostrarMensagem("mensagem", "Selecione um mês primeiro.", "erro");
  window.location.href = `./ponto-espelho.html?mes=${encodeURIComponent(mesFiltro)}`;
}

function abrirFreelance() {
  window.location.href = `./ponto-freelance.html`;
}

function _fmtMinutos(min) {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  return `${h}:${String(r).padStart(2, "0")}`;
}