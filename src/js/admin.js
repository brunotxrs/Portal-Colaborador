import { ligarSeletorTema } from "./tema.js";
import { exigirLogin, apiFetch, logoutTodos } from "./auth.js";
import { mostrarMensagem, limparMensagem, escapeHTML, comEnvioNavio, fecharAlertaPorId, abrirModoDeUso, refazerTour, formatarDataHoraLocal } from "./ui.js";
import { compartilharPrimeiroAcesso } from "./primeiro-acesso-link.js";
import { ligarCardNotificacoes } from "./notificacoes-card.js";
import { formatarEquivalenciaMinutos } from "./formatos.js";

let lider = null;
let fotoColaboradorDataUrl = "";

window.addEventListener("DOMContentLoaded", async () => {
  lider = exigirLogin("../../index.html");
  if (!lider) return;

  if (String(lider.perfil || "").toUpperCase() !== "LIDER") {
    mostrarMensagem("msgColab", "Acesso restrito a líderes.", "erro");
    window.location.href = "../../index.html";
    return;
  }

  // Acordeao: generico do ui.js (abrir fecha o irmao do mesmo
  // nivel; sub-card do grupo nao fecha o grupo pai).

  // Eventos dos formulários
  document.getElementById("btnSairTodosAdmin").addEventListener("click", async () => {
    const ok = await confirmarAdmin("Sair de todos os dispositivos",
      "Isso encerra sua sessão neste aparelho e em todos os outros. Continuar?",
      "Sair de todos");
    if (!ok) return;
    try {
      await logoutTodos();
      window.location.href = "../../index.html";
    } catch (err) {
      if (!err.sessaoExpirada) {
        mostrarMensagem("msgSessaoAdmin",
          "❌ Não foi possível sair de todos: " + err.message, "erro");
      }
    }
  });
  ligarCardNotificacoes("msgNotificacoesAdmin");
  document.getElementById("btnModoUsoAdmin")?.addEventListener("click", abrirModoDeUso);
  document.getElementById("btnRefazerTourAdmin")?.addEventListener("click", async () => {
    await refazerTour((err) => mostrarMensagem("msgSessaoAdmin",
      "❌ Não foi possível refazer o tour: " + err.message, "erro"));
  });
  document.getElementById("btnAddColab").addEventListener("click", cadastrarColaborador);
  document.getElementById("btnAddEpi").addEventListener("click", cadastrarEpi);
  document.getElementById("btnEntradaEstoque").addEventListener("click", registrarEntrada);

  document.getElementById("colabFoto").addEventListener("change", (event) => {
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
      fotoColaboradorDataUrl = canvas.toDataURL("image/jpeg", 0.85);
      const preview = document.getElementById("colabFotoPreview");
      preview.src = fotoColaboradorDataUrl;
      preview.style.display = "block";
      URL.revokeObjectURL(imagem.src);
    };
    imagem.src = URL.createObjectURL(arquivo);
  });

  document.getElementById("jornadaColaborador")?.addEventListener("change", preencherFormularioJornada);
  document.getElementById("jornadaTipo")?.addEventListener("change", alternarDescricaoJornada);
  document.getElementById("btnSalvarJornadaAdmin")?.addEventListener("click", salvarJornadaAdmin);
  ligarEquivalenciasMinutos();

  await carregarEpisParaSelect();
  await carregarColaboradores();
  await carregarJornadasAdmin();
  await carregarEmailBase();
});

