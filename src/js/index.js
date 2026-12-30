import { ligarSeletorTema } from "./tema.js";
import { login, criarSenha, salvarSessao, obterSessao, limparSessao,
  logoutTodos, apiFetch, consumirRetorno, restaurarSessaoLembrada, encerrarSessao, temSessaoColaborador,
  consumirMensagemSessao } from "./auth.js";
import { lerLinkPrimeiroAcesso } from "./primeiro-acesso-link.js";
import { ligarCardNotificacoes } from "./notificacoes-card.js";
import { mostrarMensagem, limparMensagem, renderizarPerfil, mostrarNotificacaoMensagens, mostrarAvisosEta, mostrarAvisoDemandas, mostrarAvisoOperador, limparAvisosAutenticados, escapeHTML, iniciarTourSeNecessario, abrirModoDeUso, refazerTour, formatarDataSomenteDia } from "./ui.js";
import { rotuloDataProgramacao, chaveOrdemProgramacao, statusEfetivoProgramacao } from "./demandas-comum.js";

function atualizarAreaDesenvolvedor() {
  const loginVisivel = !document.getElementById("telaLogin")?.classList.contains("hidden");
  document.getElementById("areaDesenvolvedor")?.classList.toggle("hidden", !loginVisivel);
}
/* Pós-login abre na Home (Programações da base), igual para
   líder e colaborador; Ações guarda os cards dos módulos e o
   footer fixo navega Home | Ações | Configuração | Sair. */
let secaoAtual = "home";
let geracaoProgramacoes = 0;

function atualizarNavAtivo(ativo = secaoAtual) {
  document.querySelectorAll("#navInferior .nav-item").forEach((item) => {
    const ehAtivo = item.dataset.nav === ativo;
    item.classList.toggle("ativo", ehAtivo);
    if (ehAtivo && (ativo === "home" || ativo === "acoes")) {
      item.setAttribute("aria-current", "page");
    } else {
      item.removeAttribute("aria-current");
    }
  });
}

function mostrarSecao(secao) {
  secaoAtual = secao === "acoes" ? "acoes" : "home";
  document.getElementById("secaoHome")?.classList.toggle("hidden", secaoAtual !== "home");
  document.getElementById("secaoAcoes")?.classList.toggle("hidden", secaoAtual !== "acoes");
  atualizarNavAtivo();
  history.replaceState(null, "", secaoAtual === "acoes" ? "#acoes" : location.pathname + location.search);
}

function mostrarTelaMenu() {
  document.getElementById("telaLogin").classList.add("hidden");
  document.getElementById("telaMenu").classList.remove("hidden");
  document.getElementById("tituloPortal")?.classList.add("hidden");
  document.getElementById("subtituloPortal")?.classList.add("hidden");
  document.getElementById("navInferior")?.classList.remove("hidden");
  document.body.classList.add("com-nav-inferior");
  mostrarSecao(location.hash === "#acoes" ? "acoes" : "home");
  atualizarAreaDesenvolvedor();
  carregarProgramacoes();
  // Tour de primeiro acesso (alertas esperam na fila ate concluir/fechar)
  iniciarTourSeNecessario();
}

/* Cabeçalho no designer inicial (pedido do Bruno): nome com
   badge azul do perfil e matrícula abaixo, via renderizarPerfil.
   Não sobrescrever com "PERFIL • Base". */
function ajustarCabecalhoHome() {}

/* ===== HOME: Programações da base =====
   GET /home/programacoes -> { programacoes: [{ navio, os, servico,
   status, eta, etb, etc, eta_rotulo, etb_rotulo,
   executores: [{ nome, perfil }] }] }
   Mesma regra do Daily: ETA/ETB/ETC com dia já passado viram
   ATA/ATB/ATC (programação ativa = navio ainda aberto). */
