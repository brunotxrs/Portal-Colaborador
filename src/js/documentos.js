import { exigirLogin } from "./auth.js";
import { mostrarMensagem, escapeHTML, renderizarPerfil } from "./ui.js";

/* Documentos: unir PDFs + scanner, 100% no aparelho.
   pdf-lib (1.17.1, última estável do projeto original) é
   carregado via CDN somente quando o usuário usa o módulo
   (escolhe PDFs ou gera o PDF do scanner) — nenhuma outra
   tela do Portal baixa essa biblioteca. */
const PDF_LIB_URL = "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js";
/* Scanner nível CamScanner: bibliotecas pesadas só baixam ao tocar
   no botão de cada fase (mesmo padrão do pdf-lib), nunca ao abrir
   a tela. OpenCV.js oficial 4.7.0 + jscanify (jsDelivr, caminho
   documentado no README do projeto); Tesseract.js v5 (jsDelivr). */
const OPENCV_URL = "https://docs.opencv.org/4.7.0/opencv.js";
const JSCANIFY_URL = "https://cdn.jsdelivr.net/gh/ColonelParrot/jscanify@master/src/jscanify.min.js";
const TESSERACT_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
const LIMITE_TOTAL_BYTES = 100 * 1024 * 1024;
const MAIOR_LADO_PAGINA = 2200;

/* ===== FUNCOES PURAS (testaveis em node, sem DOM) INICIO ===== */
export function limitarNumero(valor, minimo, maximo) {
  return Math.max(minimo, Math.min(maximo, valor));
}

/* Canto normalizado (0..1) sempre dentro da foto. */
export function limitarCanto(ponto) {
  return {
    x: limitarNumero(Number(ponto?.x) || 0, 0, 1),
    y: limitarNumero(Number(ponto?.y) || 0, 0, 1),
  };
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

/* Área (fração da foto) do quadrilátero TL,TR,BR,BL. */
export function areaPoligono(cantos) {
  let soma = 0;
  for (let i = 0; i < cantos.length; i++) {
    const atual = cantos[i];
    const proximo = cantos[(i + 1) % cantos.length];
    soma += atual.x * proximo.y - proximo.x * atual.y;
  }
  return Math.abs(soma) / 2;
}

/* Quadrilátero utilizável: 4 cantos dentro da foto, convexo,
   área e lados mínimos (evita warp degenerado/cruzado). */
export function cantosValidos(cantos) {
  if (!Array.isArray(cantos) || cantos.length !== 4) return false;
  if (cantos.some((c) => !Number.isFinite(c?.x) || !Number.isFinite(c?.y)
    || c.x < 0 || c.x > 1 || c.y < 0 || c.y > 1)) return false;
  if (areaPoligono(cantos) < 0.04) return false;
  let sinal = 0;
  for (let i = 0; i < 4; i++) {
    const a = cantos[i];
    const b = cantos[(i + 1) % 4];
    const c = cantos[(i + 2) % 4];
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.05) return false;
    const cruz = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cruz) < 1e-6) return false;
    if (sinal && Math.sign(cruz) !== sinal) return false;
    sinal = Math.sign(cruz);
  }
  return true;
}

/* Tamanho da página endireitada: maior lado de cada par de bordas,
   limitado ao maior lado de página do scanner. */
export function dimensoesPerspectiva(cantos, larguraFoto, alturaFoto) {
  const px = cantos.map((c) => ({ x: c.x * larguraFoto, y: c.y * alturaFoto }));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  let largura = Math.max(dist(px[0], px[1]), dist(px[3], px[2]));
  let altura = Math.max(dist(px[0], px[3]), dist(px[1], px[2]));
  const escala = Math.min(1, MAIOR_LADO_PAGINA / Math.max(largura, altura));
  largura = Math.max(50, Math.round(largura * escala));
  altura = Math.max(50, Math.round(altura * escala));
  return { largura, altura };
}