// ============================================
// CADASTRAR COLABORADOR (POST → auth.gs)
// ============================================
async function cadastrarColaborador() {
  limparMensagem("msgColab");
  const codigo = document.getElementById("colabCodigo").value.trim();
  const nome = document.getElementById("colabNome").value.trim();
  const funcao = document.getElementById("colabPerfil").value.trim();
  const sexo = document.getElementById("colabSexo").value;
  const faltantes = [
    [!codigo, "Matrícula", "colabCodigo"],
    [nome.length < 2, "Nome Completo", "colabNome"],
    [!funcao, "Perfil / Função", "colabPerfil"],
    [!sexo, "Sexo", "colabSexo"],
  ].filter(([falta]) => falta);
  if (faltantes.length) {
    document.getElementById(faltantes[0][2]).focus();
    return mostrarMensagem("msgColab",
      `Preencha todas as informações. Falta: ${faltantes.map(([, rotulo]) => rotulo).join(", ")}. Somente a foto é opcional.`, "erro");
  }
  const btn = document.getElementById("btnAddColab");
  btn.disabled = true;
  btn.textContent = "Cadastrando...";
  try {
    const dados = await chamarApi("/usuarios", {
      method: "POST",
      body: JSON.stringify({
        codigo, nome, funcao, sexo,
        perfil: funcao.toUpperCase() === "LIDER" ? "LIDER" : "COLABORADOR",
        fotoUrl: fotoColaboradorDataUrl || undefined,
      }),
    });
    guardarCodigoColab(dados.usuario.id, dados.codigoAtivacao);
    mostrarMensagem("msgColab",
      `✅ Colaborador cadastrado. Use Compartilhar no WhatsApp na tabela para enviar o link já preenchido (código: ${dados.codigoAtivacao}).`, "sucesso");
    await carregarColaboradores();
    document.getElementById("colabCodigo").value = "";
    document.getElementById("colabNome").value = "";
    document.getElementById("colabPerfil").value = "";
    document.getElementById("colabSexo").value = "";
    document.getElementById("colabFoto").value = "";
    document.getElementById("colabFotoPreview").style.display = "none";
    fotoColaboradorDataUrl = "";
  } catch (err) {
    mostrarMensagem("msgColab", "❌ " + err.message, "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "Cadastrar Colaborador";
  }
}

// ============================================
// CADASTRAR EPI (POST → epi.gs)
// ============================================
async function cadastrarEpi() {
  limparMensagem("msgEpi");

  const codigo = document.getElementById("epiCodigo").value.trim();
  const nome = document.getElementById("epiNome").value.trim();
  const ca = document.getElementById("epiCA").value.trim();
  const quantidade = parseInt(document.getElementById("epiQtdInicial").value, 10) || 0;

  if (!nome) {
    return mostrarMensagem("msgEpi", "Nome do EPI é obrigatório.", "erro");
  }

  const btn = document.getElementById("btnAddEpi");
  btn.disabled = true;
  btn.textContent = "Cadastrando...";

  try {
    const res = await chamarApi("/epi", {
      method: "POST",
      body: JSON.stringify({ nome, ca, quantidade }),
    });

    if (res.epi) {
      mostrarMensagem("msgEpi", `✅ EPI cadastrado: ${res.epi.codigo}`, "sucesso");
      document.getElementById("epiCodigo").value = "";
      document.getElementById("epiNome").value = "";
      document.getElementById("epiCA").value = "";
      document.getElementById("epiQtdInicial").value = 0;
      document.getElementById("colabFoto").addEventListener("change", (event) => {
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
      fotoColaboradorDataUrl = canvas.toDataURL("image/jpeg", 0.85);
      const preview = document.getElementById("colabFotoPreview");
      preview.src = fotoColaboradorDataUrl;
      preview.style.display = "block";
      URL.revokeObjectURL(imagem.src);
    };
    imagem.src = URL.createObjectURL(arquivo);
  });

  await carregarEpisParaSelect();
    }
  } catch (err) {
    mostrarMensagem("msgEpi", "❌ Erro de conexão: " + err.message, "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "Cadastrar EPI";
  }
}

// ============================================
// ENTRADA DE ESTOQUE (POST → epi.gs)
// ============================================
async function registrarEntrada() {
  limparMensagem("msgEntrada");

  const codigo = document.getElementById("entradaCodigo").value;
  const quantidade = parseInt(document.getElementById("entradaQtd").value, 10) || 0;

  if (!codigo) return mostrarMensagem("msgEntrada", "Selecione um EPI.", "erro");
  if (quantidade < 1) return mostrarMensagem("msgEntrada", "Informe quantidade >= 1.", "erro");

  const btn = document.getElementById("btnEntradaEstoque");
  btn.disabled = true;
  btn.textContent = "Registrando...";

  try {
    const res = await chamarApi(`/epi/${encodeURIComponent(codigo)}/entrada`, {
      method: "POST",
      body: JSON.stringify({ quantidade }),
    });

    if (res.ok) {
      mostrarMensagem("msgEntrada", "✅ Entrada registrada.", "sucesso");
      document.getElementById("entradaQtd").value = 1;
      document.getElementById("colabFoto").addEventListener("change", (event) => {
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
      fotoColaboradorDataUrl = canvas.toDataURL("image/jpeg", 0.85);
      const preview = document.getElementById("colabFotoPreview");
      preview.src = fotoColaboradorDataUrl;
      preview.style.display = "block";
      URL.revokeObjectURL(imagem.src);
    };
    imagem.src = URL.createObjectURL(arquivo);
  });

  await carregarEpisParaSelect();
    }
  } catch (err) {
    mostrarMensagem("msgEntrada", "❌ Erro de conexão: " + err.message, "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "Registrar Entrada";
  }
}

// ============================================
// CARREGA EPIs NO SELECT (GET ?acao=epis)
// ============================================
function renderizarEstoqueEpi(epis) {
  const lista = document.getElementById("listaEstoqueEpi");
  if (!lista) return;
  if (!epis.length) {
    lista.innerHTML = '<p class="ajuda">Nenhum EPI cadastrado na base.</p>';
    return;
  }
  lista.innerHTML = `<div class="tabela-wrap"><table class="tabela-estoque-epi">
    <thead><tr><th>Código</th><th>EPI</th><th>Estoque</th><th>Status</th></tr></thead>
    <tbody>${epis.map((e) => {
      const estoque = Number(e.estoqueAtual) || 0;
      const status = e.status || (estoque > 0 ? "Disponível" : "Sem estoque");
      return `<tr><td>${escapeHTML(e.codigo)}</td><td>${escapeHTML(e.nome)}</td>` +
        `<td>${estoque}</td><td>${escapeHTML(status)}</td></tr>`;
    }).join("")}</tbody></table></div>`;
}

async function carregarEpisParaSelect() {
  const selects = [document.getElementById("entradaCodigo"), document.getElementById("deletarEpiCodigo")]
    .filter(Boolean);
  try {
    const res = await chamarApi("/epi");
    const epis = res.epis || [];
    renderizarEstoqueEpi(epis);
    for (const select of selects) {
      select.innerHTML = epis.length
        ? epis.map(e => `<option value="${escapeHTML(e.codigo)}">${escapeHTML(e.codigo)} — ${escapeHTML(e.nome)} (Estoque: ${escapeHTML(e.estoqueAtual)})</option>`).join("")
        : '<option value="">Nenhum EPI cadastrado</option>';
    }
  } catch (err) {
    console.error("Erro ao carregar EPIs:", err);
    for (const select of selects) select.innerHTML = '<option value="">Erro ao carregar EPIs</option>';
    const lista = document.getElementById("listaEstoqueEpi");
    if (lista) lista.innerHTML = `<p class="ajuda">❌ Erro ao carregar o estoque: ${escapeHTML(err.message)}</p>`;
  }
}

// ============================================
// COLABORADORES + DELETAR EPI (API nova)
// ============================================
const codigosAtivacaoColabs = JSON.parse(sessionStorage.getItem("portal_codigos_ativacao_colabs") || "{}");
function guardarCodigoColab(id, codigo) {
  codigosAtivacaoColabs[id] = codigo;
  sessionStorage.setItem("portal_codigos_ativacao_colabs", JSON.stringify(codigosAtivacaoColabs));
}
/* Chamada central (auth.js): 401 -> login, spinner, retry de rede. */
async function chamarApi(caminho, opcoes = {}) {
  return apiFetch(caminho, opcoes);
}
let resolverConfirmacaoAdmin = null;
function confirmarAdmin(titulo, texto, rotulo = "Confirmar") {
  document.getElementById("confirmacaoAdminTitulo").textContent = titulo;
  document.getElementById("confirmacaoAdminTexto").textContent = texto;
  document.getElementById("btnConfirmarAdmin").textContent = rotulo;
  document.getElementById("modalConfirmacaoAdmin").classList.remove("hidden");
  return new Promise((resolve) => { resolverConfirmacaoAdmin = resolve; });
}
function fecharConfirmacaoAdmin(resultado) {
  document.getElementById("modalConfirmacaoAdmin").classList.add("hidden");
  if (resolverConfirmacaoAdmin) resolverConfirmacaoAdmin(resultado);
  resolverConfirmacaoAdmin = null;
}
document.getElementById("btnConfirmarAdmin").addEventListener("click", () => fecharConfirmacaoAdmin(true));
document.getElementById("btnCancelarAdmin").addEventListener("click", () => fecharConfirmacaoAdmin(false));
document.getElementById("modalConfirmacaoAdmin").addEventListener("click", (event) => {
  if (event.target.id === "modalConfirmacaoAdmin") fecharConfirmacaoAdmin(false);
});

// ============================================
// JORNADAS DA BASE (lider define por colaborador; Minha Jornada
// do colaborador e somente leitura). Tipo 5X2 = regra atual;
// OUTRO = descricao livre obrigatoria + parametros do calculo.
// Base/tetos/max. dias sao da base (PUT /ponto/configuracao).
// ============================================
let jornadasAdmin = { colaboradores: [], configuracao: null };

async function carregarJornadasAdmin() {
  const select = document.getElementById("jornadaColaborador");
  const lista = document.getElementById("listaJornadasAdmin");
  if (!select) return;
  try {
    const dados = await chamarApi("/ponto/jornadas");
    jornadasAdmin = {
      colaboradores: dados.colaboradores || [],
      configuracao: dados.configuracao || null,
    };
    const selecionado = select.value;
    select.replaceChildren();
    for (const c of jornadasAdmin.colaboradores) {
      const opcao = document.createElement("option");
      opcao.value = c.usuarioId;
      opcao.textContent = `${c.nome} (${c.codigo})${c.ehVoce ? " — você" : ""}`
        + (c.jornada ? "" : " — sem jornada");
      select.appendChild(opcao);
    }
    if (selecionado && jornadasAdmin.colaboradores.some((c) => c.usuarioId === selecionado)) {
      select.value = selecionado;
    }
    preencherFormularioJornada();
    if (lista) {
      lista.replaceChildren();
      const titulo = document.createElement("h4");
      titulo.textContent = "Jornadas atuais da base";
      lista.appendChild(titulo);
      for (const c of jornadasAdmin.colaboradores) {
        const linha = document.createElement("div");
        linha.className = "jornada-admin-linha";
        const nome = document.createElement("strong");
        nome.textContent = `${c.nome}${c.ehVoce ? " (você)" : ""}`;
        const detalhe = document.createElement("span");
        detalhe.textContent = !c.jornada
          ? "⏳ aguardando definição"
          : c.jornada.tipo === "OUTRO"
            ? `Outro — ${c.jornada.descricao || ""}`
            : `5x2 — ${c.jornada.segSexEntrada} às ${c.jornada.segSexSaida}, intervalo ${c.jornada.intervaloPadraoMin} min`;
        linha.append(nome, detalhe);
        lista.appendChild(linha);
      }
    }
  } catch (err) {
    select.replaceChildren();
    const opcao = document.createElement("option");
    opcao.value = "";
    opcao.textContent = "Erro ao carregar colaboradores";
    select.appendChild(opcao);
    mostrarMensagem("msgJornadaAdmin", "❌ Erro ao carregar jornadas: " + err.message, "erro");
  }
}

/* Equivalencia ao vivo dos inputs (min): [120] = 2 horas. */
function atualizarEquivalenciasMinutos() {
  document.querySelectorAll("[data-equivalencia-para]").forEach((span) => {
    const campo = document.getElementById(span.dataset.equivalenciaPara);
    const equivalencia = formatarEquivalenciaMinutos(campo?.value);
    span.textContent = equivalencia ? `= ${equivalencia}` : "";
  });
}
function ligarEquivalenciasMinutos() {
  document.querySelectorAll("[data-equivalencia-para]").forEach((span) => {
    document.getElementById(span.dataset.equivalenciaPara)
      ?.addEventListener("input", atualizarEquivalenciasMinutos);
  });
  atualizarEquivalenciasMinutos();
}

function alternarDescricaoJornada() {
  const outro = document.getElementById("jornadaTipo")?.value === "OUTRO";
  document.getElementById("jornadaDescricaoGrupo")?.classList.toggle("hidden", !outro);
}

function preencherFormularioJornada() {
  const usuarioId = document.getElementById("jornadaColaborador")?.value;
  const colaborador = jornadasAdmin.colaboradores.find((c) => c.usuarioId === usuarioId);
  const j = colaborador?.jornada;
  const cfg = jornadasAdmin.configuracao || {};
  document.getElementById("jornadaTipo").value = j?.tipo === "OUTRO" ? "OUTRO" : "5X2";
  document.getElementById("jornadaDescricao").value = j?.descricao || "";
  document.getElementById("jornadaEntrada").value = j?.segSexEntrada || "08:00";
  document.getElementById("jornadaSaida").value = j?.segSexSaida || "18:00";
  document.getElementById("jornadaIntervalo").value = j?.intervaloPadraoMin ?? 120;
  document.getElementById("jornadaBaseDiaria").value = cfg.jornadaBaseDiariaMin ?? 480;
  document.getElementById("jornadaLimiteExtra").value = cfg.limiteExtraDiaUtilMin ?? 120;
  document.getElementById("jornadaLimiteFds").value = cfg.limiteFdsFeriadoMin ?? 600;
  document.getElementById("jornadaMaxDias").value = cfg.maxDiasConsecutivos ?? 5;
  document.getElementById("jornadaDiasFolga").value = cfg.diasFolgaConsecutivos ?? 2;
  atualizarEquivalenciasMinutos();
  alternarDescricaoJornada();
}

async function salvarJornadaAdmin() {
  limparMensagem("msgJornadaAdmin");
  const usuarioId = document.getElementById("jornadaColaborador").value;
  const tipo = document.getElementById("jornadaTipo").value;
  const descricao = document.getElementById("jornadaDescricao").value.trim();
  const entrada = document.getElementById("jornadaEntrada").value.trim();
  const saida = document.getElementById("jornadaSaida").value.trim();
  if (!usuarioId) {
    return mostrarMensagem("msgJornadaAdmin", "Selecione o colaborador para definir a jornada.", "erro");
  }
  if (tipo === "OUTRO" && descricao.length < 3) {
    document.getElementById("jornadaDescricao").focus();
    return mostrarMensagem("msgJornadaAdmin",
      "Descreva a nova jornada para aplicar (campo obrigatório para jornada Outro).", "erro");
  }
  if (!/^\d{2}:\d{2}$/.test(entrada) || !/^\d{2}:\d{2}$/.test(saida)) {
    return mostrarMensagem("msgJornadaAdmin", "Preencha entrada e saída no formato HH:mm.", "erro");
  }
  const numero = (id, padrao) => {
    const v = Number(document.getElementById(id).value);
    return Number.isFinite(v) && v >= 0 ? v : padrao;
  };
  const btn = document.getElementById("btnSalvarJornadaAdmin");
  btn.disabled = true;
  btn.textContent = "Salvando...";
  try {
    await chamarApi("/ponto/configuracao", {
      method: "PUT",
      body: JSON.stringify({
        limiteExtraDiaUtilMin: numero("jornadaLimiteExtra", 120),
        limiteFdsFeriadoMin: numero("jornadaLimiteFds", 600),
        jornadaBaseDiariaMin: numero("jornadaBaseDiaria", 480) || 480,
        maxDiasConsecutivos: numero("jornadaMaxDias", 5) || 5,
        diasFolgaConsecutivos: numero("jornadaDiasFolga", 2),
      }),
    });
    await chamarApi("/ponto/jornada", {
      method: "PUT",
      body: JSON.stringify({
        usuarioId,
        tipo,
        descricao: tipo === "OUTRO" ? descricao : undefined,
        segsexEntrada: entrada,
        segsexSaida: saida,
        intervaloPadraoMin: numero("jornadaIntervalo", 120),
      }),
    });
    mostrarMensagem("msgJornadaAdmin", "✅ Jornada salva e aplicada.", "sucesso");
    await carregarJornadasAdmin();
  } catch (err) {
    mostrarMensagem("msgJornadaAdmin", "❌ " + err.message, "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "Salvar e aplicar jornada";
  }
}

async function carregarColaboradores() {
  const lista = document.getElementById("listaColaboradores");
  if (!lista) return;
  const cabecalho = `<thead><tr>
      <th>COLABORADOR</th><th>CÓD. ATIVAÇÃO</th><th>AÇÕES</th>
    </tr></thead>`;
  try {
    const { usuarios } = await chamarApi("/usuarios");
    const tabela = document.createElement("table");
    tabela.className = "tabela-colaboradores";
    tabela.innerHTML = cabecalho;
    const corpo = document.createElement("tbody");
    if (!usuarios.length) {
      corpo.innerHTML = `<tr><td colspan="3" class="colab-vazio">Nenhum colaborador criado.</td></tr>`;
    }
    for (const usuario of usuarios) {
      const codigoAtivacao = codigosAtivacaoColabs[usuario.id];
      const linha = document.createElement("tr");

      const celColaborador = document.createElement("td");
      const rotuloSexo = usuario.sexo === "FEMININO" ? "Feminino"
        : usuario.sexo === "MASCULINO" ? "Masculino" : "Sexo não informado";
      celColaborador.innerHTML = `<strong>${escapeHTML(usuario.nome)}</strong>` +
        `<small>(${escapeHTML(usuario.codigo)})${usuario.funcao ? ` ${escapeHTML(usuario.funcao)}` : ""}</small>` +
        `<small>${rotuloSexo}</small>`;

      const celAtivacao = document.createElement("td");
      celAtivacao.className = "colab-ativacao";
      celAtivacao.innerHTML = codigoAtivacao
        ? `<strong>${escapeHTML(codigoAtivacao)}</strong>`
        : usuario.ativacaoPendente ? "Pendente" : "Ativado";

      const celAcoes = document.createElement("td");
      const acoes = document.createElement("div");
      acoes.className = "colab-acoes";
      const criarBotao = (texto, titulo, aoClicar) => {
        const botao = document.createElement("button");
        botao.type = "button";
        botao.textContent = texto;
        botao.title = titulo;
        botao.setAttribute("aria-label", `${titulo}: ${usuario.nome}`);
        botao.addEventListener("click", aoClicar);
        return botao;
      };
      if (codigoAtivacao) {
        const btnCompartilhar = criarBotao("", "Compartilhar link de primeiro acesso no WhatsApp", async () => {
          try {
            const r = await compartilharPrimeiroAcesso({ nome: usuario.nome,
              base: lider.base || lider.baseCodigo, matricula: usuario.codigo, codigoAtivacao });
            if (r === "copiado") mostrarMensagem("msgColab", "✅ Mensagem com link de primeiro acesso copiada. Cole no WhatsApp do colaborador.", "sucesso");
          } catch { mostrarMensagem("msgColab", "❌ Não foi possível compartilhar. Passe o código de ativação manualmente.", "erro"); }
        });
        btnCompartilhar.classList.add("btn-compartilhar-whatsapp");
        btnCompartilhar.innerHTML = '<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M16 3C9.4 3 4 8.3 4 14.9c0 2.3.7 4.5 1.9 6.4L4 29l7.9-2c1.2.7 2.6 1 4.1 1 6.6 0 12-5.3 12-11.9S22.6 3 16 3Zm5.8 16.9c-.3.8-1.5 1.5-2.1 1.6-.5.1-1.2.2-3.8-.8-3.2-1.3-5.3-4.6-5.4-4.8-.2-.2-1.3-1.8-1.3-3.4s.8-2.4 1.1-2.7c.3-.3.6-.4.9-.4h.6c.2 0 .5-.1.7.6l1 2.4c.1.2.1.4 0 .6l-.4.7-.4.5c-.1.2-.3.4-.1.7.1.3.7 1.2 1.6 2 1.1 1 2 1.3 2.3 1.4.3.1.5.1.6-.1l1-1.2c.2-.3.4-.2.7-.1l2.3 1.1c.3.2.5.3.6.4 0 .1 0 .7-.3 1.5Z"/></svg><span>Compartilhar</span>';
        acoes.append(btnCompartilhar);
      }
      acoes.append(
        criarBotao("🦺 EPI", "Movimentações de EPI do colaborador", () => abrirEpiColaborador(usuario)),
        criarBotao("🧾 RPC", "Serviços RPC do colaborador", () => abrirRpcColaborador(usuario)),
        criarBotao("🔄", "Atualizar colaborador", () => editarColaborador(usuario)),
        criarBotao("🔑", "Remover senha (colaborador cria nova)", () => removerSenhaColaborador(usuario)),
        criarBotao("🗑️", "Excluir colaborador", () => excluirColaborador(usuario)),
      );
      celAcoes.appendChild(acoes);
      linha.append(celColaborador, celAtivacao, celAcoes);
      corpo.appendChild(linha);
    }
    tabela.appendChild(corpo);
    lista.replaceChildren(tabela);
  } catch (err) {
    lista.innerHTML = `<table class="tabela-colaboradores">${cabecalho}` +
      `<tbody><tr><td colspan="3" class="colab-vazio">Erro ao carregar colaboradores: ${escapeHTML(err.message)}</td></tr></tbody></table>`;
  }
}

let colaboradorEditando = null;
function editarColaborador(usuario) {
  colaboradorEditando = usuario;
  document.getElementById("editarColabCodigo").value = usuario.codigo || "";
  document.getElementById("editarColabNome").value = usuario.nome || "";
  document.getElementById("editarColabFuncao").value = usuario.funcao || usuario.perfil || "";
  document.getElementById("editarColabSexo").value = usuario.sexo || "";
  document.getElementById("editarColabRegenerar").checked = false;
  document.getElementById("modalEditarColaborador").classList.remove("hidden");
}
document.getElementById("btnCancelarEditarColab").addEventListener("click", () => {
  document.getElementById("modalEditarColaborador").classList.add("hidden");
});
document.getElementById("btnSalvarColab").addEventListener("click", async () => {
  if (!colaboradorEditando) return;
  const codigo = document.getElementById("editarColabCodigo").value.trim();
  const nome = document.getElementById("editarColabNome").value.trim();
  const funcao = document.getElementById("editarColabFuncao").value.trim();
  if (!codigo || nome.length < 2) {
    return mostrarMensagem("msgEditarColab", "Informe código e nome.", "erro");
  }
  if (document.getElementById("editarColabRegenerar").checked) {
    const ok = await confirmarAdmin("Novo código de ativação",
      "Gerar um novo código invalida o anterior. Continuar?", "Gerar novo código");
    if (!ok) return;
  }
  try {
    await chamarApi(`/usuarios/${colaboradorEditando.id}`, {
      method: "PUT",
      body: JSON.stringify({ codigo, nome, funcao, sexo: document.getElementById("editarColabSexo").value || undefined,
        perfil: funcao.toUpperCase() === "LIDER" ? "LIDER" : "COLABORADOR" }),
    });
    if (document.getElementById("editarColabRegenerar").checked) {
      const dados = await chamarApi(`/usuarios/${colaboradorEditando.id}/regenerar-ativacao`,
        { method: "POST", body: "{}" });
      guardarCodigoColab(colaboradorEditando.id, dados.codigoAtivacao);
    }
    document.getElementById("editarColabCodigo").value = "";
    document.getElementById("editarColabNome").value = "";
    document.getElementById("editarColabFuncao").value = "";
    document.getElementById("editarColabRegenerar").checked = false;
    colaboradorEditando = null;
    document.getElementById("modalEditarColaborador").classList.add("hidden");
    await carregarColaboradores();
  } catch (err) {
    mostrarMensagem("msgEditarColab", "❌ " + err.message, "erro");
  }
});

async function removerSenhaColaborador(usuario) {
  const ok = await confirmarAdmin("Remover senha",
    `Remover a senha de ${usuario.nome} (${usuario.codigo})? As sessões dele serão encerradas e ele criará uma nova senha com o código de ativação. Os dados dele permanecem.`,
    "Remover senha");
  if (!ok) return;
  try {
    const dados = await chamarApi(`/usuarios/${usuario.id}/remover-senha`, { method: "POST", body: "{}" });
    guardarCodigoColab(usuario.id, dados.codigoAtivacao);
    await carregarColaboradores();
    await confirmarAdmin("Senha removida",
      `Passe este código de ativação para ${usuario.nome} criar a nova senha: ${dados.codigoAtivacao} (válido por 48h)`, "Entendi");
  } catch (err) {
    await confirmarAdmin("Erro", "❌ " + err.message, "Entendi");
  }
}

async function excluirColaborador(usuario) {
  const ok = await confirmarAdmin("Excluir colaborador",
    `Excluir ${usuario.nome} (${usuario.codigo})? As sessões dele serão encerradas.`, "Excluir");
  if (!ok) return;
  try {
    await chamarApi(`/usuarios/${usuario.id}`, { method: "DELETE" });
    delete codigosAtivacaoColabs[usuario.id];
    sessionStorage.setItem("portal_codigos_ativacao_colabs", JSON.stringify(codigosAtivacaoColabs));
    await carregarColaboradores();
  } catch (err) {
    await confirmarAdmin("Erro", "❌ " + err.message, "Entendi");
  }
}

document.getElementById("btnDeletarEpi").addEventListener("click", async () => {
  const select = document.getElementById("deletarEpiCodigo");
  const codigo = select.value;
  if (!codigo) return mostrarMensagem("msgDeletarEpi", "Selecione um EPI.", "erro");
  const rotulo = select.options[select.selectedIndex]?.textContent || codigo;
  const ok = await confirmarAdmin("Deletar EPI", `Deletar o EPI ${rotulo}?`, "Deletar");
  if (!ok) return;
  try {
    await chamarApi(`/epi/${encodeURIComponent(codigo)}`, { method: "DELETE" });
    mostrarMensagem("msgDeletarEpi", "✅ EPI deletado.", "sucesso");
    await carregarEpisParaSelect();
  } catch (err) {
    mostrarMensagem("msgDeletarEpi", "❌ " + err.message, "erro");
  }
});


async function carregarEmailBase() {
  try {
    const dados = await chamarApi("/email/status");
    document.getElementById("statusEmailBase").textContent =
      dados.status === "HABILITADO"
        ? `✅ E-mail habilitado: ${dados.emailLider}`
        : "⚠️ E-mail ainda não habilitado pelo líder.";
    document.getElementById("btnExcluirEmailBase").classList.toggle(
      "hidden", dados.status !== "HABILITADO");
    const d = dados.destinatarios || {};
    document.getElementById("epiNomePrincipal").value = d.epiNome || "";
    document.getElementById("epiEmailPrincipal").value = d.epiEmail || "";
    preencherCc("epiCcLista", "epi-cc", d.epiCc);
    document.getElementById("rpcNomePrincipal").value = d.rpcNome || "";
    document.getElementById("rpcEmailPrincipal").value = d.rpcEmail || "";
    preencherCc("rpcCcLista", "rpc-cc", d.rpcCc);
  } catch (err) {
    document.getElementById("statusEmailBase").textContent = "Erro ao carregar e-mail: " + err.message;
  }
}
document.getElementById("btnSalvarDestinatarios").addEventListener("click", async () => {
  try {
    await chamarApi("/email/destinatarios", {
      method: "PUT",
      body: JSON.stringify({
        epiNome: document.getElementById("epiNomePrincipal").value.trim(),
        epiEmail: document.getElementById("epiEmailPrincipal").value.trim(),
        epiCc: coletarCc("epi-cc"),
        rpcNome: document.getElementById("rpcNomePrincipal").value.trim(),
        rpcEmail: document.getElementById("rpcEmailPrincipal").value.trim(),
        rpcCc: coletarCc("rpc-cc"),
      }),
    });
    mostrarMensagem("msgEmailBase", "✅ Destinatários salvos.", "sucesso");
  } catch (err) {
    mostrarMensagem("msgEmailBase", "❌ " + err.message, "erro");
  }
});
if (new URLSearchParams(window.location.search).get("email") === "conta-pessoal") {
  mostrarMensagem("msgEmailBase", "⚠️ Conta pessoal não permitida. Habilite com a conta corporativa da empresa.", "erro");
  window.history.replaceState({}, "", window.location.pathname);
}
if (new URLSearchParams(window.location.search).get("email") === "habilitado") {
  mostrarMensagem("msgEmailBase", "✅ E-mail habilitado com sucesso.", "sucesso");
  window.history.replaceState({}, "", window.location.pathname);
}
document.getElementById("btnAtivarEmailGoogle").addEventListener("click", async () => {
  try {
    const dados = await chamarApi(`/email/google/auth-url?returnTo=${encodeURIComponent(window.location.origin + window.location.pathname)}`);
    window.location.href = dados.authUrl;
  } catch (err) {
    mostrarMensagem("msgEmailBase", "❌ " + err.message, "erro");
  }
});


document.getElementById("btnExcluirEmailBase").addEventListener("click", async () => {
  const ok = await confirmarAdmin("Excluir autenticação do e-mail",
    "Excluir a autenticação atual? Os envios param até o líder habilitar novamente.", "Excluir");
  if (!ok) return;
  try {
    await chamarApi("/email", { method: "DELETE" });
    mostrarMensagem("msgEmailBase", "✅ Autenticação excluída. Você já pode habilitar novamente.", "sucesso");
    await carregarEmailBase();
  } catch (err) {
    mostrarMensagem("msgEmailBase", "❌ " + err.message, "erro");
  }
});

function modalAdminColaborador(titulo) {
  let modal = document.getElementById("modalAdminColaborador");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "modalAdminColaborador";
    modal.className = "modal-overlay hidden";
    modal.innerHTML = `<div class="modal-box" style="max-width:760px;max-height:85vh;overflow:auto">
      <h3 id="tituloModalAdminColaborador"></h3>
      <div id="conteudoModalAdminColaborador"></div>
      <div class="modal-acoes">
        <button class="btn" id="btnFecharModalAdminColaborador" type="button">Fechar</button>
      </div>
    </div>`;
    document.body.appendChild(modal);
    document.getElementById("btnFecharModalAdminColaborador")
      .addEventListener("click", () => modal.classList.add("hidden"));
    modal.addEventListener("click", (event) => {
      if (event.target === modal) modal.classList.add("hidden");
    });
  }
  document.getElementById("tituloModalAdminColaborador").textContent = titulo;
  modal.classList.remove("hidden");
  return document.getElementById("conteudoModalAdminColaborador");
}

async function abrirEpiColaborador(usuario) {
  const conteudo = modalAdminColaborador(`🦺 EPIs — ${usuario.nome} (${usuario.codigo})`);
  conteudo.innerHTML = "<p>Carregando...</p>";
  try {
    const { historico } = await chamarApi(`/usuarios/${usuario.id}/epi-historico`);
    if (!historico.length) {
      conteudo.innerHTML = "<p>Nenhuma movimentação de EPI registrada.</p>";
      return;
    }
    conteudo.innerHTML = historico.map((mov) => `
      <div style="border:1px solid #ddd;border-radius:8px;padding:10px;margin-bottom:10px">
        <strong>${escapeHTML(mov.tipo === "Devolucao" ? "Devolução" : mov.tipo)}</strong>
        — ${formatarDataHoraLocal(mov.criado_em)}
        <button type="button" class="btn-icone" data-excluir-mov="${escapeHTML(mov.id)}" title="Excluir movimentação">🗑️</button>
        ${(mov.itens || []).map((item) => `
          <div style="display:flex;gap:20px;align-items:center;margin-top:12px;flex-wrap:wrap">
            <span style="flex:1">${escapeHTML(item.codigo)} - ${escapeHTML(item.nome)}</span>
            <input type="number" min="1" value="${escapeHTML(item.quantidade)}"
              id="qtd-${escapeHTML(mov.id)}-${escapeHTML(item.epiId)}" style="width:70px">
            <button type="button" class="btn-icone" data-salvar-qtd="${escapeHTML(mov.id)}"
              data-epi="${escapeHTML(item.epiId)}" title="Corrigir quantidade">💾</button>
          </div>`).join("")}
      </div>`).join("");
    conteudo.querySelectorAll("[data-excluir-mov]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const ok = await confirmarAdmin("Excluir movimentação",
          "Excluir esta movimentação? Retirada/Entrada voltam ao valor anterior; devolução só sai do histórico (não entra no saldo).", "Excluir");
        if (!ok) return;
        await chamarApi(`/epi/movimentacoes/${btn.dataset.excluirMov}`, { method: "DELETE" });
        await abrirEpiColaborador(usuario);
      });
    });
    conteudo.querySelectorAll("[data-salvar-qtd]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const input = document.getElementById(`qtd-${btn.dataset.salvarQtd}-${btn.dataset.epi}`);
        await chamarApi(`/epi/movimentacoes/${btn.dataset.salvarQtd}/itens/${btn.dataset.epi}`, {
          method: "PUT",
          body: JSON.stringify({ quantidade: Number(input.value) }),
        });
        await abrirEpiColaborador(usuario);
      });
    });
  } catch (err) {
    conteudo.innerHTML = `<p>❌ ${escapeHTML(err.message)}</p>`;
  }
}

