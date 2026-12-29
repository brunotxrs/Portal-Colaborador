import { ligarSeletorTema } from "./tema.js";
import {
  apiFetch, loginTst, criarSenhaTst, salvarSessaoTst, obterSessaoTst,
  temSessaoTst, restaurarSessaoLembrada, encerrarSessao, logoutTodos,
  consumirMensagemSessao,
} from "./auth.js";
import { lerLinkPrimeiroAcesso } from "./primeiro-acesso-link.js";
import {
  mostrarMensagem, limparMensagem, renderizarPerfil, escapeHTML,
  iniciarTourSeNecessario, abrirModoDeUso, refazerTour,
  formatarDataSomenteDia, hojeLocalISO, limparAvisosAutenticados,
  enfileirarAvisoAutenticado, fecharAlertaPorId,
} from "./ui.js";
import { dataSomenteDiaISO } from "./formatos.js";
import { ligarCardNotificacoes } from "./notificacoes-card.js";

/* Area TST (etapa 2): login proprio SEM campo Base/Unidade,
   cards de todas as bases e consulta somente leitura de EPI
   (estoque + retiradas/devolucoes com filtro e impressao).
   Sessao em storage proprio (auth.js), sem conflito com a do
   lider/colaborador no mesmo aparelho. */

let baseAtual = null;
let basesTst = [];
let usuarioAtualTst = null;
let destaqueMovimento = null;
let avisoMovimentoVerificado = false;
let codigoPrimeiroAcesso = null;
let codigoAtivacaoLink = "";

const $ = (id) => document.getElementById(id);

function rotuloStatus(status) {
  if (status === "CRITICO") return ["Crítico", "selo-critico"];
  if (status === "ZERADO") return ["Zerado", "selo-zerado"];
  return ["OK", "selo-ok"];
}

function textoAlerta(resumo) {
  const criticos = resumo?.criticos || 0;
  const zerados = resumo?.zerados || 0;
  const total = resumo?.total || 0;
  const ok = resumo?.ok ?? Math.max(total - criticos - zerados, 0);
  if (!total) return null;
  if (!criticos && !zerados) {
    return { texto: `✅ ${ok} OK — nenhum item crítico`, zerado: false, ok: true };
  }
  /* Fecha a conta na tela: zerados + criticos + OK = itens cadastrados. */
  const partes = [];
  if (zerados) partes.push(`${zerados} zerado(s)`);
  if (criticos) partes.push(`${criticos} crítico(s)`);
  partes.push(`${ok} OK`);
  return { texto: `⚠️ ${partes.join(", ")}`, zerado: zerados > 0, ok: false };
}

function mostrarPainel(usuario) {
  usuarioAtualTst = usuario;
  $("telaLoginTst").classList.add("hidden");
  $("painelTst").classList.remove("hidden");
  renderizarPerfil({ ...usuario, foto: usuario.foto || usuario.fotoUrl });
  carregarBases();
  iniciarTourSeNecessario();
  verificarMovimentosNovos();
}

function mostrarLogin() {
  $("painelTst").classList.add("hidden");
  $("telaLoginTst").classList.remove("hidden");
  $("btnImprimirTst").classList.add("hidden");
  $("modalMensagemTst").classList.add("hidden");
  baseAtual = null;
  basesTst = [];
  usuarioAtualTst = null;
  destaqueMovimento = null;
  avisoMovimentoVerificado = false;
}

