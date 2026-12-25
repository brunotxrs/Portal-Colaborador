/* Direcionar / redirecionar demanda para um ou mais executores.
   Lista de checkboxes compartilhada pelo Daily Update (direcionar)
   e por Suas Demandas (redirecionar, conjunto final). O líder vem
   incluído na lista (GET /usuarios?incluirLider=1) e pode ser
   marcado como qualquer colaborador. */
import { escapeHTML } from "./ui.js";

export function ehLiderUsuario(usuario) {
  return /lider/.test(String(usuario?.perfil || usuario?.tipo || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase());
}

function detalhesExecutor(usuario) {
  const partes = [];
  if (ehLiderUsuario(usuario)) partes.push("líder");
  if (usuario.codigo) partes.push(`matrícula ${usuario.codigo}`);
  if (usuario.funcao) partes.push(usuario.funcao);
  return partes.join(" · ");
}

/* Renderiza um checkbox por usuário. idsMarcados vêm pré-marcados
   (já direcionados no direcionar; executores atuais no
   redirecionar) com o selo rotuloMarcado ao lado do nome. */
export function renderizarCheckboxesExecutores(container, usuarios, opcoes = {}) {
  const marcados = new Set((opcoes.idsMarcados || []).map(String));
  const rotuloMarcado = opcoes.rotuloMarcado || "";
  container.innerHTML = usuarios.map((u) => {
    const marcado = marcados.has(String(u.id));
    const detalhes = detalhesExecutor(u);
    return `<label class="executor-opcao">
      <input type="checkbox" value="${escapeHTML(u.id)}"
        data-nome="${escapeHTML(u.nome || "—")}"${marcado ? " checked" : ""}>
      <span class="executor-info">
        <span class="executor-nome">${escapeHTML(u.nome || "—")}</span>
        ${detalhes ? `<small>${escapeHTML(detalhes)}</small>` : ""}
      </span>
      ${marcado && rotuloMarcado
        ? `<span class="executor-selo">${escapeHTML(rotuloMarcado)}</span>` : ""}
    </label>`;
  }).join("");
}

export function checkboxesMarcados(container) {
  return [...container.querySelectorAll('input[type="checkbox"]:checked')];
}

/* Ids marcados, já convertidos para número quando forem numéricos
   (mesmo padrão que o select único usava). */
export function coletarIdsMarcados(container) {
  return checkboxesMarcados(container).map((input) =>
    /^\d+$/.test(input.value) ? Number(input.value) : input.value);
}

export function nomesMarcados(container) {
  return checkboxesMarcados(container)
    .map((input) => input.dataset.nome || "colaborador");
}

/* Nome de um item da resposta da API (id solto ou objeto com
   colaboradorId/nome), resolvido pela lista de usuários da base. */
export function nomeDoRetorno(item, usuarios = []) {
  if (item && typeof item === "object") {
    const nome = item.colaboradorNome || item.colaborador_nome
      || item.nome || item.colaborador?.nome || item.usuario?.nome;
    if (nome) return String(nome);
    const id = item.colaboradorId ?? item.colaborador_id
      ?? item.usuarioId ?? item.usuario_id ?? item.id;
    const usuario = usuarios.find((u) => String(u.id) === String(id));
    return usuario?.nome || "colaborador";
  }
  const usuario = usuarios.find((u) => String(u.id) === String(item));
  return usuario?.nome || "colaborador";
}