async function abrirRpcColaborador(usuario) {
  const conteudo = modalAdminColaborador(`🧾 RPC — ${usuario.nome} (${usuario.codigo})`);
  conteudo.innerHTML = "<p>Carregando...</p>";
  try {
    const { servicos } = await chamarApi(`/usuarios/${usuario.id}/rpc-servicos`);
    if (!servicos.length) {
      conteudo.innerHTML = "<p>Nenhum serviço RPC registrado.</p>";
      return;
    }
    conteudo.innerHTML = servicos.map((srv) => `
      <div style="border:1px solid #ddd;border-radius:8px;padding:10px;margin-bottom:10px">
        <strong>${escapeHTML(srv.embarcacao_operacao || "")}</strong>
        — ${escapeHTML(srv.numero_relatorio || "")} — ${escapeHTML(srv.status)}
        <button type="button" class="btn-icone" data-excluir-rpc="${escapeHTML(srv.id)}" title="Excluir RPC">🗑️</button>
      </div>`).join("");
    conteudo.querySelectorAll("[data-excluir-rpc]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const ok = await confirmarAdmin("Excluir RPC",
          "Excluir este serviço RPC e todos os lançamentos dele?", "Excluir");
        if (!ok) return;
        await chamarApi(`/rpc/servicos/${btn.dataset.excluirRpc}`, { method: "DELETE" });
        await abrirRpcColaborador(usuario);
      });
    });
  } catch (err) {
    conteudo.innerHTML = `<p>❌ ${escapeHTML(err.message)}</p>`;
  }
}

