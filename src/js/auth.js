import { CONFIG } from "./config.js";

const STORAGE_KEY = "portal_colaborador";

export function salvarSessao(colaborador) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(colaborador));
}
export function obterSessao() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch { return null; }
}
export function limparSessao() { localStorage.removeItem(STORAGE_KEY); }
export function exigirLogin(caminhoLogin = "../../index.html") {
  const colab = obterSessao();
  if (!colab) { window.location.href = caminhoLogin; return null; }
  return colab;
}
async function chamar(caminho, dados) {
  const res = await fetch(`${CONFIG.API_BASE}${caminho}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.erro || `Erro ${res.status}`);
  return json;
}
export async function login(codigo, senha, base) {
  if (!senha) {
    try {
      const inicio = await chamar("/auth/primeiro-acesso/iniciar", { baseCodigo: base, codigo });
      return { primeiroAcesso: true, colaborador: inicio.colaborador };
    } catch {
      return { sucesso: false, erro: "Informe sua senha ou o código de ativação do primeiro acesso." };
    }
  }
  try {
    const dados = await chamar("/auth/login", { baseCodigo: base, codigo, senha });
    return { sucesso: true, colaborador: {
      ...dados.usuario, base: dados.usuario.baseCodigo, foto: dados.usuario.fotoUrl, token: dados.token } };
  } catch (err) {
    return { sucesso: false, erro: err.message === "CREDENCIAIS_INVALIDAS"
      ? "Código ou senha incorretos." : err.message };
  }
}
export async function criarSenha(codigo, senha, base, codigoAtivacao) {
  try {
    await chamar("/auth/primeiro-acesso", {
      baseCodigo: base, codigo, codigoAtivacao, senha });
    return login(codigo, senha, base);
  } catch (err) {
    return { sucesso: false, erro: err.message === "CODIGO_ATIVACAO_INVALIDO"
      ? "Código de ativação inválido ou expirado." : err.message };
  }
}
