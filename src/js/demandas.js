import { exigirLogin, apiFetch } from "./auth.js";
import { mostrarMensagem, escapeHTML, renderizarPerfil } from "./ui.js";
import {
  listaDemandas, normalizarDemanda, podeConcluirDemanda, rotuloStatusDemanda,
} from "./demandas-comum.js";
import {
  ativarNotificacoesPush, desativarNotificacoesPush, estadoPush,
  podeInstalarApp, aoMudarInstalacao, instalarApp,
} from "./pwa.js";

let colaboradorAtual = null;
let minhasDemandas = [];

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
    d.eta ? `ETA ${d.eta}` : "",
    d.etb ? `ETB ${d.etb}` : "",
    d.etc ? `ETC ${d.etc}` : "",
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
    const demandas = ordenarDemandas(listaDemandas(dados).map(normalizarDemanda));
    if (!demandas.length) {
      lista.innerHTML = '<p class="ajuda">Nenhuma demanda direcionada na base ainda. ' +
        'Direcione pelo botão 👷🏻‍♂️ de cada OS no molde do Daily Update.</p>';
      return;
    }
    lista.innerHTML = demandas.map((d) => `
      <div class="demanda-item">
        <div class="info"><strong>${escapeHTML(rotuloDemanda(d))}</strong>
          <div class="ajuda">${escapeHTML(detalhesDemanda(d) || "Sem detalhes informados")}</div>
          <div class="ajuda">👷 ${escapeHTML(d.colaboradorNome || "Colaborador não informado")}</div>
          <div class="demanda-status ${classeStatus(d)}">${escapeHTML(rotuloStatusDemanda(d))}</div>
          ${d.naoConcluida && d.motivo
            ? `<div class="demanda-motivo">Motivo: ${escapeHTML(d.motivo)}</div>` : ""}
        </div>
      </div>`).join("");
  } catch (err) {
    lista.innerHTML = `<p class="ajuda">Não foi possível carregar as demandas da base: ${escapeHTML(err.message)}</p>`;
  }
}

/* ===== Notificações push + instalar (botão explícito) ===== */
async function atualizarCardPush() {
  const estado = await estadoPush();
  const btnAtivar = $("btnAtivarPush");
  const btnDesativar = $("btnDesativarPush");
  const texto = $("textoNotificacoes");
  if (!estado.suportado) {
    btnAtivar.disabled = true;
    btnDesativar.classList.add("hidden");
    texto.textContent = "Este navegador não suporta notificações push. " +
      "No iPhone, instale o Portal na tela inicial (Compartilhar → Adicionar à Tela de Início) " +
      "e abra pelo ícone para ativar. As demandas continuam aparecendo aqui e no aviso ao logar.";
    return;
  }
  if (estado.assinado && estado.permissao === "granted") {
    btnAtivar.classList.add("hidden");
    btnDesativar.classList.remove("hidden");
    texto.textContent = "✅ Notificações ativadas neste aparelho: você será avisado de demanda nova e ETA próximo.";
  } else if (estado.permissao === "denied") {
    btnAtivar.classList.remove("hidden");
    btnAtivar.disabled = false;
    btnDesativar.classList.add("hidden");
    texto.textContent = "⚠️ As notificações estão bloqueadas para o Portal neste aparelho. " +
      "Libere nas configurações do navegador (site → Notificações → Permitir) e toque em Ativar.";
  } else {
    btnAtivar.classList.remove("hidden");
    btnAtivar.disabled = false;
    btnDesativar.classList.add("hidden");
    texto.textContent = "Ative as notificações para ser avisado neste aparelho quando uma " +
      "demanda nova for direcionada para você ou quando houver ETA próximo.";
  }
}

function atualizarBotaoInstalar() {
  $("btnInstalarApp").classList.toggle("hidden", !podeInstalarApp());
}

window.addEventListener("DOMContentLoaded", async () => {
  colaboradorAtual = exigirLogin("../../index.html");
  if (!colaboradorAtual) return;
  renderizarPerfil(colaboradorAtual);

  $("btnAtualizarDemandas").addEventListener("click", async () => {
    try {
      await carregarMinhas();
      if (ehLider()) await carregarBase();
      mostrarMensagem("mensagem", "✅ Lista de demandas atualizada.", "sucesso");
    } catch (err) {
      mostrarMensagem("mensagem", "❌ Erro ao atualizar demandas: " + err.message, "erro");
    }
  });

  $("btnAtivarPush").addEventListener("click", async (event) => {
    const btn = event.currentTarget;
    btn.disabled = true;
    btn.textContent = "Ativando...";
    try {
      await ativarNotificacoesPush();
      mostrarMensagem("mensagem",
        "✅ Notificações ativadas neste aparelho.", "sucesso");
    } catch (err) {
      mostrarMensagem("mensagem", "❌ " + err.message, "erro");
    } finally {
      btn.textContent = "🔔 Ativar notificações";
      await atualizarCardPush();
    }
  });
  $("btnDesativarPush").addEventListener("click", async (event) => {
    const btn = event.currentTarget;
    btn.disabled = true;
    try {
      await desativarNotificacoesPush();
      mostrarMensagem("mensagem",
        "Notificações desativadas neste aparelho. As demandas seguem aparecendo aqui e no aviso ao logar.",
        "sucesso");
    } catch (err) {
      mostrarMensagem("mensagem",
        "❌ Não foi possível desativar: " + err.message + " Tente novamente.", "erro");
    } finally {
      btn.disabled = false;
      await atualizarCardPush();
    }
  });
  $("btnInstalarApp").addEventListener("click", async () => {
    try {
      const instalou = await instalarApp();
      mostrarMensagem("mensagem",
        instalou
          ? "✅ Portal instalado neste aparelho."
          : "Instalação não concluída. Você pode instalar depois pelo menu do navegador.",
        instalou ? "sucesso" : "erro");
    } catch (err) {
      mostrarMensagem("mensagem", "❌ " + err.message, "erro");
    } finally {
      atualizarBotaoInstalar();
    }
  });
  aoMudarInstalacao(atualizarBotaoInstalar);
  atualizarBotaoInstalar();
  atualizarCardPush();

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
