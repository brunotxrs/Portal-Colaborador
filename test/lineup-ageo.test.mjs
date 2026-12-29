import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../src/html/daily-update.html', import.meta.url), 'utf8');
const js = readFileSync(new URL('../src/js/daily-update.js', import.meta.url), 'utf8');

test('Daily tem botao Buscar line-up Ageo com previa e confirmacao', () => {
  assert.match(html, /id="btnBuscarLineupAgeo"/);
  assert.match(html, /Buscar line-up Ageo/);
  assert.match(js, /lineup-ageo\/buscar/);
  assert.match(js, /lineup-ageo\/aplicar/);
  assert.match(js, /Prévia do line-up Ageo/);
  assert.match(js, /Aplicar no molde/);
  // confirmacao em modal proprio, nunca nativo
  assert.doesNotMatch(js, /\b(alert|confirm|prompt)\s*\(/);
});
