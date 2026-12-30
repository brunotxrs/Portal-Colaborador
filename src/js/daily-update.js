import { exigirLogin, apiFetch } from "./auth.js";
import { mostrarMensagem, escapeHTML, formatarDataLocal } from "./ui.js";
import { listaDemandas, normalizarDemanda, dataDailyParaDia, hojeMeiaNoite,
  chaveOrdemProgramacao, rotuloDataProgramacao } from "./demandas-comum.js";
import {
  renderizarCheckboxesExecutores, coletarIdsMarcados, nomesMarcados,
  nomeDoRetorno,
} from "./direcionamento.js";

let colaboradorAtual = null;
let naviosMolde = [];
let demandasBase = [];
let colaboradoresBase = null;

/* Chamada central (auth.js): 401 -> login, spinner, retry de rede. */
async function chamarApi(caminho, opcoes = {}) {
  return apiFetch(caminho, opcoes);
}

function confirmar(titulo, texto, rotulo = "Confirmar", opcoes = {}) {
  return new Promise((resolve) => {
    const modal = document.getElementById("modalConfirmacao");
    document.getElementById("modalTitulo").textContent = titulo;
    document.getElementById("modalTexto").textContent = texto;
    const grupoMotivo = document.getElementById("grupoMotivoConclusao");
    const campoMotivo = document.getElementById("motivoConclusao");
    const erro = document.getElementById("modalErro");
    grupoMotivo.classList.toggle("hidden", !opcoes.motivoObrigatorio);
    campoMotivo.value = "";
    erro.textContent = "";
    const btnOk = document.getElementById("btnModalConfirmar");
    const btnCancelar = document.getElementById("btnModalCancelar");
    btnOk.textContent = rotulo;
    modal.classList.remove("hidden");
    if (opcoes.motivoObrigatorio) campoMotivo.focus();
    const fechar = (valor) => {
      modal.classList.add("hidden");
      btnOk.onclick = null;
      btnCancelar.onclick = null;
      modal.onclick = null;
      resolve(valor);
    };
    btnOk.onclick = () => {
      if (opcoes.motivoObrigatorio) {
        const motivo = campoMotivo.value.trim();
        if (motivo.length < 3) {
          erro.textContent = "Informe o motivo de não atendido para continuar.";
          campoMotivo.focus();
          return;
        }
        fechar(motivo);
        return;
      }
      fechar(true);
    };
    btnCancelar.onclick = () => fechar(opcoes.motivoObrigatorio ? null : false);
    modal.onclick = (event) => {
      if (event.target === modal) fechar(opcoes.motivoObrigatorio ? null : false);
    };
  });
}

/* ===== Núcleo do protótipo: normalização, datas e parsing do line-up ===== */
const APELIDOS = { "ECO SPIFIRE": "ECO SPITFIRE" };

function normalizarNome(s) {
  const n = String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toUpperCase().replace(/^\s*(MV|MT)\s+/, "").replace(/[^A-Z0-9 ]/g, " ")
    .replace(/\s+/g, " ").trim();
  return APELIDOS[n] || n;
}

/* Resolve o nome vindo da fonte para a chave do molde.
   Exato primeiro; sem o sufixo (ex.: SCYTHIA GRAECA x SCYTHIA GRAECA II)
   somente quando houver um unico navio compativel no molde. Se existirem
   os dois no molde e a fonte vier sem sufixo, nao adivinha. */
function resolverChaveMolde(nomeFonte, molde) {
  const fonte = normalizarNome(nomeFonte);
  if (molde.has(fonte)) return fonte;
  const compativeis = [...molde.keys()].filter((k) =>
    k.startsWith(fonte + " ") || fonte.startsWith(k + " "));
  return compativeis.length === 1 ? compativeis[0] : null;
}

function interpretarData(bruto, dataReport = new Date()) {
  if (bruto == null) return null;
  const s = String(bruto).trim();
  if (!s || s === "-") return null;
  const m = s.match(/(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{2,4}))?(?:\s+(\d{1,2}):(\d{2}))?(?:\s*(AM|PM))?/i);
  if (!m) return null;
  const dia = +m[1], mes = +m[2];
  let ano = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : dataReport.getFullYear();
  if (!m[3] && mes < dataReport.getMonth() + 1 - 6) ano++;
  if (!m[3] && mes > dataReport.getMonth() + 1 + 6) ano--;
  const data = new Date(ano, mes - 1, dia, m[4] ? +m[4] : 0, m[5] ? +m[5] : 0);
  let texto = `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}/${ano}`;
  if (m[4]) texto += ` ${String(+m[4]).padStart(2, "0")}:${m[5]}`;
  else if (m[6]) texto += ` ${m[6].toUpperCase()}`;
  return { texto, data };
}

/* Regra unica data+hora (demandas-comum): ETA/ETB/ETC vencidos
   viram ATA/ATB/ATC e perdem o AGW WP. */
function dataVencida(campo, valor, hoje = new Date()) {
  return rotuloDataProgramacao(campo, valor, null, hoje) !== campo;
}

function semAgwWp(valor) {
  return String(valor || "")
    .replace(/\bAGW\s*\/?\s*WP\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/[\s\-–—,;]+$/, "")
    .trim();
}

function rotuloEValorData(campo, valor) {
  const texto = String(valor || "").trim();
  if (!texto) return { rotulo: campo, valor: "—" };
  if (dataVencida(campo, texto)) {
    return { rotulo: rotuloDataProgramacao(campo, texto), valor: semAgwWp(texto) };
  }
  return { rotulo: campo, valor: texto };
}

/* Aplica a regra no texto gerado pela API (*ETA:* ... AGW WP). */
function ajustarDatasVencidasTexto(texto) {
  return String(texto || "").split("\n").map((linha) => {
    const m = linha.match(/^(\s*\*?)(ETA|ETB|ETC)(\s*:\*?\s*)(.+)$/);
    if (!m || !dataVencida(m[2], m[4])) return linha;
    const rotulo = rotuloDataProgramacao(m[2], m[4]);
    return `${m[1]}${rotulo}${m[3]}${semAgwWp(m[4])}`;
  }).join("\n");
}

/* Ordem do molde = ordem do gerar update: data (ETA/ATA, com
   ETB/ETC de reserva) mais próxima primeiro; sem data vai ao fim. */
function chaveOrdemMolde(bloco) {
  return chaveOrdemProgramacao(bloco);
}

function ordenarBlocosMolde(blocos) {
  return [...blocos].sort((a, b) =>
    chaveOrdemMolde(a) - chaveOrdemMolde(b)
    || String(a.navio || "").localeCompare(String(b.navio || ""))
    || String(a.os || "").localeCompare(String(b.os || "")));
}


/* Cargo conhecido traduzido pro ingles do update; fora do
   dicionario fica como veio da fonte. */
const CARGO_EN = { MILHO: "MAIZE", SOJA: "SOYBEANS", TRIGO: "WHEAT",
  ACUCAR: "SUGAR", "AÇÚCAR": "SUGAR", FARELO: "MEAL", ARROZ: "RICE" };
function traduzirCargo(valor) {
  const texto = String(valor || "").trim().toUpperCase();
  return CARGO_EN[texto] || texto;
}

const STATUS_MAP = { ETA: "AWAITING", LDG: "LOADING", DIS: "DISCHARGING", SLD: "SAILED", ATB: "BERTHED" };

function terminalCombina(terminalPlanilha, portoMolde) {
  const t = normalizarNome(terminalPlanilha), p = normalizarNome(portoMolde);
  if (p.includes("ANCHORAGE")) return t.includes("ANCHORAGE");
  const m = p.match(/HERMASA\s*(I{1,3}|1|2|3)/);
  if (m) {
    const romano = { "1": "I", "2": "II", "3": "III" }[m[1]] || m[1];
    return new RegExp(`HERMASA( TERMINAL)?\\s*-?\\s*${romano}\\b`).test(t) && !t.includes("ANCHORAGE");
  }
  return t.includes(p) || p.includes(t);
}

function formatarCelula(c) {
  if (c instanceof Date) {
    const p = (n) => String(n).padStart(2, "0");
    const base = `${p(c.getDate())}/${p(c.getMonth() + 1)}/${c.getFullYear()}`;
    return (c.getHours() || c.getMinutes()) ? `${base} ${p(c.getHours())}:${p(c.getMinutes())}` : base;
  }
  return String(c ?? "").trim();
}

function linhasDoWorkbook(wb) {
  const linhas = [];
  for (const nomeAba of wb.SheetNames) {
    if (/SAILED/i.test(nomeAba)) continue;
    const matriz = window.XLSX.utils.sheet_to_json(
      wb.Sheets[nomeAba], { header: 1, raw: true, defval: "" });
    let terminal = nomeAba, col = null;
    for (const linha of matriz) {
      const celulas = linha.map(formatarCelula);
      const juntas = celulas.join(" ").toUpperCase();
      if (/HERMASA|ANCHORAGE|TERMINAL|SUPER|AGEO/.test(juntas) &&
          !/VESSELS/.test(juntas) && celulas.filter(Boolean).length <= 2) {
        terminal = celulas.find(Boolean) || terminal; col = null; continue;
      }
      const iNavio = celulas.findIndex((c) =>
        /^(VESSELS?|SHIP|NAVIO|M\s*\/?\s*V)(\s+NAME)?[.:]?$/i.test(c.trim()));
      if (iNavio >= 0) {
        col = { navio: iNavio };
        celulas.forEach((c, i) => {
          const u = normalizarNome(c);
          if (u.includes("FAZENDINHA")) return;
          if (u.includes("ETA") && (u.includes("ITACOATIARA") || col.etaIta === undefined)) col.etaIta = i;
          else if (u.startsWith("ETB")) col.etb = i;
          else if (u.startsWith("ETS") || u.startsWith("ETC")) col.ets = i;
          else if (/\bSTATUS\b/.test(u)) col.status = i;
          // A fonte pode rotular a carga como Cargo ou Product.
          else if (/\b(CARGO|PRODUCT|PRODUTO|CARGA)\b/.test(u)) col.carga = i;
          // E a agencia como Agency ou Agent.
          else if (/\b(AGENCY|AGENT|AGENTS|AGENCIA|AGENTE)\b/.test(u)) col.agencia = i;
        });
        continue;
      }
      const nome = col ? celulas[col.navio] : "";
      if (col && nome && !/^\d+$/.test(nome) && col.etaIta !== undefined) {
        linhas.push({
          terminal, navio: nome, etaIta: celulas[col.etaIta],
          etb: celulas[col.etb], ets: celulas[col.ets], status: celulas[col.status], carga: col.carga !== undefined ? celulas[col.carga] : "", agencia: col.agencia !== undefined ? celulas[col.agencia] : "",
        });
      }
    }
  }
  return linhas;
}

