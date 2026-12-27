/* Etapa 1 (27/12/2026): historico CRU do Ponto no front.
   Entrada/saida hora+dia, selo lancamento original, dias
   atravessados, servico/navio e PDF claro. A lista principal
   (distribuicao P1/P2) nao muda. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (caminho) => readFileSync(new URL(`../${caminho}`, import.meta.url), "utf8");

test("historico usa historico_cru da API, nao P1/P2 distribuidos", () => {
  const js = ler("src/js/ponto.js");
  assert.ok(js.includes("historicoCru: l.historico_cru || null"));
  const historico = js.slice(js.indexOf("let historicoAtual"),
    js.indexOf("FERIADOS MANUAIS"));
  assert.ok(historico.includes("cru.jornadaMin"));
  assert.ok(historico.includes("cru.extrasMin"));
  assert.ok(historico.includes("cru.totalMin"));
  assert.ok(!historico.includes("min(l.p1) + min(l.p2), he = min(l.extras)"),
    "calculo antigo do historico saiu");
  /* So dia raiz entra; servico/navio continua na linha */
  assert.ok(historico.includes("!l.origemId"));
  assert.ok(historico.includes("l.servicoNavio"));
});

test("entrada/saida hora+dia, selo original, multi-dia e dias atravessados", () => {
  const js = ler("src/js/ponto.js");
  for (const trecho of [
    '"ENTRADA", "SAÍDA", "SERVIÇO / NAVIO", "JORNADA", "H. EXTRAS", "TOTAL"',
    "lançamento original",
    "multi-dia",
    "Atravessa",
    "diasAtravessados",
    "celulaHoraDiaHistorico(cru.entradaHora, cru.entradaISO)",
    "celulaHoraDiaHistorico(cru.saidaHora, cru.saidaISO)",
  ]) assert.ok(js.includes(trecho), trecho);
});

test("PDF do historico: botao, folha imprimivel e impressao clara", () => {
  const html = ler("src/html/ponto.html");
  const js = ler("src/js/ponto.js");
  const css = ler("src/css/ponto.css");
  assert.ok(html.includes('id="btnPdfHistorico"'));
  assert.ok(html.includes('id="historicoPontoPrint"'));
  assert.ok(js.includes("imprimirHistorico"));
  assert.ok(js.includes("window.print()"));
  assert.ok(css.includes("#historicoPontoPrint { display: none; }"));
  const print = css.slice(css.indexOf("#historicoPontoPrint { display: none; }"));
  assert.match(print, /@media print/);
  assert.match(print, /background: #fff !important/);
  assert.match(print, /\.wrapper, portal-footer, \.modal-overlay/);
  /* Selo legivel no noturno, so em tela */
  assert.match(css, /@media screen \{\s*\n\s*html\[data-tema="escuro"\] \.historico-selo/);
});

test("sem alert/confirm/prompt nativos no historico novo", () => {
  const js = ler("src/js/ponto.js");
  const historico = js.slice(js.indexOf("let historicoAtual"),
    js.indexOf("FERIADOS MANUAIS"));
  assert.ok(!/\b(alert|confirm|prompt)\s*\(/.test(historico));
  assert.ok(historico.includes('mostrarMensagem("mensagemHistorico"'));
});
