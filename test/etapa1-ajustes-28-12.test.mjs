/* Etapa 1 (28/12/2026): estoque publico com base no titulo +
   imprimir, filtro do Ponto por periodo 26->25 e PDF Daily/Ponto
   em retrato sem coluna quebrada. Area TST NAO entra aqui. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  periodoPontoPorInicio, periodoPontoDaData, dataNoPeriodoPonto,
} from "../src/js/formatos.js";

const ler = (caminho) => readFileSync(new URL(`../${caminho}`, import.meta.url), "utf8");

/* Soma as larguras % das colunas de impressao de um CSS. */
function somaColunasPrint(css, marcador) {
  const trecho = css.slice(css.indexOf(marcador));
  return [...trecho.matchAll(/col\.[\w-]+ \{ width: ([\d.]+)%; \}/g)]
    .reduce((total, m) => total + Number(m[1]), 0);
}

test("periodo 26->25: virada de ano, referencia e inicio invalido", () => {
  assert.deepEqual(periodoPontoPorInicio("2026-12-26"),
    { inicio: "2026-12-26", fim: "2027-01-25", referencia: "2027-01" });
  assert.deepEqual(periodoPontoPorInicio("2026-11-26"),
    { inicio: "2026-11-26", fim: "2026-12-25", referencia: "2026-12" });
  for (const invalido of ["2026-12-25", "2026-12-01", "2026-13-26", "", null]) {
    assert.equal(periodoPontoPorInicio(invalido), null, String(invalido));
  }
});

test("periodo da data: dia 25 fecha, dia 26 abre (inclusive janeiro)", () => {
  assert.equal(periodoPontoDaData("2026-12-25").inicio, "2026-11-26");
  assert.equal(periodoPontoDaData("2026-12-26").inicio, "2026-12-26");
  assert.equal(periodoPontoDaData("2027-01-01").inicio, "2026-12-26");
  assert.equal(periodoPontoDaData("2027-01-25").fim, "2027-01-25");
  assert.equal(periodoPontoDaData("2027-01-26").inicio, "2027-01-26");
  assert.equal(periodoPontoDaData(new Date(2026, 11, 28)).inicio, "2026-12-26");
  const periodo = periodoPontoPorInicio("2026-12-26");
  assert.equal(dataNoPeriodoPonto("2026-12-26", periodo), true);
  assert.equal(dataNoPeriodoPonto("2027-01-25", periodo), true);
  assert.equal(dataNoPeriodoPonto("2026-12-25", periodo), false);
  assert.equal(dataNoPeriodoPonto("2027-01-26", periodo), false);
});

test("estoque publico: titulo com a base do token e imprimir no canto", () => {
  const html = ler("src/html/estoque-publico.html");
  const js = ler("src/js/estoque-publico.js");
  const css = ler("src/css/estoque-publico.css");
  assert.ok(html.includes('id="tituloEstoque"'));
  assert.ok(html.includes('id="btnImprimirEstoque"'));
  assert.ok(html.includes("disabled"), "imprimir so libera apos carregar");
  assert.ok(js.includes("dados.base_codigo || dados.baseCodigo"));
  assert.ok(js.includes("`Estoque de EPI - ${base}`"));
  assert.ok(js.includes("document.title = titulo"));
  assert.ok(js.includes("window.print()"));
  assert.match(css, /\.topo-modulo \{[^}]*display: flex/);
  assert.match(css, /\.btn-imprimir \{[^}]*margin-left: auto/);
  /* Impressao clara retrato, sem coluna quebrada, botao fora. */
  const print = css.slice(css.indexOf("@media print"));
  assert.match(print, /@page \{ size: A4 portrait; margin: 10mm; \}/);
  assert.match(print, /table-layout: fixed/);
  assert.match(print, /\.btn-imprimir, portal-footer/);
  assert.match(print, /background: #fff !important/);
  assert.match(print, /thead \{ display: table-header-group; \}/);
  assert.ok(!print.includes("overflow-wrap: anywhere"));
  /* 12+30+12+(11x3)+13 = 100 */
  assert.equal(somaColunasPrint(css, "@media print") + 22, 100);
  assert.match(css, /html\[data-tema="escuro"\] \.tabela-estoque/);
});

test("ponto: seletor de inicio dia 26, fim exibido, lista/historico por periodo", () => {
  const html = ler("src/html/ponto.html");
  const js = ler("src/js/ponto.js");
  assert.ok(html.includes('type="date" id="filtroPeriodoInicio"'));
  assert.ok(html.includes('type="date" id="historicoPeriodoInicio"'));
  assert.ok(html.includes('id="periodoSelecionadoTexto"'));
  assert.ok(html.includes('id="historicoPeriodoTexto"'));
  assert.ok(html.includes("Início do período (dia 26)"));
  assert.ok(!html.includes("filtroMes") && !html.includes("historicoMes"));
  assert.ok(!js.includes("filtroMes") && !js.includes("historicoMes"));
  assert.ok(js.includes("periodoPontoDaData(new Date())"), "padrao = periodo de hoje");
  assert.ok(js.includes("dataNoPeriodoPonto(l.dataISO, periodo)"));
  assert.ok(js.includes("`/ponto/lancamentos?inicio=${periodo.inicio}&fim=${periodo.fim}`"));
  assert.ok(!js.includes("/ponto/lancamentos?mes="), "historico nao usa mes calendario");
  assert.ok(js.includes("o período do Ponto sempre começa no dia 26"));
  assert.ok(js.includes("ponto-espelho.html?mes=${encodeURIComponent(periodo.referencia)}"));
  assert.ok(js.includes("Período: ${isoParaBRPonto(periodo.inicio)} a ${isoParaBRPonto(periodo.fim)}"));
});

test("PDF Daily e Ponto: retrato claro, colunas fixas somando 100%", () => {
  const dailyJs = ler("src/js/daily-update.js");
  const dailyCss = ler("src/css/daily-update.css");
  const pontoJs = ler("src/js/ponto.js");
  const pontoCss = ler("src/css/ponto.css");
  assert.ok(dailyJs.includes('class="tabela-historico-daily-print"'));
  assert.ok(dailyJs.includes("<colgroup>"));
  assert.ok(pontoJs.includes('class="tabela-historico-ponto-print"'));
  for (const css of [dailyCss, pontoCss]) {
    const print = css.slice(css.indexOf("@media print"));
    assert.match(print, /@page \{ size: A4 portrait; margin: 10mm; \}/);
    assert.match(print, /table-layout: fixed/);
    assert.match(print, /background: #fff !important/);
    assert.match(print, /thead \{ display: table-header-group; \}/);
    assert.match(print, /break-inside: avoid/);
    assert.ok(!print.includes("overflow-wrap: anywhere"));
  }
  assert.equal(somaColunasPrint(dailyCss, ".tabela-historico-daily-print"), 100);
  /* Ponto: 13+35+13 nas regras; hora-dia e numero repetem no colgroup. */
  assert.equal(somaColunasPrint(pontoCss, ".tabela-historico-ponto-print") + 39, 100);
});

test("sem alert/confirm/prompt nativos nos arquivos da etapa", () => {
  for (const arquivo of [
    "src/js/estoque-publico.js", "src/js/ponto.js", "src/js/daily-update.js",
  ]) {
    assert.ok(!/\b(alert|confirm|prompt)\s*\(/.test(ler(arquivo)), arquivo);
  }
});