/* Filtra só navios do molde e monta as atualizações para a API. */
function atualizacoesDaPlanilha(linhas, alertas) {
  const molde = new Map(naviosMolde.filter((n) => n.os?.length).map((n) => [normalizarNome(n.nome), n]));
  const porNavio = {};
  for (const l of linhas) {
    const nome = resolverChaveMolde(l.navio, molde);
    if (!nome) continue;
    (porNavio[nome] = porNavio[nome] || []).push(l);
  }
  const upds = [];
  for (const [nome, ocorrencias] of Object.entries(porNavio)) {
    const navio = molde.get(nome);
    const portoMolde = navio.os?.[0]?.porto || navio.porto_padrao || "";
    let escolhida = ocorrencias.find((o) => terminalCombina(o.terminal, portoMolde)) || ocorrencias[0];
    if (ocorrencias.length > 1 && !escolhida) {
      alertas.push(`⚠ ${nome} aparece em ${ocorrencias.length} terminais e nenhum bate com o porto do molde (${portoMolde}). Usada a primeira ocorrência — confira.`);
      escolhida = ocorrencias[0];
    } else if (ocorrencias.length > 1) {
      const outras = ocorrencias.filter((o) => o !== escolhida);
      alertas.push(`ℹ ${nome} também aparece em ${outras.map((o) => o.terminal).join(", ")} — ignorado, pois o molde está em ${portoMolde}.`);
    }
    const eta = interpretarData(escolhida.etaIta);
    // Virada de ano: ETB/ETC sem ano ou com ano corrente errado
    // derivam da sequencia ETA -> ETB -> ETC (ex.: ETA 01/01/2027
    // e ETC 03/01 ou 03/01/2026 viram 03/01/2027).
    const etb = ajustarAnoSequencia(eta, interpretarData(escolhida.etb));
    const etc = ajustarAnoSequencia(etb || eta, interpretarData(escolhida.ets));
    const statusBruto = String(escolhida.status || "").toUpperCase();
    const atracado = /^(LDG|DIS|SLD)$/.test(statusBruto);
    const upd = { navio: navio.nome, status: STATUS_MAP[statusBruto] || undefined };
    if (eta) { if (atracado) upd.ata = eta.texto; else upd.eta = eta.texto; }
    if (etb) {
      if (eta && etb.data < eta.data) {
        alertas.push(`⚠ ${nome}: ETB ${etb.texto} é anterior ao ETA ${eta.texto} — provável typo na fonte. Mantido o ETB anterior; confira.`);
      } else if (atracado) upd.atb = etb.texto;
      else upd.etb = etb.texto;
    }
    if (etc) upd.etc = etc.texto;
    if (escolhida.carga) upd.carga = traduzirCargo(escolhida.carga);
    if (escolhida.agencia) upd.agencia = String(escolhida.agencia).trim().toUpperCase();
    // Line-up prevalece sobre a programacao: o porto vem do terminal do line-up.
    if (escolhida.terminal) upd.porto = String(escolhida.terminal).trim().toUpperCase().replace(/\s+TERMINAL\s*/g, ' ').replace(/\s+/g, ' ').trim();
    if (upd.porto.includes('ANCHORAGE')) upd.porto = 'ANCHORAGE ITACOATIARA';
    upds.push(upd);
  }
  for (const [nome, navio] of molde.entries()) {
    // Registro sem OS (duplicado/sem uso) nao gera aviso; e se outro registro
    // compativel ja foi atualizado, tambem nao avisa.
    if (!navio.os?.length) continue;
    const compativelAtualizado = Object.keys(porNavio).some((k) =>
      k.startsWith(nome + " ") || nome.startsWith(k + " "));
    if (!porNavio[nome] && !compativelAtualizado) {
      alertas.push(`ℹ ${nome} não foi encontrado no line-up — mantidas as datas do molde.`);
    }
  }
  return upds;
}

/* ===== Tela ===== */
const $ = (id) => document.getElementById(id);
const valor = (id) => $(id).value.trim();

function resultadoMolde(b) {
  const bruto = String(b.resultado || b.conclusao || b.statusConclusao || "").toLowerCase();
  if (bruto === "atendido") return "atendido";
  if (bruto === "nao_atendido" || bruto === "não_atendido" || bruto === "nao atendido") {
    return "nao_atendido";
  }
  return "";
}

async function carregarDemandasBase() {
  try {
    const dados = await chamarApi("/daily-update/demandas", { semSpinner: true });
    demandasBase = listaDemandas(dados).map(normalizarDemanda);
  } catch {
    demandasBase = []; // direcionamento é complementar ao molde
  }
}

async function carregarMolde() {
  const [{ navios }] = await Promise.all([
    chamarApi("/daily-update/navios"),
    carregarDemandasBase(),
  ]);
  naviosMolde = navios || [];
  const lista = $("listaMolde");
  const blocos = ordenarBlocosMolde(naviosMolde.flatMap((n) =>
    (n.os || []).map((o) => ({ navio: n.nome, ...o }))));
  if (!blocos.length) {
    lista.innerHTML = '<p class="ajuda">Nenhum navio/OS no molde ainda. Cadastre acima.</p>';
    return;
  }
  // Item 8: ✅/❌ ao lado do excluir; excluir só libera depois de selecionar.
  lista.innerHTML = blocos.map((b) => {
    const resultado = resultadoMolde(b);
    const motivo = b.motivo || b.motivoNaoAtendido || b.motivo_nao_atendido || "";
    const rotulo = `${b.navio} (${b.os})`;
    const eta = rotuloEValorData("ETA", b.eta);
    const etb = rotuloEValorData("ETB", b.etb);
    const demandasOs = demandasBase
      .filter((d) => String(d.itemId) === String(b.id));
    const nomesPorStatus = (filtro) => demandasOs.filter(filtro)
      .map((d) => d.colaboradorNome || "Colaborador").join(" + ");
    const pendentes = nomesPorStatus((d) => d.pendente);
    const concluidas = nomesPorStatus((d) => d.concluida);
    const naoConcluidas = demandasOs.filter((d) => d.naoConcluida);
    const rotuloDemanda = [
      pendentes
        ? `<div class="demanda-molde pendente">👷 ${escapeHTML(pendentes)} · ⏳ demanda pendente</div>`
        : "",
      concluidas
        ? `<div class="demanda-molde concluida">👷 ${escapeHTML(concluidas)} · ✅ demanda concluída</div>`
        : "",
      ...naoConcluidas.map((d) =>
        `<div class="demanda-molde nao-concluida">👷 ${escapeHTML(d.colaboradorNome || "Colaborador")} · ` +
        `❌ demanda não concluída${d.motivo ? ` — ${escapeHTML(d.motivo)}` : ""}</div>`),
    ].join("");
    return `
    <div class="os-item">
      <div class="info"><strong>MV ${escapeHTML(b.navio)}</strong> — ${escapeHTML(b.os)}
        <div class="ajuda">${escapeHTML(b.servico || "")} · ${escapeHTML(b.cliente || "—")} ·
        ${/^(LOADING|DISCHARGING)$/i.test(String(b.status || "").trim())
          ? `<span class="badge-status-operacao">${escapeHTML(b.status)}</span>`
          : escapeHTML(b.status || "")} · ${eta.rotulo} ${escapeHTML(eta.valor)} ·
        ${etb.rotulo} ${escapeHTML(etb.valor)} · ETC ${escapeHTML(b.etc || "—")}</div>
        ${rotuloDemanda}
        ${resultado ? `<div class="resultado-molde ${resultado}">
          ${resultado === "atendido" ? "✅ Atendido" : "❌ Não atendido"}${motivo ? ` — ${escapeHTML(motivo)}` : ""}
        </div>` : '<div class="ajuda">Selecione ✅ atendido ou ❌ não atendido para poder excluir.</div>'}
      </div>
      <div class="os-acoes">
        <button type="button" class="btn-icone" data-direcionar-os="${escapeHTML(b.id)}"
          data-rotulo="${escapeHTML(rotulo)}"
          title="Direcionar demanda para um ou mais executores" aria-label="Direcionar ${escapeHTML(rotulo)} para um ou mais executores">👷🏻‍♂️</button>
        <button type="button" class="btn-icone" data-editar-os="${escapeHTML(b.id)}"
          data-rotulo="${escapeHTML(rotulo)}"
          title="Atualizar/corrigir este molde" aria-label="Atualizar ${escapeHTML(rotulo)}">🔄</button>
        <button type="button" class="btn-icone btn-resultado${resultado === "atendido" ? " selecionado" : ""}"
          data-concluir-os="${escapeHTML(b.id)}" data-resultado="atendido"
          data-rotulo="${escapeHTML(rotulo)}" aria-pressed="${resultado === "atendido"}"
          title="Marcar como atendido" aria-label="Marcar ${escapeHTML(rotulo)} como atendido">✅</button>
        <button type="button" class="btn-icone btn-resultado${resultado === "nao_atendido" ? " selecionado" : ""}"
          data-concluir-os="${escapeHTML(b.id)}" data-resultado="nao_atendido"
          data-rotulo="${escapeHTML(rotulo)}" aria-pressed="${resultado === "nao_atendido"}"
          title="Marcar como não atendido" aria-label="Marcar ${escapeHTML(rotulo)} como não atendido">❌</button>
        <button type="button" class="btn-icone" data-excluir-os="${escapeHTML(b.id)}"
          data-rotulo="${escapeHTML(rotulo)}" ${resultado ? "" : "disabled"}
          title="${resultado ? "Excluir OS do molde (vai para o histórico)" : "Selecione ✅ ou ❌ antes de excluir"}"
          aria-label="Excluir ${escapeHTML(rotulo)} do molde">🗑️</button>
      </div>
    </div>`;
  }).join("");
  lista.querySelectorAll("[data-direcionar-os]").forEach((btn) => {
    btn.addEventListener("click", () => abrirDirecionarDemanda(btn.dataset.direcionarOs));
  });
  lista.querySelectorAll("[data-editar-os]").forEach((btn) => {
    btn.addEventListener("click", () => editarOs(btn.dataset.editarOs));
  });
  lista.querySelectorAll("[data-concluir-os]").forEach((btn) => {
    btn.addEventListener("click", () => concluirOs(btn));
  });
  lista.querySelectorAll("[data-excluir-os]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (btn.disabled) return;
      const ok = await confirmar("Excluir OS do molde",
        `Excluir ${btn.dataset.rotulo} do molde? Ela sai do próximo update e fica no histórico de atendimentos.`,
        "Excluir");
      if (!ok) return;
      btn.disabled = true;
      try {
        await chamarApi(`/daily-update/os/${btn.dataset.excluirOs}`, { method: "DELETE" });
        mostrarMensagem("mensagem", "✅ OS excluída do molde e registrada no histórico.", "sucesso");
        await carregarMolde();
      } catch (err) {
        mostrarMensagem("mensagem",
          err.status === 409
            ? "❌ Selecione ✅ atendido ou ❌ não atendido antes de excluir. " + err.message
            : "❌ " + err.message,
          "erro");
        btn.disabled = false;
      }
    });
  });
}

async function concluirOs(btn) {
  const resultado = btn.dataset.resultado;
  const rotulo = btn.dataset.rotulo;
  let motivo = "";
  if (resultado === "atendido") {
    const ok = await confirmar("Marcar como atendido",
      `Confirmar que ${rotulo} foi atendido? Depois disso o excluir libera e a OS vai para o histórico.`,
      "✅ Atendido");
    if (!ok) return;
  } else {
    motivo = await confirmar("Marcar como não atendido",
      `Confirmar que ${rotulo} NÃO foi atendido? Informe o motivo. Depois disso o excluir libera e a OS vai para o histórico.`,
      "❌ Não atendido", { motivoObrigatorio: true });
    if (motivo === null) return;
  }
  btn.disabled = true;
  try {
    await chamarApi(`/daily-update/moldes/${btn.dataset.concluirOs}/concluir`, {
      method: "POST",
      body: JSON.stringify({ resultado, motivo: motivo || undefined }),
    });
    mostrarMensagem("mensagem",
      resultado === "atendido"
        ? `✅ ${rotulo} marcado como atendido. Agora pode excluir do molde.`
        : `❌ ${rotulo} marcado como não atendido. Agora pode excluir do molde.`,
      "sucesso");
    await carregarMolde();
  } catch (err) {
    mostrarMensagem("mensagem", "❌ " + err.message, "erro");
    btn.disabled = false;
  }
}

/* ===== Direcionar demanda (👷🏻‍♂️ por OS, só líder) =====
   POST /daily-update/demandas { itemId, colaboradorIds[] }
   -> { demandas: [...criadas], jaDirecionados: [...] }.
   Checkbox um ou mais, líder incluído; quem já está direcionado
   (pendente) nesta OS vem pré-marcado e a API não duplica.
   itemId é o id do item/OS do molde já usado no front
   (data-editar-os / data-excluir-os / PUT /daily-update/os/:id). */
