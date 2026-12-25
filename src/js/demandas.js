import { exigirLogin, apiFetch } from "./auth.js";
import { mostrarMensagem, escapeHTML, renderizarPerfil } from "./ui.js";
import {
  listaDemandas, normalizarDemanda, podeConcluirDemanda, rotuloStatusDemanda,
  rotuloDataProgramacao,
} from "./demandas-comum.js";
import {
  renderizarCheckboxesExecutores, coletarIdsMarcados, nomesMarcados,
} from "./direcionamento.js";

let colaboradorAtual = null;
let minhasDemandas = [];
let demandasBase = [];
let demandaBaseSelecionada = null;
let acaoDemandaBase = null; // "remover" | "redirecionar"
let enviandoDemandaBase = false;

const $ = (id) => document.getElementById(id);

/* Modal próprio de confirmação (nunca alert/confirm/prompt).
   Com motivoObrigatorio, resolve o texto do motivo ou null. */
function confirmar(titulo, texto, rotulo = "Confirmar", opcoes = {}) {
  return new Promise((resolve) => {
    const modal = $("modalConfirmacao");
    $("modalTitulo").textContent = titulo;
    $("modalTexto").textContent = texto;
    const grupoMotivo = $("grupoMotivo");
    const campoMotivo = $("motivoNaoConclusao");
    const erro = $("modalErro");
    grupoMotivo.classList.toggle("hidden", !opcoes.motivoObrigatorio);
    campoMotivo.value = "";
    erro.textContent = "";
    const btnOk = $("btnModalConfirmar");
    const btnCancelar = $("btnModalCancelar");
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
          erro.textContent = "Informe o motivo de não concluída para continuar.";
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

function rotuloDemanda(d) {
  const navio = String(d.navio || "").replace(/^\s*(MV|MT)\s+/i, "");
  return `${navio ? `MV ${navio}` : "Navio não informado"}${d.os ? ` (${d.os})` : ""}`;
}

function detalhesDemanda(d) {
  const partes = [
    d.servico || "",
    d.cliente || "",
    d.porto || "",
    d.eta ? `${rotuloDataProgramacao("ETA", d.eta, d.eta_rotulo)} ${d.eta}` : "",
    d.etb ? `${rotuloDataProgramacao("ETB", d.etb, d.etb_rotulo)} ${d.etb}` : "",
    d.etc ? `${rotuloDataProgramacao("ETC", d.etc)} ${d.etc}` : "",
  ].filter(Boolean);
  return partes.join(" · ");
}

function classeStatus(d) {
  if (d.concluida) return "concluida";
  if (d.naoConcluida) return "nao-concluida";
  return "pendente";
}

function ordenarDemandas(demandas) {
  const peso = (d) => (d.pendente ? 0 : 1);
  return [...demandas].sort((a, b) =>
    peso(a) - peso(b)
    || String(b.criadoEm || "").localeCompare(String(a.criadoEm || ""))
    || rotuloDemanda(a).localeCompare(rotuloDemanda(b)));
}

function renderizarMinhas() {
  const lista = $("listaMinhasDemandas");
  if (!minhasDemandas.length) {
    lista.innerHTML = '<p class="ajuda">Nenhuma demanda direcionada para você ainda. ' +
      'Quando o líder direcionar uma atividade do Daily Update, ela aparece aqui.</p>';
    return;
  }
  lista.innerHTML = ordenarDemandas(minhasDemandas).map((d) => `
    <div class="demanda-item">
      <div class="info"><strong>${escapeHTML(rotuloDemanda(d))}</strong>
        <div class="ajuda">${escapeHTML(detalhesDemanda(d) || "Sem detalhes informados")}</div>
        <div class="demanda-status ${classeStatus(d)}">${escapeHTML(rotuloStatusDemanda(d))}</div>
        ${d.naoConcluida && d.motivo
          ? `<div class="demanda-motivo">Motivo: ${escapeHTML(d.motivo)}</div>` : ""}
      </div>
      ${d.pendente ? `
      <div class="demanda-acoes">
        <button type="button" class="btn-icone" data-concluir="${escapeHTML(d.id)}"
          title="Marcar como concluída" aria-label="Concluir ${escapeHTML(rotuloDemanda(d))}">✅</button>
        <button type="button" class="btn-icone" data-nao-concluir="${escapeHTML(d.id)}"
          title="Marcar como não concluída" aria-label="Não concluir ${escapeHTML(rotuloDemanda(d))}">❌</button>
      </div>` : ""}
    </div>`).join("");
  lista.querySelectorAll("[data-concluir]").forEach((btn) => {
    btn.addEventListener("click", () => concluirDemanda(btn));
  });
  lista.querySelectorAll("[data-nao-concluir]").forEach((btn) => {
    btn.addEventListener("click", () => naoConcluirDemanda(btn));
  });
}

function demandaDoBotao(btn, atributo) {
  return minhasDemandas.find((d) => String(d.id) === String(btn.dataset[atributo]));
}

async function concluirDemanda(btn) {
  const demanda = demandaDoBotao(btn, "concluir");
  if (!demanda) return;
  // Bloqueio no front (a API também bloqueia): só depois do dia do ETC.
  if (podeConcluirDemanda(demanda) === false) {
    await confirmar("Ainda não pode concluir",
      `A demanda ${rotuloDemanda(demanda)} tem ETC em ${demanda.etc}. ` +
      "A conclusão só pode ser confirmada depois que passar o dia do ETC. " +
      "Se a atividade não for realizada, use o ❌ e informe o motivo.",
      "Entendi");
    return;
  }
  const ok = await confirmar("Concluir demanda",
    `Confirmar que você concluiu ${rotuloDemanda(demanda)}` +
    `${demanda.servico ? ` — ${demanda.servico}` : ""}?`,
    "✅ Concluir");
  if (!ok) return;
  btn.disabled = true;
  try {
    await apiFetch(`/demandas/${encodeURIComponent(demanda.id)}/concluir`, {
      method: "PATCH", body: "{}",
    });
    mostrarMensagem("mensagem",
      `✅ Demanda ${rotuloDemanda(demanda)} marcada como concluída.`, "sucesso");
    await carregarMinhas();
    if (ehLider()) await carregarBase();
  } catch (err) {
    mostrarMensagem("mensagem", "❌ Não foi possível concluir: " + err.message, "erro");
    btn.disabled = false;
  }
}

async function naoConcluirDemanda(btn) {
  const demanda = demandaDoBotao(btn, "naoConcluir");
  if (!demanda) return;
  const motivo = await confirmar("Não concluída",
    `Registrar que ${rotuloDemanda(demanda)} NÃO foi concluída? Informe o motivo para o líder.`,
    "❌ Não concluída", { motivoObrigatorio: true });
  if (motivo === null) return;
  btn.disabled = true;
  try {
    await apiFetch(`/demandas/${encodeURIComponent(demanda.id)}/nao-concluir`, {
      method: "PATCH", body: JSON.stringify({ motivo }),
    });
    mostrarMensagem("mensagem",
      `❌ Demanda ${rotuloDemanda(demanda)} registrada como não concluída.`, "sucesso");
    await carregarMinhas();
    if (ehLider()) await carregarBase();
  } catch (err) {
    mostrarMensagem("mensagem",
      "❌ Não foi possível registrar: " + err.message, "erro");
    btn.disabled = false;
  }
}

async function carregarMinhas() {
  const dados = await apiFetch("/demandas/minhas");
  minhasDemandas = listaDemandas(dados).map(normalizarDemanda);
  renderizarMinhas();
}

function ehLider() {
  return String(colaboradorAtual?.perfil || "").toUpperCase() === "LIDER";
}

async function carregarBase() {
  const lista = $("listaDemandasBase");
  try {
    const dados = await apiFetch("/daily-update/demandas");
    demandasBase = ordenarDemandas(listaDemandas(dados).map(normalizarDemanda));
    if (!demandasBase.length) {
      lista.innerHTML = '<p class="ajuda">Nenhuma demanda direcionada na base ainda. ' +
        'Direcione pelo botão 👷🏻‍♂️ de cada OS no molde do Daily Update.</p>';
      return;
    }
    lista.innerHTML = demandasBase.map((d) => `
      <div class="demanda-item">
        <div class="info"><strong>${escapeHTML(rotuloDemanda(d))}</strong>
          <div class="ajuda">${escapeHTML(detalhesDemanda(d) || "Sem detalhes informados")}</div>
          <div class="ajuda">👷 ${escapeHTML(d.colaboradorNome || "Colaborador não informado")}</div>
          <div class="demanda-status ${classeStatus(d)}">${escapeHTML(rotuloStatusDemanda(d))}</div>
          ${d.naoConcluida && d.motivo
            ? `<div class="demanda-motivo">Motivo: ${escapeHTML(d.motivo)}</div>` : ""}
        </div>
        ${d.pendente && d.id !== null && d.id !== undefined ? `
        <div class="demanda-acoes">
          <button type="button" class="btn-icone" data-redirecionar="${escapeHTML(d.id)}"
            title="Redirecionar: marcar um ou mais executores"
            aria-label="Redirecionar ${escapeHTML(rotuloDemanda(d))} marcando um ou mais executores">↪️ Redirecionar</button>
          <button type="button" class="btn-icone btn-remover-demanda" data-remover="${escapeHTML(d.id)}"
            title="Remover esta demanda"
            aria-label="Remover demanda ${escapeHTML(rotuloDemanda(d))}">🗑️ Remover</button>
        </div>` : ""}
      </div>`).join("");
    lista.querySelectorAll("[data-redirecionar]").forEach((btn) => {
      btn.addEventListener("click", () => abrirDemandaBase(btn, "redirecionar"));
    });
    lista.querySelectorAll("[data-remover]").forEach((btn) => {
      btn.addEventListener("click", () => abrirDemandaBase(btn, "remover"));
    });
  } catch (err) {
    lista.innerHTML = `<p class="ajuda">Não foi possível carregar as demandas da base: ${escapeHTML(err.message)}</p>`;
  }
}

/* ===== Remover / redirecionar demanda pendente (líder) =====
   DELETE /demandas/:id
   PATCH  /demandas/:id/redirecionar { colaboradorIds[] }
   Redirecionar define o CONJUNTO FINAL de executores da OS:
   checkbox um ou mais (líder incluído), executores atuais
   pré-marcados; quem desmarcar sai, quem marcar entra. */
function executorAtual(demanda) {
  return demanda.colaboradorNome || "colaborador não informado";
}

/* Executores atuais da OS: todas as demandas pendentes do mesmo
   item do molde (uma linha por executor); sem itemId, só a linha. */
function executoresAtuais(demanda) {
  if (demanda.itemId === null || demanda.itemId === undefined) return [demanda];
  const grupo = demandasBase.filter((d) =>
    d.pendente && String(d.itemId) === String(demanda.itemId));
  return grupo.length ? grupo : [demanda];
}

function textoDemandaBase(novosNomes = null) {
  const d = demandaBaseSelecionada;
  if (!d) return "";
  const base = `${rotuloDemanda(d)}${d.servico ? ` — ${d.servico}` : ""}`;
  if (acaoDemandaBase === "remover") {
    return `Remover a demanda ${base}, direcionada para ${executorAtual(d)}? ` +
      "Ela sai da lista da base e de Suas Demandas do executor. " +
      "Para direcionar de novo, use o botão 👷🏻‍♂️ da OS no Daily Update.";
  }
  const atuais = executoresAtuais(d)
    .map((e) => e.colaboradorNome || "colaborador").join(" + ");
  return `${base}. Executor(es) atual(is): ${atuais} → ` +
    `conjunto final: ${novosNomes?.length ? novosNomes.join(" + ") : "marque abaixo"}. ` +
    "Marque um ou mais (líder incluído): quem ficar marcado executa, " +
    "quem desmarcar sai da demanda.";
}

function fecharDemandaBase() {
  if (enviandoDemandaBase) return;
  $("modalDemandaBase").classList.add("hidden");
  demandaBaseSelecionada = null;
  acaoDemandaBase = null;
}

async function abrirDemandaBase(btn, acao) {
  const demanda = demandasBase.find((d) =>
    String(d.id) === String(btn.dataset[acao === "remover" ? "remover" : "redirecionar"]));
  if (!demanda) {
    mostrarMensagem("mensagem",
      "❌ Demanda não encontrada na lista. Toque em Atualizar lista e tente de novo.", "erro");
    return;
  }
  demandaBaseSelecionada = demanda;
  acaoDemandaBase = acao;
  const modal = $("modalDemandaBase");
  const lista = $("novosExecutores");
  const btnConfirmar = $("btnConfirmarDemandaBase");
  $("demandaBaseTitulo").textContent = acao === "remover"
    ? "🗑️ Remover demanda" : "↪️ Redirecionar demanda";
  $("demandaBaseTexto").textContent = textoDemandaBase();
  $("demandaBaseErro").textContent = "";
  $("grupoNovosExecutores").classList.toggle("hidden", acao !== "redirecionar");
  btnConfirmar.textContent = acao === "remover" ? "🗑️ Remover" : "↪️ Redirecionar";
  btnConfirmar.disabled = acao === "redirecionar"; // libera após carregar a lista
  modal.classList.remove("hidden");
  if (acao === "remover") {
    btnConfirmar.focus();
    return;
  }
  lista.innerHTML = '<p class="ajuda">Carregando colaboradores...</p>';
  try {
    // Mesmo padrão do Daily: inclui o líder como possível executor.
    const { usuarios } = await apiFetch("/usuarios?incluirLider=1");
    if (demandaBaseSelecionada !== demanda || acaoDemandaBase !== "redirecionar") return;
    const colaboradores = (usuarios || [])
      .filter((u) => u && u.id !== undefined && u.id !== null)
      .sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || "")));
    if (!colaboradores.length) {
      lista.innerHTML = '<p class="ajuda">Nenhum colaborador ou líder na base.</p>';
      $("demandaBaseErro").textContent =
        "Nenhum colaborador ou líder cadastrado na base para receber a demanda.";
      return;
    }
    renderizarCheckboxesExecutores(lista, colaboradores, {
      idsMarcados: executoresAtuais(demanda)
        .map((e) => e.colaboradorId)
        .filter((id) => id !== null && id !== undefined),
      rotuloMarcado: "executor atual",
    });
    $("demandaBaseTexto").textContent = textoDemandaBase(nomesMarcados(lista));
    btnConfirmar.disabled = false;
    lista.querySelector('input[type="checkbox"]')?.focus();
  } catch (err) {
    if (demandaBaseSelecionada !== demanda) return;
    lista.innerHTML = '<p class="ajuda">Erro ao carregar os colaboradores.</p>';
    $("demandaBaseErro").textContent =
      "Não foi possível carregar os colaboradores da base: " + err.message;
    mostrarMensagem("mensagem",
      "❌ Não foi possível carregar os colaboradores da base: " + err.message, "erro");
  }
}

