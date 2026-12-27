/* Excluir lancamento do colaborador (27/12/2026): lixeira em
   TODO dia raiz (comum P1/P2, Remanejar, Freelance, Ajuste),
   nunca no dia destino; confirmacao em modal proprio. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (c) => readFileSync(new URL(`../${c}`, import.meta.url), "utf8");

test("lixeira em todo lancamento raiz, sem depender da acao extra", () => {
  const js = ler("src/js/ponto.js");
  assert.ok(js.includes("${!l.origemId\n        ? '<button type=\"button\" class=\"btn-icone btn-excluir-ponto\""));
  assert.ok(!js.includes('["Remanejar", "Freelance", "AJUSTE NECESSÁRIO"].includes(l.acaoExtra)'),
    "condicao antiga que escondia a lixeira do lancamento comum saiu");
  assert.ok(js.includes('aria-label="Excluir lançamento"'));
});

test("confirmacao em modal proprio e DELETE da origem", () => {
  const js = ler("src/js/ponto.js");
  const trecho = js.slice(js.indexOf('div.querySelector(".btn-excluir-ponto")'),
    js.indexOf("container.appendChild(div)"));
  assert.ok(trecho.includes('confirmarModal("Excluir lançamento"'));
  assert.ok(trecho.includes("method: \"DELETE\""));
  assert.ok(!/\b(alert|confirm|prompt)\s*\(/.test(trecho));
});

test("aviso do operador diz que ele exclui os proprios lancamentos", () => {
  const js = ler("src/js/ponto.js");
  assert.ok(js.includes("Você pode excluir seus próprios lançamentos na lixeira"));
});

test("lixeira legivel no noturno (btn-icone global)", () => {
  const css = ler("src/css/global.css");
  assert.match(css, /html\[data-tema="escuro"\] \.btn-icone\{background:#1a2b4c/);
});