let demandaItemId = null;
let direcionandoDemanda = false;

async function carregarColaboradoresBase() {
  if (colaboradoresBase) return colaboradoresBase;
  const { usuarios } = await chamarApi("/usuarios?incluirLider=1");
  /* Sem filtrar o líder: a API lista líder + colaboradores e ele pode
     receber a demanda (fecha como concluído no Suas Demandas dele). */
  colaboradoresBase = (usuarios || [])
    .filter((u) => u && u.id !== undefined && u.id !== null)
    .sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || "")));
  return colaboradoresBase;
}

async function abrirDirecionarDemanda(itemId) {
  const bloco = naviosMolde.flatMap((n) =>
    (n.os || []).map((o) => ({ navio: n.nome, ...o })))
    .find((b) => String(b.id) === String(itemId));
  if (!bloco) {
    return mostrarMensagem("mensagem", "OS do molde não encontrada para direcionar.", "erro");
  }
  demandaItemId = bloco.id;
  const modal = $("modalDirecionarDemanda");
  const lista = $("direcionarColaboradores");
  const erro = $("direcionarErro");
  const btnConfirmar = $("btnConfirmarDirecionar");
  erro.textContent = "";
  const jaDirecionados = demandasBase.filter((d) =>
    String(d.itemId) === String(bloco.id) && d.pendente
    && d.colaboradorId !== null && d.colaboradorId !== undefined);
  const nomesJa = jaDirecionados
    .map((d) => d.colaboradorNome || "colaborador").join(" + ");
  $("direcionarInfo").textContent =
    `MV ${bloco.navio} (${bloco.os})${bloco.servico ? ` — ${bloco.servico}` : ""}` +
    `${bloco.etc ? ` · ETC ${bloco.etc}` : ""}. ` +
    "Marque um ou mais executores (colaborador ou líder): a demanda cai no " +
    "Suas Demandas de cada um, com aviso ao logar." +
    (jaDirecionados.length
      ? ` Já direcionado(s): ${nomesJa} — já vêm marcados e não duplicam. ` +
        "Desmarcar aqui não remove quem já está direcionado; para trocar o " +
        "conjunto de executores, use Redirecionar em Suas Demandas."
      : "");
  lista.innerHTML = '<p class="ajuda">Carregando colaboradores...</p>';
  btnConfirmar.disabled = true; // libera após carregar a lista
  modal.classList.remove("hidden");
  try {
    const colaboradores = await carregarColaboradoresBase();
    if (String(demandaItemId) !== String(bloco.id)) return; // modal trocou/fechou
    if (!colaboradores.length) {
      lista.innerHTML = '<p class="ajuda">Nenhum colaborador ou líder na base.</p>';
      erro.textContent = "Cadastre um colaborador na Administração antes de direcionar.";
      return;
    }
    renderizarCheckboxesExecutores(lista, colaboradores, {
      idsMarcados: jaDirecionados.map((d) => d.colaboradorId),
      rotuloMarcado: "já direcionado",
    });
    btnConfirmar.disabled = false;
    lista.querySelector('input[type="checkbox"]')?.focus();
  } catch (err) {
    if (String(demandaItemId) !== String(bloco.id)) return;
    lista.innerHTML = '<p class="ajuda">Erro ao carregar os colaboradores.</p>';
    erro.textContent = "Não foi possível carregar os colaboradores da base: " + err.message;
    mostrarMensagem("mensagem",
      "❌ Não foi possível carregar os colaboradores da base: " + err.message, "erro");
  }
}

function fecharDirecionarDemanda() {
  if (direcionandoDemanda) return;
  $("modalDirecionarDemanda").classList.add("hidden");
  demandaItemId = null;
}

async function confirmarDirecionarDemanda() {
  const lista = $("direcionarColaboradores");
  const erro = $("direcionarErro");
  if (!demandaItemId || direcionandoDemanda) return;
  const colaboradorIds = coletarIdsMarcados(lista);
  if (!colaboradorIds.length) {
    erro.textContent = "Marque pelo menos um executor (colaborador ou líder) para direcionar.";
    mostrarMensagem("mensagem",
      "❌ Marque pelo menos um executor para direcionar a demanda.", "erro");
    lista.querySelector('input[type="checkbox"]')?.focus();
    return;
  }
  const nomes = nomesMarcados(lista);
  const btn = $("btnConfirmarDirecionar");
  direcionandoDemanda = true;
  btn.disabled = true;
  $("btnCancelarDirecionar").disabled = true;
  btn.textContent = "Direcionando...";
  erro.textContent = "";
  try {
    const retorno = await chamarApi("/daily-update/demandas", {
      method: "POST",
      body: JSON.stringify({ itemId: demandaItemId, colaboradorIds }),
    });
    const criadas = Array.isArray(retorno?.demandas) ? retorno.demandas : null;
    const jaDirecionados = Array.isArray(retorno?.jaDirecionados)
      ? retorno.jaDirecionados : [];
    const nomesJa = jaDirecionados
      .map((item) => nomeDoRetorno(item, colaboradoresBase || []));
    const nomesNovos = criadas
      ? criadas.map((item) => nomeDoRetorno(item, colaboradoresBase || []))
      : nomes.filter((nome) => !nomesJa.includes(nome));
    direcionandoDemanda = false;
    fecharDirecionarDemanda();
    const partes = [];
    if (nomesNovos.length) {
      partes.push(`✅ Demanda direcionada para ${nomesNovos.join(" + ")}. ` +
        "Ela aparece em Suas Demandas de cada um, com aviso ao logar.");
    }
    if (nomesJa.length) {
      partes.push(`ℹ️ Já estava direcionada para ${nomesJa.join(" + ")} ` +
        "(sem duplicar).");
    }
    mostrarMensagem("mensagem",
      partes.join(" ") || `✅ Demanda direcionada para ${nomes.join(" + ")}.`,
      "sucesso");
    await carregarMolde();
  } catch (err) {
    erro.textContent = "Não foi possível direcionar: " + err.message;
    mostrarMensagem("mensagem",
      "❌ Não foi possível direcionar: " + err.message, "erro");
  } finally {
    direcionandoDemanda = false;
    btn.disabled = false;
    $("btnCancelarDirecionar").disabled = false;
    btn.textContent = "👷🏻‍♂️ Direcionar";
  }
}

let osEditandoId = null;
function limparFormularioMolde() {
  ["fNavio", "fOs", "fOsCliente", "fCliente", "fServico", "fCarga",
   "fLocal", "fPorto", "fAgencia", "fEta", "fEtb", "fEtc"]
    .forEach((id) => { $(id).value = ""; });
  $("fStatus").value = "AWAITING";
  osEditandoId = null;
  $("btnSalvarOs").textContent = "Salvar no molde";
  $("btnCancelarEdicaoOs").classList.add("hidden");
}
function editarOs(id) {
  const bloco = naviosMolde.flatMap((n) =>
    (n.os || []).map((o) => ({ navio: n.nome, ...o })))
    .find((b) => String(b.id) === String(id));
  if (!bloco) return mostrarMensagem("mensagem", "Molde não encontrado para atualizar.", "erro");
  osEditandoId = bloco.id;
  $("fNavio").value = bloco.navio || "";
  $("fOs").value = bloco.os || "";
  $("fOsCliente").value = bloco.os_cliente || bloco.osCliente || "";
  $("fCliente").value = bloco.cliente || "";
  $("fServico").value = bloco.servico || "";
  $("fCarga").value = bloco.carga || "";
  $("fLocal").value = bloco.local || "";
  $("fPorto").value = bloco.porto || "";
  $("fAgencia").value = bloco.agencia || "";
  $("fStatus").value = bloco.status || "AWAITING";
  $("fEta").value = bloco.eta || "";
  $("fEtb").value = bloco.etb || "";
  $("fEtc").value = bloco.etc || "";
  $("btnSalvarOs").textContent = "🔄 Atualizar molde";
  $("btnCancelarEdicaoOs").classList.remove("hidden");
  const card = $("cardCadastroMolde");
  card.open = true;
  card.scrollIntoView({ behavior: "smooth", block: "start" });
  $("fNavio").focus();
  mostrarMensagem("mensagem",
    `Editando MV ${bloco.navio} (${bloco.os}). Corrija e toque em Atualizar molde.`, "sucesso");
}
async function salvarOs() {
  const navio = valor("fNavio").toUpperCase();
  const os = valor("fOs").toUpperCase();
  const servico = valor("fServico").toUpperCase();
  if (!navio || !os) {
    return mostrarMensagem("mensagem",
      "Informe navio e OS-EQT. O restante pode ser preenchido pela Programação.", "erro");
  }
  try {
    if (osEditandoId) {
      await chamarApi(`/daily-update/os/${osEditandoId}`, {
        method: "PUT",
        body: JSON.stringify({
          navio, os,
          osCliente: valor("fOsCliente"),
          cliente: valor("fCliente").toUpperCase(),
          servico: servico,
          carga: valor("fCarga").toUpperCase(),
          local: valor("fLocal").toUpperCase(),
          porto: valor("fPorto").toUpperCase(),
          agencia: valor("fAgencia").toUpperCase(),
          status: $("fStatus").value,
          eta: valor("fEta"), etb: valor("fEtb"), etc: valor("fEtc"),
        }),
      });
      mostrarMensagem("mensagem", `✅ MV ${navio} (${os}) atualizado no molde.`, "sucesso");
      limparFormularioMolde();
      await carregarMolde();
      return;
    }
    const { navio: salvo } = await chamarApi("/daily-update/navios", {
      method: "POST",
      body: JSON.stringify({
        nome: navio,
        agencia: valor("fAgencia").toUpperCase() || undefined,
        cargaPadrao: valor("fCarga").toUpperCase() || undefined,
        portoPadrao: valor("fPorto").toUpperCase() || undefined,
      }),
    });
    await chamarApi(`/daily-update/navios/${salvo.id}/os`, {
      method: "POST",
      body: JSON.stringify({
        os,
        osCliente: valor("fOsCliente") || undefined,
        cliente: valor("fCliente").toUpperCase() || undefined,
        servico: servico || undefined,
        carga: valor("fCarga").toUpperCase() || undefined,
        local: valor("fLocal").toUpperCase() || undefined,
        porto: valor("fPorto").toUpperCase() || undefined,
        agencia: valor("fAgencia").toUpperCase() || undefined,
        status: $("fStatus").value,
        eta: valor("fEta") || undefined,
        etb: valor("fEtb") || undefined,
        etc: valor("fEtc") || undefined,
      }),
    });
    mostrarMensagem("mensagem", `✅ MV ${navio} (${os}) salvo no molde.`, "sucesso");
    limparFormularioMolde();
    await carregarMolde();
  } catch (err) {
    mostrarMensagem("mensagem", "❌ " + err.message, "erro");
  }
}