function formatarDataProgramacao(valor, rotulo) {
  let texto = String(valor || "").trim();
  if (!texto || texto === "-") return "—";
  if (rotulo === "ATA" || rotulo === "ATB" || rotulo === "ATC") {
    texto = texto.replace(/\bAGW\s*\/?\s*WP\b/gi, "")
      .replace(/\s{2,}/g, " ").replace(/[\s\-–—,;]+$/, "").trim();
  }
  const iso = texto.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
  if (iso) {
    const hora = iso[4] && !(iso[4] === "00" && iso[5] === "00")
      ? ` ${iso[4]}:${iso[5]}` : "";
    return `${formatarDataSomenteDia(texto).slice(0, 5)}${hora}`;
  }
  // "23/12/2026 18:06" / "31/12/2026 AM" -> "23/12 18:06" / "31/12 AM"
  return texto.replace(/(\d{1,2})\/(\d{1,2})\/\d{2,4}/, "$1/$2");
}

function renderizarProgramacoes(programacoes) {
  const lista = document.getElementById("listaProgramacoes");
  if (!lista) return;
  if (!programacoes.length) {
    lista.innerHTML = '<p class="programacoes-estado">Nenhuma programação ' +
      "na base no momento. Quando houver navio/OS no molde do Daily Update, " +
      "ele aparece aqui.</p>";
    return;
  }
  const ordenadas = [...programacoes].sort((a, b) =>
    chaveOrdemProgramacao(a) - chaveOrdemProgramacao(b)
    || String(a.navio || "").localeCompare(String(b.navio || ""))
    || String(a.os || "").localeCompare(String(b.os || "")));
  lista.innerHTML = ordenadas.map((prog) => {
    const navio = String(prog.navio || "").replace(/^\s*(MV|MT)\s+/i, "");
    const rotuloEta = rotuloDataProgramacao("ETA", prog.eta, prog.eta_rotulo);
    const rotuloEtb = rotuloDataProgramacao("ETB", prog.etb, prog.etb_rotulo);
    const rotuloEtc = rotuloDataProgramacao("ETC", prog.etc);
    const executores = (Array.isArray(prog.executores) ? prog.executores : [])
      .map((e) => String(e?.nome || "").trim()).filter(Boolean);
    return `<article class="programacao-card">
      <div class="programacao-navio">
        <span aria-hidden="true">🚢</span>
        <span class="navio-nome">MV ${escapeHTML(navio || "Navio não informado")}</span>
        ${statusEfetivoProgramacao(prog) ? `<span class="programacao-status${/^(LOADING|DISCHARGING)$/i.test(String(statusEfetivoProgramacao(prog)).trim()) ? " status-operacao" : ""}">${escapeHTML(statusEfetivoProgramacao(prog))}</span>` : ""}
      </div>
      <div class="programacao-corpo">
        <div class="programacao-servico-linha">
          <span class="programacao-servico">${escapeHTML(prog.servico || "Serviço não informado")}</span>
          ${prog.os ? `<span class="programacao-os">OS ${escapeHTML(prog.os)}</span>` : ""}
        </div>
        <div class="programacao-datas">
          <span><span class="data-rotulo">${escapeHTML(rotuloEta)}</span> ${escapeHTML(formatarDataProgramacao(prog.eta, rotuloEta))}</span>
          <span><span class="data-rotulo">${escapeHTML(rotuloEtb)}</span> ${escapeHTML(formatarDataProgramacao(prog.etb, rotuloEtb))}</span>
          <span><span class="data-rotulo">${escapeHTML(rotuloEtc)}</span> ${escapeHTML(formatarDataProgramacao(prog.etc, rotuloEtc))}</span>
        </div>
        ${executores.length
          ? `<div class="programacao-executores">👷 ${escapeHTML(executores.join(" + "))}</div>`
          : '<div class="programacao-executores sem-direcionamento">Sem direcionamento</div>'}
      </div>
    </article>`;
  }).join("");
}

