import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const ler = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const htmls = ['index.html', ...readdirSync(new URL('../src/html', import.meta.url))
  .filter((f) => f.endsWith('.html')).map((f) => 'src/html/' + f)];

test('flash de tema: script inline antes do CSS em todas as paginas', () => {
  assert.ok(htmls.length >= 15);
  for (const h of htmls) {
    const s = ler(h);
    const iTema = s.indexOf('portalTema');
    const iCss = s.indexOf('rel="stylesheet"');
    assert.ok(iTema > -1, h + ' sem script de tema');
    assert.ok(iCss === -1 || iTema < iCss, h + ' tema depois do CSS');
    assert.match(s, /prefers-color-scheme: dark/);
  }
});

test('impressao clara so na folha: @media print escopado, sem trocar tema da tela', () => {
  const tema = ler('src/js/tema.js');
  assert.doesNotMatch(tema, /beforeprint/);
  assert.match(tema, /afterprint.*aplicarTema/);
  const tst = ler('src/css/tst.css');
  const print = tst.slice(tst.indexOf('@media print'));
  assert.match(print, /background: #fff !important/);
  // regra clara do body nao existe fora de @media print no tst.css
  const foraPrint = tst.slice(0, tst.indexOf('@media print'));
  assert.doesNotMatch(foraPrint, /body\s*\{[^}]*background: #fff/);
});

test('botoes Ageo/PROA so pra base ITA', () => {
  const html = ler('src/html/daily-update.html');
  assert.match(html, /id="buscasLineupPublico" class="hidden"/);
  const js = ler('src/js/daily-update.js');
  assert.match(js, /FONTES_LINEUP_POR_BASE = \{ "EQT-ITA": \["ageo", "proa"\] \}/);
  assert.match(js, /buscasLineupPublico.*classList\.remove\("hidden"\)/s);
});

test('SW v16', () => {
  assert.match(ler('service-worker.js'), /portal-shell-v16/);
});

test('card TST fecha a conta: itens cadastrados, zerados, criticos e OK', () => {
  const js = ler('src/js/tst.js');
  assert.match(js, /itens cadastrados/);
  assert.doesNotMatch(js, /EPI\(s\) no estoque/);
  assert.match(js, /zerado\(s\)/);
  assert.match(js, /crítico\(s\)/);
  assert.match(js, /\$\{ok\} OK/);
});
