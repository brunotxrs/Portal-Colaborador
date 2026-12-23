import { CONFIG } from "./config.js";

/* ============================================
   SESSÃO (item 10 — lembrar acesso)
   - lembrar = true  -> localStorage (persiste no aparelho)
   - lembrar = false -> sessionStorage (some ao fechar)
   - lembrar undefined -> mantém onde já estava (ex.: atualizar foto)
   Senha nunca é guardada; só o token da sessão.
   ============================================ */
const STORAGE_KEY = "portal_colaborador";
const MASTER_KEY = "portal_master_token";
const RETORNO_KEY = "portal_retorno";
const MENSAGEM_SESSAO_KEY = "portal_mensagem_sessao";
export const MENSAGEM_SESSAO_EXPIRADA = "Sua sessão expirou, faça login novamente.";

function lerJson(storage, chave) {
  try { return JSON.parse(storage.getItem(chave)); } catch { return null; }
}

export function salvarSessao(colaborador, lembrar) {
  const destino = lembrar === undefined
    ? (sessionStorage.getItem(STORAGE_KEY) ? sessionStorage
      : localStorage.getItem(STORAGE_KEY) ? localStorage : sessionStorage)
    : (lembrar ? localStorage : sessionStorage);
  const outro = destino === localStorage ? sessionStorage : localStorage;
  outro.removeItem(STORAGE_KEY);
  destino.setItem(STORAGE_KEY, JSON.stringify(colaborador));
  // Novo acesso: o aviso de ETA volta a aparecer (item 9).
  sessionStorage.removeItem("portal_eta_fechado");
}
export function obterSessao() {
  return lerJson(sessionStorage, STORAGE_KEY) || lerJson(localStorage, STORAGE_KEY);
}
export async function atualizarSessao() {
  const atual = obterSessao();
  if (!atual?.token) return atual;
  try {
    const dados = await apiFetch("/auth/me", { semRetry: true });
    if (!dados?.usuario) return atual;
    const atualizado = { ...atual, ...dados.usuario,
      base: dados.usuario.baseCodigo || atual.base,
      foto: dados.usuario.fotoUrl || atual.foto || null, token: atual.token };
    salvarSessao(atualizado);
    return atualizado;
  } catch { return atual; }
}
export function limparSessao() {
  localStorage.removeItem(STORAGE_KEY);
  sessionStorage.removeItem(STORAGE_KEY);
  sessionStorage.removeItem("portal_eta_fechado");
  document.dispatchEvent(new CustomEvent("portal:sessao-limpa"));
}

export function salvarTokenMaster(token, lembrar) {
  const destino = lembrar ? localStorage : sessionStorage;
  const outro = lembrar ? sessionStorage : localStorage;
  outro.removeItem(MASTER_KEY);
  destino.setItem(MASTER_KEY, token);
}
export function obterTokenMaster() {
  return sessionStorage.getItem(MASTER_KEY) || localStorage.getItem(MASTER_KEY) || "";
}
export function ehPaginaMaster() {
  return window.location.pathname.endsWith("/master.html");
}
function tokenDoContexto() {
  // Sessões separadas: master.html usa só o token do desenvolvedor;
  // index/módulos usam só o token do líder/colaborador.
  return ehPaginaMaster() ? obterTokenMaster() : (obterSessao()?.token || "");
}
export function limparTokenMaster() {
  localStorage.removeItem(MASTER_KEY);
  sessionStorage.removeItem(MASTER_KEY);
  document.dispatchEvent(new CustomEvent("portal:sessao-limpa"));
}

export function exigirLogin(caminhoLogin = "../../index.html") {
  const colab = obterSessao();
  if (!colab) { window.location.href = caminhoLogin; return null; }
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

const ROTAS_SEM_REDIRECIONAR_401 = ["/auth/login", "/auth/primeiro-acesso", "/publico/"];

/* ============================================
   CHAMADA ÚNICA À API
   - token da sessão (ou do Master, ou o informado)
   - 401 -> tratarSessaoInvalida (item 4)
   - erro de rede -> tenta 1x de novo após 3s (API acordando),
     exceto com semRetry (envio de e-mail: não duplicar, item 6)
   - avisa o ui.js p/ o spinner de tela (item 5), exceto semSpinner
   ============================================ */
export async function apiFetch(caminho, opcoes = {}, tentativa = 0) {
  const { token, semRetry, semSpinner, ...fetchOpcoes } = opcoes;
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
        ...fetchOpcoes,
        headers: {
          ...(fetchOpcoes.body ? { "Content-Type": "application/json" } : {}),
          ...(tokenUso ? { Authorization: `Bearer ${tokenUso}` } : {}),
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
      const inicio = await chamar("/auth/primeiro-acesso/iniciar", { baseCodigo: base, codigo });
      return { primeiroAcesso: true, colaborador: inicio.colaborador };
    } catch {
      return { sucesso: false, erro: "Informe sua senha ou o código de ativação do primeiro acesso." };
    }
  }
  try {
    const dados = await chamar("/auth/login", { baseCodigo: base, codigo, senha, lembrar: !!lembrar });
    return { sucesso: true, colaborador: {
      ...dados.usuario, base: dados.usuario.baseCodigo, foto: dados.usuario.fotoUrl, token: dados.token } };
  } catch (err) {
    return { sucesso: false, erro: err.message === "CREDENCIAIS_INVALIDAS"
      ? "Código ou senha incorretos." : err.message };
  }
}

export async function criarSenha(codigo, senha, base, codigoAtivacao, lembrar = false) {
  try {
    await chamar("/auth/primeiro-acesso", {
      baseCodigo: base, codigo, codigoAtivacao, senha });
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
  salvarTokenMaster(dados.token, !!lembrar);
  return dados;
}

/* Item 10: encerra a sessão em todos os aparelhos. */
export async function logoutTodos(contexto = ehPaginaMaster() ? "master" : "colaborador") {
  const ehMaster = contexto === "master";
  const token = ehMaster ? obterTokenMaster() : (obterSessao()?.token || "");
  try {
    await apiFetch("/auth/logout-todos",
      { method: "POST", body: "{}", semRetry: true, token });
  } finally {
    // Encerra só o contexto atual, sem apagar o outro storage.
    if (ehMaster) limparTokenMaster(); else limparSessao();
  }
}