/* ============================================
   MENSAGENS DOS COLABORADORES + ESTOQUE PUBLICO
   ============================================ */
async function carregarMensagens() {
  const lista = document.getElementById("listaMensagens");
  if (!lista) return;
  try {
    const { mensagens } = await chamarApi("/mensagens");
    const naoLidas = (mensagens || []).filter((m) => !m.lida_em).length;
    const contador = document.getElementById("contadorMensagensAdmin");
    if (contador) {
      contador.textContent = naoLidas ? String(naoLidas) : "";
      contador.classList.toggle("hidden", !naoLidas);
      contador.setAttribute("aria-label", `${naoLidas} mensagem(ns) não lida(s)`);
    }
    if (!mensagens.length) {
      lista.innerHTML = "<p>Nenhuma mensagem de colaborador.</p>";
      return;
    }
    // Corpo so aparece ao abrir: e ai que marca como lida (item 7).
    lista.innerHTML = mensagens.map((m) => `
      <div class="mensagem-item${m.lida_em ? "" : " nao-lida"}" data-id="${escapeHTML(m.id)}" style="border-bottom:1px solid #edf0f4;padding:10px 0">
        <strong>${m.lida_em ? "" : "✋ "}${escapeHTML(m.assunto)}</strong>
        <div><small>De ${escapeHTML(m.remetente_nome)} (${escapeHTML(m.remetente_codigo)})
          ${m.base_codigo ? "· " + escapeHTML(m.base_codigo) : ""}
          ${m.modulo ? "· " + escapeHTML(m.modulo) : ""}
          · ${formatarDataHoraLocal(m.criado_em)} · ${escapeHTML(m.status)}
          ${m.lida_em ? "· lida" : "· não lida"}</small></div>
        <button class="btn btn-secundario" type="button" data-abrir-mensagem aria-expanded="false">Abrir mensagem</button>
        <div class="mensagem-corpo hidden">
          <p>${escapeHTML(m.corpo)}</p>
          <button class="btn btn-secundario" type="button" data-status="ATENDIDA">✅ Marcar atendida</button>
          <button class="btn btn-secundario" type="button" data-status="ARQUIVADA">🗄️ Arquivar</button>
        </div>
      </div>`).join("");
    lista.querySelectorAll("[data-abrir-mensagem]").forEach((btn) => {
      btn.addEventListener("click", () => abrirMensagemAdmin(btn.closest(".mensagem-item")));
    });
    lista.querySelectorAll("[data-status]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.closest(".mensagem-item").dataset.id;
        try {
          await chamarApi(`/mensagens/${id}`, { method: "PATCH",
            body: JSON.stringify({ status: btn.dataset.status }) });
          mostrarMensagem("msgMensagens", "✅ Mensagem atualizada.", "sucesso");
          await carregarMensagens();
        } catch (err) {
          mostrarMensagem("msgMensagens", "❌ " + err.message, "erro");
        }
      });
    });
    // Deep link admin.html?mensagem=ID: abre o card e a mensagem.
    const idDestaque = new URLSearchParams(window.location.search).get("mensagem");
    if (idDestaque) {
      const item = lista.querySelector(`.mensagem-item[data-id="${CSS.escape(idDestaque)}"]`);
      if (item) {
        const card = document.querySelector('[data-card="mensagens"]');
        // Abre o grupo E-mails (pai) e o card Mensagens (filho)
        let ancestral = card;
        while (ancestral) {
          ancestral.classList.add("open");
          ancestral.querySelector(":scope > .admin-card-header")
            ?.setAttribute("aria-expanded", "true");
          ancestral = ancestral.parentElement?.closest(".admin-card");
        }
        item.classList.add("destacada");
        item.scrollIntoView({ behavior: "smooth", block: "center" });
        await abrirMensagemAdmin(item);
      }
    }
  } catch (err) {
    lista.innerHTML = `<p>Erro ao carregar mensagens: ${escapeHTML(err.message)}</p>`;
  }
}