async function confirmarDemandaBase() {
  const demanda = demandaBaseSelecionada;
  const acao = acaoDemandaBase;
  if (!demanda || !acao || enviandoDemandaBase) return;
  const erro = $("demandaBaseErro");
  const lista = $("novosExecutores");
  let colaboradorIds = [];
  let novosNomes = [];
  if (acao === "redirecionar") {
    colaboradorIds = coletarIdsMarcados(lista);
    novosNomes = nomesMarcados(lista);
    if (!colaboradorIds.length) {
      erro.textContent = "Marque pelo menos um executor (colaborador ou líder) " +
        "para redirecionar. Para tirar todos, use Remover.";
      mostrarMensagem("mensagem",
        "❌ Marque pelo menos um executor para redirecionar a demanda.", "erro");
      lista.querySelector('input[type="checkbox"]')?.focus();
      return;
    }
  }
  const btnConfirmar = $("btnConfirmarDemandaBase");
  const rotuloBotao = btnConfirmar.textContent;
  enviandoDemandaBase = true;
  btnConfirmar.disabled = true;
  $("btnCancelarDemandaBase").disabled = true;
  btnConfirmar.textContent = acao === "remover" ? "Removendo..." : "Redirecionando...";
  erro.textContent = "";
  try {
    if (acao === "remover") {
      await apiFetch(`/demandas/${encodeURIComponent(demanda.id)}`, { method: "DELETE" });
    } else {
      await apiFetch(`/demandas/${encodeURIComponent(demanda.id)}/redirecionar`, {
        method: "PATCH",
        body: JSON.stringify({ colaboradorIds }),
      });
    }
    enviandoDemandaBase = false;
    fecharDemandaBase();
    // Atualiza a base e as minhas (o líder pode ser um dos executores).
    await carregarBase();
    let avisoAtualizacao = "";
    try {
      await carregarMinhas();
    } catch {
      avisoAtualizacao = " Toque em Atualizar lista para conferir Suas Demandas.";
    }
    mostrarMensagem("mensagem",
      (acao === "remover"
        ? `🗑️ Demanda ${rotuloDemanda(demanda)} de ${executorAtual(demanda)} removida.`
        : `↪️ Demanda ${rotuloDemanda(demanda)} redirecionada: ` +
          `executor(es) agora ${novosNomes.join(" + ")}.`)
      + avisoAtualizacao,
      "sucesso");
  } catch (err) {
    const texto = acao === "remover"
      ? "Não foi possível remover a demanda: " + err.message
      : "Não foi possível redirecionar a demanda: " + err.message;
    erro.textContent = texto;
    mostrarMensagem("mensagem", "❌ " + texto, "erro");
  } finally {
    enviandoDemandaBase = false;
    btnConfirmar.disabled = false;
    $("btnCancelarDemandaBase").disabled = false;
    btnConfirmar.textContent = rotuloBotao;
  }
}