async function carregarBases() {
  const lista = $("listaBasesTst");
  lista.innerHTML = '<p class="estado-lista">Carregando suas bases...</p>';
  try {
    const dados = await apiFetch("/tst/bases", { semSpinner: true });
    const bases = Array.isArray(dados.bases) ? dados.bases : [];
    basesTst = bases;
    if (!bases.length) {
      lista.innerHTML = '<p class="estado-lista">Nenhuma base cadastrada ainda. '
        + "Assim que uma base for criada, ela aparece aqui automaticamente.</p>";
      return;
    }
    lista.innerHTML = bases.map((base) => {
      const alerta = textoAlerta(base.resumo);
      return `<button type="button" class="base-card" data-base-id="${escapeHTML(base.id)}">
        <span class="base-card-codigo">🏢 ${escapeHTML(base.codigo)}</span>
        <span class="base-card-nome">${escapeHTML(base.nome || "")}</span>
        <span class="base-card-total">🦺 ${base.resumo?.total ?? 0} itens cadastrados</span>
        ${alerta
          ? `<span class="${alerta.ok ? "alerta-ok" : `alerta-critico${alerta.zerado ? " zerado" : ""}`}">${escapeHTML(alerta.texto)}</span>`
          : '<span class="alerta-ok">Sem itens cadastrados</span>'}
      </button>`;
    }).join("");
    lista.querySelectorAll("[data-base-id]").forEach((card) => {
      card.addEventListener("click", () => {
        const base = bases.find((b) => b.id === card.dataset.baseId);
        if (base) abrirBase(base);
      });
    });
  } catch (err) {
    if (err.sessaoExpirada) return;
    lista.innerHTML = `<p class="estado-lista erro">Não foi possível carregar suas bases: `
      + `${escapeHTML(err.message)}<br><button class="btn" type="button" data-recarregar-bases>`
      + "🔄 Tentar de novo</button></p>";
    lista.querySelector("[data-recarregar-bases]")
      ?.addEventListener("click", carregarBases);
  }
}

function periodoPadrao() {
  const hoje = hojeLocalISO();
  return { inicio: `${hoje.slice(0, 8)}01`, fim: hoje };
}

async function abrirBase(base, destaque = null) {
  baseAtual = base;
  destaqueMovimento = destaque;
  $("secaoBasesTst").classList.add("hidden");
  $("secaoBaseDetalhe").classList.remove("hidden");
  $("btnImprimirTst").classList.remove("hidden");
  $("btnImprimirTst").disabled = true;
  $("tituloBaseTst").textContent = `Estoque de EPI - ${base.codigo}`;
  $("subtituloBaseTst").textContent =
    `${base.nome || base.codigo} · somente leitura · devolução é EPI usado e não volta para o estoque`;
  const periodo = periodoPadrao();
  // Vindo do aviso de movimento: ja abre filtrado no dia/tipo.
  $("filtroInicioTst").value = destaque?.dia || periodo.inicio;
  $("filtroFimTst").value = destaque?.dia || periodo.fim;
  $("filtroTipoTst").value = destaque
    ? (destaque.tipo === "DEVOLUCAO" ? "Devolucao" : "Retirada") : "";
  await Promise.all([carregarEstoque(), carregarColaboradores()]);
  await carregarMovimentacoes();
  $("btnImprimirTst").disabled = false;
  const linhaDestaque = document.querySelector(".linha-destaque-movimento");
  if (destaque && linhaDestaque) {
    linhaDestaque.scrollIntoView({ behavior: "smooth", block: "center" });
  } else {
    $("btnVoltarBases").focus();
  }
}

async function carregarEstoque() {
  const corpo = $("corpoEstoqueTst");
  corpo.innerHTML = '<tr><td colspan="7">Carregando...</td></tr>';
  try {
    const dados = await apiFetch(`/tst/bases/${baseAtual.id}/epi`, { semSpinner: true });
    const epis = Array.isArray(dados.epis) ? dados.epis : [];
    const alerta = textoAlerta(dados.resumo);
    const caixaAlerta = $("alertaEstoqueTst");
    caixaAlerta.textContent = alerta
      ? `${alerta.texto} nesta base. Confira o status na tabela do estoque.`
      : "";
    caixaAlerta.classList.toggle("hidden", !alerta);
    corpo.innerHTML = epis.length ? epis.map((epi) => {
      const [rotulo, classe] = rotuloStatus(epi.status);
      return `<tr>
        <td>${escapeHTML(epi.codigo)}</td>
        <td>${escapeHTML(epi.nome)}</td>
        <td>${escapeHTML(epi.ca || "-")}</td>
        <td class="col-centro">${epi.retiradas ?? 0}</td>
        <td class="col-centro">${epi.devolucoes ?? 0}</td>
        <td class="col-centro"><strong>${epi.estoqueAtual ?? 0}</strong></td>
        <td><span class="selo-status ${classe}">${rotulo}</span></td>
      </tr>`;
    }).join("") : '<tr><td colspan="7">Nenhum EPI cadastrado nesta base.</td></tr>';
  } catch (err) {
    if (err.sessaoExpirada) return;
    corpo.innerHTML = `<tr><td colspan="7">Não foi possível carregar o estoque: ${escapeHTML(err.message)}</td></tr>`;
    mostrarMensagem("mensagemTst", "❌ Não foi possível carregar o estoque: " + err.message, "erro");
  }
}