async function abrirMensagemAdmin(item) {
  if (!item) return;
  const corpo = item.querySelector(".mensagem-corpo");
  const btn = item.querySelector("[data-abrir-mensagem]");
  const abrir = corpo.classList.contains("hidden");
  corpo.classList.toggle("hidden", !abrir);
  btn.setAttribute("aria-expanded", String(abrir));
  btn.textContent = abrir ? "Fechar mensagem" : "Abrir mensagem";
  if (abrir && item.classList.contains("nao-lida")) {
    try {
      await chamarApi(`/mensagens/${item.dataset.id}/lida`, { method: "POST", body: "{}" });
      item.classList.remove("nao-lida");
      const contador = document.getElementById("contadorMensagensAdmin");
      const restantes = document.querySelectorAll(".mensagem-item.nao-lida").length;
      if (contador) {
        contador.textContent = restantes ? String(restantes) : "";
        contador.classList.toggle("hidden", !restantes);
      }
      fecharAlertaPorId("mensagens");
    } catch (err) {
      mostrarMensagem("msgMensagens", "❌ Não foi possível marcar como lida: " + err.message, "erro");
    }
  }
}
/* Falar com desenvolvedor (item 9): mesmo formulario padrao do
   colaborador (assunto + caixa), destino DESENVOLVEDOR. Sucesso
   limpa e fecha o card; erro claro mantem o texto para tentar de novo. */