async function carregarProgramacoes() {
  const lista = document.getElementById("listaProgramacoes");
  if (!lista || !temSessaoColaborador()) return;
  const geracao = ++geracaoProgramacoes;
  lista.innerHTML = '<p class="programacoes-estado">Carregando programações...</p>';
  try {
    const dados = await apiFetch("/home/programacoes", { semSpinner: true });
    // Saiu (ou recarregou) enquanto buscava: não pinta a Home antiga.
    if (geracao !== geracaoProgramacoes || !temSessaoColaborador()) return;
    renderizarProgramacoes(
      Array.isArray(dados?.programacoes) ? dados.programacoes : []);
  } catch (err) {
    if (geracao !== geracaoProgramacoes || !temSessaoColaborador()) return;
    lista.innerHTML = `<p class="programacoes-estado erro">Não foi possível ` +
      `carregar as programações da base: ${escapeHTML(err.message)}<br>` +
      '<button class="btn" type="button" data-recarregar-programacoes>' +
      "🔄 Tentar de novo</button></p>";
  }
}

function abrirConfiguracoes() {
  atualizarNavAtivo("configuracao");
  document.getElementById("modalConfiguracoes")?.classList.remove("hidden");
}
function fecharConfiguracoes() {
  document.getElementById("modalConfiguracoes")?.classList.add("hidden");
  atualizarNavAtivo();
}

document.querySelectorAll("#navInferior .nav-item").forEach((item) => {
  item.addEventListener("click", () => {
    const destino = item.dataset.nav;
    if (destino === "home") {
      const jaEstavaNaHome = secaoAtual === "home";
      mostrarSecao("home");
      if (jaEstavaNaHome) carregarProgramacoes(); // tocar de novo atualiza
    } else if (destino === "acoes") {
      mostrarSecao("acoes");
    } else if (destino === "configuracao") {
      abrirConfiguracoes(); // modal da engrenagem, p/ líder e colaborador
    } else if (destino === "sair") {
      confirmarSair(); // modal proprio antes de sair
    }
  });
});
document.getElementById("listaProgramacoes")?.addEventListener("click", (event) => {
  if (event.target.closest("[data-recarregar-programacoes]")) {
    carregarProgramacoes();
  }
});
function mostrarAviso(texto, titulo = "Aviso") {
  document.getElementById("avisoTitulo").textContent = titulo;
  document.getElementById("avisoTexto").textContent = texto;
  document.getElementById("modalAviso").classList.remove("hidden");
}
document.getElementById("btnFecharAviso")?.addEventListener("click", () => {
  document.getElementById("modalAviso").classList.add("hidden");
});


// Base/Unidade: lista de selecao conforme bases criadas pelo Master.
const CHAVE_ULTIMA_BASE = "portalUltimaBase";
const CHAVE_BASES_CACHE = "portalBasesCache";
function preencherBases(bases, aviso) {
  const sel = document.getElementById("base");
  const ajuda = document.getElementById("baseAjuda");
  if (!sel) return;
  const ultima = (window.__basePrimeiroAcessoLink || localStorage.getItem(CHAVE_ULTIMA_BASE) || "");
  sel.innerHTML = "";
  if (!bases.length) {
    sel.innerHTML = '<option value="">Nenhuma base disponível</option>';
    sel.disabled = true;
  } else {
    sel.disabled = false;
    for (const b of bases) {
      const opt = document.createElement("option");
      opt.value = b.codigo;
      opt.textContent = b.nome && b.nome !== b.codigo ? `${b.codigo} — ${b.nome}` : b.codigo;
      sel.appendChild(opt);
    }
    sel.value = bases.some((b) => b.codigo === ultima) ? ultima : bases[0].codigo;
  }
  if (ajuda) {
    ajuda.textContent = aviso || "";
    ajuda.classList.toggle("hidden", !aviso);
  }
}
async function carregarBases() {
  try {
    const res = await apiFetch("/auth/bases", { semSpinner: true });
    const bases = Array.isArray(res.bases) ? res.bases.filter((b) => b && b.codigo) : [];
    if (bases.length) localStorage.setItem(CHAVE_BASES_CACHE, JSON.stringify(bases));
    preencherBases(bases, bases.length ? "" : "Nenhuma base ativa cadastrada. Fale com o desenvolvedor.");
  } catch (err) {
    let cache = [];
    try { cache = JSON.parse(localStorage.getItem(CHAVE_BASES_CACHE) || "[]"); } catch { cache = []; }
    const ultima = localStorage.getItem(CHAVE_ULTIMA_BASE);
    if (!cache.length && ultima) cache = [{ codigo: ultima, nome: ultima }];
    preencherBases(cache, cache.length
      ? "Não foi possível atualizar a lista de bases agora; usando a última lista conhecida."
      : "Não foi possível carregar as bases. Confira sua conexão e recarregue a página.");
  }
}
document.getElementById("base")?.addEventListener("change", (e) => {
  if (e.target.value) localStorage.setItem(CHAVE_ULTIMA_BASE, e.target.value);
});
const basesCarregadas = carregarBases();

