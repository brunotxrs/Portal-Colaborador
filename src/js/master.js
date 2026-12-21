import { CONFIG } from "./config.js";

let token = sessionStorage.getItem("portal_master_token") || "";

async function chamar(caminho, opcoes = {}) {
  const res = await fetch(`${CONFIG.API_BASE}${caminho}`, {
    ...opcoes,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opcoes.headers || {}),
    },
  });
  const dados = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(dados.erro || `Erro ${res.status}`);
  return dados;
}

function mensagem(id, texto) {
  document.getElementById(id).textContent = texto;
}

async function carregarBases() {
  const { bases } = await chamar("/mestre/bases");
  const select = document.getElementById("liderBase");
  select.innerHTML = "";
  const lista = document.getElementById("listaBases");
  lista.innerHTML = "";
  for (const base of bases) {
    const option = document.createElement("option");
    option.value = base.id;
    option.textContent = `${base.codigo} — ${base.nome}`;
    select.appendChild(option);
    const item = document.createElement("li");
    item.textContent = `${base.codigo} — ${base.nome}`;
    lista.appendChild(item);
  }
}

async function entrar() {
  try {
    const dados = await chamar("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        codigo: document.getElementById("codigoMaster").value.trim(),
        senha: document.getElementById("senhaMaster").value,
      }),
    });
    if (dados.usuario.perfil !== "MESTRE") throw new Error("Acesso somente do mestre.");
    token = dados.token;
    sessionStorage.setItem("portal_master_token", token);
    document.getElementById("telaLoginMaster").classList.add("hidden");
    document.getElementById("painelMaster").classList.remove("hidden");
    await carregarBases();
  } catch (err) {
    mensagem("mensagemMaster", "❌ " + err.message);
  }
}

document.getElementById("btnEntrarMaster").addEventListener("click", entrar);
document.getElementById("btnCriarBase").addEventListener("click", async () => {
  try {
    const dados = await chamar("/mestre/bases", {
      method: "POST",
      body: JSON.stringify({
        codigo: document.getElementById("baseCodigo").value.trim(),
        nome: document.getElementById("baseNome").value.trim(),
      }),
    });
    mensagem("resultadoMaster", `✅ Base criada: ${dados.base.codigo} — ${dados.base.nome}`);
    await carregarBases();
  } catch (err) {
    mensagem("resultadoMaster", "❌ " + err.message);
  }
});
document.getElementById("btnCriarLider").addEventListener("click", async () => {
  try {
    const baseId = document.getElementById("liderBase").value;
    const dados = await chamar(`/mestre/bases/${baseId}/lider`, {
      method: "POST",
      body: JSON.stringify({
        codigo: document.getElementById("liderCodigo").value.trim(),
        nome: document.getElementById("liderNome").value.trim(),
        email: document.getElementById("liderEmail").value.trim() || undefined,
      }),
    });
    mensagem("resultadoMaster",
      `✅ Líder criado. Código de ativação (uso único): ${dados.codigoAtivacao}`);
  } catch (err) {
    mensagem("resultadoMaster", "❌ " + err.message);
  }
});
document.getElementById("btnSairMaster").addEventListener("click", () => {
  token = "";
  sessionStorage.removeItem("portal_master_token");
  window.location.href = "../../index.html";
});