async function carregarColaboradores() {
  const select = $("filtroColaboradorTst");
  select.innerHTML = '<option value="">Todos os colaboradores</option>';
  try {
    const dados = await apiFetch(`/tst/bases/${baseAtual.id}/colaboradores`, { semSpinner: true });
    for (const colab of dados.colaboradores || []) {
      const opcao = document.createElement("option");
      opcao.value = colab.id;
      opcao.textContent = `${colab.nome} (${colab.codigo})`;
      select.appendChild(opcao);
    }
  } catch (err) {
    if (!err.sessaoExpirada) {
      mostrarMensagem("mensagemTst",
        "❌ Não foi possível carregar os colaboradores do filtro: " + err.message, "erro");
    }
  }
}

function filtrosAtuais() {
  return {
    inicio: $("filtroInicioTst").value,
    fim: $("filtroFimTst").value,
    colaboradorId: $("filtroColaboradorTst").value,
    tipo: $("filtroTipoTst").value,
  };
}

async function carregarMovimentacoes() {
  const corpo = $("corpoMovimentacoesTst");
  const filtros = filtrosAtuais();
  if (Boolean(filtros.inicio) !== Boolean(filtros.fim)
      || (filtros.inicio && filtros.inicio > filtros.fim)) {
    mostrarMensagem("mensagemTst",
      "❌ Informe o período completo (início e fim), com o início até o fim.", "erro");
    return;
  }
  corpo.innerHTML = '<tr><td colspan="6">Carregando...</td></tr>';
  const params = new URLSearchParams();
  if (filtros.inicio) { params.set("inicio", filtros.inicio); params.set("fim", filtros.fim); }
  if (filtros.colaboradorId) params.set("colaboradorId", filtros.colaboradorId);
  if (filtros.tipo) params.set("tipo", filtros.tipo);
  try {
    const dados = await apiFetch(
      `/tst/bases/${baseAtual.id}/movimentacoes?${params.toString()}`,
      { semSpinner: true });
    const movs = Array.isArray(dados.movimentacoes) ? dados.movimentacoes : [];
    const ehDestaque = (mov) => Boolean(destaqueMovimento)
      && dataSomenteDiaISO(mov.data) === destaqueMovimento.dia
      && String(mov.tipo || "").toUpperCase().startsWith(
        destaqueMovimento.tipo === "DEVOLUCAO" ? "DEVOL" : "RETIR");
    corpo.innerHTML = movs.length ? movs.map((mov) => `<tr${ehDestaque(mov)
        ? ' class="linha-destaque-movimento"' : ""}>
        <td>${escapeHTML(formatarDataSomenteDia(mov.data))}</td>
        <td>${escapeHTML(mov.colaborador?.nome || "—")}${mov.colaborador?.codigo
          ? ` (${escapeHTML(mov.colaborador.codigo)})` : ""}</td>
        <td>${mov.tipo === "Devolucao" ? "🟢 Devolução" : "🔴 Retirada"}${ehDestaque(mov)
          ? '<span class="selo-novo-movimento">🆕 novo</span>' : ""}</td>
        <td>${escapeHTML(mov.epi?.codigo || "")} — ${escapeHTML(mov.epi?.nome || "")}</td>
        <td>${escapeHTML(mov.epi?.ca || "-")}</td>
        <td class="col-centro"><strong>${mov.quantidade ?? 0}</strong></td>
      </tr>`).join("")
      : '<tr><td colspan="6">Nenhuma retirada ou devolução no filtro escolhido.</td></tr>';
    $("resumoMovimentacoesTst").textContent =
      `${movs.length} movimentação(ões) no filtro`
      + (dados.limitado ? " (lista limitada às 1000 mais recentes; estreite o período)" : "")
      + ".";
    const nomeColab = $("filtroColaboradorTst").selectedOptions[0]?.textContent || "";
    $("filtroImpressaoTst").textContent =
      `Movimentações: ${filtros.inicio
        ? `${formatarDataSomenteDia(filtros.inicio)} a ${formatarDataSomenteDia(filtros.fim)}`
        : "todo o período"}`
      + (filtros.colaboradorId ? ` · ${nomeColab}` : " · todos os colaboradores")
      + (filtros.tipo ? ` · ${filtros.tipo === "Devolucao" ? "devoluções" : "retiradas"}` : "")
      + ` · impresso em ${formatarDataSomenteDia(hojeLocalISO())}`;
  } catch (err) {
    if (err.sessaoExpirada) return;
    corpo.innerHTML = `<tr><td colspan="6">Não foi possível carregar as movimentações: ${escapeHTML(err.message)}</td></tr>`;
    mostrarMensagem("mensagemTst",
      "❌ Não foi possível carregar as movimentações: " + err.message, "erro");
  }
}


