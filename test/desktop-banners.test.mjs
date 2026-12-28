/* Etapa 3 (27/12/2026): desktop fase 1 + banners.
   Prova estrutural de que celular/tablet nao mudam: toda regra
   desktop vive dentro de @media screen and (min-width: 64rem)
   (ou 80rem p/ Home 3 colunas) — removidos esses blocos, nao
   sobra nenhum seletor/valor do shell desktop no CSS. */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const ler = (caminho) => readFileSync(new URL(`../${caminho}`, import.meta.url), "utf8");

/* Remove blocos @media screen and (min-width: 64rem|80rem) { ... }
   contando chaves, e devolve o CSS restante + os blocos removidos. */
function separarDesktop(css) {
  const marcador = /@media screen and \(min-width: (?:64|80)rem\) \{/g;
  let restante = "";
  const blocos = [];
  let ultimo = 0;
  let achado;
  while ((achado = marcador.exec(css)) !== null) {
    restante += css.slice(ultimo, achado.index);
    let profundidade = 1;
    let i = marcador.lastIndex;
    while (i < css.length && profundidade > 0) {
      if (css[i] === "{") profundidade += 1;
      else if (css[i] === "}") profundidade -= 1;
      i += 1;
    }
    assert.equal(profundidade, 0, "bloco desktop sem fechar chave");
    blocos.push(css.slice(achado.index, i));
    ultimo = i;
    marcador.lastIndex = i;
  }
  restante += css.slice(ultimo);
  return { restante, blocos };
}

test("desktop fase 1: regras so dentro de min-width 64rem/80rem (mobile/tablet intocaveis)", () => {
  const index = separarDesktop(ler("src/css/index.css"));
  const global = separarDesktop(ler("src/css/global.css"));

  assert.equal(index.blocos.length, 2, "index.css: bloco 64rem + bloco 80rem");
  assert.equal(global.blocos.length, 2, "global.css: bloco 64rem fase 1 + bloco 64rem modal/configuracoes desktop");
  const desktopIndex = index.blocos.join("\n");
  const desktopGlobal = global.blocos.join("\n");

  /* Fora da media query desktop nao sobra nada do shell novo */
  assert.ok(!/(?<![\d.])15rem/.test(index.restante), "index.css fora do desktop: 15rem");
  for (const trecho of ["Portal do Colaborador\";", "data-nav=\"sair\""]) {
    assert.ok(!index.restante.includes(trecho), `index.css fora do desktop: ${trecho}`);
  }
  assert.ok(!/(?<![\d.])75rem/.test(global.restante), "global.css fora do desktop: 75rem");
  assert.ok(!global.restante.includes("body > .wrapper"), "global.css fora do desktop: .wrapper");

  /* Sidebar: mesmo menu reposicionado, 240px, Sair no rodape */
  assert.match(desktopIndex, /\.nav-inferior \{[^}]*width: 15rem/);
  assert.match(desktopIndex, /\.nav-inferior \{[^}]*flex-direction: column/);
  assert.match(desktopIndex, /\.nav-item\[data-nav="sair"\] \{ margin-top: auto; \}/);
  assert.match(desktopIndex, /body\.com-nav-inferior \{\s*padding-left: 15rem/);
  /* Conteudo largo + Home 2/3 colunas + Acoes 4 colunas */
  assert.match(desktopIndex, /max-width: 80rem/);
  assert.match(desktopIndex, /#secaoAcoes \.menu-cards \{\s*grid-template-columns: repeat\(4,/);
  assert.match(desktopIndex, /repeat\(3, minmax\(0, 1fr\)\)/);
  /* Modulos largos 1200px sem tocar acordeao/impressao */
  assert.match(desktopGlobal, /body > \.wrapper \{\s*max-width: 75rem/);
  assert.ok(!/admin-card|details|\.card\b/.test(desktopGlobal), "acordeao fora do desktop global");
  assert.ok(!/@media print/.test(desktopIndex + desktopGlobal), "impressao intocada");
  /* Tema noturno das regras novas nos dois arquivos */
  assert.match(desktopIndex, /html\[data-tema="escuro"\] \.nav-inferior/);
  assert.match(desktopGlobal, /html\[data-tema="escuro"\] body > \.wrapper \.btn-voltar/);
});

test("banners WebP referenciados e PNG orfaos/JPEG removidos", () => {
  for (const [pagina, banner] of [
    ["src/html/epi.html", "banner-epi.webp"],
    ["src/html/ponto.html", "banner-ponto.webp"],
    ["src/html/rpc.html", "banner-rpc.webp"],
    ["src/html/admin.html", "banner-admin.webp"],
  ]) {
    assert.ok(ler(pagina).includes(`../assets/img/${banner}`), `${pagina} -> ${banner}`);
    assert.ok(existsSync(new URL(`../src/assets/img/${banner}`, import.meta.url)), banner);
  }
  for (const removido of [
    "epi.png", "ponto.png", "rpc.png", "login.png",
    "banner-epi.jpeg", "banner-ponto.jpeg", "banner-rpc.jpeg",
  ]) {
    assert.ok(!existsSync(new URL(`../src/assets/img/${removido}`, import.meta.url)), removido);
  }
});

test("service worker v11 com banners no app shell e arquivos existentes", () => {
  const sw = ler("service-worker.js");
  assert.ok(sw.includes('"portal-shell-v12"'));
  for (const banner of ["banner-admin.webp", "banner-epi.webp", "banner-ponto.webp", "banner-rpc.webp"]) {
    assert.ok(sw.includes(`"./src/assets/img/${banner}"`), banner);
    assert.ok(existsSync(new URL(`../src/assets/img/${banner}`, import.meta.url)), banner);
  }
});
