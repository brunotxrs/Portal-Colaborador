import { CONFIG } from "./config.js";

/* Sessao normal: token somente em sessionStorage.
   Sessao lembrada: token somente em cookie HttpOnly da API;
   aqui fica perfil/marcador em sessionStorage, nunca localStorage. */
const STORAGE_KEY = "portal_colaborador";
const MASTER_KEY = "portal_master_token";
const MASTER_COOKIE_KEY = "portal_master_cookie";
const TST_KEY = "portal_tst";
const RETORNO_KEY = "portal_retorno";
const MENSAGEM_SESSAO_KEY = "portal_mensagem_sessao";
export const MENSAGEM_SESSAO_EXPIRADA = "Sua sessão expirou, faça login novamente.";
// Limpa tokens lembrados da versao anterior guardados no aparelho.
localStorage.removeItem(STORAGE_KEY);
localStorage.removeItem(MASTER_KEY);
localStorage.removeItem(TST_KEY);
function lerJson(storage, chave) { try { return JSON.parse(storage.getItem(chave)); } catch { return null; } }
export function salvarSessao(colaborador, lembrar) {
  const atual = obterSessao();
  const sessao = { ...colaborador };
  if (lembrar || sessao.lembradaCookie || (!sessao.token && atual?.lembradaCookie)) {
    sessao.token = ""; sessao.lembradaCookie = true;
  }
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(sessao));
  sessionStorage.removeItem("portal_eta_fechado");
}
export function obterSessao() { return lerJson(sessionStorage, STORAGE_KEY); }
export function temSessaoColaborador() { const s=obterSessao(); return Boolean(s?.token || s?.lembradaCookie); }
export async function atualizarSessao() {
  const atual = obterSessao();
  if (!temSessaoColaborador()) return atual;
  try {
    const dados = await apiFetch("/auth/me", { semRetry: true });
    if (!dados?.usuario) return atual;
    const atualizado = { ...atual, ...dados.usuario, base: dados.usuario.baseCodigo || atual.base,
      foto: dados.usuario.fotoUrl || atual.foto || null, token: atual.token || "", lembradaCookie: Boolean(atual.lembradaCookie) };
    salvarSessao(atualizado); return atualizado;
  } catch { return atual; }
}
export function limparSessao() {
  sessionStorage.removeItem(STORAGE_KEY); localStorage.removeItem(STORAGE_KEY);
  sessionStorage.removeItem("portal_eta_fechado");
  document.dispatchEvent(new CustomEvent("portal:sessao-limpa"));
}
/* Sessao TST: storage proprio, igual ao Master, para nao
   conflitar com a sessao de lider/colaborador no mesmo aparelho.
   Lembrada = cookie HttpOnly proprio (contexto "tst"). */
export function salvarSessaoTst(usuario, lembrar) {
  const atual = obterSessaoTst();
  const sessao = { ...usuario };
  if (lembrar || sessao.lembradaCookie || (!sessao.token && atual?.lembradaCookie)) {
    sessao.token = ""; sessao.lembradaCookie = true;
  }
  sessionStorage.setItem(TST_KEY, JSON.stringify(sessao));
}
export function obterSessaoTst() { return lerJson(sessionStorage, TST_KEY); }
export function temSessaoTst() {
  const s = obterSessaoTst();
  return Boolean(s?.token || s?.lembradaCookie);
}
export function limparSessaoTst() {
  sessionStorage.removeItem(TST_KEY); localStorage.removeItem(TST_KEY);
  document.dispatchEvent(new CustomEvent("portal:sessao-limpa"));
}
export function ehPaginaTst() { return window.location.pathname.endsWith("/tst.html"); }
export function salvarTokenMaster(token, lembrar) {
  if (lembrar || !token) { sessionStorage.removeItem(MASTER_KEY); sessionStorage.setItem(MASTER_COOKIE_KEY, "1"); }
  else { sessionStorage.setItem(MASTER_KEY, token); sessionStorage.removeItem(MASTER_COOKIE_KEY); }
  localStorage.removeItem(MASTER_KEY);
}
export function obterTokenMaster() { return sessionStorage.getItem(MASTER_KEY) || ""; }
export function temSessaoMaster() { return Boolean(obterTokenMaster() || sessionStorage.getItem(MASTER_COOKIE_KEY)); }
export function ehPaginaMaster() { return window.location.pathname.endsWith("/master.html"); }
function contextoDaPagina() {
  if (ehPaginaMaster()) return "master";
  if (ehPaginaTst()) return "tst";
  return "colaborador";
}
function tokenDoContexto() {
  if (ehPaginaMaster()) return obterTokenMaster();
  if (ehPaginaTst()) return obterSessaoTst()?.token || "";
  return obterSessao()?.token || "";
}
export function limparTokenMaster() {
  sessionStorage.removeItem(MASTER_KEY); sessionStorage.removeItem(MASTER_COOKIE_KEY); localStorage.removeItem(MASTER_KEY);
  document.dispatchEvent(new CustomEvent("portal:sessao-limpa"));
}
export async function restaurarSessaoLembrada(contexto = contextoDaPagina()) {
  try {
    const dados = await apiFetch("/auth/sessao-lembrada", { token: "", contexto, semSpinner: true, semRetry: true });
    if (!dados?.usuario) return null;
    if (contexto === "master") {
      if (dados.usuario.perfil !== "MESTRE") return null;
      salvarTokenMaster("", true); return dados.usuario;
    }
    if (contexto === "tst") {
      if (dados.usuario.perfil !== "TST") return null;
      const sessaoTst = { ...dados.usuario, foto: dados.usuario.fotoUrl, token: "", lembradaCookie: true };
      salvarSessaoTst(sessaoTst, true); return sessaoTst;
    }
    const sessao = { ...dados.usuario, base: dados.usuario.baseCodigo, foto: dados.usuario.fotoUrl, token: "", lembradaCookie: true };
    salvarSessao(sessao, true); return sessao;
  } catch { return null; }
}
export async function encerrarSessao(contexto = contextoDaPagina()) {
  const token = contexto === "master" ? obterTokenMaster()
    : contexto === "tst" ? (obterSessaoTst()?.token || "")
    : (obterSessao()?.token || "");
  try { await apiFetch("/auth/logout", { method: "POST", body: "{}", token, contexto, semRetry: true }); }
  catch { /* limpa local mesmo sem rede */ }
  finally {
    if (contexto === "master") limparTokenMaster();
    else if (contexto === "tst") limparSessaoTst();
    else limparSessao();
  }
}
export function exigirLogin(caminhoLogin = "../../index.html") {
  const colab = obterSessao();
  if (!temSessaoColaborador()) { window.location.href = caminhoLogin; return null; }
  return colab;
}