/* ===== Aviso de movimento novo de EPI (lista 29/12/2026) =====
   GET /tst/movimentos-novos -> {grupos:[{baseId,baseCodigo,
   baseNome,tipo,quantidade,dia,ultimoId}],total}; fechar no X
   ou clicar num grupo marca visto (POST /tst/movimentos-vistos
   {}). Bonequinho operador/operadora conforme o sexo do TST,
   na fila de alertas do ui.js (15s visivel / 30s oculto em
   loop ate o X, depois do tour, nunca na tela de login).
   Sem movimento novo, nada aparece. */
function rotuloGrupoMovimento(grupo) {
  const qtd = Number(grupo.quantidade) || 0;
  const tipo = grupo.tipo === "DEVOLUCAO"
    ? (qtd === 1 ? "Devolução" : "Devoluções")
    : (qtd === 1 ? "Retirada" : "Retiradas");
  const base = grupo.baseCodigo || grupo.baseNome || "—";
  return `Houve um movimento na Base ${base} — ${qtd} ${tipo}`;
}

async function marcarMovimentosVistos() {
  try {
    await apiFetch("/tst/movimentos-vistos",
      { method: "POST", body: "{}", semSpinner: true, semRetry: true });
  } catch (err) {
    if (!err.sessaoExpirada) {
      mostrarMensagem("mensagemTst",
        "❌ Não foi possível marcar o aviso como visto: " + err.message
        + " Ele pode reaparecer no próximo acesso.", "erro");
    }
  }
}

