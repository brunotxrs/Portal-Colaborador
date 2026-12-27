/* Ajustes 27/12/2026: noturno completo + modal desktop.
   - Caixa de envio/spinner com fundo escuro no noturno
     (era branca com texto claro: "Enviando relatorio..." ilegivel).
   - tfoot (TOTAL DO PERIODO) escuro no noturno, ambar FDS mantido.
   - Modal de Configuracoes largo so no desktop >=1024px. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/css/global.css", import.meta.url), "utf8");

test("noturno: envio, mensagens, tfoot e avisos legiveis", () => {
  assert.match(css, /html\[data-tema="escuro"\] \.portal-envio-caixa/);
  assert.match(css, /html\[data-tema="escuro"\] \.mensagem\.erro \{\s*background: #2a1718/);
  assert.match(css, /html\[data-tema="escuro"\] \.mensagem\.sucesso \{\s*background: #12291c/);
  assert.match(css, /html\[data-tema="escuro"\] \.historico-tabela tfoot td/);
  assert.match(css, /historico-fds \{ background: #4a3d10; color: #ffe9a8; \}/);
  /* Impressao protegida: varredura noturna so em tela */
  assert.ok(css.includes("@media screen {\n  /* Avisos, spinner"));
});

test("desktop: modal de Configuracoes largo so >=1024px", () => {
  const bloco = css.slice(css.indexOf("DESKTOP: MODAIS LARGOS"));
  assert.match(bloco, /@media screen and \(min-width: 64rem\)/);
  assert.match(bloco, /\.modal-box\.modal-configuracoes \{ max-width: 44rem; \}/);
  /* Fora da media desktop nao ha regra nova de modal largo */
  const antes = css.slice(0, css.indexOf("DESKTOP: MODAIS LARGOS"));
  assert.ok(!antes.includes("modal-configuracoes { max-width: 44rem"));
});
