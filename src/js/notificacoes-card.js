import { mostrarMensagem } from "./ui.js";
import {
  ativarNotificacoesPush, desativarNotificacoesPush, estadoPush,
  podeInstalarApp, aoMudarInstalacao, instalarApp,
} from "./pwa.js";

/* Card "Notificações e aplicativo" reutilizado:
   colaborador dentro da engrenagem ⚙️ Configurações (index),
   líder na Administração, TST nas Configurações da engrenagem
   (textos proprios via opcoes). IDs iguais, um por página. */
export function ligarCardNotificacoes(idMensagem, opcoes = {}) {
  const textoAtivado = opcoes.textoAtivado
    || "✅ Notificações ativadas neste aparelho: você será avisado de demanda nova, ETA próximo e mensagem nova, conforme seu perfil.";
  const textoSemSuporte = opcoes.textoSemSuporte
    || "Este navegador não suporta notificações push. "
      + "No iPhone, instale o Portal na tela inicial (Compartilhar → Adicionar à Tela de Início) "
      + "e abra pelo ícone para ativar. As demandas continuam aparecendo no aviso ao logar.";
  const textoDesativado = opcoes.textoDesativado
    || "Notificações desativadas neste aparelho. As demandas seguem aparecendo no aviso ao logar.";
  const textoAtivar = opcoes.textoAtivar
    || "Ative as notificações para ser avisado neste aparelho quando houver "
      + "demanda nova, ETA próximo ou mensagem nova para você, conforme seu perfil.";
  const $ = (id) => document.getElementById(id);
  if (!$("btnAtivarPush")) return;

  async function atualizarCardPush() {
    const estado = await estadoPush();
    const btnAtivar = $("btnAtivarPush");
    const btnDesativar = $("btnDesativarPush");
    const texto = $("textoNotificacoes");
    if (!estado.suportado) {
      btnAtivar.disabled = true;
      btnDesativar.classList.add("hidden");
      texto.textContent = textoSemSuporte;
      return;
    }
    if (estado.assinado && estado.permissao === "granted") {
      btnAtivar.classList.add("hidden");
      btnDesativar.classList.remove("hidden");
      texto.textContent = textoAtivado;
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
      texto.textContent = textoAtivar;
    }
  }
  function atualizarBotaoInstalar() {
    $("btnInstalarApp").classList.toggle("hidden", !podeInstalarApp());
  }

  $("btnAtivarPush").addEventListener("click", async (event) => {
    const btn = event.currentTarget;
    btn.disabled = true;
    btn.textContent = "Ativando...";
    try {
      await ativarNotificacoesPush();
      mostrarMensagem(idMensagem, "✅ Notificações ativadas neste aparelho.", "sucesso");
    } catch (err) {
      mostrarMensagem(idMensagem, "❌ " + err.message, "erro");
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
      mostrarMensagem(idMensagem, textoDesativado, "sucesso");
    } catch (err) {
      mostrarMensagem(idMensagem,
        "❌ Não foi possível desativar: " + err.message + " Tente novamente.", "erro");
    } finally {
      btn.disabled = false;
      await atualizarCardPush();
    }
  });
  $("btnInstalarApp").addEventListener("click", async () => {
    try {
      const instalou = await instalarApp();
      mostrarMensagem(idMensagem,
        instalou
          ? "✅ Portal instalado neste aparelho."
          : "Instalação não concluída. Você pode instalar depois pelo menu do navegador.",
        instalou ? "sucesso" : "erro");
    } catch (err) {
      mostrarMensagem(idMensagem, "❌ " + err.message, "erro");
    } finally {
      atualizarBotaoInstalar();
    }
  });
  aoMudarInstalacao(atualizarBotaoInstalar);
  atualizarBotaoInstalar();
  atualizarCardPush();
}