async function verificarMovimentosNovos() {
  if (avisoMovimentoVerificado) return;
  avisoMovimentoVerificado = true;
  let grupos = [];
  try {
    const dados = await apiFetch("/tst/movimentos-novos", { semSpinner: true });
    grupos = (Array.isArray(dados.grupos) ? dados.grupos : [])
      .filter((g) => g && g.baseId && Number(g.quantidade) > 0
        && /^\d{4}-\d{2}-\d{2}$/.test(String(g.dia || ""))
        && ["RETIRADA", "DEVOLUCAO"].includes(g.tipo));
  } catch {
    return; // aviso e complementar: sem ele, a tela segue normal
  }
  if (!grupos.length || !usuarioAtualTst) return;
  const sexo = String(usuarioAtualTst.sexo
    || obterSessaoTst()?.sexo || "").toUpperCase();
  const aviso = document.createElement("div");
  aviso.id = "avisoMovimentoTst";
  aviso.className = "aviso-movimento-tst";
  aviso.setAttribute("role", "alert");
  aviso.innerHTML = `<div class="balao-movimento-tst">
      <button type="button" class="alerta-fechar" data-fechar-alerta
        aria-label="Fechar aviso de movimento de EPI" title="Fechar aviso">❌</button>
      <p class="titulo-movimento-tst">🦺 Movimento de EPI novo</p>
      ${grupos.map((grupo, i) => `<button type="button" class="grupo-movimento-tst"
          data-grupo-movimento="${i}">${escapeHTML(rotuloGrupoMovimento(grupo))}
          <br><small>${escapeHTML(formatarDataSomenteDia(grupo.dia))}
          · toque para ver na base</small></button>`).join("")}
    </div>
    <div class="bonequinho"><img src="../assets/img/operador${sexo === "FEMININO" ? "a" : ""}-mao-levantada.webp"
      alt="Operador(a) avisando" width="84" height="84"
      style="object-fit:contain;display:block;background:transparent"></div>`;
  let vistoMarcado = false;
  const marcarUmaVez = () => {
    if (vistoMarcado) return;
    vistoMarcado = true;
    marcarMovimentosVistos();
  };
  aviso.querySelectorAll("[data-grupo-movimento]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const grupo = grupos[Number(btn.dataset.grupoMovimento)];
      fecharAlertaPorId("tst-movimentos-novos");
      marcarUmaVez();
      const base = basesTst.find((b) => String(b.id) === String(grupo.baseId))
        || { id: grupo.baseId, codigo: grupo.baseCodigo, nome: grupo.baseNome };
      abrirBase(base, { dia: grupo.dia, tipo: grupo.tipo });
    });
  });
  enfileirarAvisoAutenticado({
    id: "tst-movimentos-novos",
    elemento: aviso,
    aoFechar: (peloX) => { if (peloX) marcarUmaVez(); },
  });
}

/* ===== Enviar mensagem (engrenagem): lider da base/desenvolvedor =====
   POST /tst/mensagens {destino, baseId (so p/ lider), assunto, texto} */
function atualizarDestinoMensagemTst() {
  const destino = $("destinoMensagemTst").value;
  $("grupoBaseMensagemTst").classList.toggle("hidden", destino !== "LIDER");
}

async function popularBasesMensagemTst() {
  const select = $("baseMensagemTst");
  const selecionada = select.value || (baseAtual ? String(baseAtual.id) : "");
  if (!basesTst.length) {
    try {
      const dados = await apiFetch("/tst/bases", { semSpinner: true });
      basesTst = Array.isArray(dados.bases) ? dados.bases : [];
    } catch (err) {
      if (!err.sessaoExpirada) {
        mostrarMensagem("mensagemMensagemTst",
          "❌ Não foi possível carregar as bases: " + err.message, "erro");
      }
    }
  }
  select.innerHTML = '<option value="">Selecione a base</option>'
    + basesTst.map((base) => `<option value="${escapeHTML(base.id)}">`
      + `${escapeHTML(base.codigo)}${base.nome ? ` — ${escapeHTML(base.nome)}` : ""}</option>`).join("");
  if (selecionada) select.value = selecionada;
}

async function abrirModalMensagemTst() {
  $("modalMenuTst").classList.add("hidden");
  atualizarDestinoMensagemTst();
  $("modalMensagemTst").classList.remove("hidden");
  await popularBasesMensagemTst();
  $("assuntoMensagemTst").focus();
}

function fecharModalMensagemTst() {
  $("modalMensagemTst").classList.add("hidden");
}