/* Line-up em PDF: terminal no cabecalho e uma linha por navio com datas. */
function atualizacoesDoTextoLineup(texto, alertas) {
  const linhasBrutas = [];
  const inteiro = String(texto || "").replace(/\s+/g, " ").toUpperCase();
  const terminais = [...inteiro.matchAll(/(HERMASA TERMINAL (I{1,3})|ANCHORAGE)/g)]
    .map((m) => ({ pos: m.index, nome: m[2] ? `HERMASA ${m[2]}` : "ANCHORAGE ITACOATIARA" }));
  for (const navio of naviosMolde.filter((n) => n.os?.length)) {
    const nomeNorm = normalizarNome(navio.nome);
    const semSufixo = nomeNorm.replace(/\s+(I{1,3}|IV|V)$/, "");
    let pos = inteiro.indexOf(nomeNorm);
    if (pos < 0) pos = inteiro.indexOf(semSufixo);
    while (pos >= 0) {
      const trecho = inteiro.slice(pos, pos + 400).split(/\d{1,3}\.\d{3}/)[0];
      const datas = [...trecho.matchAll(/(\d{2}\/\d{2}(?:\s+(?:AM|PM|\d{2}:\d{2}))?)/g)].map((m) => m[1]);
      if (datas.length >= 3) {
        const terminal = [...terminais].reverse().find((t) => t.pos < pos)?.nome || "";
        const ultimas = datas.length >= 5 ? datas.slice(2, 5) : datas.slice(0, 3);
        const status = /\bLDG\b/.test(trecho) ? "LDG" : /\bDIS\b/.test(trecho) ? "DIS" : "ETA";
        linhasBrutas.push({ terminal, navio: navio.nome, etaIta: ultimas[0], etb: ultimas[1], ets: ultimas[2], status, carga: "", agencia: "" });
      }
      pos = inteiro.indexOf(nomeNorm, pos + nomeNorm.length);
    }
  }
  return atualizacoesDaPlanilha(linhasBrutas, alertas);
}

function mostrarResultadoImportacao(texto, alertas) {
  $("resultadoImportacao").innerHTML =
    `<p>${escapeHTML(texto)}</p>` +
    alertas.map((a) => `<p>${escapeHTML(a)}</p>`).join("");
}

async function importarLineup() {
  const arquivo = $("arquivoLineup").files[0];
  if (!arquivo) return mostrarMensagem("mensagem", "Escolha o arquivo do line-up primeiro.", "erro");
  try {
    const alertas = [];
    let linhas;
    if (/\.pdf$/i.test(arquivo.name)) {
      linhas = atualizacoesDoTextoLineup(await textoDoPdf(arquivo), alertas);
    } else {
      if (typeof window.XLSX === "undefined") {
        return mostrarMensagem("mensagem",
          "Biblioteca de Excel não carregou (sem internet?). Use a opção de texto do prospecto.", "erro");
      }
      const wb = window.XLSX.read(await arquivo.arrayBuffer(), { type: "array", cellDates: true });
      linhas = atualizacoesDaPlanilha(linhasDoWorkbook(wb), alertas);
    }
    if (!linhas.length) {
      mostrarResultadoImportacao("Nenhum navio do molde foi encontrado no line-up.", alertas);
      return;
    }
    const res = await chamarApi("/daily-update/importar-lineup", {
      method: "POST", body: JSON.stringify({ linhas }),
    });
    mostrarResultadoImportacao(
      `✅ Line-up importado: ${res.atualizados} OS atualizadas, ${res.ignorados?.length || 0} navios fora do molde ignorados.`,
      alertas);
    await carregarMolde();
  } catch (err) {
    mostrarMensagem("mensagem", "❌ " + err.message, "erro");
  }
}


const ROTULO_PREVIA_AGEO = {
  status: "STATUS", carga: "CARGO", local: "PLACE",
  porto: "PORT", agencia: "AGENCY", eta: "ETA", etb: "ETB", etc: "ETC",
};

async function buscarLineupAgeo() {
  const btn = $("btnBuscarLineupAgeo");
  btn.disabled = true;
  try {
    const res = await chamarApi("/daily-update/lineup-ageo/buscar", {
      method: "POST", body: JSON.stringify({}),
    });
    const encontrados = res.encontrados || [];
    if (!encontrados.length) {
      mostrarResultadoImportacao(
        "⚠ Nenhum navio do molde foi encontrado no line-up da Ageo.", []);
      return;
    }
    const quando = res.consultadoEm
      ? new Date(res.consultadoEm).toLocaleString("pt-BR") : "";
    const linhas = [`Fonte: ${res.fonte || "Line-up Ageo"} — consultado em ${quando}`, ""];
    for (const item of encontrados) {
      linhas.push(`MV ${item.navio}${item.volume ? ` (${item.volume} MT)` : ""}`);
      for (const [campo, rotulo] of Object.entries(ROTULO_PREVIA_AGEO)) {
        const novo = item[campo];
        if (!novo) continue;
        const atual = item.atual?.[campo];
        linhas.push(atual && atual !== novo
          ? `• ${rotulo}: ${atual} → ${novo}`
          : `• ${rotulo}: ${novo}`);
      }
      if (item.clienteSite) {
        linhas.push(`• CLIENT no site: ${item.clienteSite} (não aplicado — prevalece o da Programação${item.atual?.cliente ? `: ${item.atual.cliente}` : ""})`);
      }
      linhas.push("");
    }
    if (res.semMatch?.length) {
      linhas.push(`Sem dados no line-up: ${res.semMatch.join(", ")} (mantido como está).`);
    }
    const ok = await confirmar("Prévia do line-up Ageo",
      linhas.join("\n").trim(), "Aplicar no molde");
    if (!ok) return;
    const aplicado = await chamarApi("/daily-update/lineup-ageo/aplicar", {
      method: "POST", body: JSON.stringify({ itens: encontrados }),
    });
    mostrarResultadoImportacao(
      `✅ Line-up Ageo aplicado: ${aplicado.atualizados} OS atualizadas (${(aplicado.navios || []).join(", ")}).`, []);
    await carregarMolde();
  } catch (err) {
    mostrarMensagem("mensagem", "❌ " + err.message, "erro");
  } finally {
    btn.disabled = false;
  }
}

async function buscarManobrasProa() {
  const btn = $("btnBuscarManobrasProa");
  btn.disabled = true;
  try {
    const res = await chamarApi("/daily-update/manobras-proa/buscar", {
      method: "POST", body: JSON.stringify({}),
    });
    const encontrados = res.encontrados || [];
    if (!encontrados.length) {
      mostrarResultadoImportacao(
        "⚠ Nenhum navio do molde está no quadro de manobras da PROA agora.", []);
      return;
    }
    const quando = res.consultadoEm
      ? new Date(res.consultadoEm).toLocaleString("pt-BR") : "";
    const linhas = [
      `Fonte: ${res.fonte || "PROA ZP-02"} — consultado em ${quando}`,
      ...(res.atualizadoEmSite
        ? [`Quadro atualizado no site em ${res.atualizadoEmSite}`] : []),
      "",
    ];
    for (const item of encontrados) {
      linhas.push(`MV ${item.navio}`);
      for (const m of item.manobras || []) {
        const partes = [
          m.dataHora,
          m.trecho,
          (m.de || m.para) ? `${m.de || "?"} → ${m.para || "?"}` : null,
          m.statusManobra,
          m.calado ? `calado ${Number(m.calado).toFixed(2)} m` : null,
          m.loa ? `LOA ${Number(m.loa).toFixed(2)} m` : null,
        ].filter(Boolean);
        linhas.push(`• Manobra: ${partes.join(" · ")}`);
      }
      if (item.agencia) {
        const atual = item.atual?.agencia;
        linhas.push(atual && atual !== item.agencia
          ? `• AGENCY: ${atual} → ${item.agencia}`
          : `• AGENCY: ${item.agencia}`);
      }
      linhas.push("• CLIENT não muda — prevalece o da Programação"
        + (item.atual?.cliente ? `: ${item.atual.cliente}` : ""));
      linhas.push("");
    }
    if (res.semMatch?.length) {
      linhas.push(`Sem manobra no quadro: ${res.semMatch.join(", ")} (mantido como está).`);
    }
    const ok = await confirmar("Prévia das manobras PROA (ZP-02)",
      linhas.join("\n").trim(), "Aplicar no molde");
    if (!ok) return;
    const aplicado = await chamarApi("/daily-update/manobras-proa/aplicar", {
      method: "POST", body: JSON.stringify({ itens: encontrados }),
    });
    mostrarResultadoImportacao(
      `✅ Manobras PROA aplicadas: ${aplicado.atualizados} OS atualizadas (${(aplicado.navios || []).join(", ")}).`, []);
    await carregarMolde();
  } catch (err) {
    mostrarMensagem("mensagem", "❌ " + err.message, "erro");
  } finally {
    btn.disabled = false;
  }
}

async function importarTexto() {
  const texto = $("textoProspecto").value.trim();
  if (!texto) return mostrarMensagem("mensagem", "Cole o texto do prospecto primeiro.", "erro");
  try {
    const res = await chamarApi("/daily-update/importar-texto", {
      method: "POST", body: JSON.stringify({ texto }),
    });
    mostrarResultadoImportacao(
      res.encontrados?.length
        ? `✅ Texto importado: ${res.atualizados} OS atualizadas (${res.encontrados.map((e) => e.navio).join(", ")}).`
        : "⚠ Nenhum navio do molde foi reconhecido no texto colado.", []);
    await carregarMolde();
  } catch (err) {
    mostrarMensagem("mensagem", "❌ " + err.message, "erro");
  }
}

const CAMPO_PENDENCIA = {
  STATUS: "status", CLIENT: "cliente", SERVICES: "servico", CARGO: "carga",
  PLACE: "local", PORT: "porto", AGENCY: "agencia",
  ETA: "eta", ETB: "etb", ETC: "etc",
};

function renderPendencias(pendencias = []) {
  const box = $("pendencias");
  if (!pendencias.length) { box.innerHTML = ""; return; }
  box.innerHTML = "<h3>⚠ Pendências — informe aqui</h3>" + pendencias.map((p, i) => `
    <div class="pendencia">
      <span><strong>MV ${escapeHTML(p.navio)}</strong> (${escapeHTML(p.os)}) — ${escapeHTML(p.campo)}:</span>
      <input id="pendencia-${i}" placeholder="informe aqui">
      <button type="button" class="btn btn-secundario" data-salvar-pendencia="${i}">Salvar</button>
    </div>`).join("");
  box.querySelectorAll("[data-salvar-pendencia]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const p = pendencias[Number(btn.dataset.salvarPendencia)];
      const novoValor = $(`pendencia-${btn.dataset.salvarPendencia}`).value.trim();
      if (!novoValor) return mostrarMensagem("mensagem", "Informe o valor da pendência.", "erro");
      try {
        await chamarApi(`/daily-update/os/${p.id}`, {
          method: "PUT",
          body: JSON.stringify({ [CAMPO_PENDENCIA[p.campo]]: novoValor.toUpperCase() }),
        });
        mostrarMensagem("mensagem", "✅ Pendência preenchida. Gerando update de novo...", "sucesso");
        await carregarMolde();
        await gerar();
      } catch (err) {
        mostrarMensagem("mensagem", "❌ " + err.message, "erro");
      }
    });
  });
}

async function gerar() {
  try {
    const res = await chamarApi("/daily-update/gerar", { method: "POST", body: "{}" });
    // ETA/ETB vencidos viram ATA/ATB sem AGW WP também no texto final.
    $("saida").value = ajustarDatasVencidasTexto(res.texto || "");
    renderPendencias(res.pendencias || []);
    mostrarMensagem("mensagem",
      `✅ Update gerado com ${res.totalBlocos} OS.` +
      (res.pendencias?.length ? ` ${res.pendencias.length} pendência(s) para informar.` : ""),
      "sucesso");
  } catch (err) {
    mostrarMensagem("mensagem", "❌ " + err.message, "erro");
  }
}