const ASSUNTOS_DESENVOLVEDOR = ["EPI", "RPC", "PONTO", "DEMANDAS", "Outros"];
function ligarFalarDesenvolvedor() {
  const btn = document.getElementById("btnEnviarDesenvolvedor");
  if (!btn || btn.dataset.ligado) return;
  btn.dataset.ligado = "1";
  btn.addEventListener("click", async () => {
    const assunto = document.getElementById("devMsgAssunto").value;
    const corpoEl = document.getElementById("devMsgCorpo");
    const corpo = corpoEl.value.trim();
    if (!ASSUNTOS_DESENVOLVEDOR.includes(assunto)) {
      return mostrarMensagem("msgFalarDesenvolvedor",
        "❌ Selecione o assunto principal: EPI, RPC, PONTO, DEMANDAS ou Outros.", "erro");
    }
    if (corpo.length < 3) {
      return mostrarMensagem("msgFalarDesenvolvedor",
        "❌ Descreva a mensagem para o desenvolvedor antes de enviar.", "erro");
    }
    btn.disabled = true;
    btn.textContent = "Enviando...";
    try {
      await comEnvioNavio(() => chamarApi("/mensagens", {
        method: "POST", semRetry: true,
        body: JSON.stringify({ assunto, corpo, modulo: assunto, destino: "DESENVOLVEDOR" }),
      }), "Enviando mensagem...");
      document.getElementById("devMsgAssunto").value = "";
      corpoEl.value = "";
      const card = document.querySelector('[data-card="falar-desenvolvedor"]');
      card?.classList.remove("open");
      card?.querySelector(":scope > .admin-card-header")
        ?.setAttribute("aria-expanded", "false");
      mostrarMensagem("msgFalarDesenvolvedor",
        "✅ Mensagem enviada ao desenvolvedor! Ele recebe no painel dele.", "sucesso");
    } catch (err) {
      mostrarMensagem("msgFalarDesenvolvedor",
        "❌ Não foi possível enviar: " + err.message +
        " Toque em Enviar para tentar novamente.", "erro");
    } finally {
      btn.disabled = false;
      btn.textContent = "✉️ Enviar ao desenvolvedor";
    }
  });
}