let codigoPrimeiroAcesso = null;
let codigoAtivacaoLink = "";
let basePrimeiroAcesso = null;

// ============================================
// WIDGET "AUTENTICAR CONTA CORPORATIVA" (LÍDER)
// ============================================
function atualizarWidgetAuthLider(autenticado) {
  const widget = document.getElementById("widgetAuthLider");
  const label = document.getElementById("labelAuthLider");
  const circle = document.getElementById("btnAutorizarEmail");
  if (!widget || !label || !circle) return;

  if (autenticado) {
    label.classList.add("hidden");
    circle.classList.remove("auth-off");
    circle.classList.add("auth-on");
    circle.disabled = true;
    circle.title = "Conta corporativa autenticada";
  } else {
    label.classList.remove("hidden");
    circle.classList.remove("auth-on");
    circle.classList.add("auth-off");
    circle.disabled = false;
    circle.title = "Autenticar conta corporativa";
  }
}

async function configurarBotaoAutorizarEmail(colab) {
  const widget = document.getElementById("widgetAuthLider");
  const label = document.getElementById("labelAuthLider");
  const circle = document.getElementById("btnAutorizarEmail");
  if (!widget || !label || !circle) return;

  const isLider = String((colab && colab.perfil) || "").toUpperCase() === "LIDER";
  if (!isLider) {
    widget.classList.add("hidden");
    return;
  }

  widget.classList.remove("hidden");

  let autenticado = false;
  try {
    const res = await apiFetch("/email/status", { token: colab.token, semSpinner: true });
    autenticado = res.status === "HABILITADO";
  } catch (err) {
    console.warn("Falha ao verificar status do e-mail:", err);
    autenticado = false;
  }

  atualizarWidgetAuthLider(autenticado);

  const iniciarAuth = async () => {
    if (circle.disabled) return;
    try {
      circle.disabled = true;
      const res = await apiFetch(
        `/email/google/auth-url?returnTo=${encodeURIComponent(window.location.origin + window.location.pathname)}`,
        { token: colab.token });

      if (res.authUrl) {
        window.location.href = res.authUrl;
      } else {
        circle.disabled = false;
        mostrarAviso("Erro ao montar URL de autorização: " + (res.erro || "desconhecido"));
      }
    } catch (err) {
      circle.disabled = false;
      mostrarAviso("Erro de conexão: " + err.message);
    }
  };

  circle.onclick = iniciarAuth;
  label.onclick = iniciarAuth;
}

// ============================================
// BADGE "ADM" (somente LÍDER)
// ============================================
function configurarBotaoAdmin(colab) {
  const btn = document.getElementById("btnAdmin");
  const cardDaily = document.getElementById("cardDailyUpdate");
  const isLider = String((colab && colab.perfil) || "").toUpperCase() === "LIDER";
  if (cardDaily) cardDaily.classList.toggle("hidden", !isLider);
  // Mensagens: colaborador envia ao lider (API barra o lider).
  document.getElementById("cardMensagens")?.classList.toggle("hidden", isLider);
  document.querySelector(".menu-cards")?.classList.toggle("menu-cards-lider", isLider);
  mostrarAvisosEta();
  mostrarAvisoDemandas();
  if (isLider) mostrarNotificacaoMensagens("src/html/admin.html");
  if (!btn) return;
  if (!isLider) {
    btn.classList.add("hidden");
    return;
  }

  btn.classList.remove("hidden");
  btn.onclick = () => {
    window.location.href = "./src/html/admin.html";
  };
}

