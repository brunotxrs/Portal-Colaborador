import { CONFIG } from "./config.js";
import { exigirLogin } from "./auth.js";
import { mostrarMensagem, escapeHTML } from "./ui.js";

let colaboradorAtual = null;
let naviosMolde = [];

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

function confirmar(titulo, texto, rotulo = "Confirmar") {
  return new Promise((resolve) => {
    const modal = document.getElementById("modalConfirmacao");
    document.getElementById("modalTitulo").textContent = titulo;
    document.getElementById("modalTexto").textContent = texto;
    const btnOk = document.getElementById("btnModalConfirmar");
    const btnCancelar = document.getElementById("btnModalCancelar");
    btnOk.textContent = rotulo;
    modal.classList.remove("hidden");
    const fechar = (valor) => {
      modal.classList.add("hidden");
      btnOk.onclick = null;
      btnCancelar.onclick = null;
      resolve(valor);
    };
    btnOk.onclick = () => fechar(true);
    btnCancelar.onclick = () => fechar(false);
    modal.onclick = (event) => { if (event.target === modal) fechar(false); };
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
      const iNavio = celulas.findIndex((c) => /^VESSELS?$/i.test(c));
      if (iNavio >= 0) {
        col = { navio: iNavio };
        celulas.forEach((c, i) => {
          const u = c.toUpperCase();
          if (u.includes("FAZENDINHA")) return;
          if (u.includes("ETA") && (u.includes("ITACOATIARA") || col.etaIta === undefined)) col.etaIta = i;
          else if (u.startsWith("ETB")) col.etb = i;
          else if (u.startsWith("ETS")) col.ets = i;
          else if (u === "STATUS") col.status = i;
        });
        continue;
      }
      const nome = col ? celulas[col.navio] : "";
      if (col && nome && !/^\d+$/.test(nome) && col.etaIta !== undefined) {
        linhas.push({
          terminal, navio: nome, etaIta: celulas[col.etaIta],
          etb: celulas[col.etb], ets: celulas[col.ets], status: celulas[col.status],
        });
      }
    }
  }
  return linhas;
}

/* Filtra só navios do molde e monta as atualizações para a API. */
function atualizacoesDaPlanilha(linhas, alertas) {
  const molde = new Map(naviosMolde.map((n) => [normalizarNome(n.nome), n]));
  const porNavio = {};
  for (const l of linhas) {
    const nome = normalizarNome(l.navio);
    if (!molde.has(nome)) continue;
    (porNavio[nome] = porNavio[nome] || []).push(l);
  }
  const upds = [];
  for (const [nome, ocorrencias] of Object.entries(porNavio)) {
    const navio = molde.get(nome);
    const portoMolde = navio.os?.[0]?.porto || navio.porto_padrao || "";
    let escolhida = ocorrencias.find((o) => terminalCombina(o.terminal, portoMolde));
    if (ocorrencias.length > 1 && !escolhida) {
      alertas.push(`⚠ ${nome} aparece em ${ocorrencias.length} terminais e nenhum bate com o porto do molde (${portoMolde}). Usada a primeira ocorrência — confira.`);
      escolhida = ocorrencias[0];
    } else if (ocorrencias.length > 1) {
      const outras = ocorrencias.filter((o) => o !== escolhida);
      alertas.push(`ℹ ${nome} também aparece em ${outras.map((o) => o.terminal).join(", ")} — ignorado, pois o molde está em ${portoMolde}.`);
    }
    const eta = interpretarData(escolhida.etaIta);
    const etb = interpretarData(escolhida.etb);
    const etc = interpretarData(escolhida.ets);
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
    upds.push(upd);
  }
  for (const nome of molde.keys()) {
    if (!porNavio[nome]) alertas.push(`ℹ ${nome} não foi encontrado no line-up — mantidas as datas do molde.`);
  }
  return upds;
}

/* ===== Tela ===== */
const $ = (id) => document.getElementById(id);
const valor = (id) => $(id).value.trim();