/* ============================================
   SESSÃO INVÁLIDA (item 4)
   401 fora de login/primeiro acesso/estoque público:
   limpa a sessão, guarda a tela atual e volta ao login
   com a mensagem. Sem loop: na tela de login só recarrega
   uma vez (sessão já limpa, nada chama a API de novo).
   ============================================ */
let redirecionandoLogin = false;

function naTelaLogin() {
  const p = window.location.pathname;
  return p.endsWith("/") || p.endsWith("/index.html");
}
function caminhoLoginAtual() {
  return window.location.pathname.includes("/src/html/")
    ? "../../index.html" : "./index.html";
}

export function tratarSessaoInvalida() {
  if (redirecionandoLogin) return;
  redirecionandoLogin = true;
  sessionStorage.setItem(MENSAGEM_SESSAO_KEY, MENSAGEM_SESSAO_EXPIRADA);
  if (ehPaginaMaster()) {
    // Só a sessão do desenvolvedor cai; a do líder/colaborador fica.
    limparTokenMaster();
    window.location.href = "./master.html";
    return;
  }
  if (ehPaginaTst()) {
    // Só a sessão TST cai; as outras ficam.
    limparSessaoTst();
    window.location.href = "./tst.html";
    return;
  }
  limparSessao();
  if (!naTelaLogin()) {
    sessionStorage.setItem(RETORNO_KEY,
      window.location.pathname + window.location.search + window.location.hash);
  }
  window.location.href = caminhoLoginAtual();
}

export function consumirMensagemSessao() {
  const msg = sessionStorage.getItem(MENSAGEM_SESSAO_KEY);
  if (msg) sessionStorage.removeItem(MENSAGEM_SESSAO_KEY);
  return msg || "";
}

export function consumirRetorno() {
  const retorno = sessionStorage.getItem(RETORNO_KEY);
  if (retorno) sessionStorage.removeItem(RETORNO_KEY);
  // Só caminho interno do próprio site (nada de URL externa).
  if (retorno && retorno.startsWith("/") && !retorno.startsWith("//")) return retorno;
  return "";
}

const ROTAS_SEM_REDIRECIONAR_401 = ["/auth/login", "/auth/primeiro-acesso", "/auth/sessao-lembrada", "/auth/logout", "/publico/"];

/* ============================================
   CHAMADA ÚNICA À API
   - token da sessão (ou do Master, ou o informado)
   - 401 -> tratarSessaoInvalida (item 4)
   - erro de rede -> tenta 1x de novo após 3s (API acordando),
     exceto com semRetry (envio de e-mail: não duplicar, item 6)
   - avisa o ui.js p/ o spinner de tela (item 5), exceto semSpinner
   ============================================ */
