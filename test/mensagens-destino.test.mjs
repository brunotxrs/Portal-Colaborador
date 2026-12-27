import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ler = (caminho) => readFileSync(new URL(`../${caminho}`, import.meta.url), "utf8");

test("ADM tem card Falar com desenvolvedor fechado, assuntos padrao e envio DESENVOLVEDOR", () => {
  const html = ler("src/html/admin.html");
  assert.match(html, /data-card="falar-desenvolvedor"/);
  assert.match(html, /Falar com desenvolvedor/);
  // Card nasce fechado no acordeao (sem classe open, aria-expanded false).
  assert.doesNotMatch(html, /admin-card open" data-card="falar-desenvolvedor"/);
  for (const assunto of ["EPI", "RPC", "PONTO", "DEMANDAS", "Outros"]) {
    assert.match(html, new RegExp(`<option value="${assunto}">`));
  }
  const js = ler("src/js/admin.js");
  assert.match(js, /destino: "DESENVOLVEDOR"/);
  assert.match(js, /msgFalarDesenvolvedor/);
});

test("colaborador envia destino LIDER (card Mensagens e modal do operador)", () => {
  assert.match(ler("src/js/mensagens.js"), /destino: "LIDER"/);
  assert.match(ler("src/js/ui.js"), /destino: "LIDER"/);
});

test("Master mostra mensagens dos lideres e tem notificacoes push", () => {
  const html = ler("src/html/master.html");
  assert.match(html, /Mensagens dos líderes/);
  assert.doesNotMatch(html, /Mensagens dos colaboradores/);
  assert.match(html, /id="btnAtivarPush"/);
  assert.match(ler("src/js/master.js"), /Nenhuma mensagem de líder/);
});

test("sem alert/confirm/prompt nativo nos arquivos de mensagens", () => {
  for (const arquivo of ["src/js/admin.js", "src/js/master.js",
    "src/js/mensagens.js", "src/js/ui.js", "src/js/notificacoes-card.js"]) {
    assert.doesNotMatch(ler(arquivo), /\b(alert|confirm|prompt)\s*\(/, arquivo);
  }
});
