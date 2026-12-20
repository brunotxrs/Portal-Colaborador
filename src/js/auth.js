import { CONFIG } from "./config.js";

const STORAGE_KEY = "portal_colaborador";

export function salvarSessao(colaborador) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(colaborador));
}

export function obterSessao() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

export function limparSessao() {
  localStorage.removeItem(STORAGE_KEY);
}

export function exigirLogin(caminhoLogin = "../../index.html") {
  const colab = obterSessao();
  if (!colab) {
    window.location.href = caminhoLogin;
    return null;
  }
  return colab;
}

export async function login(codigo, senha, base) {
  const res = await fetch(CONFIG.API_AUTH, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ acao: "login", codigo, senha, base })
  }).then(r => r.json());
  return res;
}

export async function criarSenha(codigo, senha, base) {
  const res = await fetch(CONFIG.API_AUTH, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ acao: "criarSenha", codigo, senha, base })
  }).then(r => r.json());
  return res;
}