async function enviarMensagemTst() {
  const destino = $("destinoMensagemTst").value;
  const baseId = $("baseMensagemTst").value;
  const assunto = $("assuntoMensagemTst").value.trim();
  const texto = $("textoMensagemTst").value.trim();
  if (destino === "LIDER" && !baseId) {
    return mostrarMensagem("mensagemMensagemTst",
      "Selecione a base do líder que vai receber a mensagem.", "erro");
  }
  if (assunto.length < 3 || texto.length < 3) {
    return mostrarMensagem("mensagemMensagemTst",
      "Preencha assunto e mensagem para enviar.", "erro");
  }
  const btn = $("btnEnviarMensagemConfirmarTst");
  btn.disabled = true;
  btn.textContent = "Enviando...";
  try {
    await apiFetch("/tst/mensagens", {
      method: "POST", semRetry: true,
      body: JSON.stringify({
        destino,
        ...(destino === "LIDER"
          ? { baseId: basesTst.find((b) => String(b.id) === String(baseId))?.id ?? baseId }
          : {}),
        assunto, texto,
      }),
    });
    $("assuntoMensagemTst").value = "";
    $("textoMensagemTst").value = "";
    fecharModalMensagemTst();
    mostrarMensagem("mensagemTst",
      destino === "LIDER"
        ? "✅ Mensagem enviada ao líder da base!"
        : "✅ Mensagem enviada ao desenvolvedor!", "sucesso");
  } catch (err) {
    if (!err.sessaoExpirada) {
      mostrarMensagem("mensagemMensagemTst",
        "❌ Não foi possível enviar: " + err.message
        + " Toque em Enviar para tentar novamente.", "erro");
    }
  } finally {
    btn.disabled = false;
    btn.textContent = "Enviar";
  }
}

/* ===== Login / primeiro acesso (sem Base/Unidade) ===== */

