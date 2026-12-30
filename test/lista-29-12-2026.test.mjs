/* Lista 29/12/2026 (front): aviso de movimento de EPI do TST
   (bonequinho, agrupado por base/tipo, loop ate o X, clique abre
   a base filtrada no dia com destaque), push nas Configuracoes
   da engrenagem, Enviar mensagem (lider da base/desenvolvedor),
   SW v19 e Daily: OS solta + PLACE no parser da Programacao e
   ETC derivando o ano da sequencia ETA/ETB/ETC na virada. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (caminho) => readFileSync(new URL(`../${caminho}`, import.meta.url), "utf8");

/* Extrai o nucleo de datas/line-up + parser da Programacao do
   daily-update.js (sem DOM) p/ testar o comportamento real. */
function carregarDaily(molde) {
  const daily = ler("src/js/daily-update.js");
  const nucleo = daily.slice(daily.indexOf("const APELIDOS"),
    daily.indexOf("/* ===== Tela ===== */"));
  const parser = daily.slice(daily.indexOf("// __PARSER_PROGRAMACAO_INICIO__"),
    daily.indexOf("// __PARSER_PROGRAMACAO_FIM__"));
  const fabrica = new Function("naviosMolde", "dataDailyParaDia", "hojeMeiaNoite",
    `${nucleo}\n${parser}\nreturn { linhasProgramacaoDoTexto,`
    + " atualizacoesDaPlanilha, ajustarAnoSequencia, interpretarData };");
  return fabrica(molde, () => null, () => new Date());
}

