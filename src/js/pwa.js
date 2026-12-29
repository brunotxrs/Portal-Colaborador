import { apiFetch } from "./auth.js";
import { assinarPushComRetry } from "./push-assinatura.js";

/* ============================================
   PWA + PUSH (Web Push / VAPID)
   - Service worker na raiz do site (service-worker.js),
     registrado a partir de qualquer tela (ui.js importa daqui).
   - Push só é pedido por botão explícito do usuário
     (card em Suas Demandas): permissão nunca é solicitada
     sozinha ao abrir a tela.
   - Contrato API: GET /push/chave-publica {chavePublica},
     POST /push/assinatura {assinatura},
     DELETE /push/assinatura.
   ============================================ */

function caminhoRaiz() {
  return window.location.pathname.includes("/src/html/") ? "../../" : "./";
}

let registroPromise = null;

export function registrarServiceWorker() {
  if (!("serviceWorker" in navigator)) return Promise.resolve(null);
  if (!window.isSecureContext) return Promise.resolve(null);
  if (!registroPromise) {
    const raiz = caminhoRaiz();
    registroPromise = navigator.serviceWorker
      .register(`${raiz}service-worker.js`, { scope: raiz })
      .catch((err) => {
        // PWA é complementar: sem ele o Portal segue normal.
        console.warn("Service worker não registrado:", err);
        registroPromise = null;
        return null;
      });
  }
  return registroPromise;
}

/* Instalação: guarda o evento para o botão "Instalar app"
   (só aparece quando o navegador oferece a instalação). */
let eventoInstalar = null;
const ouvintesInstalar = new Set();
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  eventoInstalar = event;
  ouvintesInstalar.forEach((fn) => { try { fn(true); } catch { /* ignore */ } });
});
window.addEventListener("appinstalled", () => {
  eventoInstalar = null;
  ouvintesInstalar.forEach((fn) => { try { fn(false); } catch { /* ignore */ } });
});

export function podeInstalarApp() {
  return Boolean(eventoInstalar);
}

export function aoMudarInstalacao(fn) {
  ouvintesInstalar.add(fn);
  return () => ouvintesInstalar.delete(fn);
}

export async function instalarApp() {
  if (!eventoInstalar) {
    throw new Error("A instalação não foi oferecida por este navegador agora. " +
      "Use o menu do navegador e toque em “Adicionar à tela inicial” / “Instalar app”.");
  }
  const evento = eventoInstalar;
  eventoInstalar = null;
  // Método do beforeinstallprompt (não é o prompt nativo do navegador).
  const mostrarInstalacao = evento.prompt.bind(evento);
  await mostrarInstalacao();
  const escolha = await evento.userChoice.catch(() => null);
  return escolha?.outcome === "accepted";
}

function chavePublicaParaBytes(chavePublica) {
  const base64 = String(chavePublica || "").trim()
    .replace(/-/g, "+").replace(/_/g, "/");
  const preenchido = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  let bruto;
  try {
    bruto = window.atob(preenchido);
  } catch {
    throw new Error("A chave pública de notificações retornada pela API é inválida. Avise o desenvolvedor.");
  }
  const bytes = new Uint8Array(bruto.length);
  for (let i = 0; i < bruto.length; i++) bytes[i] = bruto.charCodeAt(i);
  return bytes;
}

export function pushSuportado() {
  return Boolean(window.isSecureContext
    && "serviceWorker" in navigator
    && "PushManager" in window
    && "Notification" in window);
}

export async function estadoPush() {
  if (!pushSuportado()) return { suportado: false, permissao: "unsupported", assinado: false };
  let assinado = false;
  try {
    const registro = await registrarServiceWorker();
    const assinatura = registro ? await registro.pushManager.getSubscription() : null;
    assinado = Boolean(assinatura);
  } catch { /* estado complementar */ }
  return { suportado: true, permissao: Notification.permission, assinado };
}

/* Chamado somente pelo clique no botão de ativar.
   Lança Error com mensagem clara em cada falha. */