window.addEventListener("DOMContentLoaded", async () => {
  colaboradorAtual = exigirLogin("../../index.html");
  if (!colaboradorAtual) return;
  if (String(colaboradorAtual.perfil || "").toUpperCase() !== "LIDER") {
    mostrarMensagem("mensagem", "Daily Update é somente para o líder da base.", "erro");
    setTimeout(() => { window.location.href = "../../index.html"; }, 1500);
    return;
  }
  $("perfilNome").textContent = colaboradorAtual.nome || "—";
  $("perfilCodigo").textContent = `Matrícula: ${colaboradorAtual.codigo || "—"}`;
  if (colaboradorAtual.fotoUrl) {
    $("avatarFoto").src = colaboradorAtual.fotoUrl;
    $("avatarFoto").classList.remove("hidden");
    $("avatarInicial").classList.add("hidden");
  } else {
    $("avatarInicial").textContent = (colaboradorAtual.nome || "?").trim().charAt(0).toUpperCase();
  }
  $("btnCancelarDirecionar").addEventListener("click", fecharDirecionarDemanda);
  $("direcionarColaboradores").addEventListener("change", () => {
    $("direcionarErro").textContent = "";
  });
  $("btnConfirmarDirecionar").addEventListener("click", confirmarDirecionarDemanda);
  $("modalDirecionarDemanda").addEventListener("click", (event) => {
    if (event.target.id === "modalDirecionarDemanda") fecharDirecionarDemanda();
  });
  $("btnSalvarOs").addEventListener("click", salvarOs);
  $("btnCancelarEdicaoOs").addEventListener("click", limparFormularioMolde);
  $("btnImportarLineup").addEventListener("click", importarLineup);
  $("btnImportarProgramacao").addEventListener("click", importarProgramacaoArquivo);
  $("btnProgramacaoTexto").addEventListener("click", importarProgramacaoTexto);
  $("btnImportarTexto").addEventListener("click", importarTexto);
  /* Buscas de line-up publico por regiao: so a base dona da fonte
     ve os botoes (Ageo/PROA = Itacoatiara). Nova regiao = nova
     entrada neste mapa + fonte na API. */
  const FONTES_LINEUP_POR_BASE = { "EQT-ITA": ["ageo", "proa"] };
  const baseAtual = String(colaboradorAtual.base || colaboradorAtual.baseCodigo || "").toUpperCase();
  if ((FONTES_LINEUP_POR_BASE[baseAtual] || []).length) {
    $("buscasLineupPublico")?.classList.remove("hidden");
  }
  $("btnBuscarLineupAgeo").addEventListener("click", buscarLineupAgeo);
  $("btnBuscarManobrasProa").addEventListener("click", buscarManobrasProa);
  $("btnGerar").addEventListener("click", gerar);
  $("btnBuscarHistoricoDaily").addEventListener("click", buscarHistoricoDaily);
  $("btnPdfHistoricoDaily").addEventListener("click", imprimirHistoricoDaily);
  $("btnPerformanceDaily").addEventListener("click", buscarPerformanceDaily);
  $("btnPdfPerformanceDaily").addEventListener("click", imprimirPerformanceDaily);
  const hojeHist = new Date();
  $("histMes").value = `${hojeHist.getFullYear()}-${String(hojeHist.getMonth() + 1).padStart(2, "0")}`;
  // Filtro de base: so Master; lider ve a propria base.
  if (String(colaboradorAtual.perfil || "").toUpperCase() === "MESTRE") {
    $("grupoHistBase").classList.remove("hidden");
  }
  $("btnCopiar").addEventListener("click", async () => {
    if (!$("saida").value) return mostrarMensagem("mensagem", "Gere o update primeiro.", "erro");
    await navigator.clipboard.writeText($("saida").value);
    mostrarMensagem("mensagem", "✅ Texto copiado com os asteriscos literais.", "sucesso");
  });
  $("btnBaixar").addEventListener("click", () => {
    if (!$("saida").value) return mostrarMensagem("mensagem", "Gere o update primeiro.", "erro");
    const hoje = new Date();
    const p = (n) => String(n).padStart(2, "0");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([$("saida").value], { type: "text/plain;charset=utf-8" }));
    a.download = `update-daily-${hoje.getFullYear()}-${p(hoje.getMonth() + 1)}-${p(hoje.getDate())}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $("btnCompartilhar").addEventListener("click", async () => {
    const texto = $("saida").value;
    if (!texto) return mostrarMensagem("mensagem", "Gere o update primeiro.", "erro");
    if (navigator.share) {
      try { await navigator.share({ text: texto }); } catch { /* usuário cancelou */ }
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, "_blank", "noopener");
    }
  });
  try {
    await carregarMolde();
  } catch (err) {
    mostrarMensagem("mensagem", "❌ " + err.message, "erro");
  }
});

/* ===== Programação de Atendimentos: preencher molde por navio + OS-EQT ===== */
// __PARSER_PROGRAMACAO_INICIO__
const OS_EQT_RE = /\b\d{4}(?:-\d)?W\d{2}\/\d{4}\/[A-Z]{2,4}\b/;
const SERVICO_INICIOS = ["ON HIRE", "OFF HIRE", "DRAFT SURVEY", "CARGO HOLDS",
  "HOLD SEALING", "P&I", "BUNKER", "CONDITION SURVEY", "CARGO SURVEY",
  "PRE-LOADING", "LOADING SURVEY", "DISCHARGE", "TALLY", "SEALING"];

function normalizarOs(os) {
  return String(os || "").toUpperCase().replace(/\s+/g, "");
}

function portoDaProgramacao(local) {
  const l = String(local || "").toUpperCase().trim();
  const hermasa = l.match(/HERMASA\s*(I{1,3})/);
  if (hermasa) return `HERMASA ${hermasa[1]}`;
  if (l.includes("ANCHORAGE")) return "ANCHORAGE ITACOATIARA";
  return l;
}


/* Data seguinte na sequencia ETA -> ETB -> ETC cruzando a
   virada de ano: se ela cai antes da anterior, tenta +1 ano e
   so aceita quando o resultado fica logo depois da anterior
   (ate ~6 meses). Typo longe da virada nao e "corrigido":
   ETB anterior ao ETA continua gerando o alerta de conferir. */
function ajustarAnoSequencia(anterior, atual) {
  if (!anterior || !atual || atual.data >= anterior.data) return atual;
  const ano = atual.data.getFullYear() + 1;
  const data = new Date(ano, atual.data.getMonth(), atual.data.getDate(),
    atual.data.getHours(), atual.data.getMinutes());
  if (data < anterior.data || data - anterior.data > 183 * 86400000) return atual;
  return { data, texto: atual.texto.replace(/\/\d{4}/, `/${ano}`) };
}

/* Campo rotulado do prospecto colado (PLACE: ..., PORT: ...). */
function campoRotulado(texto, rotulos) {
  for (const rotulo of rotulos) {
    const m = String(texto || "").match(
      new RegExp(`^\\s*${rotulo}\\s*:\\s*(.+)$`, "im"));
    if (m && m[1].trim()) return m[1].trim().replace(/\s+/g, " ").toUpperCase();
  }
  return "";
}

function limparNomeNavioSolto(nome) {
  let limpo = String(nome || "").toUpperCase().replace(/\s+/g, " ").trim();
  for (const inicio of SERVICO_INICIOS) {
    const idx = limpo.indexOf(inicio);
    if (idx > 0) limpo = limpo.slice(0, idx).trim();
  }
  return limpo
    .replace(/\b(PLACE|PORT|ETA|ETB|ETC|ETS|CLIENT|CARGO|AGENCY|STATUS)\b.*$/, "")
    .replace(/[^A-Z0-9 .'-]+$/, "").trim();
}

/* Navio do texto solto: rotulo VESSEL/NAVIO, MV/MT em qualquer
   linha ou nome de navio ja salvo no molde citado no texto. */
function navioDoTextoSolto(texto) {
  const rotulado = String(texto || "").match(
    /\b(?:VESSEL|NAVIO|SHIP)\s*:\s*(?:MV|MT)?\s*([^\n]+)/i);
  if (rotulado) {
    const nome = limparNomeNavioSolto(rotulado[1]);
    if (nome) return nome;
  }
  const mv = String(texto || "").match(/\b(?:MV|MT)\s+([^\n]+)/i);
  if (mv) {
    const nome = limparNomeNavioSolto(
      mv[1].split(OS_EQT_RE)[0]);
    if (nome) return nome;
  }
  const molde = typeof naviosMolde !== "undefined" ? naviosMolde : [];
  const textoNorm = ` ${normalizarNome(texto)} `;
  const achado = molde.find((n) => n.nome
    && textoNorm.includes(` ${normalizarNome(n.nome)} `));
  return achado ? String(achado.nome).toUpperCase() : "";
}

/* ETA/ETB/ETC (ETS = ETC) do prospecto, com ano da sequencia. */
function datasDoTextoSolto(texto) {
  const bruto = (rotulo) => {
    const m = String(texto || "").match(new RegExp(
      `\\b${rotulo}\\b\\s*:?\\s*(\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?`
      + `(?:\\s+\\d{1,2}:\\d{2}|\\s*(?:AM|PM))?)`, "i"));
    return m ? interpretarData(m[1]) : null;
  };
  const eta = bruto("ETA") || bruto("ATA");
  const etb = ajustarAnoSequencia(eta, bruto("ETB") || bruto("ATB"));
  const etc = ajustarAnoSequencia(etb || eta, bruto("ETC") || bruto("ETS"));
  return {
    eta: eta ? eta.texto : "",
    etb: etb ? etb.texto : "",
    etc: etc ? etc.texto : "",
  };
}

/* OS solta colada com o prospecto (sem a linha da tabela da
   Programacao): "2812W54/2026/SSM" + "PLACE: ITACOATIARA
   (NOVO REMANSO)/AM" + nome do navio no texto. PLACE vira o
   local do molde e PORT o porto; CLIENT/SERVICES/CARGO/
   AGENCY e ETA/ETB/ETC tambem preenchem quando vierem. */
function registroSoltoDoTexto(texto, os) {
  const datas = datasDoTextoSolto(texto);
  return {
    cliente: campoRotulado(texto, ["CLIENT", "CLIENTE"]),
    navio: navioDoTextoSolto(texto),
    servico: campoRotulado(texto, ["SERVICES", "SERVICE", "SERVIÇO", "SERVICO"]),
    os: os.toUpperCase(),
    osCliente: normalizarOsCliente(campoRotulado(texto, ["OS CLIENTE", "CLIENT OS", "OS DO CLIENTE"])),
    local: campoRotulado(texto, ["PLACE", "LOCAL"]),
    localExplicito: true,
    porto: campoRotulado(texto, ["PORT", "PORTO", "TERMINAL"]),
    carga: campoRotulado(texto, ["CARGO", "CARGA", "PRODUCT", "PRODUTO"]),
    agencia: campoRotulado(texto, ["AGENCY", "AGENT", "AGENCIA", "AGENTE"]),
    statusProgramacao: campoRotulado(texto, ["STATUS"]),
    eta: datas.eta, etb: datas.etb, etc: datas.etc,
  };
}

/* OS-CLIENT que vem quebrado da Programacao ("2026- 1769", com
   espaco depois do hifen): junta SO o padrao numero-hifen-espaco-
   numero, so neste campo. Palavra depois do espaco nao junta e
   nenhuma coluna vizinha e tocada (regra de Bruno, 29/12/2026). */
function normalizarOsCliente(valor) {
  return String(valor || "").trim().replace(/^(\d+)-\s+(\d+)$/, "$1-$2");
}

/* Texto da programação (PDF extraído ou colado): uma linha por OS,
   colunas CLIENTE NAVIO SERVICO OS EQT OS CLIENTE LOCAL STATUS DATA. */
function linhasProgramacaoDoTexto(texto) {
  const linhas = String(texto || "").split(/\r?\n/);
  const registros = [];
  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i];
    const mOs = linha.match(OS_EQT_RE);
    if (!mOs) continue;
    const antes = linha.slice(0, mOs.index).replace(/\s+/g, " ").trim();
    const depois = linha.slice(mOs.index + mOs[0].length).replace(/\s+/g, " ").trim();
    const mNavio = antes.match(/\b(MV|MT)\s+(.+)$/i);
    if (!mNavio) {
      // OS solta (prospecto colado): reconhece pelo texto todo.
      if (!registros.some((r) => normalizarOs(r.os) === normalizarOs(mOs[0]))) {
        registros.push(registroSoltoDoTexto(texto, mOs[0]));
      }
      continue;
    }
    const cliente = antes.slice(0, mNavio.index).trim();
    let resto = mNavio[2].trim();
    let navio = resto, servico = "";
    let corte = -1;
    for (const inicio of SERVICO_INICIOS) {
      const idx = resto.toUpperCase().indexOf(inicio);
      if (idx > 0 && (corte < 0 || idx < corte)) corte = idx;
    }
    if (corte > 0) {
      navio = resto.slice(0, corte).trim();
      servico = resto.slice(corte).trim();
    }
    // Serviço quebrado em linhas vizinhas (ex.: "ON HIRE BUNKER AND CONDITION" / "SURVEY")
    const anterior = (linhas[i - 1] || "").replace(/\s+/g, " ").trim();
    if (!servico && anterior && !OS_EQT_RE.test(anterior) &&
        SERVICO_INICIOS.some((ini) => anterior.toUpperCase().startsWith(ini))) {
      servico = anterior;
    }
    const proxima = (linhas[i + 1] || "").replace(/\s+/g, " ").trim();
    if (servico && /^(SURVEY|INSPECTION|SEALING)$/i.test(proxima)) {
      servico = `${servico} ${proxima}`;
    }
    /* OS-CLIENT quebrado ("2026- 1769 LOCAL STATUS"): junta o
       numero-hifen-espaco-numero antes de separar as colunas,
       senao o "1769" cairia dentro do LOCAL. So esse padrao. */
    const depoisJunto = depois.replace(/^(\d+)-\s+(\d+)(?=\s|$)/, "$1-$2");
    const mDepois = depoisJunto.match(/^(\S+)\s+(.+?)\s+(Aguardando|Operando|Conclu[ií]do|Cancelado)\b/i);
    registros.push({
      cliente: cliente.toUpperCase(),
      navio: navio.toUpperCase(),
      servico: servico.toUpperCase(),
      os: mOs[0].toUpperCase(),
      osCliente: mDepois ? mDepois[1].toUpperCase()
        : (/^\S+$/.test(depoisJunto) ? depoisJunto.toUpperCase() : ""),
      local: mDepois ? mDepois[2].toUpperCase() : "",
      statusProgramacao: mDepois ? mDepois[3] : "",
    });
  }
  return registros;
}

/* Excel da programação: localiza o cabeçalho e mapeia as colunas. */
function linhasProgramacaoDoWorkbook(wb) {
  const registros = [];
  for (const nomeAba of wb.SheetNames) {
    const matriz = window.XLSX.utils.sheet_to_json(
      wb.Sheets[nomeAba], { header: 1, raw: true, defval: "" });
    let col = null;
    for (const linha of matriz) {
      const celulas = linha.map(formatarCelula);
      const juntas = celulas.join(" ").toUpperCase();
      if (!col && /OS\s*EQT/.test(juntas) && /NAVIO/.test(juntas)) {
        col = {};
        celulas.forEach((c, i) => {
          const u = c.toUpperCase();
          if (u.includes("CLIENTE") && !u.includes("OS")) col.cliente = i;
          else if (u.includes("NAVIO")) col.navio = i;
          else if (u.includes("SERVI")) col.servico = i;
          else if (/OS\s*EQT/.test(u)) col.os = i;
          else if (/OS\s*CLIENTE/.test(u)) col.osCliente = i;
          else if (u.includes("LOCAL")) col.local = i;
          else if (u.includes("STATUS")) col.status = i;
        });
        continue;
      }
      if (col && OS_EQT_RE.test(celulas[col.os] || "")) {
        registros.push({
          cliente: (celulas[col.cliente] || "").toUpperCase(),
          navio: (celulas[col.navio] || "").toUpperCase().replace(/^(MV|MT)\s+/, ""),
          servico: (celulas[col.servico] || "").toUpperCase(),
          os: (celulas[col.os] || "").toUpperCase(),
          osCliente: normalizarOsCliente(celulas[col.osCliente]).toUpperCase(),
          local: (celulas[col.local] || "").toUpperCase(),
          statusProgramacao: celulas[col.status] || "",
        });
      }
    }
  }
  return registros;
}
// __PARSER_PROGRAMACAO_FIM__

async function textoDoPdf(arquivo) {
  const pdfjs = await import(
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.2.67/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.2.67/pdf.worker.min.mjs";
  const pdf = await pdfjs.getDocument({ data: await arquivo.arrayBuffer() }).promise;
  const paginas = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const conteudo = await page.getTextContent();
    const porLinha = new Map();
    for (const item of conteudo.items) {
      const y = Math.round(item.transform[5]);
      const chave = [...porLinha.keys()].find((k) => Math.abs(k - y) <= 2) ?? y;
      if (!porLinha.has(chave)) porLinha.set(chave, []);
      porLinha.get(chave).push({ x: item.transform[4], texto: item.str });
    }
    const linhas = [...porLinha.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([, itens]) => itens.sort((a, b) => a.x - b.x)
        .map((i) => i.texto).join("  "));
    paginas.push(linhas.join("\n"));
  }
  return paginas.join("\n");
}

function mostrarResultadoProgramacao(linhas) {
  $("resultadoProgramacao").innerHTML =
    linhas.map((l) => l.startsWith("<div") ? l : `<p>${escapeHTML(l)}</p>`).join("");
}

async function aplicarProgramacao(registros) {
  if (!registros.length) {
    mostrarResultadoProgramacao(
      ["⚠ Nenhuma OS-EQT foi reconhecida na Programação. Confira o arquivo ou cole o texto."]);
    return;
  }
  const moldeOs = new Map();
  const moldeNavios = new Map();
  for (const n of naviosMolde) {
    moldeNavios.set(normalizarNome(n.nome), n);
    for (const o of n.os || []) {
      moldeOs.set(normalizarOs(o.os), { navio: n, os: o });
    }
  }
  const preenchidas = [], divergencias = [], ignoradas = [], novas = [];
  const vistas = new Set();
  for (const r of registros) {
    vistas.add(normalizarOs(r.os));
    const existente = moldeOs.get(normalizarOs(r.os));
    if (!existente) {
      // Programacao pode trazer o nome sem o sufixo (ex.: SCYTHIA GRAECA);
      // a OS nova so e oferecida se resolver para um unico navio do molde.
      const chave = resolverChaveMolde(r.navio, moldeNavios);
      if (chave) novas.push({ ...r, navioMolde: moldeNavios.get(chave) });
      else ignoradas.push(r.navio
        ? `MV ${r.navio} (${r.os})`
        : `${r.os} (nome do navio não identificado no texto)`);
      continue;
    }
    const atual = existente.os;
    // OS solta/prospecto: PORT e o porto e PLACE e o local;
    // na tabela da Programacao o porto deriva da coluna LOCAL.
    const porto = r.porto || (r.localExplicito ? "" : portoDaProgramacao(r.local));
    // atualizar: fonte nova prevalece (datas do prospecto e
    // porto explicito, como no line-up); silencioso: so preenche
    // vazio, sem divergencia (PLACE x local padrao do molde).
    const campos = [
      ["cliente", r.cliente, atual.cliente],
      ["osCliente", r.osCliente, atual.os_cliente],
      ["servico", r.servico, atual.servico],
      ["carga", r.carga, atual.carga],
      ["agencia", r.agencia, atual.agencia],
      ["porto", porto, atual.porto, { atualizar: Boolean(r.porto) }],
      ["local", r.localExplicito ? r.local : "", atual.local, { silencioso: true }],
      ["eta", r.eta, atual.eta, { atualizar: true }],
      ["etb", r.etb, atual.etb, { atualizar: true }],
      ["etc", r.etc, atual.etc, { atualizar: true }],
    ];
    const corpo = {};
    const nomes = [];
    for (const [campo, novo, velho, opcoes] of campos) {
      if (!novo) continue;
      const difere = String(velho || "").toUpperCase() !== String(novo).toUpperCase();
      if (!velho || (opcoes?.atualizar && difere)) {
        corpo[campo] = novo; nomes.push(campo);
      } else if (difere && !opcoes?.silencioso) {
        divergencias.push(
          `⚠ MV ${existente.navio.nome} (${r.os}): ${campo} no molde é "${velho}" e na Programação é "${novo}" — mantido o do molde, confira.`);
      }
    }
    if (!atual.local && !corpo.local) corpo.local = "ITACOATIARA - AM";
    if (Object.keys(corpo).length) {
      await chamarApi(`/daily-update/os/${atual.id}`, {
        method: "PUT", body: JSON.stringify(corpo),
      });
      preenchidas.push(`MV ${existente.navio.nome} (${r.os}): ${nomes.join(", ") || "local"}`);
    } else {
      preenchidas.push(`MV ${existente.navio.nome} (${r.os}): já estava completa`);
    }
  }
  const naoEncontradas = [...moldeOs.entries()]
    .filter(([os]) => !vistas.has(os))
    .map(([, v]) => `MV ${v.navio.nome} (${v.os.os})`);

  // OS nova de navio já salvo: oferece adicionar, uma a uma, em modal próprio.
  let adicionadas = 0;
  for (const r of novas) {
    const navio = r.navioMolde;
    const ok = await confirmar("OS nova na Programação",
      `MV ${navio.nome} já está no molde e a Programação traz uma OS nova:\n\n` +
      `${r.os} — ${r.servico || "serviço não informado"}\n` +
      `Cliente: ${r.cliente || "—"} · OS cliente: ${r.osCliente || "—"} · Local: ${r.local || "—"}` +
      `${r.porto ? ` · Porto: ${r.porto}` : ""}` +
      `${r.eta ? `\nETA: ${r.eta}` : ""}${r.etb ? ` · ETB: ${r.etb}` : ""}${r.etc ? ` · ETC: ${r.etc}` : ""}\n\n` +
      "Adicionar como bloco novo do update?", "Adicionar");
    if (!ok) continue;
    await chamarApi(`/daily-update/navios/${navio.id}/os`, {
      method: "POST",
      body: JSON.stringify({
        os: r.os,
        osCliente: r.osCliente || undefined,
        cliente: r.cliente || undefined,
        servico: r.servico || undefined,
        carga: r.carga || undefined,
        agencia: r.agencia || undefined,
        local: (r.localExplicito && r.local) || "ITACOATIARA - AM",
        porto: r.porto
          || (r.localExplicito ? undefined : portoDaProgramacao(r.local) || undefined),
        eta: r.eta || undefined,
        etb: r.etb || undefined,
        etc: r.etc || undefined,
      }),
    });
    adicionadas++;
  }

  const secao = (titulo, itens) => itens.length
    ? `<strong>${titulo} (${itens.length})</strong><ul>${itens.map((i) => `<li>${escapeHTML(i)}</li>`).join("")}</ul>` : "";
  const resumoHtml = `<div class="resultado-lista">` +
    `<p>✅ <strong>Programação lida:</strong> ${registros.length} OS encontradas.</p>` +
    secao("Preenchidas/atualizadas", preenchidas) +
    (adicionadas ? `<p>➕ <strong>OS novas adicionadas:</strong> ${adicionadas}</p>` : "") +
    secao("Não encontradas na Programação (mantidas)", naoEncontradas) +
    secao("Ignoradas por navio fora do molde", ignoradas) +
    secao("Divergências para conferir", divergencias) +
    `</div>`;
  const resumo = [resumoHtml];
  mostrarResultadoProgramacao(resumo);
  mostrarMensagem("mensagem", "✅ Molde preenchido pela Programação.", "sucesso");
  await carregarMolde();
}

async function importarProgramacaoArquivo() {
  const arquivo = $("arquivoProgramacao").files[0];
  if (!arquivo) {
    return mostrarMensagem("mensagem", "Escolha o arquivo da Programação primeiro.", "erro");
  }
  try {
    let registros;
    if (/\.pdf$/i.test(arquivo.name)) {
      registros = linhasProgramacaoDoTexto(await textoDoPdf(arquivo));
    } else {
      if (typeof window.XLSX === "undefined") {
        return mostrarMensagem("mensagem",
          "Biblioteca de Excel não carregou (sem internet?). Cole o texto da Programação.", "erro");
      }
      const wb = window.XLSX.read(await arquivo.arrayBuffer(),
        { type: "array", cellDates: true });
      registros = linhasProgramacaoDoWorkbook(wb);
    }
    await aplicarProgramacao(registros);
  } catch (err) {
    mostrarMensagem("mensagem",
      "❌ Não consegui ler a Programação: " + err.message +
      " Tente colar o texto dela no campo abaixo.", "erro");
  }
}

async function importarProgramacaoTexto() {
  const texto = $("textoProgramacao").value.trim();
  if (!texto) return mostrarMensagem("mensagem", "Cole o texto da Programação primeiro.", "erro");
  try {
    await aplicarProgramacao(linhasProgramacaoDoTexto(texto));
  } catch (err) {
    mostrarMensagem("mensagem", "❌ " + err.message, "erro");
  }
}

/* ============================================
   HISTÓRICO DE ATENDIMENTOS (item 8)
   GET /daily-update/historico?mes=&ano=&base=
   -> {itens,total,atendidos,naoAtendidos,percentual}
   ============================================ */
let historicoDailyAtual = null;
let historicoDailyFiltro = "";

function filtroHistoricoDaily() {
  const mes = $("histMes").value;
  const ano = $("histAno").value.trim();
  const params = new URLSearchParams();
  if (/^\d{4}-\d{2}$/.test(mes)) params.set("mes", mes);
  if (/^\d{4}$/.test(ano)) params.set("ano", ano);
  if (String(colaboradorAtual?.perfil || "").toUpperCase() === "MESTRE") {
    const base = $("histBase").value.trim();
    if (base) params.set("base", base);
  }
  return params;
}

function rotuloFiltroHistorico() {
  const mes = $("histMes").value;
  const ano = $("histAno").value.trim();
  if (/^\d{4}-\d{2}$/.test(mes)) {
    const [a, m] = mes.split("-");
    return `${m}/${a}`;
  }
  if (/^\d{4}$/.test(ano)) return `ano ${ano}`;
  return "todos os períodos";
}

/* Historico x Performance: um limpa o resultado do outro
   (filtros ficam), p/ nao empilhar as duas secoes na tela.
   Limpar tambem o cache faz o PDF do outro buscar de novo. */
function limparResultadoHistoricoDaily() {
  historicoDailyAtual = null;
  historicoDailyFiltro = "";
  $("historicoDailyResumo").innerHTML = "";
  $("historicoDailyLista").innerHTML = "";
}
function limparResultadoPerformanceDaily() {
  performanceDailyAtual = null;
  performanceDailyFiltro = "";
  $("performanceDailySecao").classList.add("hidden");
  $("performanceDailyResumo").innerHTML = "";
  $("performanceDailyGrafico").innerHTML = "";
  $("performanceDailySurveyors").innerHTML = "";
  $("performanceDailyTabela").innerHTML = "";
}

/* concluido_em e instante real; o filtro da API corta o dia em
   America/Manaus, entao a exibicao/agrupamento usa o mesmo fuso
   (nunca um dia antes/depois do filtro pelo fuso do aparelho). */
function dataHistoricoTexto(quando) {
  return quando
    ? formatarDataLocal(quando, { timeZone: "America/Manaus" }) : "";
}
function diaHistoricoManaus(quando) {
  if (!quando) return null;
  const data = new Date(quando);
  if (Number.isNaN(data.getTime())) return null;
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Manaus", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(data);
  const parte = (tipo) => Number(partes.find((x) => x.type === tipo)?.value);
  const dia = new Date(parte("year"), parte("month") - 1, parte("day"));
  return Number.isNaN(dia.getTime()) ? null : dia;
}

async function buscarHistoricoDaily() {
  limparResultadoPerformanceDaily();
  const resumo = $("historicoDailyResumo");
  const lista = $("historicoDailyLista");
  resumo.textContent = "Buscando...";
  try {
    const params = filtroHistoricoDaily();
    const dados = await chamarApi(`/daily-update/historico${params.toString() ? "?" + params : ""}`);
    const itens = dados.itens || [];
    const total = Number(dados.total ?? itens.length) || 0;
    const atendidos = Number(dados.atendidos
      ?? itens.filter((i) => resultadoMolde(i) === "atendido").length) || 0;
    const naoAtendidos = Number(dados.naoAtendidos
      ?? itens.filter((i) => resultadoMolde(i) === "nao_atendido").length) || 0;
    const percentual = dados.percentual != null
      ? Number(dados.percentual)
      : (total ? Math.round((atendidos / total) * 100) : 0);
    historicoDailyAtual = { itens, total, atendidos, naoAtendidos, percentual };
    historicoDailyFiltro = params.toString();
    resumo.innerHTML = `<strong>${escapeHTML(rotuloFiltroHistorico())}:</strong> ` +
      `${total} OS · ✅ ${atendidos} atendida(s) · ❌ ${naoAtendidos} não atendida(s) · ` +
      `<strong>${percentual}% atendido</strong>`;
    if (!itens.length) {
      lista.innerHTML = '<p class="ajuda">Nenhuma OS concluída neste filtro.</p>';
      return historicoDailyAtual;
    }
    lista.innerHTML = itens.map((i) => {
      const resultado = resultadoMolde(i);
      const motivo = i.motivo || i.motivoNaoAtendido || i.motivo_nao_atendido || "";
      const quando = i.concluido_em || i.concluidoEm || i.excluido_em || i.criado_em || "";
      const dataTexto = dataHistoricoTexto(quando);
      return `<div class="os-item">
        <div class="info"><strong>MV ${escapeHTML(i.navio || "—")}</strong> — ${escapeHTML(i.os || "—")}
          <div class="ajuda">${escapeHTML(i.servico || "")} · ${escapeHTML(i.cliente || "—")}` +
          `${i.base_codigo || i.baseCodigo ? " · " + escapeHTML(i.base_codigo || i.baseCodigo) : ""}` +
          `${dataTexto ? " · " + escapeHTML(dataTexto) : ""}</div>
          <div class="resultado-molde ${resultado}">
            ${resultado === "atendido" ? "✅ Atendido" : "❌ Não atendido"}${motivo ? ` — ${escapeHTML(motivo)}` : ""}
            <span class="executor-historico">· 👷 Executor: ${escapeHTML(i.executor_nome || i.executorNome || i.executor || "—")}</span>
          </div>
        </div>
      </div>`;
    }).join("");
    return historicoDailyAtual;
  } catch (err) {
    resumo.textContent = "";
    lista.innerHTML = "";
    mostrarMensagem("mensagem", "❌ Erro ao buscar histórico: " + err.message, "erro");
    return null;
  }
}

async function imprimirHistoricoDaily() {
  const dados = (historicoDailyAtual
      && historicoDailyFiltro === filtroHistoricoDaily().toString())
    ? historicoDailyAtual
    : await buscarHistoricoDaily();
  if (!dados) return;
  const linhas = dados.itens.map((i) => {
    const resultado = resultadoMolde(i);
    const motivo = i.motivo || i.motivoNaoAtendido || i.motivo_nao_atendido || "";
    const quando = i.concluido_em || i.concluidoEm || i.excluido_em || i.criado_em || "";
    return `<tr>
      <td class="col-data">${escapeHTML(dataHistoricoTexto(quando) || "—")}</td>
      <td class="col-navio">MV ${escapeHTML(i.navio || "—")}</td>
      <td class="col-os">${escapeHTML(i.os || "—")}</td>
      <td class="col-servico">${escapeHTML(i.servico || "—")}</td>
      <td class="col-cliente">${escapeHTML(i.cliente || "—")}</td>
      <td class="col-resultado">${resultado === "atendido" ? "✅ Atendido" : "❌ Não atendido"}</td>
      <td class="col-executor">${escapeHTML(i.executor_nome || i.executorNome || i.executor || "—")}</td>
      <td class="col-motivo">${escapeHTML(motivo || "—")}</td>
    </tr>`;
  }).join("");
  $("historicoPrint").innerHTML = `
    <h1>🚢 Daily Update — Histórico de atendimentos</h1>
    <p>Período: ${escapeHTML(rotuloFiltroHistorico())} ·
       Base: ${escapeHTML(colaboradorAtual?.base || colaboradorAtual?.baseCodigo || "—")} ·
       Emitido em ${new Date().toLocaleString("pt-BR")}</p>
    <p><strong>Total: ${dados.total} OS · ✅ ${dados.atendidos} atendida(s) ·
       ❌ ${dados.naoAtendidos} não atendida(s) · ${dados.percentual}% atendido</strong></p>
    <table class="tabela-historico-daily-print">
      <colgroup><col class="col-data"><col class="col-navio"><col class="col-os"><col class="col-servico"><col class="col-cliente"><col class="col-resultado"><col class="col-executor"><col class="col-motivo"></colgroup>
      <thead><tr><th class="col-data">Data</th><th class="col-navio">Navio</th><th class="col-os">OS</th><th class="col-servico">Serviço</th>
      <th class="col-cliente">Cliente</th><th class="col-resultado">Resultado</th><th class="col-executor">Executor</th><th class="col-motivo">Motivo</th></tr></thead>
      <tbody>${linhas || '<tr><td colspan="8">Nenhuma OS neste filtro.</td></tr>'}</tbody>
    </table>`;
  window.print();
}

/* ============================================
   PERFORMANCE POR COLABORADOR (no histórico)
   GET /daily-update/performance?mes=&ano=&base= (mesmo filtro)
   -> {colaboradores:[{colaborador_nome,total,atendidos,
       nao_atendidos,percentual}]} (formatos alternativos aceitos)
   ============================================ */
let performanceDailyAtual = null;
let performanceDailyFiltro = "";

function normalizarPerformance(dados) {
  const lista = Array.isArray(dados) ? dados
    : (dados.executores || dados.colaboradores || dados.itens || dados.performance
       || dados.linhas || dados.resultados || []);
  return lista.map((c) => {
    const total = Number(c.total ?? c.total_os ?? c.totalOs) || 0;
    const atendidos = Number(c.atendidos ?? c.atendido) || 0;
    const naoAtendidos = Number(c.nao_atendidos ?? c.naoAtendidos
      ?? c.nao_atendido ?? c.nao) || Math.max(0, total - atendidos);
    const bruto = c.percentual ?? c.percentual_atendido
      ?? c.percentualAtendido ?? c.percentual_atendidos;
    const percentual = bruto != null && bruto !== ""
      ? Math.round(Number(bruto) * 10) / 10
      : (total ? Math.round((atendidos / total) * 1000) / 10 : 0);
    return {
      nome: c.colaborador_nome || c.executor_nome || c.nome
        || c.colaborador || c.executor || "—",
      total, atendidos, naoAtendidos, percentual,
    };
  }).sort((a, b) => b.percentual - a.percentual || b.total - a.total
    || String(a.nome).localeCompare(String(b.nome)));
}

function tabelaPerformanceHTML(linhas) {
  const soma = linhas.reduce((acc, c) => ({
    total: acc.total + c.total,
    atendidos: acc.atendidos + c.atendidos,
    naoAtendidos: acc.naoAtendidos + c.naoAtendidos,
  }), { total: 0, atendidos: 0, naoAtendidos: 0 });
  const pctGeral = soma.total
    ? Math.round((soma.atendidos / soma.total) * 1000) / 10 : 0;
  const corpo = linhas.map((c) => `<tr>
      <td>${escapeHTML(c.nome)}</td>
      <td class="col-centro">${c.total}</td>
      <td class="col-centro">${c.atendidos}</td>
      <td class="col-centro">${c.naoAtendidos}</td>
      <td class="col-centro">${escapeHTML(String(c.percentual).replace(".", ","))}%</td>
    </tr>`).join("");
  return { soma, pctGeral, html: `<table class="tabela-performance">
    <thead><tr><th>Colaborador</th><th class="col-centro">Total</th>
    <th class="col-centro">Atendidos</th><th class="col-centro">Não atendidos</th>
    <th class="col-centro">% atendido</th></tr></thead>
    <tbody>${corpo || '<tr><td colspan="5">Nenhum atendimento neste filtro.</td></tr>'}</tbody>
    ${linhas.length ? `<tfoot><tr><td>Total geral</td>
      <td class="col-centro">${soma.total}</td>
      <td class="col-centro">${soma.atendidos}</td>
      <td class="col-centro">${soma.naoAtendidos}</td>
      <td class="col-centro">${String(pctGeral).replace(".", ",")}%</td></tr></tfoot>` : ""}
  </table>` };
}


/* Grafico leve (CSS, sem lib) + Surveyors atuantes.
   Fonte: itens do GET /daily-update/historico (mesmo filtro),
   que trazem navio, os, executor_nome e data de conclusao;
   a performance agregada nao traz OS/navio por colaborador.
   Filtro mes -> barras por semana do mes + surveyor -> navios/OS
   atendidos. Filtro ano (ou todos) -> barras por mes +
   colaborador -> atendidos e nao atendidos com OS/navio. */
function dataItemHistorico(i) {
  const quando = i.concluido_em || i.concluidoEm || i.excluido_em || i.criado_em || "";
  return diaHistoricoManaus(quando);
}
function executorItemHistorico(i) {
  return String(i.executor_nome || i.executorNome || i.executor || "").trim()
    || "Sem executor informado";
}
function barrasPerformanceHTML(grupos, titulo) {
  const maximo = Math.max(1, ...grupos.map((g) => g.atendidos + g.naoAtendidos));
  const colunas = grupos.map((g) => {
    const total = g.atendidos + g.naoAtendidos;
    const pct = total ? Math.round((g.atendidos / total) * 100) : 0;
    const altura = (n) => Math.round((n / maximo) * 100);
    return `<div class="grafico-coluna">
      <div class="grafico-valor">${total ? `${pct}%<small>${g.atendidos}/${total}</small>` : "—"}</div>
      <div class="grafico-barra" role="img"
        aria-label="${escapeHTML(g.rotulo)}: ${g.atendidos} atendida(s), ${g.naoAtendidos} não atendida(s)">
        <div class="grafico-nao" style="height:${altura(g.naoAtendidos)}%"></div>
        <div class="grafico-atendido" style="height:${altura(g.atendidos)}%"></div>
      </div>
      <div class="grafico-rotulo">${escapeHTML(g.rotulo)}</div>
    </div>`;
  }).join("");
  return `<h4 class="grafico-titulo">${escapeHTML(titulo)}</h4>
    <div class="grafico-barras">${colunas}</div>
    <p class="grafico-legenda"><span class="legenda-atendido"></span> Atendidos
      <span class="legenda-nao"></span> Não atendidos · % = nível de atendimento</p>`;
}
function listaOsSurveyorHTML(itens, vazio) {
  if (!itens.length) return `<p class="ajuda">${escapeHTML(vazio)}</p>`;
  return `<ul class="surveyor-os">${itens.map((i) =>
    `<li>🚢 MV ${escapeHTML(String(i.navio || "—").replace(/^\s*(MV|MT)\s+/i, ""))} — OS ${escapeHTML(i.os || "—")}</li>`
  ).join("")}</ul>`;
}
function graficoESurveyorsHTML(itens, paraImpressao = false) {
  const mes = $("histMes").value;
  const modoMes = /^\d{4}-\d{2}$/.test(mes);
  const comData = [];
  let semData = 0;
  for (const i of itens) {
    const data = dataItemHistorico(i);
    if (data) comData.push({ item: i, data });
    else semData += 1;
  }
  let grupos;
  let tituloGrafico;
  if (modoMes) {
    const [ano, mesNum] = mes.split("-").map(Number);
    const ultimoDia = new Date(ano, mesNum, 0).getDate();
    const semanas = Math.ceil(ultimoDia / 7);
    grupos = Array.from({ length: semanas }, (_, idx) => ({
      rotulo: `Sem ${idx + 1}`, atendidos: 0, naoAtendidos: 0,
    }));
    for (const { item, data } of comData) {
      const grupo = grupos[Math.min(semanas - 1, Math.floor((data.getDate() - 1) / 7))];
      if (resultadoMolde(item) === "atendido") grupo.atendidos += 1;
      else if (resultadoMolde(item) === "nao_atendido") grupo.naoAtendidos += 1;
    }
    tituloGrafico = `📈 Atendimento por semana — ${rotuloFiltroHistorico()}`;
  } else {
    const porMes = new Map();
    for (const { item, data } of comData) {
      const chave = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, "0")}`;
      if (!porMes.has(chave)) {
        porMes.set(chave, {
          rotulo: data.toLocaleDateString("pt-BR", { month: "short", year: "2-digit" }),
          atendidos: 0, naoAtendidos: 0,
        });
      }
      const grupo = porMes.get(chave);
      if (resultadoMolde(item) === "atendido") grupo.atendidos += 1;
      else if (resultadoMolde(item) === "nao_atendido") grupo.naoAtendidos += 1;
    }
    grupos = [...porMes.entries()].sort(([a], [b]) => a.localeCompare(b))
      .map(([, grupo]) => grupo);
    tituloGrafico = `📈 Atendimento por mês — ${rotuloFiltroHistorico()}`;
  }
  const porExecutor = new Map();
  for (const i of itens) {
    const nome = executorItemHistorico(i);
    if (!porExecutor.has(nome)) porExecutor.set(nome, { atendidos: [], naoAtendidos: [] });
    const registro = porExecutor.get(nome);
    if (resultadoMolde(i) === "atendido") registro.atendidos.push(i);
    else if (resultadoMolde(i) === "nao_atendido") registro.naoAtendidos.push(i);
  }
  const surveyors = [...porExecutor.entries()]
    .sort((a, b) => (b[1].atendidos.length + b[1].naoAtendidos.length)
      - (a[1].atendidos.length + a[1].naoAtendidos.length)
      || a[0].localeCompare(b[0]));
  const surveyorsHTML = surveyors.length
    ? `<h4 class="grafico-titulo">👷 Surveyors atuantes (${surveyors.length})</h4>` +
      surveyors.map(([nome, registro]) => {
        const total = registro.atendidos.length + registro.naoAtendidos.length;
        const corpo = modoMes
          ? `<p class="ajuda">✅ Navios/OS atendidos:</p>` +
            listaOsSurveyorHTML(registro.atendidos, "Nenhum atendimento concluído neste mês.")
          : `<p class="ajuda">✅ Atendidos:</p>` +
            listaOsSurveyorHTML(registro.atendidos, "Nenhum atendido.") +
            `<p class="ajuda">❌ Não atendidos:</p>` +
            listaOsSurveyorHTML(registro.naoAtendidos, "Nenhum não atendido.");
        return `<details class="surveyor-item"${paraImpressao ? " open" : ""}>
          <summary>👷 ${escapeHTML(nome)} — ${total} OS · ✅ ${registro.atendidos.length} · ❌ ${registro.naoAtendidos.length}</summary>
          ${corpo}</details>`;
      }).join("")
    : '<p class="ajuda">Nenhum surveyor atuante neste filtro.</p>';
  const avisoSemData = semData
    ? `<p class="ajuda">⚠️ ${semData} OS sem data de conclusão ficaram fora das barras (seguem na tabela e nos surveyors).</p>`
    : "";
  return {
    grafico: (grupos.length ? barrasPerformanceHTML(grupos, tituloGrafico)
      : '<p class="ajuda">Sem OS com data para montar o gráfico neste filtro.</p>') + avisoSemData,
    surveyors: surveyorsHTML,
  };
}

