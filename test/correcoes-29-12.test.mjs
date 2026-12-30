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

test('SW v19', () => {
  assert.match(ler('service-worker.js'), /portal-shell-v19/);
});

test('card TST fecha a conta: itens cadastrados, zerados, criticos e OK', () => {
  const js = ler('src/js/tst.js');
  assert.match(js, /itens cadastrados/);
  assert.doesNotMatch(js, /EPI\(s\) no estoque/);
  assert.match(js, /zerado\(s\)/);
  assert.match(js, /crítico\(s\)/);
  assert.match(js, /\$\{ok\} OK/);
});

function carregarDailyCorrecoes() {
  const daily = ler('src/js/daily-update.js');
  const nucleo = daily.slice(daily.indexOf('const APELIDOS'),
    daily.indexOf('/* ===== Tela ===== */'));
  const parser = daily.slice(daily.indexOf('// __PARSER_PROGRAMACAO_INICIO__'),
    daily.indexOf('// __PARSER_PROGRAMACAO_FIM__'));
  const fabrica = new Function('naviosMolde', 'dataDailyParaDia', 'hojeMeiaNoite',
    nucleo + '\n' + parser + '\nreturn { linhasProgramacaoDoTexto };');
  return fabrica([], () => null, () => new Date());
}

test("Daily: OS-CLIENT quebrado 2026- 1769 junta so numero-hifen-numero", () => {
  const { linhasProgramacaoDoTexto } = carregarDailyCorrecoes();
  /* Linha real de Bruno (29/12/2026). */
  const real = linhasProgramacaoDoTexto(
    "SEATECH MV JAGUAR ON HIRE BUNKER AND CONDITION SURVEY 2812W54/2026/SSM 2026- 1769");
  assert.equal(real.length, 1);
  assert.equal(real[0].cliente, "SEATECH");
  assert.equal(real[0].navio, "JAGUAR");
  assert.equal(real[0].servico, "ON HIRE BUNKER AND CONDITION SURVEY");
  assert.equal(real[0].os, "2812W54/2026/SSM");
  assert.equal(real[0].osCliente, "2026-1769");
  assert.equal(real[0].local, "");
  /* Com LOCAL/STATUS depois: 1769 nao cai dentro do LOCAL. */
  const completa = linhasProgramacaoDoTexto(
    "SEATECH MV JAGUAR ON HIRE BUNKER AND CONDITION SURVEY 2812W54/2026/SSM 2026- 1769 HERMASA II Aguardando");
  assert.equal(completa[0].osCliente, "2026-1769");
  assert.equal(completa[0].local, "HERMASA II");
  assert.equal(completa[0].statusProgramacao, "Aguardando");
  /* Linha normal sem espaco: nada muda. */
  const normal = linhasProgramacaoDoTexto(
    "SEATECH MV JAGUAR DRAFT SURVEY 2812W54/2026/SSM 2026-1769 HERMASA II Aguardando");
  assert.equal(normal[0].osCliente, "2026-1769");
  assert.equal(normal[0].local, "HERMASA II");
  assert.equal(normal[0].cliente, "SEATECH");
  /* Palavra depois do hifen/espaco NAO junta com a coluna vizinha. */
  const palavra = linhasProgramacaoDoTexto(
    "SEATECH MV JAGUAR DRAFT SURVEY 2812W54/2026/SSM 2026- HERMASA II Aguardando");
  assert.equal(palavra[0].osCliente, "2026-");
  assert.equal(palavra[0].local, "HERMASA II");
});

test('RPC relatorio: Reembolso repete valor negativo no CAIXA; positivo/zero no CAIXA', () => {
  const js = ler('src/js/rpc-relatorio.js');
  const ini = js.indexOf('function linhasSaldoRpc');
  const trecho = js.slice(ini, js.indexOf('function renderizarRelatorio'));
  const fmtNum = (v) => v.toFixed(2).replace('.', ',');
  const linhasSaldoRpc = new Function('fmtNum', trecho + '; return linhasSaldoRpc;')(fmtNum);
  assert.deepEqual(linhasSaldoRpc(-170.55), { label: 'Reembolso', valor: 'R$ 170,55', caixa: '-R$ 170,55' });
  assert.deepEqual(linhasSaldoRpc(170.55), { label: 'Extorno', valor: '', caixa: 'R$ 170,55' });
  assert.deepEqual(linhasSaldoRpc(0), { label: 'Extorno', valor: '', caixa: 'R$ 0,00' });
});
