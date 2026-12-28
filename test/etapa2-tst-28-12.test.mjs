/* Etapa 2 (28/12/2026): Area TST somente leitura de EPI.
   Login proprio sem Base/Unidade, cards de todas as bases com
   alerta critico, filtro periodo/colaborador, imprimir retrato
   claro, Master cria TST escolhendo bases, manual/tour TST. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const ler = (caminho) => readFileSync(new URL(`../${caminho}`, import.meta.url), "utf8");

function somaColunasPrint(css, marcador) {
  const trecho = css.slice(css.indexOf(marcador));
  return [...trecho.matchAll(/col\.[\w-]+ \{ width: ([\d.]+)%; \}/g)]
    .reduce((total, m) => total + Number(m[1]), 0);
}

test("login TST proprio, sem campo Base/Unidade na tela nem no fluxo", () => {
  const html = ler("src/html/tst.html");
  const js = ler("src/js/tst.js");
  const auth = ler("src/js/auth.js");
  const link = ler("src/js/primeiro-acesso-link.js");
  assert.ok(html.includes('id="telaLoginTst"'));
  assert.ok(html.includes('id="codigoTst"') && html.includes('id="senhaTst"'));
  assert.ok(!html.includes("Base / Unidade"), "sem campo Base/Unidade");
  assert.ok(!html.includes('id="base"'));
  assert.ok(js.includes("loginTst(codigo, senha, lembrar)"));
  assert.ok(js.includes("criarSenhaTst(codigoPrimeiroAcesso"));
  assert.ok(auth.includes('const TST_KEY = "portal_tst"'), "sessao separada");
  assert.ok(auth.includes('contexto === "tst"'), "cookie/contexto proprio");
  assert.ok(link.includes("montarLinkPrimeiroAcessoTst"));
  assert.ok(link.includes('"./tst.html"'));
  assert.ok(link.includes("tst: !dados.base"), "link sem base = TST");
  assert.ok(link.includes("compartilharPrimeiroAcessoTst"));
  assert.ok(link.includes("sem precisar escolher base"));
  /* Entrada pela tela inicial + link TST redireciona p/ area propria. */
  assert.ok(ler("index.html").includes('id="btnAreaTst"'));
  assert.ok(ler("src/js/index.js").includes("linkPrimeiroAcesso?.tst"));
});

test("cards das bases com alerta critico e detalhe somente leitura", () => {
  const html = ler("src/html/tst.html");
  const js = ler("src/js/tst.js");
  assert.ok(html.includes('id="listaBasesTst"'));
  assert.ok(html.includes('id="btnImprimirTst"'));
  assert.ok(js.includes('apiFetch("/tst/bases"'));
  assert.ok(js.includes("alerta-critico"));
  assert.ok(js.includes("estoque crítico"));
  assert.ok(js.includes("`/tst/bases/${baseAtual.id}/epi`"));
  assert.ok(js.includes("`/tst/bases/${baseAtual.id}/movimentacoes?"));
  assert.ok(js.includes("`/tst/bases/${baseAtual.id}/colaboradores`"));
  /* Somente leitura: nenhum POST/PUT/DELETE de EPI na tela TST. */
  assert.ok(!js.includes("/epi/movimentacoes"));
  assert.ok(!js.includes('"/epi"'));
  /* CA sim, validade nao (nao existe no cadastro). */
  assert.ok(html.includes("<th>CA</th>"));
  assert.ok(!/validade/i.test(html + js));
  /* Filtros periodo/colaborador/tipo com erro claro. */
  for (const id of ["filtroInicioTst", "filtroFimTst", "filtroColaboradorTst", "filtroTipoTst"]) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.ok(js.includes("Informe o período completo"));
  assert.ok(js.includes("Nenhuma retirada ou devolução no filtro escolhido."));
});