export async function apiFetch(caminho, opcoes = {}, tentativa = 0) {
  const { token, semRetry, semSpinner, contexto, ...fetchOpcoes } = opcoes;
  const tokenUso = token !== undefined
    ? token
    : tokenDoContexto();
  if (!semSpinner && tentativa === 0) {
    document.dispatchEvent(new CustomEvent("portal:api-inicio"));
  }
  try {
    let res;
    try {
      res = await fetch(`${CONFIG.API_BASE}${caminho}`, {
        credentials: "include",
        ...fetchOpcoes,
        headers: {
          ...(fetchOpcoes.body ? { "Content-Type": "application/json" } : {}),
          ...(tokenUso ? { Authorization: `Bearer ${tokenUso}` } : {}),
          "X-Portal-CSRF": "1",
          "X-Portal-Contexto": contexto || contextoDaPagina(),
          ...(fetchOpcoes.headers || {}),
        },
      });
    } catch (err) {
      if (!semRetry && tentativa < 1) {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        return await apiFetch(caminho, opcoes, tentativa + 1);
      }
      throw new Error("API acordando ou sem conexão. Aguarde alguns segundos e tente novamente.");
    }
    const dados = await res.json().catch(() => ({}));
    if (res.status === 401
        && !ROTAS_SEM_REDIRECIONAR_401.some((rota) => caminho.startsWith(rota))) {
      tratarSessaoInvalida();
      const erro = new Error(MENSAGEM_SESSAO_EXPIRADA);
      erro.status = 401;
      erro.sessaoExpirada = true;
      throw erro;
    }
    if (!res.ok) {
      const erro = new Error(dados.mensagem || dados.erro || `Erro ${res.status}`);
      erro.status = res.status;
      erro.dados = dados;
      throw erro;
    }
    return dados;
  } finally {
    if (!semSpinner && tentativa === 0) {
      document.dispatchEvent(new CustomEvent("portal:api-fim"));
    }
  }
}

async function chamar(caminho, dados) {
  return apiFetch(caminho, {
    method: "POST", token: "", body: JSON.stringify(dados),
  });
}

export async function login(codigo, senha, base, lembrar = false) {
  if (!senha) {
    try {
      const inicio = await chamar("/auth/primeiro-acesso/iniciar",
      { ...(base ? { baseCodigo: base } : {}), codigo });
      return { primeiroAcesso: true, colaborador: inicio.colaborador };
    } catch {
      return { sucesso: false, erro: "Informe sua senha ou o código de ativação do primeiro acesso." };
    }
  }
  try {
    const dados = await chamar("/auth/login",
      { ...(base ? { baseCodigo: base } : {}), codigo, senha, lembrar: !!lembrar });
    return { sucesso: true, colaborador: {
      ...dados.usuario, base: dados.usuario.baseCodigo, foto: dados.usuario.fotoUrl,
      token: dados.token || "", lembradaCookie: Boolean(dados.cookie) } };
  } catch (err) {
    return { sucesso: false, erro: err.message === "CREDENCIAIS_INVALIDAS"
      ? "Código ou senha incorretos." : err.message };
  }
}

export async function criarSenha(codigo, senha, base, codigoAtivacao, lembrar = false) {
  try {
    await chamar("/auth/primeiro-acesso", {
      ...(base ? { baseCodigo: base } : {}), codigo, codigoAtivacao, senha });
    return login(codigo, senha, base, lembrar);
  } catch (err) {
    return { sucesso: false, erro: err.message === "CODIGO_ATIVACAO_INVALIDO"
      ? "Código de ativação inválido ou expirado." : err.message };
  }
}

/* Login do Master: formulário somente em master.html. */
export async function loginMaster(codigo, senha, lembrar = false) {
  const dados = await chamar("/auth/login", { codigo, senha, lembrar: !!lembrar });
  if (dados.usuario?.perfil !== "MESTRE") {
    throw new Error("Acesso somente do mestre.");
  }
  salvarTokenMaster(dados.token || "", !!lembrar);
  return dados;
}

/* Login proprio do TST: matricula + senha, SEM campo
   Base/Unidade (as bases vem do cadastro). Primeiro acesso pelo
   link compartilhado tambem sem base. */
export async function loginTst(codigo, senha, lembrar = false) {
  const res = await login(codigo, senha, "", lembrar);
  if (res.sucesso && String(res.colaborador.perfil || "").toUpperCase() !== "TST") {
    return { sucesso: false, erro: "Este acesso é somente do TST. Líder e colaborador entram pela tela inicial, com a Base/Unidade." };
  }
  return res;
}
export async function criarSenhaTst(codigo, senha, codigoAtivacao, lembrar = false) {
  return criarSenha(codigo, senha, "", codigoAtivacao, lembrar);
}

/* Item 10: encerra a sessão em todos os aparelhos. */
export async function logoutTodos(contexto = contextoDaPagina()) {
  const token = contexto === "master" ? obterTokenMaster()
    : contexto === "tst" ? (obterSessaoTst()?.token || "")
    : (obterSessao()?.token || "");
  try {
    await apiFetch("/auth/logout-todos",
      { method: "POST", body: "{}", semRetry: true, token, contexto });
  } finally {
    // Encerra só o contexto atual, sem apagar o outro storage.
    if (contexto === "master") limparTokenMaster();
    else if (contexto === "tst") limparSessaoTst();
    else limparSessao();
  }
}