window.addEventListener("DOMContentLoaded", () => {
  setTimeout(() => {
    carregarMensagens();
    ligarFalarDesenvolvedor();
    document.getElementById("btnEnviarSemanal")?.addEventListener("click", async (event) => {
      const btn = event.currentTarget;
      if (btn.disabled) return;
      btn.disabled = true;
      const textoOriginal = btn.textContent;
      btn.textContent = "Enviando...";
      try {
        const r = await comEnvioNavio(() => chamarApi("/epi/relatorio-semanal/enviar",
          { method: "POST", semRetry: true }), "Enviando relatório...");
        mostrarMensagem("msgEstoquePublico",
          r.status === "enviado"
            ? `✅ E-mail enviado com sucesso! Relatório semanal (${r.movimentacoes} movimentação(ões)).`
            : "⚠️ " + (r.status === "email-nao-habilitado"
              ? "E-mail da base não habilitado. Ative o e-mail do líder primeiro." : r.status),
          r.status === "enviado" ? "sucesso" : "erro");
        btn.textContent = textoOriginal;
      } catch (err) {
        mostrarMensagem("msgEstoquePublico",
          "❌ Erro ao enviar: " + err.message + " Toque em Tentar novamente.", "erro");
        btn.textContent = "📧 Tentar novamente";
      } finally {
        btn.disabled = false;
      }
    });
    document.getElementById("btnRegenerarEstoque")?.addEventListener("click", async () => {
      try {
        const { link } = await chamarApi("/epi/estoque-publico/regenerar", { method: "POST" });
        document.getElementById("linkEstoquePublico").value = link;
        mostrarMensagem("msgEstoquePublico",
          "✅ Novo link gerado. O link anterior parou de funcionar.", "sucesso");
      } catch (err) {
        mostrarMensagem("msgEstoquePublico", "❌ " + err.message, "erro");
      }
    });
  }, 300);
});


