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
  const el = document.getElementById(id);
  el.textContent = texto;
  el.style.display = "block";
  el.style.marginTop = "0.75rem";
  el.style.color = texto.startsWith("✅") ? "#137333" : "#b3261e";
  el.style.fontWeight = "600";
}

function mensagemErro(err) {
  if (err.message === "CREDENCIAIS_INVALIDAS") {
    return "Código ou senha incorretos. Confira e tente novamente.";
  }
  if (err.message === "DADOS_INVALIDOS") {
    return "Confira os dados: nome com pelo menos 2 letras, e-mail válido e nova senha com pelo menos 12 caracteres.";
  }
  if (err.message === "FOTO_INVALIDA") {
    return "Foto inválida. Use uma imagem PNG, JPG ou WebP.";
  }
  if (err.message === "NAO_AUTENTICADO" || err.message === "SESSAO_INVALIDA") {
    return "Sessão expirada. Faça login novamente.";
  }
  return err.message;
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
    preencherPerfil(dados.usuario);
    await carregarBases();
  } catch (err) {
    mensagem("mensagemMaster", "❌ " + mensagemErro(err));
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
    mensagem("resultadoMaster", "❌ " + mensagemErro(err));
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
    mensagem("resultadoMaster", "❌ " + mensagemErro(err));
  }
});
document.getElementById("btnSairMaster").addEventListener("click", () => {
  token = "";
  sessionStorage.removeItem("portal_master_token");
  window.location.href = "../../index.html";
});


let fotoMasterDataUrl = "";

function preencherPerfil(usuario) {
  document.getElementById("nomeMaster").value = usuario.nome || "";
  document.getElementById("emailMaster").value = usuario.email || "";
  fotoMasterDataUrl = usuario.fotoUrl || "";
  const preview = document.getElementById("fotoMasterPreview");
  if (fotoMasterDataUrl) {
    preview.src = fotoMasterDataUrl;
    preview.style.display = "block";
  }
}

document.getElementById("fotoMaster").addEventListener("change", (event) => {
  const arquivo = event.target.files[0];
  if (!arquivo) return;
  const imagem = new Image();
  imagem.onload = () => {
    const canvas = document.createElement("canvas");
    const tamanho = 256;
    canvas.width = tamanho;
    canvas.height = tamanho;
    const ctx = canvas.getContext("2d");
    const escala = Math.max(tamanho / imagem.width, tamanho / imagem.height);
    const largura = imagem.width * escala;
    const altura = imagem.height * escala;
    ctx.drawImage(imagem, (tamanho - largura) / 2, (tamanho - altura) / 2, largura, altura);
    fotoMasterDataUrl = canvas.toDataURL("image/jpeg", 0.85);
    const preview = document.getElementById("fotoMasterPreview");
    preview.src = fotoMasterDataUrl;
    preview.style.display = "block";
    URL.revokeObjectURL(imagem.src);
  };
  imagem.src = URL.createObjectURL(arquivo);
});

document.getElementById("btnSalvarPerfilMaster").addEventListener("click", async () => {
  try {
    const dados = await chamar("/auth/perfil", {
      method: "PUT",
      body: JSON.stringify({
        nome: document.getElementById("nomeMaster").value.trim(),
        email: document.getElementById("emailMaster").value.trim(),
        fotoUrl: fotoMasterDataUrl,
      }),
    });
    preencherPerfil(dados.usuario);
    mensagem("mensagemPerfil", "✅ Perfil atualizado.");
  } catch (err) {
    mensagem("mensagemPerfil", "❌ " + mensagemErro(err));
  }
});

document.getElementById("btnTrocarSenhaMaster").addEventListener("click", async () => {
  try {
    await chamar("/auth/senha", {
      method: "PUT",
      body: JSON.stringify({
        senhaAtual: document.getElementById("senhaAtualMaster").value,
        novaSenha: document.getElementById("novaSenhaMaster").value,
      }),
    });
    document.getElementById("senhaAtualMaster").value = "";
    document.getElementById("novaSenhaMaster").value = "";
    mensagem("mensagemPerfil", "✅ Senha alterada. Outras sessões foram encerradas.");
  } catch (err) {
    const texto = err.message === "SENHA_ATUAL_INVALIDA"
      ? "Senha atual incorreta." : mensagemErro(err);
    mensagem("mensagemPerfil", "❌ " + texto);
  }
});