async function carregarMolde() {
  const { navios } = await chamarApi("/daily-update/navios");
  naviosMolde = navios || [];
  const lista = $("listaMolde");
  const blocos = naviosMolde.flatMap((n) =>
    (n.os || []).map((o) => ({ navio: n.nome, ...o })));
  if (!blocos.length) {
    lista.innerHTML = '<p class="ajuda">Nenhum navio/OS no molde ainda. Cadastre acima.</p>';
    return;
  }
  lista.innerHTML = blocos.map((b) => `
    <div class="os-item">
      <div class="info"><strong>MV ${escapeHTML(b.navio)}</strong> — ${escapeHTML(b.os)}
        <div class="ajuda">${escapeHTML(b.servico || "")} · ${escapeHTML(b.cliente || "—")} ·
        ${escapeHTML(b.status || "")} · ETA ${escapeHTML(b.eta || "—")} ·
        ETB ${escapeHTML(b.etb || "—")} · ETC ${escapeHTML(b.etc || "—")}</div>
      </div>
      <button type="button" class="btn-icone" data-excluir-os="${escapeHTML(b.id)}"
        data-rotulo="${escapeHTML(b.navio)} (${escapeHTML(b.os)})" title="Excluir OS do molde">🗑️</button>
    </div>`).join("");
  lista.querySelectorAll("[data-excluir-os]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const ok = await confirmar("Excluir OS do molde",
        `Excluir ${btn.dataset.rotulo} do molde? Ela sai do próximo update.`, "Excluir");
      if (!ok) return;
      try {
        await chamarApi(`/daily-update/os/${btn.dataset.excluirOs}`, { method: "DELETE" });
        mostrarMensagem("mensagem", "✅ OS excluída do molde.", "sucesso");
        await carregarMolde();
      } catch (err) {
        mostrarMensagem("mensagem", "❌ " + err.message, "erro");
      }
    });
  });
}

async function salvarOs() {
  const navio = valor("fNavio").toUpperCase();
  const os = valor("fOs").toUpperCase();
  const servico = valor("fServico").toUpperCase();
  if (!navio || !os || !servico) {
    return mostrarMensagem("mensagem", "Informe navio, OS e serviço.", "erro");
  }
  try {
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
        servico,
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
    ["fNavio", "fOs", "fOsCliente", "fCliente", "fServico", "fCarga",
     "fLocal", "fPorto", "fAgencia", "fEta", "fEtb", "fEtc"]
      .forEach((id) => { $(id).value = ""; });
    await carregarMolde();
  } catch (err) {
    mostrarMensagem("mensagem", "❌ " + err.message, "erro");
  }
}

function mostrarResultadoImportacao(texto, alertas) {
  $("resultadoImportacao").innerHTML =
    `<p>${escapeHTML(texto)}</p>` +
    alertas.map((a) => `<p>${escapeHTML(a)}</p>`).join("");
}

async function importarLineup() {
  const arquivo = $("arquivoLineup").files[0];
  if (!arquivo) return mostrarMensagem("mensagem", "Escolha o arquivo do line-up primeiro.", "erro");
  if (typeof window.XLSX === "undefined") {
    return mostrarMensagem("mensagem",
      "Biblioteca de Excel não carregou (sem internet?). Use a opção de texto do prospecto.", "erro");
  }
  try {
    const wb = window.XLSX.read(await arquivo.arrayBuffer(), { type: "array", cellDates: true });
    const alertas = [];
    const linhas = atualizacoesDaPlanilha(linhasDoWorkbook(wb), alertas);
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
    $("saida").value = res.texto || "";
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
  $("btnSalvarOs").addEventListener("click", salvarOs);
  $("btnImportarLineup").addEventListener("click", importarLineup);
  $("btnImportarTexto").addEventListener("click", importarTexto);
  $("btnGerar").addEventListener("click", gerar);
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