test("impressao TST: A4 retrato clara, colunas somando 100%", () => {
  const css = ler("src/css/tst.css");
  const print = css.slice(css.indexOf("@media print"));
  assert.match(print, /@page \{ size: A4 portrait; margin: 10mm; \}/);
  assert.match(print, /table-layout: fixed/);
  assert.match(print, /background: #fff !important/);
  assert.match(print, /thead \{ display: table-header-group; \}/);
  assert.match(print, /break-inside: avoid/);
  assert.ok(print.includes("#secaoBasesTst"), "cards fora da folha");
  assert.ok(print.includes(".btn-imprimir"), "botao fora da folha");
  /* Estoque 12+30+12+(11x3)+13=100; movimentacoes 12+26+14+30+10+8=100.
     O trecho do estoque vai ate o inicio das movimentacoes. */
  const trechoEstoque = css.slice(css.indexOf(".tabela-estoque-tst"),
    css.indexOf(".tabela-movimentacoes-tst"));
  const somaEstoque = [...trechoEstoque.matchAll(/col\.[\w-]+ \{ width: ([\d.]+)%; \}/g)]
    .reduce((total, m) => total + Number(m[1]), 0);
  assert.equal(somaEstoque + 22, 100);
  assert.equal(somaColunasPrint(css, ".tabela-movimentacoes-tst"), 100);
  assert.match(css, /html\[data-tema="escuro"\] \.base-card/);
  assert.match(css, /@media \(min-width: 64rem\)/);
});

test("Master cria TST como lider, sem direcionar bases (ve todas)", () => {
  const html = ler("src/html/master.html");
  const js = ler("src/js/master.js");
  assert.ok(html.includes('id="btnAbrirCriarTst"'));
  assert.ok(html.includes('id="modalCriarTst"'));
  assert.ok(!html.includes('id="tstBases"'), "sem selecao de bases");
  assert.ok(html.includes("todas as bases"));
  assert.ok(html.includes('id="listaTsts"'));
  assert.ok(html.includes('id="modalEditarTst"'));
  assert.ok(html.includes("Somente a foto é opcional") || js.includes("Somente a foto é opcional"));
  assert.ok(js.includes('chamar("/mestre/tsts"'));
  assert.ok(!js.includes("basesSelecionadasTst"), "sem direcionar bases");
  assert.ok(js.includes("compartilharPrimeiroAcessoTst"));
  assert.ok(js.includes("/regenerar-ativacao"));
  assert.ok(js.includes("/remover-senha"));
  assert.ok(js.includes('method: "DELETE"'));
});

test("manual e tour do TST; service worker v14 com a tela nova", () => {
  const ui = ler("src/js/ui.js");
  assert.ok(ui.includes("PASSOS_TOUR_TST"));
  assert.ok(ui.includes('"manual-tst.pdf"'));
  assert.ok(existsSync(new URL("../src/assets/doc/manual-tst.pdf", import.meta.url)));
  const sw = ler("service-worker.js");
  assert.ok(sw.includes('"portal-shell-v14"'));
  for (const arquivo of ["./src/html/tst.html", "./src/css/tst.css",
    "./src/js/tst.js", "./src/assets/doc/manual-tst.pdf"]) {
    assert.ok(sw.includes(`"${arquivo}"`), arquivo);
    assert.ok(existsSync(new URL(`../${arquivo.slice(2)}`, import.meta.url)), arquivo);
  }
});

test("sem alert/confirm/prompt nativos nos arquivos da etapa", () => {
  for (const arquivo of ["src/js/tst.js", "src/js/master.js", "src/js/auth.js"]) {
    assert.ok(!/\b(alert|confirm|prompt)\s*\(/.test(ler(arquivo)), arquivo);
  }
  /* Mensagens 5s e modal proprio: reusa ui.js (mostrarMensagem). */
  assert.ok(ler("src/js/tst.js").includes("mostrarMensagem"));
  assert.ok(ler("src/html/tst.html").includes('id="modalConfirmacaoTst"'));
});

test("engrenagem no perfil abre modal com Configuracoes e Sair; voltar fora do PDF", () => {
  const html = ler("src/html/tst.html");
  const js = ler("src/js/tst.js");
  const css = ler("src/css/tst.css");
  assert.ok(html.includes('id="btnEngrenagemTst"'), "engrenagem no card do perfil");
  assert.ok(html.includes('id="modalMenuTst"'), "modal da engrenagem");
  const modal = html.slice(html.indexOf('id="modalMenuTst"'),
    html.indexOf('id="modalConfiguracoesTst"'));
  assert.ok(modal.includes('id="btnConfiguracoesTst"'), "Configuracoes dentro do modal");
  assert.ok(modal.includes('id="btnSairTst"'), "Sair dentro do modal");
  assert.ok(!html.includes("acoes-painel"), "sem botoes grandes no painel");
  assert.ok(js.includes('$("btnEngrenagemTst").addEventListener'));
  assert.ok(html.includes('btn-voltar-bases nao-imprimir'), "voltar nao imprime");
  const print = css.slice(css.indexOf("@media print"));
  assert.ok(print.includes(".btn-voltar-bases"), "voltar escondido na impressao/PDF");
});

test("login TST no desktop: card estreito centrado, painel largo", () => {
  const css = ler("src/css/tst.css");
  assert.ok(css.includes(".wrapper:has(#telaLoginTst:not(.hidden)) { max-width: 30rem; }"));
  assert.ok(css.includes(".wrapper { max-width: 62rem; }"), "painel continua largo");
});