/* Homografia (perspectiva) que leva 4 pontos de origem aos 4 de
   destino, resolvida por eliminação de Gauss 8x8. Retorna 9
   coeficientes [h0..h8] ou null se degenerada. É o warp de
   reserva em canvas puro quando o OpenCV não está disponível:
   mesma matemática do warpPerspective, só muda a interpolação
   (bilinear aqui). */
export function calcularHomografia(origem, destino) {
  const matriz = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = origem[i];
    const { x: u, y: v } = destino[i];
    matriz.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    matriz.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let coluna = 0; coluna < 8; coluna++) {
    let pivo = coluna;
    for (let linha = coluna + 1; linha < 8; linha++) {
      if (Math.abs(matriz[linha][coluna]) > Math.abs(matriz[pivo][coluna])) pivo = linha;
    }
    if (Math.abs(matriz[pivo][coluna]) < 1e-12) return null;
    [matriz[coluna], matriz[pivo]] = [matriz[pivo], matriz[coluna]];
    const divisor = matriz[coluna][coluna];
    for (let linha = 0; linha < 8; linha++) {
      if (linha === coluna) continue;
      const fator = matriz[linha][coluna] / divisor;
      for (let j = coluna; j < 9; j++) matriz[linha][j] -= fator * matriz[coluna][j];
    }
  }
  const h = matriz.map((linha, i) => linha[8] / linha[i]);
  return [...h, 1];
}

export function aplicarHomografia(h, x, y) {
  const denominador = h[6] * x + h[7] * y + h[8];
  return {
    x: (h[0] * x + h[1] * y + h[2]) / denominador,
    y: (h[3] * x + h[4] * y + h[5]) / denominador,
  };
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

/* Carrega script de CDN sob demanda, com timeout. Em falha remove
   a tag para uma nova tentativa ser possível. */
function carregarScriptCdn(url, timeoutMs, nomeAmigavel) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = url;
    script.async = true;
    const timer = setTimeout(() => {
      script.remove();
      reject(new Error(`O download de ${nomeAmigavel} demorou demais e foi cancelado. Verifique a internet (Wi-Fi ajuda) e tente de novo.`));
    }, timeoutMs);
    script.onload = () => { clearTimeout(timer); resolve(); };
    script.onerror = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error(`Não foi possível baixar ${nomeAmigavel} (sem internet?). Conecte-se e tente novamente.`));
    };
    document.head.appendChild(script);
  });
}

