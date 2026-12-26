import { exigirLogin } from "./auth.js";
import { mostrarMensagem, escapeHTML, renderizarPerfil } from "./ui.js";

/* Documentos: unir PDFs + scanner, 100% no aparelho.
   pdf-lib (1.17.1, última estável do projeto original) é
   carregado via CDN somente quando o usuário usa o módulo
   (escolhe PDFs ou gera o PDF do scanner) — nenhuma outra
   tela do Portal baixa essa biblioteca. */
const PDF_LIB_URL = "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js";
const LIMITE_TOTAL_BYTES = 100 * 1024 * 1024;
const MAIOR_LADO_PAGINA = 2200;

/* ===== FUNCOES PURAS (testaveis em node, sem DOM) INICIO ===== */
export function limitarNumero(valor, minimo, maximo) {
  return Math.max(minimo, Math.min(maximo, valor));
}

/* Valor (0..255) no percentil p de um histograma de luminância. */
export function percentilHistograma(histograma, total, percentil) {
  if (!total) return 0;
  const alvo = (percentil / 100) * total;
  let acumulado = 0;
  for (let valor = 0; valor < histograma.length; valor++) {
    acumulado += histograma[valor];
    if (acumulado >= alvo) return valor;
  }
  return histograma.length - 1;
}

/* Luz/contraste automáticos: estica a faixa útil (p1..p99) para
   quase 0..255 e traduz para os controles existentes, cuja fórmula
   é fator*(v-128)+128+brilho, fator = 259*(c+255)/(255*(259-c)).
   Valores arredondados de 5 em 5, como os botões < >. */
export function calcularAjusteAutomatico(histograma, total) {
  const pBaixo = percentilHistograma(histograma, total, 1);
  const pAlto = percentilHistograma(histograma, total, 99);
  if (pAlto - pBaixo < 30) {
    return { contraste: 0, brilho: 0, pBaixo, pAlto, faixaEstreita: true };
  }
  const fatorAlvo = limitarNumero(255 / (pAlto - pBaixo), 0.8, 2.2);
  const k = (fatorAlvo * 255) / 259;
  const contraste = limitarNumero(
    Math.round(((259 * k - 255) / (k + 1)) / 5) * 5, -20, 70);
  const fator = (259 * (contraste + 255)) / (255 * (259 - contraste));
  const brilho = limitarNumero(
    Math.round((128 * fator - 128 - fator * pBaixo) / 5) * 5, -80, 70);
  return { contraste, brilho, pBaixo, pAlto, faixaEstreita: false };
}

/* Nitidez leve (kernel cruzado) direto nos pixels RGBA.
   Bordas de 1px ficam intactas. */
export function nitidezEmDados(dados, largura, altura, forca = 0.35) {
  const origem = new Uint8ClampedArray(dados);
  const passo = largura * 4;
  for (let y = 1; y < altura - 1; y++) {
    for (let x = 1; x < largura - 1; x++) {
      const i = y * passo + x * 4;
      for (let canal = 0; canal < 3; canal++) {
        const centro = origem[i + canal];
        dados[i + canal] = centro + forca * (4 * centro
          - origem[i - passo + canal] - origem[i + passo + canal]
          - origem[i - 4 + canal] - origem[i + 4 + canal]) / 4;
      }
    }
  }
  return dados;
}
/* ===== FUNCOES PURAS FIM ===== */

const $ = (id) => document.getElementById(id);

let pdfLibPromise = null;
function carregarPdfLib() {
  if (window.PDFLib?.PDFDocument) return Promise.resolve(window.PDFLib);
  if (!pdfLibPromise) {
    pdfLibPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = PDF_LIB_URL;
      script.async = true;
      script.onload = () => {
        if (window.PDFLib?.PDFDocument) resolve(window.PDFLib);
        else {
          pdfLibPromise = null;
          reject(new Error("A biblioteca de PDF carregou incompleta. Recarregue a página e tente de novo."));
        }
      };
      script.onerror = () => {
        pdfLibPromise = null;
        script.remove();
        reject(new Error("Não foi possível baixar a biblioteca de PDF (sem internet?). Conecte-se e tente novamente — os arquivos escolhidos continuam na lista."));
      };
      document.head.appendChild(script);
    });
  }
  return pdfLibPromise;
}

/* Modal próprio de confirmação (nunca alert/confirm/prompt). */
function confirmar(titulo, texto, rotulo = "Confirmar") {
  return new Promise((resolve) => {
    const modal = $("modalConfirmacao");
    $("modalTitulo").textContent = titulo;
    $("modalTexto").textContent = texto;
    const btnOk = $("btnModalConfirmar");
    const btnCancelar = $("btnModalCancelar");
    btnOk.textContent = rotulo;
    modal.classList.remove("hidden");
    const fechar = (valor) => {
      modal.classList.add("hidden");
      btnOk.onclick = null;
      btnCancelar.onclick = null;
      modal.onclick = null;
      resolve(valor);
    };
    btnOk.onclick = () => fechar(true);
    btnCancelar.onclick = () => fechar(false);
    modal.onclick = (event) => { if (event.target === modal) fechar(false); };
  });
}

