import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const admin = readFileSync(new URL('../src/css/admin.css', import.meta.url), 'utf8');
const daily = readFileSync(new URL('../src/css/daily-update.css', import.meta.url), 'utf8');
test('ajuste Bruno admin colaboradores so desktop >=64rem', () => {
  assert.match(admin, /@media \(min-width: 64rem\) \{\s*\.tabela-colaboradores th:nth-child\(1\)/);
  assert.doesNotMatch(admin, /@media \(min-width: 48rem\) \{\s*\.tabela-colaboradores/);
});
test('ajuste Bruno daily acoes so desktop >=64rem', () => {
  assert.match(daily, /@media \(min-width: 64rem\) \{\s*\.acoes \{[^}]*flex-wrap: nowrap/);
  assert.doesNotMatch(daily, /48rem/);
});