test("TST: aviso de movimento novo agrupado, bonequinho por sexo, marca visto", () => {
  const js = ler("src/js/tst.js");
  const css = ler("src/css/tst.css");
  const ui = ler("src/js/ui.js");
  assert.ok(js.includes('apiFetch("/tst/movimentos-novos"'), "busca ao entrar");
  assert.ok(js.includes("verificarMovimentosNovos()"), "chamado no painel");
  assert.ok(js.includes("Houve um movimento na Base ${base} — ${qtd} ${tipo}"),
    "texto agrupado por base/tipo com quantidade");
  assert.ok(js.includes('"Retiradas"') && js.includes('"Devoluções"'));
  /* Bonequinho operador/operadora conforme sexo do TST. */
  assert.ok(js.includes('operador${sexo === "FEMININO" ? "a" : ""}-mao-levantada.webp'));
  assert.ok(js.includes("usuarioAtualTst.sexo"));
  /* Loop/reexibicao: fila de alertas existente do ui.js. */
  assert.ok(js.includes("enfileirarAvisoAutenticado({"));
  assert.ok(ui.includes("export function enfileirarAvisoAutenticado"));
  assert.ok(ui.includes("ALERTA_VISIVEL_MS = 15000") && ui.includes("ALERTA_OCULTO_MS = 30000"));
  assert.ok(js.includes('data-fechar-alerta'), "fecha no X");
  /* Fechar no X ou clicar marca visto uma vez. */
  assert.ok(js.includes('apiFetch("/tst/movimentos-vistos"'));
  assert.ok(js.includes('body: "{}"'));
  assert.ok(js.includes("aoFechar: (peloX) => { if (peloX) marcarUmaVez(); }"));
  assert.ok(js.includes("marcarUmaVez();\n      const base ="));
  /* Sem movimento novo: nada aparece. */
  assert.ok(js.includes("if (!grupos.length || !usuarioAtualTst) return;"));
  /* Claro/noturno + fora da impressao. */
  assert.match(css, /\.aviso-movimento-tst \{/);
  assert.match(css, /html\[data-tema="escuro"\] \.aviso-movimento-tst \.balao-movimento-tst/);
  assert.match(css, /html\[data-tema="escuro"\] \.grupo-movimento-tst/);
  const print = css.slice(css.lastIndexOf("@media print"));
  assert.ok(print.includes(".aviso-movimento-tst"), "aviso fora do PDF");
});

test("TST: clique no grupo abre a base filtrada no dia/tipo com destaque", () => {
  const js = ler("src/js/tst.js");
  const css = ler("src/css/tst.css");
  assert.ok(js.includes("abrirBase(base, { dia: grupo.dia, tipo: grupo.tipo })"));
  assert.ok(js.includes('$("filtroInicioTst").value = destaque?.dia'));
  assert.ok(js.includes('$("filtroFimTst").value = destaque?.dia'));
  assert.ok(js.includes('destaque.tipo === "DEVOLUCAO" ? "Devolucao" : "Retirada"'));
  assert.ok(js.includes("linha-destaque-movimento"), "destaque visual na linha");
  assert.ok(js.includes("selo-novo-movimento"));
  assert.ok(js.includes("dataSomenteDiaISO(mov.data) === destaqueMovimento.dia"));
  assert.match(css, /tr\.linha-destaque-movimento td/);
  assert.match(css, /html\[data-tema="escuro"\][^\n]*tr\.linha-destaque-movimento td/);
  /* Voltar/limpar filtro tiram o destaque; voltar fora do PDF segue. */
  assert.ok(js.includes("destaqueMovimento = null;"));
  assert.ok(ler("src/html/tst.html").includes("btn-voltar-bases nao-imprimir"));
  /* Login desktop em card estreito nao quebrou. */
  assert.ok(css.includes(".wrapper:has(#telaLoginTst:not(.hidden)) { max-width: 30rem; }"));
});

test("TST: push nas Configuracoes da engrenagem, reaproveitando o card", () => {
  const html = ler("src/html/tst.html");
  const js = ler("src/js/tst.js");
  const config = html.slice(html.indexOf('id="modalConfiguracoesTst"'),
    html.indexOf('id="modalMensagemTst"'));
  assert.ok(config.includes("🔔 Notificações e aplicativo"));
  for (const id of ["textoNotificacoes", "btnAtivarPush", "btnDesativarPush",
    "btnInstalarApp", "msgNotificacoesTst"]) {
    assert.ok(config.includes(`id="${id}"`), id);
  }
  assert.ok(js.includes('ligarCardNotificacoes("msgNotificacoesTst"'));
  assert.ok(js.includes("movimento novo de EPI (retirada ou devolução) nas bases"));
  /* Engrenagem continua no card do perfil. */
  assert.ok(html.includes('id="btnEngrenagemTst"'));
  assert.ok(html.indexOf('id="btnEngrenagemTst"') < html.indexOf('id="secaoBasesTst"'));
});

test("TST: Enviar mensagem na engrenagem p/ lider da base ou desenvolvedor", () => {
  const html = ler("src/html/tst.html");
  const js = ler("src/js/tst.js");
  const menu = html.slice(html.indexOf('id="modalMenuTst"'),
    html.indexOf('id="modalConfiguracoesTst"'));
  assert.ok(menu.includes('id="btnConfiguracoesTst"'));
  assert.ok(menu.includes('id="btnEnviarMensagemTst"'), "Enviar mensagem no modal da engrenagem");
  assert.ok(menu.includes('id="btnSairTst"'));
  const modal = html.slice(html.indexOf('id="modalMensagemTst"'),
    html.indexOf('id="modalConfirmacaoTst"'));
  assert.ok(modal.includes('<option value="LIDER">Líder da base</option>'));
  assert.ok(modal.includes('<option value="DESENVOLVEDOR">Desenvolvedor</option>'));
  for (const id of ["destinoMensagemTst", "baseMensagemTst",
    "assuntoMensagemTst", "textoMensagemTst", "mensagemMensagemTst"]) {
    assert.ok(modal.includes(`id="${id}"`), id);
  }
  assert.ok(js.includes('apiFetch("/tst/mensagens"'));
  assert.ok(js.includes('...(destino === "LIDER"'),
    "baseId so quando lider");
  assert.ok(js.includes("Selecione a base do líder"));
  assert.ok(js.includes("Preencha assunto e mensagem para enviar."));
  /* Sucesso limpa/fecha; erro claro; mensagens 5s via mostrarMensagem. */
  assert.ok(js.includes('$("assuntoMensagemTst").value = "";'));
  assert.ok(js.includes("fecharModalMensagemTst();"));
  assert.ok(js.includes("✅ Mensagem enviada ao líder da base!"));
  assert.ok(js.includes("✅ Mensagem enviada ao desenvolvedor!"));
  assert.ok(js.includes("❌ Não foi possível enviar: "));
  /* Seletor de base so aparece p/ lider. */
  assert.ok(js.includes('destino !== "LIDER"'));
});

test("sem alert/confirm/prompt nativos e SW v19", () => {
  for (const arquivo of ["src/js/tst.js", "src/js/ui.js",
    "src/js/notificacoes-card.js", "src/js/daily-update.js"]) {
    assert.ok(!/\b(alert|confirm|prompt)\s*\(/.test(ler(arquivo)), arquivo);
  }
  assert.ok(ler("service-worker.js").includes('"portal-shell-v19"'));
});

test("Daily: OS solta + PLACE reconhece OS, navio, local e porto", () => {
  const molde = [{ nome: "JAGUAR", os: [{ os: "2812W54/2026/SSM", porto: "TERMINAL AGEO" }] }];
  const { linhasProgramacaoDoTexto } = carregarDaily(molde);
  const registros = linhasProgramacaoDoTexto([
    "MV JAGUAR",
    "2812W54/2026/SSM",
    "PLACE: ITACOATIARA (NOVO REMANSO)/AM",
    "PORT: TERMINAL AGEO",
    "CLIENT: ADM",
    "ETA: 01/01/2027 06:00",
    "ETB: 01/01/2027 07:00",
    "ETC: 03/01",
  ].join("\n"));
  assert.equal(registros.length, 1);
  assert.equal(registros[0].os, "2812W54/2026/SSM");
  assert.equal(registros[0].navio, "JAGUAR");
  assert.equal(registros[0].local, "ITACOATIARA (NOVO REMANSO)/AM");
  assert.equal(registros[0].porto, "TERMINAL AGEO");
  assert.equal(registros[0].cliente, "ADM");
  assert.equal(registros[0].eta, "01/01/2027 06:00");
  assert.equal(registros[0].etc, "03/01/2027", "ETC sem ano deriva 2027 da sequencia");
});

test("Daily: navio do molde sem MV e ETC com ano corrente errado", () => {
  const molde = [{ nome: "JAGUAR", os: [{ os: "2812W54/2026/SSM" }] }];
  const { linhasProgramacaoDoTexto } = carregarDaily(molde);
  const registros = linhasProgramacaoDoTexto([
    "JAGUAR",
    "OS 2812W54/2026/SSM",
    "PLACE: ITACOATIARA (NOVO REMANSO)/AM",
    "ETA 01/01/2027",
    "ETC 03/01/2026",
  ].join("\n"));
  assert.equal(registros.length, 1);
  assert.equal(registros[0].navio, "JAGUAR");
  assert.equal(registros[0].etc, "03/01/2027");
});

test("Daily: linha da tabela da Programacao continua reconhecida", () => {
  const { linhasProgramacaoDoTexto } = carregarDaily([]);
  const registros = linhasProgramacaoDoTexto(
    "ADM MV JAGUAR DRAFT SURVEY 2812W54/2026/SSM OS123 HERMASA II Aguardando");
  assert.equal(registros.length, 1);
  assert.equal(registros[0].navio, "JAGUAR");
  assert.equal(registros[0].servico, "DRAFT SURVEY");
  assert.equal(registros[0].local, "HERMASA II");
});

test("Daily: line-up ETC deriva ano da sequencia; typo longe nao corrige", () => {
  const molde = [{ nome: "JAGUAR", os: [{ os: "2812W54/2026/SSM", porto: "TERMINAL AGEO" }] }];
  const { atualizacoesDaPlanilha, ajustarAnoSequencia, interpretarData } =
    carregarDaily(molde);
  const upds = atualizacoesDaPlanilha([{
    terminal: "TERMINAL AGEO", navio: "JAGUAR",
    etaIta: "01/01/2027", etb: "01/01/2027", ets: "03/01/2026",
    status: "ETA", carga: "", agencia: "",
  }], []);
  assert.equal(upds[0].etc, "03/01/2027");
  /* ETB muito anterior ao ETA (typo) nao vira ano seguinte. */
  const eta = interpretarData("01/06/2027");
  const etbTypo = interpretarData("01/01/2027");
  assert.equal(ajustarAnoSequencia(eta, etbTypo).texto, "01/01/2027");
  /* Aplicar no molde: datas/porto explicito atualizam, PLACE preenche local. */
  const daily = ler("src/js/daily-update.js");
  assert.ok(daily.includes('["etc", r.etc, atual.etc, { atualizar: true }]'));
  assert.ok(daily.includes('["local", r.localExplicito ? r.local : "", atual.local, { silencioso: true }]'));
  assert.ok(daily.includes("etc: r.etc || undefined"));
});