function comTimeout(promessa, timeoutMs, mensagem) {
  return Promise.race([
    promessa,
    new Promise((_, reject) => setTimeout(() => reject(new Error(mensagem)), timeoutMs)),
  ]);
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
/* Scanner nível CamScanner */
let cantosDocumento = null; // [{x,y} x4] normalizados TL,TR,BR,BL ou null
let baseCantos = null; // foto inteira girada (sem recorte) p/ os cantos
let nitidezAutomatica = false; // ligada pelo "Melhorar automaticamente"
let zoomPrevia = { escala: 1, x: 0, y: 0 };
let scannerProPromise = null;
let ocrLibPromise = null;
let ocrEmAndamento = false;
let ocrAvisoAceito = false;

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
  fecharCantos();
  resetarZoomPrevia();
  definirStatusScanner("");
  $("painelOcr").classList.add("hidden");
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
  if (cantosDocumento) {
    definirStatusScanner("Cantos abertos: aplique a perspectiva ou cancele os cantos para voltar ao recorte pelas setas.", "erro");
    return;
  }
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
      if (cantosDocumento) {
        definirStatusScanner("Cantos abertos: aplique a perspectiva ou cancele os cantos para ajustar contraste/brilho.", "erro");
        return;
      }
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
   Preto-e-branco usa limiar de Otsu sobre a própria página.
   Com os cantos abertos, a prévia mostra a foto inteira girada
   (sem recorte/modo) para os cantos casarem com a imagem. */
function desenharPaginaAjustada() {
  if (!capturaOriginal) return null;
  atualizarRotulosRecorte();
  const destino = $("canvasPagina");
  if (cantosDocumento && baseCantos) {
    destino.width = baseCantos.width;
    destino.height = baseCantos.height;
    destino.getContext("2d").drawImage(baseCantos, 0, 0);
    requestAnimationFrame(posicionarCamadaCantos);
    return destino;
  }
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
  if (cantosDocumento) {
    definirStatusScanner("Cantos abertos: toque em Aplicar perspectiva (ou Cancelar cantos) antes de adicionar a página.", "erro");
    $("modalEditorPagina").classList.remove("hidden");
    return;
  }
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
  fecharCantos();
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

/* ================= Scanner nível CamScanner ================= */
/* Mensagem dentro do modal do editor (a #mensagem da página fica
   atrás do modal e o usuário não veria). */
function definirStatusScanner(texto, tipo = "") {
  const status = $("statusScannerPro");
  if (!status) return;
  status.textContent = texto;
  status.className = "ajuda status-scanner-pro" + (tipo ? ` ${tipo}` : "");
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
    if (event.target.closest(".canto-doc")) return; // canto arrasta, não dá zoom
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

/* ---------- Cantos do documento (detectar/arrastar) ---------- */
function atualizarOverlayCantos() {
  if (!cantosDocumento) return;
  $("poligonoCantos").setAttribute("points",
    cantosDocumento.map((c) => `${c.x * 100},${c.y * 100}`).join(" "));
  document.querySelectorAll(".canto-doc").forEach((alca) => {
    const canto = cantosDocumento[Number(alca.dataset.canto)];
    alca.style.left = `${canto.x * 100}%`;
    alca.style.top = `${canto.y * 100}%`;
  });
}

/* Camada dos cantos exatamente sobre o canvas exibido. */
function posicionarCamadaCantos() {
  const camada = $("camadaCantos");
  const canvas = $("canvasPagina");
  if (!camada || !canvas || camada.classList.contains("hidden")) return;
  camada.style.left = `${canvas.offsetLeft}px`;
  camada.style.top = `${canvas.offsetTop}px`;
  camada.style.width = `${canvas.offsetWidth}px`;
  camada.style.height = `${canvas.offsetHeight}px`;
  atualizarOverlayCantos();
}

function abrirCantos(cantos) {
  cantosDocumento = cantos.map(limitarCanto);
  $("camadaCantos").classList.remove("hidden");
  $("acoesCantos").classList.remove("hidden");
  document.querySelector(".modal-editor")?.classList.add("cantos-ativos");
  resetarZoomPrevia();
  desenharPaginaAjustada();
  requestAnimationFrame(posicionarCamadaCantos);
}

function fecharCantos() {
  cantosDocumento = null;
  baseCantos = null;
  $("camadaCantos")?.classList.add("hidden");
  $("acoesCantos")?.classList.add("hidden");
  document.querySelector(".modal-editor")?.classList.remove("cantos-ativos");
}

function ligarAlcasCantos() {
  document.querySelectorAll(".canto-doc").forEach((alca) => {
    const indice = Number(alca.dataset.canto);
    let arrastando = false;
    alca.addEventListener("pointerdown", (event) => {
      if (!cantosDocumento) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation(); // não vira pan/pinça do quadro
      alca.setPointerCapture?.(event.pointerId);
      arrastando = true;
    });
    alca.addEventListener("pointermove", (event) => {
      if (!arrastando || !cantosDocumento) return;
      event.preventDefault();
      const retangulo = $("camadaCantos").getBoundingClientRect();
      if (!retangulo.width || !retangulo.height) return;
      cantosDocumento[indice] = limitarCanto({
        x: (event.clientX - retangulo.left) / retangulo.width,
        y: (event.clientY - retangulo.top) / retangulo.height,
      });
      atualizarOverlayCantos();
    });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach((tipo) =>
      alca.addEventListener(tipo, () => { arrastando = false; }));
    alca.addEventListener("keydown", (event) => {
      if (!cantosDocumento) return;
      const passo = event.shiftKey ? 0.05 : 0.01;
      const movimentos = {
        ArrowLeft: [-passo, 0], ArrowRight: [passo, 0],
        ArrowUp: [0, -passo], ArrowDown: [0, passo],
      };
      const movimento = movimentos[event.key];
      if (!movimento) return;
      event.preventDefault();
      const canto = cantosDocumento[indice];
      cantosDocumento[indice] = limitarCanto({
        x: canto.x + movimento[0], y: canto.y + movimento[1],
      });
      atualizarOverlayCantos();
    });
  });
}

/* OpenCV.js + jscanify sob demanda, com timeout total. O script do
   OpenCV termina de baixar antes do runtime WASM inicializar, por
   isso a espera é por cv.Mat/cv.imread existirem de verdade. */
function carregarScannerPro() {
  if (window.cv?.Mat && typeof window.jscanify === "function") {
    return Promise.resolve();
  }
  if (!scannerProPromise) {
    scannerProPromise = (async () => {
      await carregarScriptCdn(OPENCV_URL, 30000, "o detector de documento (OpenCV)");
      if (window.cv?.then) window.cv = await comTimeout(window.cv, 30000,
        "O detector de documento (OpenCV) demorou demais para iniciar. Tente de novo com internet melhor.");
      const inicio = Date.now();
      while (!(window.cv?.Mat && window.cv?.imread)) {
        if (Date.now() - inicio > 30000) {
          throw new Error("O detector de documento (OpenCV) demorou demais para iniciar. Tente de novo com internet melhor.");
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      await carregarScriptCdn(JSCANIFY_URL, 15000, "o detector de documento (jscanify)");
      if (typeof window.jscanify !== "function") {
        throw new Error("O detector de documento carregou incompleto. Recarregue a página e tente de novo.");
      }
    })().catch((err) => {
      scannerProPromise = null; // permite tentar de novo
      throw err;
    });
  }
  return scannerProPromise;
}

/* Foto inteira com o giro atual, sem recorte: é sobre ela que os
   cantos são marcados (o recorte das setas volta se cancelar). */
function fotoInteiraGirada() {
  if (!rotacaoPagina) return capturaOriginal;
  const girada = rotacaoPagina % 180 !== 0;
  const canvas = document.createElement("canvas");
  canvas.width = girada ? capturaOriginal.height : capturaOriginal.width;
  canvas.height = girada ? capturaOriginal.width : capturaOriginal.height;
  const ctx = canvas.getContext("2d");
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotacaoPagina * Math.PI) / 180);
  ctx.drawImage(capturaOriginal,
    -capturaOriginal.width / 2, -capturaOriginal.height / 2);
  return canvas;
}

/* Detecção numa cópia reduzida (rápida no celular); os cantos
   voltam normalizados 0..1. Retorna null se não achar documento. */
function detectarCantosJscanify(base) {
  const escala = Math.min(1, 1200 / Math.max(base.width, base.height));
  const reduzida = document.createElement("canvas");
  reduzida.width = Math.max(1, Math.round(base.width * escala));
  reduzida.height = Math.max(1, Math.round(base.height * escala));
  reduzida.getContext("2d").drawImage(base, 0, 0, reduzida.width, reduzida.height);
  const scanner = new window.jscanify();
  const mat = window.cv.imread(reduzida);
  let contorno = null;
  try {
    contorno = scanner.findPaperContour(mat);
    if (!contorno) return null;
    const pontos = scanner.getCornerPoints(contorno);
    const cantos = [
      pontos?.topLeftCorner, pontos?.topRightCorner,
      pontos?.bottomRightCorner, pontos?.bottomLeftCorner,
    ].map((ponto) => limitarCanto({
      x: (ponto?.x ?? NaN) / reduzida.width,
      y: (ponto?.y ?? NaN) / reduzida.height,
    }));
    return cantosValidos(cantos) ? cantos : null;
  } finally {
    try { contorno?.delete?.(); } catch { /* já liberado pela biblioteca */ }
    try { mat.delete(); } catch { /* idem */ }
  }
}

const CANTOS_MANUAIS = [
  { x: 0.06, y: 0.06 }, { x: 0.94, y: 0.06 },
  { x: 0.94, y: 0.94 }, { x: 0.06, y: 0.94 },
];

async function detectarDocumento() {
  if (!capturaOriginal) {
    return definirStatusScanner("Capture ou escolha uma foto primeiro.", "erro");
  }
  if (cantosDocumento) {
    return definirStatusScanner("Os cantos já estão abertos: arraste cada canto para a ponta do documento e toque em Aplicar perspectiva.");
  }
  const btn = $("btnDetectarDocumento");
  btn.disabled = true;
  const rotuloOriginal = btn.textContent;
  btn.textContent = "🧭 Detectando...";
  baseCantos = fotoInteiraGirada();
  const base = baseCantos;
  try {
    definirStatusScanner("Baixando o detector de documento (só na primeira vez, alguns MB) e procurando as bordas...");
    await carregarScannerPro();
    if (!capturaOriginal || baseCantos !== base) return; // descartou no meio
    const cantos = detectarCantosJscanify(baseCantos);
    if (cantos) {
      abrirCantos(cantos);
      definirStatusScanner("Documento detectado. Arraste os cantos amarelos para as pontas exatas (pinça amplia a prévia) e toque em Aplicar perspectiva.", "sucesso");
    } else {
      abrirCantos(CANTOS_MANUAIS);
      definirStatusScanner("Não consegui detectar o documento automaticamente (fundo parecido com o papel atrapalha). Ajuste os 4 cantos manualmente e toque em Aplicar perspectiva, ou cancele e use o recorte pelas setas.", "erro");
    }
  } catch (err) {
    if (!capturaOriginal || baseCantos !== base) return; // descartou no meio
    /* Sem CDN/internet o scanner manual continua: cantos manuais +
       warp em canvas puro ao aplicar. */
    abrirCantos(CANTOS_MANUAIS);
    definirStatusScanner(`❌ ${err.message} Mostrei os cantos manuais: arraste cada um para a ponta do documento e aplique a perspectiva, ou cancele e use o recorte pelas setas.`, "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = rotuloOriginal;
  }
}

/* Warp de reserva em canvas puro: homografia inversa + bilinear. */
function deformarPerspectivaCanvas(base, cantos, largura, altura) {
  const cantosPx = cantos.map((c) => ({ x: c.x * base.width, y: c.y * base.height }));
  const retangulo = [
    { x: 0, y: 0 }, { x: largura - 1, y: 0 },
    { x: largura - 1, y: altura - 1 }, { x: 0, y: altura - 1 },
  ];
  const homografia = calcularHomografia(retangulo, cantosPx);
  if (!homografia) throw new Error("Cantos inválidos para endireitar. Ajuste os cantos sem cruzar as bordas.");
  const origem = base.getContext("2d").getImageData(0, 0, base.width, base.height);
  const destino = new ImageData(largura, altura);
  const dadosOrigem = origem.data;
  const dadosDestino = destino.data;
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      const ponto = aplicarHomografia(homografia, x, y);
      const sx = limitarNumero(ponto.x, 0, base.width - 1);
      const sy = limitarNumero(ponto.y, 0, base.height - 1);
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = Math.min(base.width - 1, x0 + 1);
      const y1 = Math.min(base.height - 1, y0 + 1);
      const fx = sx - x0;
      const fy = sy - y0;
      const i = (y * largura + x) * 4;
      for (let canal = 0; canal < 3; canal++) {
        const topo = dadosOrigem[(y0 * base.width + x0) * 4 + canal] * (1 - fx)
          + dadosOrigem[(y0 * base.width + x1) * 4 + canal] * fx;
        const fundo = dadosOrigem[(y1 * base.width + x0) * 4 + canal] * (1 - fx)
          + dadosOrigem[(y1 * base.width + x1) * 4 + canal] * fx;
        dadosDestino[i + canal] = topo * (1 - fy) + fundo * fy;
      }
      dadosDestino[i + 3] = 255;
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = largura;
  canvas.height = altura;
  canvas.getContext("2d").putImageData(destino, 0, 0);
  return canvas;
}

async function aplicarPerspectiva() {
  if (!cantosDocumento || !baseCantos) return;
  if (!cantosValidos(cantosDocumento)) {
    return definirStatusScanner("Os cantos estão cruzados ou a área ficou pequena demais. Arraste cada canto para a sua ponta do documento, sem cruzar as bordas.", "erro");
  }
  const btn = $("btnAplicarPerspectiva");
  btn.disabled = true;
  btn.textContent = "Endireitando...";
  /* Deixa o botão pintar antes do warp (síncrono) travar a tela. */
  await new Promise((resolve) => setTimeout(resolve, 30));
  try {
    const { largura, altura } = dimensoesPerspectiva(
      cantosDocumento, baseCantos.width, baseCantos.height);
    let resultado = null;
    if (window.cv?.Mat && typeof window.jscanify === "function") {
      try {
        const scanner = new window.jscanify();
        resultado = scanner.extractPaper(baseCantos, largura, altura, {
          topLeftCorner: { x: cantosDocumento[0].x * baseCantos.width, y: cantosDocumento[0].y * baseCantos.height },
          topRightCorner: { x: cantosDocumento[1].x * baseCantos.width, y: cantosDocumento[1].y * baseCantos.height },
          bottomRightCorner: { x: cantosDocumento[2].x * baseCantos.width, y: cantosDocumento[2].y * baseCantos.height },
          bottomLeftCorner: { x: cantosDocumento[3].x * baseCantos.width, y: cantosDocumento[3].y * baseCantos.height },
        });
      } catch { resultado = null; }
    }
    if (!resultado?.width) {
      resultado = deformarPerspectivaCanvas(baseCantos, cantosDocumento, largura, altura);
    }
    capturaOriginal = canvasLimitado(resultado, resultado.width, resultado.height);
    rotacaoPagina = 0;
    RECORTES.forEach((id) => { $(id).value = 0; });
    fecharCantos();
    resetarZoomPrevia();
    desenharPaginaAjustada();
    definirStatusScanner("✅ Perspectiva aplicada: documento endireitado. Modo, contraste e brilho continuam valendo; ajuste se precisar e adicione a página.", "sucesso");
  } catch (err) {
    definirStatusScanner("❌ " + err.message, "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "✅ Aplicar perspectiva";
  }
}

function cancelarCantos() {
  fecharCantos();
  resetarZoomPrevia();
  desenharPaginaAjustada();
  definirStatusScanner("Cantos cancelados. A página voltou ao recorte pelas setas e aos ajustes anteriores.");
}

/* Fase 2: histograma da página recortada (amostrado) -> percentis
   -> Contraste/Brilho dos controles existentes + nitidez leve. */
function melhorarAutomaticamente() {
  if (!capturaOriginal) {
    return definirStatusScanner("Capture ou escolha uma foto primeiro.", "erro");
  }
  if (cantosDocumento) {
    return definirStatusScanner("Cantos abertos: aplique a perspectiva ou cancele os cantos antes de melhorar automaticamente.", "erro");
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

/* ---------- Fase 3: OCR em português (Tesseract.js) ---------- */
function carregarTesseract() {
  if (window.Tesseract?.createWorker) return Promise.resolve(window.Tesseract);
  if (!ocrLibPromise) {
    ocrLibPromise = carregarScriptCdn(TESSERACT_URL, 30000, "o OCR (Tesseract.js)")
      .then(() => {
        if (!window.Tesseract?.createWorker) {
          throw new Error("O OCR carregou incompleto. Recarregue a página e tente de novo.");
        }
        return window.Tesseract;
      })
      .catch((err) => {
        ocrLibPromise = null; // permite tentar de novo
        throw err;
      });
  }
  return ocrLibPromise;
}

const ETAPAS_OCR = {
  "loading tesseract core": "Carregando o motor de OCR...",
  "initializing tesseract": "Iniciando o motor de OCR...",
  "loading language traineddata": "Baixando o idioma português...",
  "initializing api": "Preparando o reconhecimento...",
  "recognizing text": "Reconhecendo o texto...",
};

async function executarOcr() {
  if (!capturaOriginal) {
    return definirStatusScanner("Capture ou escolha uma foto primeiro.", "erro");
  }
  if (cantosDocumento) {
    return definirStatusScanner("Cantos abertos: aplique a perspectiva ou cancele os cantos antes do OCR (o texto sai melhor com o documento endireitado).", "erro");
  }
  if (ocrEmAndamento) return;
  if (!ocrAvisoAceito) {
    const ok = await confirmar("OCR (texto) — download necessário",
      "Na primeira vez, o OCR baixa alguns MB (motor de reconhecimento + idioma português) e pode demorar em internet móvel; Wi-Fi ajuda. O reconhecimento roda neste aparelho: a foto não é enviada para servidor. Baixar e reconhecer o texto desta página?",
      "Baixar e reconhecer");
    if (!ok) return;
    ocrAvisoAceito = true;
  }
  const btn = $("btnOcrPagina");
  const painel = $("painelOcr");
  const barra = $("ocrProgressoBarra");
  const statusOcr = $("ocrStatus");
  ocrEmAndamento = true;
  btn.disabled = true;
  btn.textContent = "🔤 Reconhecendo...";
  painel.classList.remove("hidden");
  $("btnCopiarOcr").disabled = true;
  $("btnBaixarOcr").disabled = true;
  barra.style.width = "0%";
  statusOcr.textContent = "Preparando o OCR...";
  painel.scrollIntoView({ behavior: "smooth", block: "nearest" });
  let worker = null;
  try {
    const canvas = desenharPaginaAjustada();
    /* Preto-e-branco em PNG (sem artefato de JPEG no texto). */
    const imagem = $("ajusteModo").value === "pb"
      ? canvas.toDataURL("image/png")
      : canvas.toDataURL("image/jpeg", 0.92);
    const Tesseract = await carregarTesseract();
    worker = await comTimeout(
      Tesseract.createWorker("por", 1, {
        logger: (mensagem) => {
          const etapa = ETAPAS_OCR[mensagem.status] || "Reconhecendo o texto...";
          const percentual = Math.round((mensagem.progress || 0) * 100);
          statusOcr.textContent = mensagem.status === "recognizing text"
            ? `${etapa} ${percentual}%` : etapa;
          barra.style.width = `${percentual}%`;
        },
        errorHandler: () => {},
      }),
      120000,
      "O OCR demorou demais para baixar/iniciar. Verifique a internet (Wi-Fi ajuda) e tente de novo.");
    const resultado = await comTimeout(worker.recognize(imagem), 180000,
      "O reconhecimento demorou demais nesta página. Tente uma foto mais nítida ou com menos texto.");
    const texto = (resultado?.data?.text || "").trim();
    barra.style.width = "100%";
    if (!texto) {
      $("textoOcr").value = "";
      statusOcr.textContent = "Não reconheci texto nesta página. Tente endireitar com Detectar documento, melhorar automaticamente e fotografar mais de perto, sem sombra nem reflexo.";
      definirStatusScanner("OCR terminou sem encontrar texto legível nesta página.", "erro");
      return;
    }
    $("textoOcr").value = texto;
    $("btnCopiarOcr").disabled = false;
    $("btnBaixarOcr").disabled = false;
    statusOcr.textContent = `✅ Texto reconhecido (${texto.length} caracteres). Confira e corrija se precisar antes de copiar.`;
    definirStatusScanner("✅ OCR concluído: texto no painel abaixo da prévia.", "sucesso");
  } catch (err) {
    barra.style.width = "0%";
    statusOcr.textContent = "❌ " + (err?.message || "Falha no OCR. Tente novamente.");
    definirStatusScanner("❌ OCR não concluído. A página continua intacta; tente de novo quando houver internet.", "erro");
  } finally {
    if (worker) { try { await worker.terminate(); } catch { /* já encerrado */ } }
    ocrEmAndamento = false;
    btn.disabled = false;
    btn.textContent = "🔤 OCR (texto)";
  }
}

async function copiarTextoOcr() {
  const texto = $("textoOcr").value;
  if (!texto) return;
  try {
    await navigator.clipboard.writeText(texto);
    $("ocrStatus").textContent = "✅ Texto copiado. Cole onde precisar.";
  } catch {
    const campo = $("textoOcr");
    campo.focus();
    campo.select();
    const copiou = document.execCommand?.("copy");
    $("ocrStatus").textContent = copiou
      ? "✅ Texto copiado. Cole onde precisar."
      : "Texto selecionado: use Copiar do teclado/menu do aparelho.";
  }
}

function baixarTextoOcr() {
  const texto = $("textoOcr").value;
  if (!texto) return;
  const nomeBase = ($("nomePdfScanner").value || "documento-digitalizado")
    .replace(/\.pdf$/i, "").trim() || "documento-digitalizado";
  const url = URL.createObjectURL(
    new Blob([texto], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${nomeBase}-ocr.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  $("ajusteModo").addEventListener("input", () => {
    if (cantosDocumento) {
      definirStatusScanner("Cantos abertos: aplique a perspectiva ou cancele os cantos para trocar o modo.", "erro");
      return;
    }
    agendarDesenhoPagina();
  });
  ligarSetasRecorte();
  ligarBotoesAjuste();
  ligarZoomPrevia();
  ligarAlcasCantos();
  atualizarRotulosRecorte();
  atualizarRotulosAjuste();
  $("btnDetectarDocumento").addEventListener("click", detectarDocumento);
  $("btnAplicarPerspectiva").addEventListener("click", aplicarPerspectiva);
  $("btnCancelarCantos").addEventListener("click", cancelarCantos);
  $("btnMelhorarAutomatico").addEventListener("click", melhorarAutomaticamente);
  $("btnOcrPagina").addEventListener("click", executarOcr);
  $("btnCopiarOcr").addEventListener("click", copiarTextoOcr);
  $("btnBaixarOcr").addEventListener("click", baixarTextoOcr);
  $("btnFecharOcr").addEventListener("click", () =>
    $("painelOcr").classList.add("hidden"));
  window.addEventListener("resize", () => {
    posicionarCamadaCantos();
    limitarTranslacaoZoom();
    aplicarZoomPrevia();
  });
  $("btnGirarPagina").addEventListener("click", () => {
    if (cantosDocumento) {
      definirStatusScanner("Cantos abertos: aplique a perspectiva ou cancele os cantos antes de girar.", "erro");
      return;
    }
    rotacaoPagina = (rotacaoPagina + 90) % 360;
    desenharPaginaAjustada();
  });
  const descartarCaptura = () => {
    capturaOriginal = null;
    nitidezAutomatica = false;
    fecharCantos();
    resetarZoomPrevia();
    definirStatusScanner("");
    $("painelOcr").classList.add("hidden");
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
      posicionarCamadaCantos();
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