async function buscarPerformanceDaily() {
  limparResultadoHistoricoDaily();
  const secao = $("performanceDailySecao");
  const resumo = $("performanceDailyResumo");
  const tabela = $("performanceDailyTabela");
  const grafico = $("performanceDailyGrafico");
  const surveyors = $("performanceDailySurveyors");
  secao.classList.remove("hidden");
  resumo.textContent = "Buscando performance...";
  tabela.innerHTML = "";
  grafico.innerHTML = "";
  surveyors.innerHTML = "";
  try {
    const params = filtroHistoricoDaily();
    const sufixo = params.toString() ? "?" + params : "";
    const [dados, historico] = await Promise.all([
      chamarApi(`/daily-update/performance${sufixo}`),
      // Grafico/surveyors precisam de navio/OS/data/executor:
      // vem do historico; se ele falhar, a tabela segue sozinha.
      chamarApi(`/daily-update/historico${sufixo}`).catch(() => null),
    ]);
    const linhas = normalizarPerformance(dados);
    const itens = historico?.itens || [];
    performanceDailyAtual = { linhas, itens, historicoOk: Boolean(historico) };
    performanceDailyFiltro = params.toString();
    const { soma, pctGeral, html } = tabelaPerformanceHTML(linhas);
    resumo.innerHTML = `<strong>${escapeHTML(rotuloFiltroHistorico())}:</strong> ` +
      `${soma.total} OS · ✅ ${soma.atendidos} atendida(s) · ` +
      `❌ ${soma.naoAtendidos} não atendida(s) · ` +
      `<strong>${String(pctGeral).replace(".", ",")}% atendido</strong>`;
    if (historico) {
      const partes = graficoESurveyorsHTML(itens);
      grafico.innerHTML = partes.grafico;
      surveyors.innerHTML = partes.surveyors;
    } else {
      grafico.innerHTML = '<p class="ajuda">⚠️ Gráfico indisponível: não foi possível buscar o histórico deste filtro.</p>';
    }
    tabela.innerHTML = html;
    return performanceDailyAtual;
  } catch (err) {
    performanceDailyAtual = null;
    resumo.textContent = "";
    mostrarMensagem("mensagem",
      "❌ Erro ao buscar performance: " + err.message, "erro");
    return null;
  }
}

async function imprimirPerformanceDaily() {
  const atual = (performanceDailyAtual
      && performanceDailyFiltro === filtroHistoricoDaily().toString())
    ? performanceDailyAtual
    : await buscarPerformanceDaily();
  if (!atual) return;
  const { soma, pctGeral, html } = tabelaPerformanceHTML(atual.linhas);
  const partes = atual.historicoOk
    ? graficoESurveyorsHTML(atual.itens, true) : null;
  $("historicoPrint").innerHTML = `
    <h1>🚢 Daily Update — Performance por colaborador</h1>
    <p>Período: ${escapeHTML(rotuloFiltroHistorico())} ·
       Base: ${escapeHTML(colaboradorAtual?.base || colaboradorAtual?.baseCodigo || "—")} ·
       Emitido em ${new Date().toLocaleString("pt-BR")}</p>
    <p><strong>Total: ${soma.total} OS · ✅ ${soma.atendidos} atendida(s) ·
       ❌ ${soma.naoAtendidos} não atendida(s) ·
       ${String(pctGeral).replace(".", ",")}% atendido</strong></p>
    ${partes ? partes.grafico + partes.surveyors : ""}
    ${html}`;
  window.print();
}