function formatarTamanho(bytes) {
  if (!Number.isFinite(bytes)) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

function nomePdfSeguro(valor, padrao) {
  const nome = String(valor || "").trim().replace(/[\\/:*?"<>|]/g, "-") || padrao;
  return /\.pdf$/i.test(nome) ? nome : `${nome}.pdf`;
}

/* Mostra o resultado com Baixar / Compartilhar (arquivo de verdade). */
function mostrarResultado(elementoId, blob, nome, descricao) {
  const caixa = $(elementoId);
  const url = URL.createObjectURL(blob);
  caixa.classList.remove("hidden");
  caixa.innerHTML = `
    <strong>✅ PDF gerado:</strong> ${escapeHTML(nome)}
    <div class="ajuda">${escapeHTML(descricao)} · ${formatarTamanho(blob.size)}</div>
    <div class="acoes">
      <button class="btn" type="button" data-baixar>⬇️ Baixar PDF</button>
      <button class="btn btn-secundario" type="button" data-compartilhar>📤 Compartilhar</button>
    </div>`;
  caixa.querySelector("[data-baixar]").addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
  });
  caixa.querySelector("[data-compartilhar]").addEventListener("click", async () => {
    const arquivo = new File([blob], nome, { type: "application/pdf" });
    if (navigator.canShare?.({ files: [arquivo] })) {
      try {
        await navigator.share({ files: [arquivo], title: nome });
      } catch { /* usuário cancelou o compartilhamento */ }
    } else {
      mostrarMensagem("mensagem",
        "Este navegador não compartilha arquivo direto daqui. Toque em Baixar PDF e compartilhe o arquivo baixado.",
        "erro");
    }
  });
  caixa.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

/* ================= Unir PDFs ================= */
let pdfsEscolhidos = []; // { arquivo, paginas|null }

function renderizarPdfs() {
  const lista = $("listaPdfs");
  $("btnLimparPdfs").classList.toggle("hidden", !pdfsEscolhidos.length);
  if (!pdfsEscolhidos.length) {
    lista.innerHTML = '<p class="ajuda">Nenhum PDF escolhido ainda.</p>';
    return;
  }
  const totalPaginas = pdfsEscolhidos.reduce((soma, item) => soma + (item.paginas || 0), 0);
  lista.innerHTML = pdfsEscolhidos.map((item, i) => `
    <div class="arquivo-item">
      <span class="arquivo-ordem">${i + 1}º</span>
      <div class="info"><strong>${escapeHTML(item.arquivo.name)}</strong>
        <div class="ajuda">${formatarTamanho(item.arquivo.size)}${item.paginas
          ? ` · ${item.paginas} página(s)` : " · contando páginas..."}</div>
      </div>
      <div class="arquivo-acoes">
        <button type="button" class="btn-icone" data-subir="${i}" ${i === 0 ? "disabled" : ""}
          title="Mover para cima" aria-label="Mover ${escapeHTML(item.arquivo.name)} para cima">⬆️</button>
        <button type="button" class="btn-icone" data-descer="${i}"
          ${i === pdfsEscolhidos.length - 1 ? "disabled" : ""}
          title="Mover para baixo" aria-label="Mover ${escapeHTML(item.arquivo.name)} para baixo">⬇️</button>
        <button type="button" class="btn-icone" data-remover-pdf="${i}"
          title="Remover da lista" aria-label="Remover ${escapeHTML(item.arquivo.name)}">🗑️</button>
      </div>
    </div>`).join("")
    + `<p class="ajuda">${pdfsEscolhidos.length} arquivo(s)${totalPaginas
      ? ` · ${totalPaginas} página(s) no total` : ""}. A ordem acima é a ordem do PDF final.</p>`;
  lista.querySelectorAll("[data-subir]").forEach((btn) => btn.addEventListener("click", () => {
    const i = Number(btn.dataset.subir);
    [pdfsEscolhidos[i - 1], pdfsEscolhidos[i]] = [pdfsEscolhidos[i], pdfsEscolhidos[i - 1]];
    renderizarPdfs();
  }));
  lista.querySelectorAll("[data-descer]").forEach((btn) => btn.addEventListener("click", () => {
    const i = Number(btn.dataset.descer);
    [pdfsEscolhidos[i + 1], pdfsEscolhidos[i]] = [pdfsEscolhidos[i], pdfsEscolhidos[i + 1]];
    renderizarPdfs();
  }));
  lista.querySelectorAll("[data-remover-pdf]").forEach((btn) => btn.addEventListener("click", () => {
    pdfsEscolhidos.splice(Number(btn.dataset.removerPdf), 1);
    renderizarPdfs();
  }));
}

async function adicionarPdfs(arquivos) {
  const novos = [...arquivos];
  if (!novos.length) return;
  const naoPdf = novos.filter((a) => !/\.pdf$/i.test(a.name) && a.type !== "application/pdf");
  if (naoPdf.length) {
    mostrarMensagem("mensagem",
      `❌ Só entram arquivos PDF aqui. Ignorado(s): ${naoPdf.map((a) => a.name).join(", ")}.`,
      "erro");
  }
  const validos = novos.filter((a) => !naoPdf.includes(a));
  const totalAtual = pdfsEscolhidos.reduce((soma, item) => soma + item.arquivo.size, 0);
  const totalNovo = validos.reduce((soma, a) => soma + a.size, 0);
  if (totalAtual + totalNovo > LIMITE_TOTAL_BYTES) {
    mostrarMensagem("mensagem",
      `❌ Os PDFs somam mais de ${formatarTamanho(LIMITE_TOTAL_BYTES)} e podem travar o aparelho. Una em partes menores.`,
      "erro");
    return;
  }
  const itens = validos.map((arquivo) => ({ arquivo, paginas: null }));
  pdfsEscolhidos.push(...itens);
  renderizarPdfs();
  // Conta páginas e já valida cada PDF (corrompido/protegido sai da lista).
  try {
    const { PDFDocument } = await carregarPdfLib();
    for (const item of itens) {
      try {
        const doc = await PDFDocument.load(await item.arquivo.arrayBuffer());
        item.paginas = doc.getPageCount();
      } catch {
        pdfsEscolhidos = pdfsEscolhidos.filter((outro) => outro !== item);
        mostrarMensagem("mensagem",
          `❌ Não consegui abrir “${item.arquivo.name}”: arquivo corrompido ou protegido por senha. Ele foi retirado da lista.`,
          "erro");
      }
      renderizarPdfs();
    }
  } catch (err) {
    mostrarMensagem("mensagem", "❌ " + err.message, "erro");
  }
}

async function unirPdfs() {
  if (pdfsEscolhidos.length < 2) {
    return mostrarMensagem("mensagem",
      "Escolha pelo menos 2 PDFs para unir. Com 1 só, o arquivo já está pronto para baixar/compartilhar.",
      "erro");
  }
  const btn = $("btnUnirPdfs");
  btn.disabled = true;
  btn.textContent = "Unindo...";
  try {
    const { PDFDocument } = await carregarPdfLib();
    const saida = await PDFDocument.create();
    let totalPaginas = 0;
    for (const item of pdfsEscolhidos) {
      let origem;
      try {
        origem = await PDFDocument.load(await item.arquivo.arrayBuffer());
      } catch {
        throw new Error(`Não consegui abrir “${item.arquivo.name}” (corrompido ou protegido por senha). Remova ele da lista e tente de novo.`);
      }
      const paginas = await saida.copyPages(origem, origem.getPageIndices());
      paginas.forEach((pagina) => saida.addPage(pagina));
      totalPaginas += paginas.length;
    }
    const bytes = await saida.save();
    const nome = nomePdfSeguro($("nomePdfUnido").value, "documentos-unidos.pdf");
    mostrarResultado("resultadoUniao",
      new Blob([bytes], { type: "application/pdf" }), nome,
      `${pdfsEscolhidos.length} PDF(s) unidos · ${totalPaginas} página(s)`);
    mostrarMensagem("mensagem", "✅ PDFs unidos em um único arquivo.", "sucesso");
  } catch (err) {
    mostrarMensagem("mensagem", "❌ " + err.message, "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "🔗 Gerar PDF único";
  }
}

/* ================= Scanner ================= */
let fluxoCamera = null;
let capturaOriginal = null; // canvas com a foto crua
let rotacaoPagina = 0; // 0, 90, 180, 270
let paginasDigitalizadas = []; // { dataUrl, largura, altura }
let nitidezAutomatica = false; // ligada pelo "Melhorar automaticamente"
let zoomPrevia = { escala: 1, x: 0, y: 0 };

function pararCamera() {
  if (fluxoCamera) {
    fluxoCamera.getTracks().forEach((trilha) => trilha.stop());
    fluxoCamera = null;
  }
  $("videoCamera").srcObject = null;
  $("areaCamera").classList.add("hidden");
  $("btnAbrirCamera").classList.remove("hidden");
  $("btnFecharCamera").classList.add("hidden");
}

async function abrirCamera() {
  if (!window.isSecureContext) {
    return mostrarMensagem("mensagem",
      "❌ A câmera só funciona em conexão segura (HTTPS). Abra o Portal pelo endereço oficial ou escolha uma foto já tirada.",
      "erro");
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    return mostrarMensagem("mensagem",
      "❌ Este navegador não dá acesso à câmera. Escolha uma foto já tirada no campo abaixo.",
      "erro");
  }
  const btn = $("btnAbrirCamera");
  btn.disabled = true;
  btn.textContent = "Abrindo câmera...";
  try {
    fluxoCamera = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1920 },
        height: { ideal: 1440 },
      },
      audio: false,
    });
    const video = $("videoCamera");
    video.srcObject = fluxoCamera;
    await video.play().catch(() => {});
    $("areaCamera").classList.remove("hidden");
    $("btnAbrirCamera").classList.add("hidden");
    $("btnFecharCamera").classList.remove("hidden");
  } catch (err) {
    const nome = err?.name || "";
    const texto = nome === "NotAllowedError" || nome === "SecurityError"
      ? "Permissão de câmera negada. Libere a câmera para o Portal nas configurações do navegador (site → Câmera → Permitir) e tente de novo — ou escolha uma foto já tirada."
      : nome === "NotFoundError" || nome === "OverconstrainedError"
        ? "Nenhuma câmera foi encontrada neste aparelho. Escolha uma foto já tirada no campo abaixo."
        : nome === "NotReadableError"
          ? "A câmera está em uso por outro aplicativo. Feche o outro app e tente de novo."
          : "Não foi possível abrir a câmera: " + (err.message || err) + " Escolha uma foto já tirada no campo abaixo.";
    mostrarMensagem("mensagem", "❌ " + texto, "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "📷 Abrir câmera";
  }
}