async function entrar() {
  const codigo = $("codigoTst").value.trim();
  const senha = $("senhaTst").value;
  if (!codigo) {
    return mostrarMensagem("mensagemLoginTst", "Informe a matrícula.", "erro");
  }
  const btn = $("btnEntrarTst");
  btn.disabled = true;
  btn.textContent = "Entrando...";
  limparMensagem("mensagemLoginTst");
  const lembrar = $("lembrarTst").checked;
  try {
    const res = await loginTst(codigo, senha, lembrar);
    if (res.primeiroAcesso) {
      codigoPrimeiroAcesso = res.colaborador.codigo;
      const bases = (res.colaborador.bases || []).map((b) => b.codigo).join(", ");
      $("modalPrimeiroAcessoTstInfo").textContent =
        `Olá, ${res.colaborador.nome}! Como é seu primeiro acesso, crie uma senha para continuar.`
        + (bases ? ` Bases do seu cadastro: ${bases}.` : "");
      $("codigoAtivacaoTst").value = codigoAtivacaoLink || "";
      $("novaSenhaTst").value = "";
      $("confirmaSenhaTst").value = "";
      limparMensagem("mensagemPrimeiroAcessoTst");
      $("modalPrimeiroAcessoTst").classList.remove("hidden");
      return;
    }
    if (res.sucesso) {
      salvarSessaoTst(res.colaborador, lembrar);
      mostrarPainel(res.colaborador);
    } else {
      mostrarMensagem("mensagemLoginTst", "❌ " + res.erro, "erro");
    }
  } catch (err) {
    mostrarMensagem("mensagemLoginTst", "❌ Erro de conexão: " + err.message, "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "Entrar como TST";
  }
}

async function confirmarCriacaoSenha() {
  const senha = $("novaSenhaTst").value;
  const confirma = $("confirmaSenhaTst").value;
  if (senha.length < 8) {
    return mostrarMensagem("mensagemPrimeiroAcessoTst",
      "A senha deve ter no mínimo 8 caracteres.", "erro");
  }
  if (senha !== confirma) {
    return mostrarMensagem("mensagemPrimeiroAcessoTst", "As senhas não coincidem.", "erro");
  }
  const btn = $("btnConfirmarSenhaTst");
  btn.disabled = true;
  btn.textContent = "Salvando...";
  try {
    const lembrar = $("lembrarTst").checked;
    const res = await criarSenhaTst(codigoPrimeiroAcesso, senha,
      $("codigoAtivacaoTst").value.trim(), lembrar);
    if (res.sucesso) {
      fecharPrimeiroAcesso();
      salvarSessaoTst(res.colaborador, lembrar);
      mostrarPainel(res.colaborador);
    } else {
      mostrarMensagem("mensagemPrimeiroAcessoTst", "❌ " + res.erro, "erro");
    }
  } catch (err) {
    mostrarMensagem("mensagemPrimeiroAcessoTst", "❌ Erro de conexão: " + err.message, "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = "Confirmar";
  }
}

function fecharPrimeiroAcesso() {
  codigoAtivacaoLink = "";
  codigoPrimeiroAcesso = null;
  $("modalPrimeiroAcessoTst").classList.add("hidden");
}

function confirmarTst(titulo, texto, rotulo = "Confirmar") {
  return new Promise((resolve) => {
    const modal = $("modalConfirmacaoTst");
    $("confirmacaoTstTitulo").textContent = titulo;
    $("confirmacaoTstTexto").textContent = texto;
    const btnOk = $("btnConfirmarTst");
    const btnCancelar = $("btnCancelarConfirmacaoTst");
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

async function sair() {
  const ok = await confirmarTst("Sair da Área TST",
    "Você quer sair da sua conta neste aparelho?", "Sair");
  if (!ok) return;
  await encerrarSessao("tst");
  limparAvisosAutenticados();
  $("senhaTst").value = "";
  mostrarLogin();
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
  btn.innerHTML = '<img src="../assets/img/operador-senha-oculta.webp" alt="" width="28" height="28" style="border-radius:50%;object-fit:cover;display:block">';
  btn.title = "Mostrar senha";
  btn.setAttribute("aria-label", "Mostrar senha");
  btn.style.cssText = "position:absolute;right:0.35rem;top:50%;transform:translateY(-50%);border:0;background:transparent;cursor:pointer;font-size:1.1rem;padding:0.25rem";
  btn.addEventListener("click", () => {
    const mostrando = campo.type === "text";
    campo.type = mostrando ? "password" : "text";
    btn.innerHTML = `<img src="../assets/img/operador-senha-${mostrando ? "oculta" : "visivel"}.webp" alt="" width="28" height="28" style="border-radius:50%;object-fit:cover;display:block">`;
    btn.title = mostrando ? "Mostrar senha" : "Ocultar senha";
    btn.setAttribute("aria-label", btn.title);
    campo.focus();
  });
  wrapper.appendChild(btn);
}
document.querySelectorAll('input[type="password"]').forEach(ativarOlhoSenha);

$("btnEntrarTst").addEventListener("click", entrar);
$("senhaTst").addEventListener("keydown", (e) => { if (e.key === "Enter") entrar(); });
$("btnVoltarLoginInicial").addEventListener("click", () => {
  window.location.href = "../../index.html";
});
$("btnConfirmarSenhaTst").addEventListener("click", confirmarCriacaoSenha);
$("btnCancelarPrimeiroAcessoTst").addEventListener("click", fecharPrimeiroAcesso);
$("btnVoltarBases").addEventListener("click", () => {
  baseAtual = null;
  destaqueMovimento = null;
  $("secaoBaseDetalhe").classList.add("hidden");
  $("secaoBasesTst").classList.remove("hidden");
  $("btnImprimirTst").classList.add("hidden");
  carregarBases();
});
$("btnFiltrarTst").addEventListener("click", carregarMovimentacoes);
$("btnLimparFiltroTst").addEventListener("click", () => {
  destaqueMovimento = null;
  const periodo = periodoPadrao();
  $("filtroInicioTst").value = periodo.inicio;
  $("filtroFimTst").value = periodo.fim;
  $("filtroColaboradorTst").value = "";
  $("filtroTipoTst").value = "";
  carregarMovimentacoes();
});
$("btnImprimirTst").addEventListener("click", () => window.print());
$("btnEngrenagemTst").addEventListener("click", () => {
  $("modalMenuTst").classList.remove("hidden");
});
$("btnFecharMenuTst").addEventListener("click", () => {
  $("modalMenuTst").classList.add("hidden");
});
$("modalMenuTst").addEventListener("click", (event) => {
  if (event.target.id === "modalMenuTst") {
    $("modalMenuTst").classList.add("hidden");
  }
});
$("btnSairTst").addEventListener("click", () => {
  $("modalMenuTst").classList.add("hidden");
  sair();
});
$("btnEnviarMensagemTst").addEventListener("click", abrirModalMensagemTst);
$("destinoMensagemTst").addEventListener("change", atualizarDestinoMensagemTst);
$("btnCancelarMensagemTst").addEventListener("click", fecharModalMensagemTst);
$("btnEnviarMensagemConfirmarTst").addEventListener("click", enviarMensagemTst);
$("modalMensagemTst").addEventListener("click", (event) => {
  if (event.target.id === "modalMensagemTst") fecharModalMensagemTst();
});
$("btnConfiguracoesTst").addEventListener("click", () => {
  $("modalMenuTst").classList.add("hidden");
  $("modalConfiguracoesTst").classList.remove("hidden");
});
$("btnFecharConfiguracoesTst").addEventListener("click", () => {
  $("modalConfiguracoesTst").classList.add("hidden");
});
$("modalConfiguracoesTst").addEventListener("click", (event) => {
  if (event.target.id === "modalConfiguracoesTst") {
    $("modalConfiguracoesTst").classList.add("hidden");
  }
});
$("btnModoUsoTst").addEventListener("click", abrirModoDeUso);
$("btnRefazerTourTst").addEventListener("click", async () => {
  $("modalConfiguracoesTst").classList.add("hidden");
  await refazerTour((err) => mostrarMensagem("mensagemTst",
    "❌ Não foi possível refazer o tour: " + err.message, "erro"));
});
$("btnSairTodosTst").addEventListener("click", async () => {
  $("modalConfiguracoesTst").classList.add("hidden");
  const ok = await confirmarTst("Sair de todos os dispositivos",
    "Isso encerra sua sessão TST neste aparelho e em todos os outros. Continuar?",
    "Sair de todos");
  if (!ok) return;
  try {
    await logoutTodos("tst");
    limparAvisosAutenticados();
    mostrarLogin();
    mostrarMensagem("mensagemLoginTst",
      "✅ Você saiu de todos os dispositivos.", "sucesso");
  } catch (err) {
    if (!err.sessaoExpirada) {
      mostrarMensagem("mensagemTst",
        "❌ Não foi possível sair de todos: " + err.message, "erro");
    }
  }
});

ligarSeletorTema();
ligarCardNotificacoes("msgNotificacoesTst", {
  textoAtivar: "Ative as notificações para ser avisado neste aparelho quando houver "
    + "movimento novo de EPI (retirada ou devolução) nas bases.",
  textoAtivado: "✅ Notificações ativadas neste aparelho: você será avisado quando "
    + "houver movimento novo de EPI nas bases.",
  textoSemSuporte: "Este navegador não suporta notificações push. "
    + "No iPhone, instale o Portal na tela inicial (Compartilhar → Adicionar à Tela de Início) "
    + "e abra pelo ícone para ativar. O aviso de movimento continua aparecendo ao entrar.",
  textoDesativado: "Notificações desativadas neste aparelho. "
    + "O aviso de movimento de EPI segue aparecendo ao entrar.",
});

window.addEventListener("DOMContentLoaded", async () => {
  const link = lerLinkPrimeiroAcesso();
  if (link && link.tst) {
    codigoAtivacaoLink = link.codigoAtivacao;
    $("codigoTst").value = link.matricula;
    $("senhaTst").value = "";
    mostrarMensagem("mensagemLoginTst",
      "🔐 Primeiro acesso TST: seus dados já estão preenchidos, sem escolher base. Crie sua senha para continuar.",
      "sucesso");
    await entrar();
    $("novaSenhaTst")?.focus();
    return;
  }
  const mensagemSessao = consumirMensagemSessao();
  if (mensagemSessao) mostrarMensagem("mensagemLoginTst", mensagemSessao, "erro");
  let salvo = temSessaoTst() ? obterSessaoTst() : null;
  if (!salvo) salvo = await restaurarSessaoLembrada("tst");
  if (salvo && salvo.codigo
      && String(salvo.perfil || "").toUpperCase() === "TST") {
    mostrarPainel(salvo);
  }
});