window.addEventListener("DOMContentLoaded", async () => {
  colaboradorAtual = exigirLogin("../../index.html");
  if (!colaboradorAtual) return;
  renderizarPerfil(colaboradorAtual);

  $("btnCancelarDemandaBase").addEventListener("click", fecharDemandaBase);
  $("btnConfirmarDemandaBase").addEventListener("click", confirmarDemandaBase);
  $("modalDemandaBase").addEventListener("click", (event) => {
    if (event.target === $("modalDemandaBase")) fecharDemandaBase();
  });
  $("novosExecutores").addEventListener("change", () => {
    $("demandaBaseTexto").textContent =
      textoDemandaBase(nomesMarcados($("novosExecutores")));
    $("demandaBaseErro").textContent = "";
  });

  $("btnAtualizarDemandas").addEventListener("click", async () => {
    try {
      await carregarMinhas();
      if (ehLider()) await carregarBase();
      mostrarMensagem("mensagem", "✅ Lista de demandas atualizada.", "sucesso");
    } catch (err) {
      mostrarMensagem("mensagem", "❌ Erro ao atualizar demandas: " + err.message, "erro");
    }
  });


  try {
    await carregarMinhas();
  } catch (err) {
    $("listaMinhasDemandas").innerHTML =
      '<p class="ajuda">Não foi possível carregar suas demandas agora.</p>';
    mostrarMensagem("mensagem",
      "❌ Erro ao carregar suas demandas: " + err.message +
      " Toque em Atualizar lista para tentar de novo.", "erro");
  }
  if (ehLider()) {
    $("cardDemandasBase").classList.remove("hidden");
    await carregarBase();
  }
});