function canvasLimitado(origem, largura, altura) {
  const escala = Math.min(1, MAIOR_LADO_PAGINA / Math.max(largura, altura));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(largura * escala));
  canvas.height = Math.max(1, Math.round(altura * escala));
  canvas.getContext("2d").drawImage(origem, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function definirCaptura(canvas) {
  capturaOriginal = canvas;
  rotacaoPagina = 0;
  nitidezAutomatica = false;
  resetarZoomPrevia();
  definirStatusScanner("");
  ["recorteEsquerda", "recorteDireita", "recorteTopo", "recorteBase"]
    .forEach((id) => { $(id).value = 0; });
  $("modalEditorPagina").classList.add("hidden");
  $("capturaPagina").classList.remove("hidden");
  desenharPaginaAjustada();
  $("capturaPagina").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function capturarPagina() {
  const video = $("videoCamera");
  if (!video.videoWidth) {
    return mostrarMensagem("mensagem",
      "A câmera ainda está carregando. Aguarde a imagem aparecer e capture de novo.", "erro");
  }
  definirCaptura(canvasLimitado(video, video.videoWidth, video.videoHeight));
}

async function carregarFotoPagina(arquivo) {
  if (!arquivo) return;
  if (!arquivo.type.startsWith("image/")) {
    return mostrarMensagem("mensagem",
      `❌ “${arquivo.name}” não é uma imagem. Escolha uma foto do documento.`, "erro");
  }
  const url = URL.createObjectURL(arquivo);
  try {
    const imagem = new Image();
    await new Promise((resolve, reject) => {
      imagem.onload = resolve;
      imagem.onerror = () => reject(new Error(
        `Não consegui abrir a foto “${arquivo.name}”. Tente outra imagem.`));
      imagem.src = url;
    });
    definirCaptura(canvasLimitado(imagem, imagem.naturalWidth, imagem.naturalHeight));
  } catch (err) {
    mostrarMensagem("mensagem", "❌ " + err.message, "erro");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* Prévia coalescida: segurar a seta (ou arrastar o slider) dispara
   vários ajustes, mas o canvas redesenha no máximo 1x por frame,
   sempre com o valor mais recente — sem travar o aparelho. */
let desenhoAgendado = false;
function agendarDesenhoPagina() {
  if (desenhoAgendado) return;
  desenhoAgendado = true;
  requestAnimationFrame(() => {
    desenhoAgendado = false;
    desenharPaginaAjustada();
  });
}

const RECORTES = ["recorteEsquerda", "recorteDireita", "recorteTopo", "recorteBase"];

/* % ao lado de cada borda + desabilita a seta que já bateu no limite. */
function atualizarRotulosRecorte() {
  for (const id of RECORTES) {
    const slider = $(id);
    const rotulo = $("valor" + id.charAt(0).toUpperCase() + id.slice(1));
    if (rotulo) rotulo.textContent = `${slider.value}%`;
    document.querySelectorAll(`[data-recorte="${id}"]`).forEach((btn) => {
      const delta = Number(btn.dataset.delta);
      btn.disabled = (delta < 0 && Number(slider.value) <= 0)
        || (delta > 0 && Number(slider.value) >= 45);
    });
  }
}

/* Um passo de 1% na borda, respeitando o limite do slider. */
function ajustarRecorte(id, delta) {
  const slider = $(id);
  if (!slider || !capturaOriginal) return;
  const novo = Math.max(0, Math.min(45, Number(slider.value) + delta));
  if (novo === Number(slider.value)) return;
  slider.value = novo;
  atualizarRotulosRecorte();
  agendarDesenhoPagina();
}

function atualizarRotulosAjuste() {
  for (const id of ["ajusteContraste", "ajusteBrilho"]) {
    const rotulo = $("valor" + id.charAt(0).toUpperCase() + id.slice(1));
    if (rotulo) rotulo.textContent = `${$(id).value}%`;
    document.querySelectorAll(`[data-ajuste="${id}"]`).forEach((btn) => {
      const delta = Number(btn.dataset.delta);
      btn.disabled = (delta < 0 && Number($(id).value) <= -100)
        || (delta > 0 && Number($(id).value) >= 100);
    });
  }
}
function ligarBotoesAjuste() {
  document.querySelectorAll("[data-ajuste]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const campo = $(btn.dataset.ajuste);
      if (!campo || !capturaOriginal) return;
      campo.value = Math.max(-100, Math.min(100,
        Number(campo.value) + Number(btn.dataset.delta)));
      atualizarRotulosAjuste();
      agendarDesenhoPagina();
    });
  });
}

/* Toque = 1 passo; segurar repete após uma pausa curta.
   Pointer events cobrem dedo/mouse/caneta; teclado usa o click
   (detail 0), sem duplicar o passo do pointerdown. */
function ligarSetasRecorte() {
  document.querySelectorAll("[data-recorte]").forEach((btn) => {
    const id = btn.dataset.recorte;
    const delta = Number(btn.dataset.delta);
    let atraso = null;
    let repeticao = null;
    const parar = () => {
      clearTimeout(atraso);
      clearInterval(repeticao);
      atraso = null;
      repeticao = null;
      btn.classList.remove("segurando");
    };
    btn.addEventListener("pointerdown", (event) => {
      if (btn.disabled || (event.pointerType === "mouse" && event.button !== 0)) return;
      event.preventDefault();
      btn.setPointerCapture?.(event.pointerId);
      btn.classList.add("segurando");
      ajustarRecorte(id, delta);
      atraso = setTimeout(() => {
        repeticao = setInterval(() => {
          ajustarRecorte(id, delta);
          if (btn.disabled) parar(); // bateu no limite segurando
        }, 90);
      }, 380);
    });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach((tipo) =>
      btn.addEventListener(tipo, parar));
    btn.addEventListener("contextmenu", (event) => event.preventDefault());
    btn.addEventListener("click", (event) => {
      if (event.detail === 0) ajustarRecorte(id, delta); // Enter/Espaço
    });
  });
}

/* Foto recortada pelas setas + girada, sem modo/contraste/brilho.
   Base da prévia ajustada e do cálculo do ajuste automático. */
function desenharBaseRecortada(destino) {
  const esquerda = Number($("recorteEsquerda").value) / 100;
  const direita = Number($("recorteDireita").value) / 100;
  const topo = Number($("recorteTopo").value) / 100;
  const base = Number($("recorteBase").value) / 100;
  const origem = capturaOriginal;
  const sx = Math.round(origem.width * esquerda);
  const sy = Math.round(origem.height * topo);
  const sw = Math.max(1, Math.round(origem.width * (1 - esquerda - direita)));
  const sh = Math.max(1, Math.round(origem.height * (1 - topo - base)));
  const girada = rotacaoPagina % 180 !== 0;
  destino.width = girada ? sh : sw;
  destino.height = girada ? sw : sh;
  const ctx = destino.getContext("2d");
  ctx.save();
  ctx.translate(destino.width / 2, destino.height / 2);
  ctx.rotate((rotacaoPagina * Math.PI) / 180);
  ctx.drawImage(origem, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
  ctx.restore();
  return ctx;
}

/* Recorte + giro + contraste/brilho + cinza/preto-e-branco (canvas).
   Preto-e-branco usa limiar de Otsu sobre a própria página. */
function desenharPaginaAjustada() {
  if (!capturaOriginal) return null;
  atualizarRotulosRecorte();
  const destino = $("canvasPagina");
  const ctx = desenharBaseRecortada(destino);

  const modo = $("ajusteModo").value;
  const contraste = Number($("ajusteContraste").value);
  const brilho = Number($("ajusteBrilho").value);
  if (modo === "cor" && contraste === 0 && brilho === 0 && !nitidezAutomatica) {
    return destino;
  }

  const imagem = ctx.getImageData(0, 0, destino.width, destino.height);
  const dados = imagem.data;
  /* Nitidez antes do modo: depois do preto-e-branco ela não teria
     efeito (pixels já são 0 ou 255). */
  if (nitidezAutomatica) nitidezEmDados(dados, destino.width, destino.height);
  const fator = (259 * (contraste + 255)) / (255 * (259 - contraste));
  const ajustar = (valor) => Math.max(0, Math.min(255,
    fator * (valor - 128) + 128 + brilho));

  if (modo === "cor") {
    for (let i = 0; i < dados.length; i += 4) {
      dados[i] = ajustar(dados[i]);
      dados[i + 1] = ajustar(dados[i + 1]);
      dados[i + 2] = ajustar(dados[i + 2]);
    }
  } else {
    const cinzas = new Uint8Array(destino.width * destino.height);
    const histograma = new Array(256).fill(0);
    for (let p = 0, i = 0; i < dados.length; i += 4, p++) {
      const cinza = Math.round(ajustar(
        0.299 * dados[i] + 0.587 * dados[i + 1] + 0.114 * dados[i + 2]));
      cinzas[p] = cinza;
      histograma[cinza] += 1;
    }
    let limiar = 160;
    if (modo === "pb") {
      const total = cinzas.length;
      let soma = 0;
      for (let t = 0; t < 256; t++) soma += t * histograma[t];
      let somaFundo = 0;
      let pesoFundo = 0;
      let maiorVariancia = -1;
      for (let t = 0; t < 256; t++) {
        pesoFundo += histograma[t];
        if (!pesoFundo) continue;
        const pesoFrente = total - pesoFundo;
        if (!pesoFrente) break;
        somaFundo += t * histograma[t];
        const mediaFundo = somaFundo / pesoFundo;
        const mediaFrente = (soma - somaFundo) / pesoFrente;
        const variancia = pesoFundo * pesoFrente * (mediaFundo - mediaFrente) ** 2;
        if (variancia > maiorVariancia) {
          maiorVariancia = variancia;
          limiar = t;
        }
      }
    }
    for (let p = 0, i = 0; i < dados.length; i += 4, p++) {
      const valor = modo === "pb" ? (cinzas[p] > limiar ? 255 : 0) : cinzas[p];
      dados[i] = valor;
      dados[i + 1] = valor;
      dados[i + 2] = valor;
    }
  }
  ctx.putImageData(imagem, 0, 0);
  return destino;
}

function renderizarPaginas() {
  const lista = $("listaPaginas");
  $("btnLimparPaginas").classList.toggle("hidden", !paginasDigitalizadas.length);
  if (!paginasDigitalizadas.length) {
    lista.innerHTML = '<p class="ajuda">Nenhuma página ainda. Capture a primeira página acima.</p>';
    return;
  }
  lista.innerHTML = paginasDigitalizadas.map((pagina, i) => `
    <div class="arquivo-item">
      <span class="arquivo-ordem">${i + 1}ª</span>
      <img class="pagina-thumb" src="${pagina.dataUrl}" alt="Página ${i + 1} digitalizada">
      <div class="info"><strong>Página ${i + 1}</strong>
        <div class="ajuda">${pagina.largura} × ${pagina.altura} px</div>
      </div>
      <div class="arquivo-acoes">
        <button type="button" class="btn-icone" data-subir-pagina="${i}" ${i === 0 ? "disabled" : ""}
          title="Mover para cima" aria-label="Mover página ${i + 1} para cima">⬆️</button>
        <button type="button" class="btn-icone" data-descer-pagina="${i}"
          ${i === paginasDigitalizadas.length - 1 ? "disabled" : ""}
          title="Mover para baixo" aria-label="Mover página ${i + 1} para baixo">⬇️</button>
        <button type="button" class="btn-icone" data-remover-pagina="${i}"
          title="Remover página" aria-label="Remover página ${i + 1}">🗑️</button>
      </div>
    </div>`).join("");
  lista.querySelectorAll("[data-subir-pagina]").forEach((btn) => btn.addEventListener("click", () => {
    const i = Number(btn.dataset.subirPagina);
    [paginasDigitalizadas[i - 1], paginasDigitalizadas[i]] =
      [paginasDigitalizadas[i], paginasDigitalizadas[i - 1]];
    renderizarPaginas();
  }));
  lista.querySelectorAll("[data-descer-pagina]").forEach((btn) => btn.addEventListener("click", () => {
    const i = Number(btn.dataset.descerPagina);
    [paginasDigitalizadas[i + 1], paginasDigitalizadas[i]] =
      [paginasDigitalizadas[i], paginasDigitalizadas[i + 1]];
    renderizarPaginas();
  }));
  lista.querySelectorAll("[data-remover-pagina]").forEach((btn) => btn.addEventListener("click", () => {
    paginasDigitalizadas.splice(Number(btn.dataset.removerPagina), 1);
    renderizarPaginas();
  }));
}

function adicionarPagina() {
  const canvas = desenharPaginaAjustada();
  if (!canvas) {
    return mostrarMensagem("mensagem", "Capture ou escolha uma foto primeiro.", "erro");
  }
  paginasDigitalizadas.push({
    dataUrl: canvas.toDataURL("image/jpeg", 0.87),
    largura: canvas.width,
    altura: canvas.height,
  });
  capturaOriginal = null;
  nitidezAutomatica = false;
  resetarZoomPrevia();
  $("modalEditorPagina").classList.add("hidden");
  $("capturaPagina").classList.add("hidden");
  renderizarPaginas();
  mostrarMensagem("mensagem",
    `✅ Página ${paginasDigitalizadas.length} adicionada. Capture a próxima ou gere o PDF.`,
    "sucesso");
}

function dataUrlParaBytes(dataUrl) {
  const base64 = dataUrl.split(",")[1] || "";
  const bruto = window.atob(base64);
  const bytes = new Uint8Array(bruto.length);
  for (let i = 0; i < bruto.length; i++) bytes[i] = bruto.charCodeAt(i);
  return bytes;
}

async function gerarPdfScanner() {
  if (!paginasDigitalizadas.length) {
    return mostrarMensagem("mensagem",
      "Digitalize pelo menos 1 página antes de gerar o PDF.", "erro");
  }
  const btn = $("btnGerarPdfScanner");
  btn.disabled = true;
  btn.textContent = "Gerando PDF...";
  try {
    const { PDFDocument } = await carregarPdfLib();
    const doc = await PDFDocument.create();
    const A4 = { largura: 595.28, altura: 841.89 };
    const margem = 24;
    for (const pagina of paginasDigitalizadas) {
      const imagem = await doc.embedJpg(dataUrlParaBytes(pagina.dataUrl));
      const paisagem = pagina.largura > pagina.altura;
      const larguraPagina = paisagem ? A4.altura : A4.largura;
      const alturaPagina = paisagem ? A4.largura : A4.altura;
      const escala = Math.min(
        (larguraPagina - margem * 2) / imagem.width,
        (alturaPagina - margem * 2) / imagem.height);
      const largura = imagem.width * escala;
      const altura = imagem.height * escala;
      const folha = doc.addPage([larguraPagina, alturaPagina]);
      folha.drawImage(imagem, {
        x: (larguraPagina - largura) / 2,
        y: (alturaPagina - altura) / 2,
        width: largura,
        height: altura,
      });
    }
    const bytes = await doc.save();
    const nome = nomePdfSeguro($("nomePdfScanner").value, "documento-digitalizado.pdf");
    mostrarResultado("resultadoScanner",
      new Blob([bytes], { type: "application/pdf" }), nome,
      `${paginasDigitalizadas.length} página(s) digitalizada(s) em A4`);
    mostrarMensagem("mensagem", "✅ PDF do scanner gerado.", "sucesso");
  } catch (err) {
    mostrarMensagem("mensagem", "❌ " + err.message, "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "📄 Gerar PDF das páginas";
  }
}

/* ================= Scanner: status e pinch zoom ================= */
/* Mensagem dentro do modal do editor (a #mensagem da página fica
   atrás do modal e o usuário não veria). */
function definirStatusScanner(texto, tipo = "") {
  const status = $("statusScanner");
  if (!status) return;
  status.textContent = texto;
  status.className = "ajuda status-scanner" + (tipo ? ` ${tipo}` : "");
}

/* ---------- Pinch zoom só no quadro da prévia ---------- */
function aplicarZoomPrevia() {
  const zoom = $("zoomPrevia");
  if (!zoom) return;
  zoom.style.transform =
    `translate(${zoomPrevia.x}px, ${zoomPrevia.y}px) scale(${zoomPrevia.escala})`;
}

/* Mantém a imagem cobrindo o quadro (ou centrada, se menor). */
function limitarTranslacaoZoom() {
  const quadro = $("quadroPrevia");
  const zoom = $("zoomPrevia");
  if (!quadro || !zoom) return;
  const larguraExibida = zoom.offsetWidth * zoomPrevia.escala;
  const alturaExibida = zoom.offsetHeight * zoomPrevia.escala;
  const limitarEixo = (translacao, deslocamentoLayout, exibido, quadroTamanho) => {
    if (exibido <= quadroTamanho) {
      return (quadroTamanho - exibido) / 2 - deslocamentoLayout;
    }
    return limitarNumero(translacao,
      quadroTamanho - exibido - deslocamentoLayout, -deslocamentoLayout);
  };
  zoomPrevia.x = limitarEixo(zoomPrevia.x, zoom.offsetLeft,
    larguraExibida, quadro.clientWidth);
  zoomPrevia.y = limitarEixo(zoomPrevia.y, zoom.offsetTop,
    alturaExibida, quadro.clientHeight);
}

function resetarZoomPrevia() {
  zoomPrevia = { escala: 1, x: 0, y: 0 };
  limitarTranslacaoZoom();
  aplicarZoomPrevia();
}

/* Amplia/reduz mantendo o ponto do quadro sob os dedos/cursor. */
function zoomPreviaEmPonto(pontoQuadro, novaEscala) {
  const zoom = $("zoomPrevia");
  if (!zoom) return;
  const escala = limitarNumero(novaEscala, 1, 4);
  const conteudoX = (pontoQuadro.x - zoom.offsetLeft - zoomPrevia.x) / zoomPrevia.escala;
  const conteudoY = (pontoQuadro.y - zoom.offsetTop - zoomPrevia.y) / zoomPrevia.escala;
  zoomPrevia.escala = escala;
  zoomPrevia.x = pontoQuadro.x - zoom.offsetLeft - conteudoX * escala;
  zoomPrevia.y = pontoQuadro.y - zoom.offsetTop - conteudoY * escala;
  limitarTranslacaoZoom();
  aplicarZoomPrevia();
}

function ligarZoomPrevia() {
  const quadro = $("quadroPrevia");
  if (!quadro) return;
  const ponteiros = new Map(); // pointerId -> {x, y} no quadro
  let pinca = null; // {distancia, escala} no início do gesto
  let ultimoToque = null; // {tempo, x, y} p/ duplo toque
  let inicioToque = null;

  const posicao = (event) => {
    const retangulo = quadro.getBoundingClientRect();
    return { x: event.clientX - retangulo.left, y: event.clientY - retangulo.top };
  };

  quadro.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    quadro.setPointerCapture?.(event.pointerId);
    ponteiros.set(event.pointerId, posicao(event));
    if (ponteiros.size === 1) inicioToque = { tempo: Date.now(), ...posicao(event) };
    if (ponteiros.size === 2) {
      const [a, b] = [...ponteiros.values()];
      pinca = { distancia: Math.hypot(a.x - b.x, a.y - b.y), escala: zoomPrevia.escala };
      inicioToque = null;
    }
  });

  quadro.addEventListener("pointermove", (event) => {
    if (!ponteiros.has(event.pointerId)) return;
    event.preventDefault();
    const anterior = ponteiros.get(event.pointerId);
    const atual = posicao(event);
    ponteiros.set(event.pointerId, atual);
    if (ponteiros.size === 2 && pinca?.distancia > 0) {
      const [a, b] = [...ponteiros.values()];
      const distancia = Math.hypot(a.x - b.x, a.y - b.y);
      const centro = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      zoomPreviaEmPonto(centro, pinca.escala * (distancia / pinca.distancia));
    } else if (ponteiros.size === 1 && zoomPrevia.escala > 1) {
      zoomPrevia.x += atual.x - anterior.x;
      zoomPrevia.y += atual.y - anterior.y;
      limitarTranslacaoZoom();
      aplicarZoomPrevia();
    }
  });

  const encerrar = (event) => {
    if (!ponteiros.has(event.pointerId)) return;
    ponteiros.delete(event.pointerId);
    if (ponteiros.size < 2) pinca = null;
    if (event.type !== "pointerup" || !inicioToque || ponteiros.size) return;
    const atual = posicao(event);
    const foiToque = Date.now() - inicioToque.tempo < 350
      && Math.hypot(atual.x - inicioToque.x, atual.y - inicioToque.y) < 12;
    inicioToque = null;
    if (!foiToque) return;
    if (ultimoToque && Date.now() - ultimoToque.tempo < 350
      && Math.hypot(atual.x - ultimoToque.x, atual.y - ultimoToque.y) < 40) {
      ultimoToque = null;
      resetarZoomPrevia(); // duplo toque volta ao tamanho normal
    } else {
      ultimoToque = { tempo: Date.now(), ...atual };
    }
  };
  ["pointerup", "pointercancel"].forEach((tipo) =>
    quadro.addEventListener(tipo, encerrar));
  quadro.addEventListener("contextmenu", (event) => event.preventDefault());
  quadro.addEventListener("wheel", (event) => {
    event.preventDefault(); // roda do mouse amplia só a prévia
    zoomPreviaEmPonto(posicao(event),
      zoomPrevia.escala * Math.exp(-event.deltaY * 0.0015));
  }, { passive: false });
}

/* Melhorar automaticamente: histograma da página recortada (amostrado) -> percentis
   -> Contraste/Brilho dos controles existentes + nitidez leve. */
function melhorarAutomaticamente() {
  if (!capturaOriginal) {
    return definirStatusScanner("Capture ou escolha uma foto primeiro.", "erro");
  }
  const base = document.createElement("canvas");
  desenharBaseRecortada(base);
  const dados = base.getContext("2d")
    .getImageData(0, 0, base.width, base.height).data;
  const histograma = new Array(256).fill(0);
  let total = 0;
  for (let i = 0; i < dados.length; i += 16) { // amostra 1 a cada 4 pixels
    const luminancia = Math.round(
      0.299 * dados[i] + 0.587 * dados[i + 1] + 0.114 * dados[i + 2]);
    histograma[luminancia] += 1;
    total += 1;
  }
  const ajuste = calcularAjusteAutomatico(histograma, total);
  $("ajusteContraste").value = ajuste.contraste;
  $("ajusteBrilho").value = ajuste.brilho;
  nitidezAutomatica = true;
  atualizarRotulosAjuste();
  desenharPaginaAjustada();
  definirStatusScanner(ajuste.faixaEstreita
    ? "A foto já está com luz bem distribuída: mantive contraste/brilho neutros e liguei só a nitidez leve. Ajuste nos botões < > se quiser."
    : `✨ Melhorado automaticamente: Contraste ${ajuste.contraste}% e Brilho ${ajuste.brilho}% (pelos botões < > dá para refinar) + nitidez leve.`,
  "sucesso");
}

window.addEventListener("DOMContentLoaded", () => {
  const colaborador = exigirLogin("../../index.html");
  if (!colaborador) return;
  renderizarPerfil(colaborador);

  $("arquivosPdf").addEventListener("change", (event) => {
    adicionarPdfs(event.target.files);
    event.target.value = ""; // permite escolher o mesmo arquivo de novo
  });
  $("btnUnirPdfs").addEventListener("click", unirPdfs);
  $("btnLimparPdfs").addEventListener("click", async () => {
    const ok = await confirmar("Limpar lista de PDFs",
      "Remover todos os PDFs escolhidos da lista? Os arquivos do aparelho não são apagados.",
      "Limpar");
    if (!ok) return;
    pdfsEscolhidos = [];
    $("resultadoUniao").classList.add("hidden");
    renderizarPdfs();
  });

  $("btnAbrirCamera").addEventListener("click", abrirCamera);
  $("btnFecharCamera").addEventListener("click", pararCamera);
  $("btnCapturar").addEventListener("click", capturarPagina);
  $("fotoPagina").addEventListener("change", (event) => {
    carregarFotoPagina(event.target.files[0]);
    event.target.value = "";
  });
  $("ajusteModo").addEventListener("input", agendarDesenhoPagina);
  ligarSetasRecorte();
  ligarBotoesAjuste();
  ligarZoomPrevia();
  atualizarRotulosRecorte();
  atualizarRotulosAjuste();
  $("btnMelhorarAutomatico").addEventListener("click", melhorarAutomaticamente);
  window.addEventListener("resize", () => {
    limitarTranslacaoZoom();
    aplicarZoomPrevia();
  });
  $("btnGirarPagina").addEventListener("click", () => {
    rotacaoPagina = (rotacaoPagina + 90) % 360;
    desenharPaginaAjustada();
  });
  const descartarCaptura = () => {
    capturaOriginal = null;
    nitidezAutomatica = false;
    resetarZoomPrevia();
    definirStatusScanner("");
    $("modalEditorPagina").classList.add("hidden");
    $("capturaPagina").classList.add("hidden");
  };
  $("btnDescartarPagina").addEventListener("click", descartarCaptura);
  $("btnDescartarPaginaRapido").addEventListener("click", descartarCaptura);
  $("btnEditarPagina").addEventListener("click", () => {
    if (!capturaOriginal) return mostrarMensagem("mensagem", "Capture ou escolha uma foto primeiro.", "erro");
    $("modalEditorPagina").classList.remove("hidden");
    desenharPaginaAjustada();
    requestAnimationFrame(() => {
      limitarTranslacaoZoom();
      aplicarZoomPrevia();
    });
  });
  const fecharEditor = () => $("modalEditorPagina").classList.add("hidden");
  $("btnFecharEditor").addEventListener("click", fecharEditor);
  $("modalEditorPagina").addEventListener("click", (event) => {
    if (event.target === $("modalEditorPagina")) fecharEditor();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") fecharEditor();
  });
  $("btnAdicionarPagina").addEventListener("click", adicionarPagina);
  $("btnAdicionarPaginaRapido").addEventListener("click", adicionarPagina);
  $("btnGerarPdfScanner").addEventListener("click", gerarPdfScanner);
  $("btnLimparPaginas").addEventListener("click", async () => {
    const ok = await confirmar("Limpar páginas digitalizadas",
      "Remover todas as páginas digitalizadas? Gere e baixe o PDF antes se ainda precisar delas.",
      "Limpar");
    if (!ok) return;
    paginasDigitalizadas = [];
    $("resultadoScanner").classList.add("hidden");
    renderizarPaginas();
  });

  renderizarPdfs();
  renderizarPaginas();
});

window.addEventListener("pagehide", pararCamera);
