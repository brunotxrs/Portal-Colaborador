import { CONFIG } from "./config.js";
import { escapeHTML, mostrarMensagem, formatarDataHoraLocal } from "./ui.js";

async function carregar() {
  const token = new URLSearchParams(window.location.search).get("t") || "";
  const corpo = document.getElementById("corpoEstoque");
  try {
    const res = await fetch(`${CONFIG.API_BASE}/publico/estoque?t=${encodeURIComponent(token)}`);
    const dados = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(dados.mensagem || "Link inválido ou expirado. Peça um novo link ao líder da base.");
    document.getElementById("atualizadoEm").textContent =
      "Atualizado em " + formatarDataHoraLocal(dados.atualizadoEm);
    corpo.innerHTML = dados.epis.length
      ? dados.epis.map((e) => `<tr><td>${escapeHTML(e.codigo)}</td><td>${escapeHTML(e.nome)}</td>
          <td>${escapeHTML(e.ca)}</td><td class="col-centro">${escapeHTML(e.retiradas ?? 0)}</td><td class="col-centro">${escapeHTML(e.devolucoes ?? 0)}</td><td class="col-centro">${escapeHTML(e.estoqueAtual)}</td><td>${escapeHTML(e.status)}</td></tr>`).join("")
      : '<tr><td colspan="7">Nenhum EPI cadastrado nesta base.</td></tr>';
  } catch (err) {
    corpo.innerHTML = '<tr><td colspan="7">Não foi possível carregar o estoque.</td></tr>';
    mostrarMensagem("mensagem", "❌ " + err.message, "erro");
  }
}
carregar();
