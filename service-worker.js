/* Portal do Colaborador — service worker (PWA + Push)
   - App shell em cache para abrir rápido / offline básico.
   - Rede primeiro (network-first) no mesmo domínio: tela nova
     publicada aparece sem esperar o cache vencer.
   - API (outro domínio) e qualquer dado autenticado NUNCA
     entram no cache: requisição cross-origin não é interceptada.
   - Push: mostra a notificação e abre a tela indicada ao tocar. */

const CACHE = "portal-shell-v19";

/* Arquivos do app shell, relativos à raiz (escopo do SW).
   Ao adicionar tela nova, inclua html/css/js aqui e suba a
   versão do CACHE para o aparelho baixar o shell novo. */
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./src/html/admin.html",
  "./src/html/daily-update.html",
  "./src/html/demandas.html",
  "./src/html/documentos.html",
  "./src/html/epi.html",
  "./src/html/estoque-publico.html",
  "./src/html/master.html",
  "./src/html/mensagens.html",
  "./src/html/ponto.html",
  "./src/html/ponto-espelho.html",
  "./src/html/ponto-freelance.html",
  "./src/html/rpc.html",
  "./src/html/rpc-relatorio.html",
  "./src/html/tst.html",
  "./src/css/admin.css",
  "./src/css/daily-update.css",
  "./src/css/demandas.css",
  "./src/css/documentos.css",
  "./src/css/epi.css",
  "./src/css/estoque-publico.css",
  "./src/css/global.css",
  "./src/css/index.css",
  "./src/css/mensagens.css",
  "./src/css/ponto.css",
  "./src/css/ponto-espelho.css",
  "./src/css/ponto-freelance.css",
  "./src/css/rpc.css",
  "./src/css/rpc-relatorio.css",
  "./src/css/tst.css",
  "./src/js/admin.js",
  "./src/js/auth.js",
  "./src/js/config.js",
  "./src/js/daily-update.js",
  "./src/js/demandas.js",
  "./src/js/demandas-comum.js",
  "./src/js/direcionamento.js",
  "./src/js/documentos.js",
  "./src/js/epi.js",
  "./src/js/formatos.js",
  "./src/js/estoque-publico.js",
  "./src/js/index.js",
  "./src/js/master.js",
  "./src/js/mensagens.js",
  "./src/js/notificacoes-card.js",
  "./src/js/ponto.js",
  "./src/js/ponto-espelho.js",
  "./src/js/ponto-freelance.js",
  "./src/js/primeiro-acesso-link.js",
  "./src/js/pwa.js",
  "./src/js/push-assinatura.js",
  "./src/js/rpc.js",
  "./src/js/tema.js",
  "./src/js/tst.js",
  "./src/js/rpc-relatorio.js",
  "./src/js/ui.js",
  "./src/assets/favicon/icon-192.png",
  "./src/assets/favicon/icon-512.png",
  "./src/assets/favicon/apple-touch-icon.png",
  "./src/assets/img/operador-mao-levantada.webp",
  "./src/assets/img/operadora-mao-levantada.webp",
  "./src/assets/img/banner-admin.webp",
  "./src/assets/img/banner-epi.webp",
  "./src/assets/img/banner-ponto.webp",
  "./src/assets/img/banner-rpc.webp",
  "./src/assets/doc/manual-lider.pdf",
  "./src/assets/doc/manual-operador.pdf",
  "./src/assets/doc/manual-tst.pdf",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((chaves) => Promise.all(
        chaves.filter((chave) => chave !== CACHE).map((chave) => caches.delete(chave))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  let url;
  try { url = new URL(request.url); } catch { return; }

  // API e CDNs (cross-origin): direto na rede, sem cache.
  // É aqui que ficam os dados autenticados — nunca cachear.
  if (url.origin !== self.location.origin) return;

  // Mesmo domínio (app shell): rede primeiro, cache como reserva.
  event.respondWith(
    fetch(request)
      .then((resposta) => {
        if (resposta && resposta.ok) {
          const copia = resposta.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copia)).catch(() => {});
        }
        return resposta;
      })
      .catch(async () => {
        const emCache = await caches.match(request, { ignoreSearch: true });
        if (emCache) return emCache;
        if (request.mode === "navigate") {
          const inicio = await caches.match("./index.html");
          if (inicio) return inicio;
        }
        throw new Error("Sem conexão e sem cópia em cache.");
      })
  );
});

/* ===== Push =====
   Payload esperado da API (JSON): { titulo/title, corpo/body/mensagem,
   url/link, tag }. Texto puro também é aceito como corpo. */
self.addEventListener("push", (event) => {
  let dados = {};
  try {
    dados = event.data ? event.data.json() : {};
  } catch {
    dados = { corpo: event.data ? event.data.text() : "" };
  }
  const titulo = dados.titulo || dados.title || "Portal do Colaborador";
  const corpo = dados.corpo || dados.body || dados.mensagem || "Você tem um aviso novo no Portal.";
  const url = dados.url || dados.link || "./src/html/demandas.html";
  event.waitUntil(
    self.registration.showNotification(titulo, {
      body: corpo,
      icon: "./src/assets/favicon/icon-192.png",
      badge: "./src/assets/favicon/icon-192.png",
      tag: dados.tag || "portal-aviso",
      renotify: true,
      data: { url },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destino = new URL(
    event.notification.data?.url || "./index.html",
    self.registration.scope
  ).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true })
      .then((clientes) => {
        for (const cliente of clientes) {
          if (cliente.url === destino && "focus" in cliente) return cliente.focus();
        }
        const aberto = clientes.find((cliente) => "navigate" in cliente && "focus" in cliente);
        if (aberto) {
          return aberto.navigate(destino).then((cliente) => cliente && cliente.focus());
        }
        return self.clients.openWindow(destino);
      })
  );
});