export async function ativarNotificacoesPush() {
  if (!window.isSecureContext) {
    throw new Error("Notificações só funcionam em conexão segura (HTTPS). Abra o Portal pelo endereço oficial.");
  }
  if (!pushSuportado()) {
    throw new Error("Este navegador não suporta notificações push. No iPhone, instale o Portal na tela inicial (Compartilhar → Adicionar à Tela de Início) e tente de novo.");
  }
  if (Notification.permission === "denied") {
    throw new Error("As notificações estão bloqueadas para o Portal neste aparelho. Libere nas configurações do navegador (site → Notificações → Permitir) e tente de novo.");
  }
  const permissao = Notification.permission === "granted"
    ? "granted"
    : await Notification.requestPermission();
  if (permissao !== "granted") {
    throw new Error("Permissão de notificação não concedida. Toque em Ativar e escolha Permitir para receber avisos de demandas e ETA.");
  }

  let dados;
  try {
    dados = await apiFetch("/push/chave-publica", { semRetry: true });
  } catch (err) {
    if (err.status === 404 || err.status === 501 || err.status === 503) {
      throw new Error("As notificações push ainda não estão configuradas na API. O restante do Portal funciona normalmente; tente novamente depois.");
    }
    throw new Error("Não foi possível buscar a chave de notificações na API: " + err.message);
  }
  const chavePublica = dados?.chavePublica || dados?.chave_publica || dados?.publicKey || "";
  if (!chavePublica) {
    throw new Error("As notificações push ainda não estão configuradas na API (sem chave pública). O restante do Portal funciona normalmente.");
  }

  const registro = await registrarServiceWorker();
  if (!registro) {
    throw new Error("Não foi possível registrar o serviço de notificações neste navegador. Recarregue a página e tente de novo.");
  }
  await navigator.serviceWorker.ready;

  let assinatura = await registro.pushManager.getSubscription();
  // Chave pública trocada na API: a assinatura antiga não recebe mais.
  if (assinatura?.options?.applicationServerKey) {
    const atual = new Uint8Array(assinatura.options.applicationServerKey);
    const esperada = chavePublicaParaBytes(chavePublica);
    const igual = atual.length === esperada.length
      && atual.every((byte, i) => byte === esperada[i]);
    if (!igual) {
      await assinatura.unsubscribe().catch(() => false);
      assinatura = null;
    }
  }
  if (!assinatura) {
    try {
      assinatura = await assinarPushComRetry(registro, {
        userVisibleOnly: true,
        applicationServerKey: chavePublicaParaBytes(chavePublica),
      });
    } catch (err) {
      throw new Error("O navegador recusou a assinatura de notificações: " + (err.message || err) +
        " Confira se as notificações estão permitidas para o Portal neste aparelho" +
        " (configurações do navegador/app → Notificações → Permitir), feche e reabra" +
        " o app instalado e tente de novo.");
    }
  }
  try {
    await apiFetch("/push/assinatura", {
      method: "POST",
      semRetry: true,
      body: JSON.stringify({ assinatura: assinatura.toJSON() }),
    });
  } catch (err) {
    throw new Error("Assinatura criada no aparelho, mas a API não confirmou o cadastro: " + err.message +
      " Toque em Ativar novamente para reenviar.");
  }
  return assinatura;
}

export async function desativarNotificacoesPush() {
  if (!pushSuportado()) return;
  const registro = await registrarServiceWorker();
  const assinatura = registro ? await registro.pushManager.getSubscription() : null;
  const endpoint = assinatura?.endpoint || "";
  // Avisa a API primeiro; se ela falhar, mantém a assinatura local
  // para o usuário poder tentar de novo sem ficar inconsistente.
  await apiFetch("/push/assinatura", {
    method: "DELETE",
    semRetry: true,
    body: JSON.stringify(endpoint ? { endpoint } : {}),
  });
  if (assinatura) await assinatura.unsubscribe().catch(() => false);
}
