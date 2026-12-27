import { exigirLogin, apiFetch } from "./auth.js";
import { mostrarMensagem, renderizarPerfil, comEnvioNavio } from "./ui.js";

/* Mensagens: colaborador envia ao lider escolhendo o assunto
   principal (EPI, RPC, PONTO, DEMANDAS ou Outros) e descrevendo
   na caixa de texto. Reutiliza a API existente POST /mensagens
   (mesma dos avisos/bonequinho): o assunto vai como assunto e
   modulo, e o lider ve em Mensagens dos colaboradores (ADM). */
const ASSUNTOS = ["EPI", "RPC", "PONTO", "DEMANDAS", "Outros"];

window.addEventListener("DOMContentLoaded", () => {
  const colaborador = exigirLogin("../../index.html");
  if (!colaborador) return;
  renderizarPerfil(colaborador);

  const btn = document.getElementById("btnEnviarMensagem");
  btn.addEventListener("click", async () => {
    const assunto = document.getElementById("msgAssunto").value;
    const corpo = document.getElementById("msgCorpo").value.trim();
    if (!ASSUNTOS.includes(assunto)) {
      return mostrarMensagem("mensagem",
        "❌ Selecione o assunto principal: EPI, RPC, PONTO, DEMANDAS ou Outros.", "erro");
    }
    if (corpo.length < 3) {
      return mostrarMensagem("mensagem",
        "❌ Descreva a mensagem para o líder antes de enviar.", "erro");
    }
    btn.disabled = true;
    btn.textContent = "Enviando...";
    try {
      await comEnvioNavio(() => apiFetch("/mensagens", {
        method: "POST", semRetry: true,
        body: JSON.stringify({ assunto, corpo, modulo: assunto, destino: "LIDER" }),
      }), "Enviando mensagem...");
      document.getElementById("msgAssunto").value = "";
      document.getElementById("msgCorpo").value = "";
      mostrarMensagem("mensagem",
        "✅ Mensagem enviada ao líder! Ele vai avaliar seu pedido.", "sucesso");
    } catch (err) {
      mostrarMensagem("mensagem",
        "❌ Não foi possível enviar: " + err.message +
        " Toque em Enviar para tentar novamente.", "erro");
    } finally {
      btn.disabled = false;
      btn.textContent = "✉️ Enviar ao líder";
    }
  });
});
