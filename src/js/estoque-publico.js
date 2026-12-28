import { CONFIG } from "./config.js";
import { escapeHTML, mostrarMensagem, formatarDataHoraLocal } from "./ui.js";

/* Estoque publico (link do token): o titulo traz o codigo da base
   dona do token (ex.: "Estoque de EPI - EQT-ITA"), que a API devolve
   em base_codigo/baseCodigo. API antiga sem o campo: titulo sem a
   base, sem quebrar a consulta. Imprimir fica no canto do topo e
   so libera depois de carregar (nunca imprime folha vazia/erro). */
let estoqueCarregado = false;

function aplicarTituloBase(dados) {
  const base = String(dados.base_codigo || dados.baseCodigo || "").trim();
  const titulo = base ? `Estoque de EPI - ${base}` : "Estoque de EPI";
  document.getElementById("tituloEstoque").textContent = `🦺 ${titulo}`;
  document.title = titulo;
  document.querySelector("portal-footer")?.setAttribute("titulo", titulo);
}

async function carregar() {
  const token = new URLSearchParams(window.location.search).get("t") || "";
  const corpo = document.getElementById("corpoEstoque");
  const btnImprimir = document.getElementById("btnImprimirEstoque");
  try {
    const res = await fetch(`${CONFIG.API_BASE}/publico/estoque?t=${encodeURIComponent(token)}`);
    const dados = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(dados.mensagem || "Link inválido ou expirado. Peça um novo link ao líder da base.");
    aplicarTituloBase(dados);
    document.getElementById("atualizadoEm").textContent =
      "Atualizado em " + formatarDataHoraLocal(dados.atualizadoEm);
    corpo.innerHTML = dados.epis.length
      ? dados.epis.map((e) => `<tr><td>${escapeHTML(e.codigo)}</td><td>${escapeHTML(e.nome)}</td>
          <td>${escapeHTML(e.ca)}</td><td class="col-centro">${escapeHTML(e.retiradas ?? 0)}</td><td class="col-centro">${escapeHTML(e.devolucoes ?? 0)}</td><td class="col-centro">${escapeHTML(e.estoqueAtual)}</td><td>${escapeHTML(e.status)}</td></tr>`).join("")
      : '<tr><td colspan="7">Nenhum EPI cadastrado nesta base.</td></tr>';
    estoqueCarregado = true;
    if (btnImprimir) btnImprimir.disabled = false;
  } catch (err) {
    estoqueCarregado = false;
    if (btnImprimir) btnImprimir.disabled = true;
    corpo.innerHTML = '<tr><td colspan="7">Não foi possível carregar o estoque.</td></tr>';
    mostrarMensagem("mensagem", "❌ " + err.message, "erro");
  }
}

document.getElementById("btnImprimirEstoque")?.addEventListener("click", () => {
  if (!estoqueCarregado) {
    mostrarMensagem("mensagem",
      "❌ Aguarde o estoque carregar para imprimir. Se o link falhou, peça um novo link ao líder da base.",
      "erro");
    return;
  }
  window.print();
});
carregar();