// ============================================
// LOGIN
// ============================================
async function entrar() {
  const base = document.getElementById("base").value.trim();
  const codigo = document.getElementById("codigo").value.trim();
  const senha = document.getElementById("senha").value.trim();

  if (!base) return mostrarMensagem("mensagemLogin", "Selecione a Base / Unidade.", "erro");
  if (!codigo) return mostrarMensagem("mensagemLogin", "Informe a matrícula.", "erro");

  const btn = document.getElementById("btnEntrar");
  btn.disabled = true;
  btn.textContent = "Entrando...";
  limparMensagem("mensagemLogin");

  localStorage.setItem(CHAVE_ULTIMA_BASE, base);
  const lembrar = document.getElementById("lembrarAcesso").checked;
  try {
    const res = await login(codigo, senha, base, lembrar);

    if (res.primeiroAcesso) {
      codigoPrimeiroAcesso = res.colaborador.codigo;
      basePrimeiroAcesso = res.colaborador.base || base;
      document.getElementById("modalPrimeiroAcessoInfo").textContent =
        `Olá, ${res.colaborador.nome}! Como é seu primeiro acesso, crie uma senha para continuar.`;
      document.getElementById("codigoAtivacao").value = codigoAtivacaoLink || "";
      document.getElementById("novaSenha").value = "";
      document.getElementById("confirmaSenha").value = "";
      limparMensagem("mensagemPrimeiroAcesso");
      document.getElementById("modalPrimeiroAcesso").classList.remove("hidden");
      return;
    }

    if (res.sucesso) {
      salvarSessao(res.colaborador, lembrar);
      const retorno = consumirRetorno();
      if (retorno) { window.location.href = retorno; return; }
      renderizarPerfil(res.colaborador);
      configurarBotaoAutorizarEmail(res.colaborador);
      configurarBotaoAdmin(res.colaborador);
      ajustarCabecalhoHome(res.colaborador);
      mostrarTelaMenu(); avisarFotoPerfil(res.colaborador);
    } else {
      mostrarMensagem("mensagemLogin", "❌ " + res.erro, "erro");
    }
  } catch (err) {
    mostrarMensagem("mensagemLogin", "❌ Erro de conexão: " + err.message, "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "Entrar";
  }
}

// ============================================
// PRIMEIRO ACESSO — CRIAR SENHA
// ============================================
async function confirmarCriacaoSenha() {
  const senha = document.getElementById("novaSenha").value.trim();
  const confirma = document.getElementById("confirmaSenha").value.trim();

  if (senha.length < 8) return mostrarMensagem("mensagemPrimeiroAcesso", "A senha deve ter no mínimo 8 caracteres.", "erro");
  if (senha !== confirma) return mostrarMensagem("mensagemPrimeiroAcesso", "As senhas não coincidem.", "erro");

  const btn = document.getElementById("btnConfirmarSenha");
  btn.disabled = true;
  btn.textContent = "Salvando...";

  try {
    const codigoAtivacao = document.getElementById("codigoAtivacao").value.trim();
    const lembrar = document.getElementById("lembrarAcesso").checked;
    const res = await criarSenha(codigoPrimeiroAcesso, senha, basePrimeiroAcesso, codigoAtivacao, lembrar);

    if (res.sucesso) {
      fecharPrimeiroAcesso();
      salvarSessao(res.colaborador, lembrar);
      const retorno = consumirRetorno();
      if (retorno) { window.location.href = retorno; return; }
      renderizarPerfil(res.colaborador);
      configurarBotaoAutorizarEmail(res.colaborador);
      configurarBotaoAdmin(res.colaborador);
      ajustarCabecalhoHome(res.colaborador);
      mostrarTelaMenu(); avisarFotoPerfil(res.colaborador);
    } else {
      mostrarMensagem("mensagemPrimeiroAcesso", "❌ " + res.erro, "erro");
    }
  } catch (err) {
    mostrarMensagem("mensagemPrimeiroAcesso", "❌ Erro de conexão: " + err.message, "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "Confirmar";
  }
}

function fecharPrimeiroAcesso() {
  codigoAtivacaoLink = "";
  document.getElementById("modalPrimeiroAcesso").classList.add("hidden");
  codigoPrimeiroAcesso = null;
  basePrimeiroAcesso = null;
}

// ============================================
// SAIR
// ============================================
async function confirmarSair() {
  const ok = await confirmarIndex("Sair do Portal",
    "Você quer sair da sua conta neste aparelho?", "Sair");
  if (ok) sair();
}

async function sair() {
  await encerrarSessao("colaborador");
  limparAvisosAutenticados();
  avisoFotoMostrado = false;
  geracaoProgramacoes += 1; // busca em andamento nao pinta apos sair
  document.getElementById("telaMenu").classList.add("hidden");
  document.getElementById("telaLogin").classList.remove("hidden");
  document.getElementById("tituloPortal")?.classList.remove("hidden");
  document.getElementById("subtituloPortal")?.classList.remove("hidden");
  document.getElementById("navInferior")?.classList.add("hidden");
  document.body.classList.remove("com-nav-inferior");
  mostrarSecao("home");
  const listaProgramacoes = document.getElementById("listaProgramacoes");
  if (listaProgramacoes) listaProgramacoes.innerHTML = "";
  fecharConfiguracoes();
  atualizarAreaDesenvolvedor();
  document.getElementById("codigo").value = "";
  document.getElementById("senha").value = "";
  limparMensagem("mensagemLogin");

  const btnAdmin = document.getElementById("btnAdmin");
  if (btnAdmin) btnAdmin.classList.add("hidden");
  const widgetAuth = document.getElementById("widgetAuthLider");
  if (widgetAuth) widgetAuth.classList.add("hidden");
}

// ============================================
// AUTO-LOGIN + EVENTOS
// ============================================
window.addEventListener("DOMContentLoaded", async () => {
  const linkPrimeiroAcesso = lerLinkPrimeiroAcesso();
  if (linkPrimeiroAcesso?.tst) {
    /* Link do TST aberto no login inicial: manda para a area
       propria, sem campo Base/Unidade (bases do cadastro). */
    const params = new URLSearchParams({
      matricula: linkPrimeiroAcesso.matricula,
      codigo: linkPrimeiroAcesso.codigoAtivacao,
    });
    window.location.href = `./src/html/tst.html#primeiro-acesso?${params.toString()}`;
    return;
  }
  if (linkPrimeiroAcesso) {
    codigoAtivacaoLink = linkPrimeiroAcesso.codigoAtivacao;
    window.__basePrimeiroAcessoLink = linkPrimeiroAcesso.base;
    document.getElementById("codigo").value = linkPrimeiroAcesso.matricula;
    document.getElementById("senha").value = "";
    await basesCarregadas;
    const selBase = document.getElementById("base");
    if ([...selBase.options].some((o) => o.value === linkPrimeiroAcesso.base)) {
      selBase.value = linkPrimeiroAcesso.base;
    }
    mostrarMensagem("mensagemLogin",
      "🔐 Primeiro acesso: seus dados já estão preenchidos. Crie sua senha para continuar.", "sucesso");
  }
  const mensagemSessao = consumirMensagemSessao();
  if (mensagemSessao) {
    mostrarMensagem("mensagemLogin", mensagemSessao, "erro");
  }
  if (new URLSearchParams(window.location.search).get("email") === "habilitado") {
    mostrarAviso("E-mail da base habilitado com sucesso. A chave deve ficar verde.", "✅ E-mail habilitado");
    window.history.replaceState({}, "", window.location.pathname);
  }
  let salvo = linkPrimeiroAcesso ? null : obterSessao();
  if (salvo && String(salvo.perfil || "").toUpperCase() === "TST") {
    window.location.href = "./src/html/tst.html";
    return;
  }
  if (!linkPrimeiroAcesso && !temSessaoColaborador()) salvo = await restaurarSessaoLembrada("colaborador");
  if (salvo && salvo.codigo) {
    renderizarPerfil(salvo);
    configurarBotaoAutorizarEmail(salvo);
    configurarBotaoAdmin(salvo);
    ajustarCabecalhoHome(salvo);
    mostrarTelaMenu(); avisarFotoPerfil(salvo);
  }
  atualizarAreaDesenvolvedor();

  document.getElementById("btnEntrar").addEventListener("click", entrar);
  document.getElementById("btnAreaTst")?.addEventListener("click", () => {
    window.location.href = "./src/html/tst.html";
  });
  configurarAreaDesenvolvedor();
  document.getElementById("btnSairTodos").addEventListener("click", sairDeTodos);
  ligarCardNotificacoes("msgNotificacoesConfig");
  document.getElementById("btnFecharConfiguracoes")
    .addEventListener("click", fecharConfiguracoes);
  document.getElementById("btnModoUso")?.addEventListener("click", abrirModoDeUso);
  document.getElementById("btnRefazerTour")?.addEventListener("click", async () => {
    fecharConfiguracoes();
    await refazerTour((err) => mostrarMensagem("mensagemLogin",
      "❌ Não foi possível refazer o tour: " + err.message, "erro"));
  });
  document.getElementById("modalConfiguracoes").addEventListener("click", (event) => {
    if (event.target.id === "modalConfiguracoes") fecharConfiguracoes();
  });
  document.getElementById("btnConfirmarSenha").addEventListener("click", confirmarCriacaoSenha);
  document.getElementById("btnCancelarPrimeiroAcesso").addEventListener("click", fecharPrimeiroAcesso);

  document.getElementById("senha").addEventListener("keydown", e => {
    if (e.key === "Enter") entrar();
  });
  if (linkPrimeiroAcesso) {
    await entrar();
    document.getElementById("novaSenha")?.focus();
  }
});
let avisoFotoMostrado = false;
function avisarFotoPerfil(colab) {
  if (!colab || avisoFotoMostrado || colab.foto || colab.fotoUrl) return;
  avisoFotoMostrado = true;
  mostrarAvisoOperador(
    "Você pode adicionar uma imagem ao seu perfil clicando no círculo com a letra do seu nome.",
    { id: "foto-perfil",
      acao: { rotulo: "📷 Adicionar foto", executar: abrirModalFotoPerfil } });
}
function ativarOlhoSenha(campo) {
  if (!campo || campo.dataset.olhoSenha) return;
  campo.dataset.olhoSenha = "true";
  const wrapper = document.createElement("div");
  wrapper.style.position = "relative";
  campo.parentNode.insertBefore(wrapper, campo);
  wrapper.appendChild(campo);
  campo.style.paddingRight = "2.75rem";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.innerHTML = '<img src="./src/assets/img/operador-senha-oculta.webp" alt="" width="28" height="28" style="border-radius:50%;object-fit:cover;display:block">';
  btn.title = "Mostrar senha";
  btn.setAttribute("aria-label", "Mostrar senha");
  btn.style.cssText = "position:absolute;right:0.35rem;top:50%;transform:translateY(-50%);border:0;background:transparent;cursor:pointer;font-size:1.1rem;padding:0.25rem";
  btn.addEventListener("click", () => {
    const mostrando = campo.type === "text";
    campo.type = mostrando ? "password" : "text";
    btn.innerHTML = `<img src="./src/assets/img/operador-senha-${mostrando ? "oculta" : "visivel"}.webp" alt="" width="28" height="28" style="border-radius:50%;object-fit:cover;display:block">`;
    btn.title = mostrando ? "Mostrar senha" : "Ocultar senha";
    btn.setAttribute("aria-label", btn.title);
    campo.focus();
  });
  wrapper.appendChild(btn);
}
document.querySelectorAll('input[type="password"]').forEach(ativarOlhoSenha);


let fotoPerfilDataUrl = "";
function abrirModalFotoPerfil() {
  const colab = obterSessao();
  if (!colab) return;
  fotoPerfilDataUrl = colab.foto || colab.fotoUrl || "";
  const preview = document.getElementById("fotoPerfilPreview");
  preview.style.display = fotoPerfilDataUrl ? "block" : "none";
  if (fotoPerfilDataUrl) preview.src = fotoPerfilDataUrl;
  document.getElementById("modalFotoPerfil").classList.remove("hidden");
}
document.getElementById("avatarInicial").addEventListener("click", abrirModalFotoPerfil);
document.getElementById("avatarFoto").addEventListener("click", abrirModalFotoPerfil);
document.getElementById("avatarInicial").style.cursor = "pointer";
document.getElementById("avatarFoto").style.cursor = "pointer";
document.getElementById("avatarInicial").title = "Alterar foto de perfil";
document.getElementById("avatarFoto").title = "Alterar foto de perfil";
document.getElementById("btnCancelarFotoPerfil").addEventListener("click", () => {
  document.getElementById("modalFotoPerfil").classList.add("hidden");
});
document.getElementById("fotoPerfilArquivo").addEventListener("change", (event) => {
  const arquivo = event.target.files[0];
  if (!arquivo) return;
  const imagem = new Image();
  imagem.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 256; canvas.height = 256;
    const ctx = canvas.getContext("2d");
    const escala = Math.max(256 / imagem.width, 256 / imagem.height);
    ctx.drawImage(imagem, (256 - imagem.width * escala) / 2,
      (256 - imagem.height * escala) / 2, imagem.width * escala, imagem.height * escala);
    fotoPerfilDataUrl = canvas.toDataURL("image/jpeg", 0.85);
    const preview = document.getElementById("fotoPerfilPreview");
    preview.src = fotoPerfilDataUrl;
    preview.style.display = "block";
    URL.revokeObjectURL(imagem.src);
  };
  imagem.src = URL.createObjectURL(arquivo);
});
document.getElementById("btnSalvarFotoPerfil").addEventListener("click", async () => {
  const colab = obterSessao();
  if (!colab || !fotoPerfilDataUrl) {
    return mostrarMensagem("mensagemFotoPerfil", "Escolha uma foto primeiro.", "erro");
  }
  try {
    const dados = await apiFetch("/auth/perfil", {
      method: "PUT",
      token: colab.token,
      body: JSON.stringify({
        nome: colab.nome, email: colab.email || "", fotoUrl: fotoPerfilDataUrl,
      }),
    });
    const atualizado = { ...colab, ...dados.usuario, foto: dados.usuario.fotoUrl };
    salvarSessao(atualizado);
    renderizarPerfil(atualizado);
    document.getElementById("modalFotoPerfil").classList.add("hidden");
  } catch (err) {
    mostrarMensagem("mensagemFotoPerfil", "❌ " + err.message, "erro");
  }
});

/* ============================================
   ÁREA DO DESENVOLVEDOR (item 11) + SAIR DE TODOS (item 10)
   ============================================ */
function confirmarIndex(titulo, texto, rotulo = "Confirmar") {
  return new Promise((resolve) => {
    const modal = document.getElementById("modalConfirmacaoIndex");
    document.getElementById("confirmacaoIndexTitulo").textContent = titulo;
    document.getElementById("confirmacaoIndexTexto").textContent = texto;
    const btnOk = document.getElementById("btnConfirmarIndex");
    const btnCancelar = document.getElementById("btnCancelarIndex");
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

async function sairDeTodos() {
  fecharConfiguracoes();
  const ok = await confirmarIndex("Sair de todos os dispositivos",
    "Isso encerra sua sessão neste aparelho e em todos os outros. Continuar?",
    "Sair de todos");
  if (!ok) return;
  try {
    await logoutTodos();
    sair();
    mostrarMensagem("mensagemLogin",
      "✅ Você saiu de todos os dispositivos.", "sucesso");
  } catch (err) {
    if (!err.sessaoExpirada) {
      mostrarMensagem("mensagemLogin",
        "❌ Não foi possível sair de todos: " + err.message, "erro");
    }
  }
}

function configurarAreaDesenvolvedor() {
  // No index fica somente o botão circular: o formulário do
  // desenvolvedor abre em master.html, com storage próprio.
  document.getElementById("btnAreaDesenvolvedor")?.addEventListener("click", () => {
    window.location.href = "./src/html/master.html";
  });
}

ligarSeletorTema();