function coletarCc(classe) {
  return [...document.querySelectorAll("." + classe)]
    .map((i) => i.value.trim()).filter(Boolean).join(", ");
}
function preencherCc(listaId, classe, valor) {
  const lista = document.getElementById(listaId);
  if (!lista) return;
  const emails = String(valor || "").split(",").map((e) => e.trim()).filter(Boolean);
  lista.innerHTML = "";
  (emails.length ? emails : [""]).forEach((email, idx) => {
    const linha = document.createElement("div");
    linha.className = "cc-linha";
    linha.innerHTML = `<input type="email" class="${classe}" placeholder="copia@empresa.com">` +
      (idx === 0 ? `<button type="button" class="btn-icone btn-add-cc" data-lista="${listaId}" data-classe="${classe}" title="Adicionar outro Cc">➕</button>` : `<button type="button" class="btn-icone btn-remover-cc" title="Excluir este Cc">🗑️</button>`);
    linha.querySelector("input").value = email;
    lista.appendChild(linha);
  });
}
document.addEventListener("click", (event) => {
  const btn = event.target.closest(".btn-add-cc");
  if (!btn) return;
  const lista = document.getElementById(btn.dataset.lista);
  const linha = document.createElement("div");
  linha.className = "cc-linha";
  linha.innerHTML = `<input type="email" class="${btn.dataset.classe}" placeholder="copia@empresa.com"><button type="button" class="btn-icone btn-remover-cc" title="Excluir este Cc">🗑️</button>`;
  lista.appendChild(linha);
  linha.querySelector("input").focus();
});

document.addEventListener("click", (event) => {
  const btn = event.target.closest(".btn-remover-cc");
  if (btn) btn.closest(".cc-linha")?.remove();
});

ligarSeletorTema();
