import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../src/html/daily-update.html', import.meta.url), 'utf8');
const js = readFileSync(new URL('../src/js/daily-update.js', import.meta.url), 'utf8');

test('Daily tem botao Buscar manobras PROA com previa e confirmacao', () => {
  assert.match(html, /id="btnBuscarManobrasProa"/);
  assert.match(html, /Buscar manobras PROA \(ZP-02\)/);
  assert.match(js, /manobras-proa\/buscar/);
  assert.match(js, /manobras-proa\/aplicar/);
  assert.match(js, /Prévia das manobras PROA/);
  assert.match(js, /CLIENT não muda — prevalece o da Programação/);
  // confirmacao em modal proprio, nunca nativo
  assert.doesNotMatch(js, /\b(alert|confirm|prompt)\s*\(/);
});
