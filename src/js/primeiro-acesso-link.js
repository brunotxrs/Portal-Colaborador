// Link compartilhavel de primeiro acesso.
// O codigo vai no fragmento (#), que o navegador nao envia ao servidor,
// evitando registro em logs. Nada e guardado em storage.
export function montarLinkPrimeiroAcesso({ base, matricula, codigoAtivacao }) {
  const url = new URL("../../index.html", window.location.href);
  const params = new URLSearchParams({
    base: String(base || "").trim(),
    matricula: String(matricula || "").trim(),
    codigo: String(codigoAtivacao || "").trim(),
  });
  url.hash = `primeiro-acesso?${params.toString()}`;
  return url.toString();
}

export function lerLinkPrimeiroAcesso() {
  const hash = window.location.hash || "";
  if (!hash.startsWith("#primeiro-acesso?")) return null;
  const params = new URLSearchParams(hash.slice("#primeiro-acesso?".length));
  const dados = {
    base: (params.get("base") || "").trim(),
    matricula: (params.get("matricula") || "").trim(),
    codigoAtivacao: (params.get("codigo") || "").trim(),
  };
  // Limpa o fragmento da barra de enderecos/historico visivel apos ler.
  window.history.replaceState({}, "", window.location.pathname + window.location.search);
  return dados.base && dados.matricula && dados.codigoAtivacao ? dados : null;
}

export async function compartilharPrimeiroAcesso({ nome, base, matricula, codigoAtivacao }) {
  const link = montarLinkPrimeiroAcesso({ base, matricula, codigoAtivacao });
  const texto = `Olá, ${nome}! Seu acesso ao Portal do Colaborador foi liberado.\n\n` +
    `Clique no link abaixo: sua base, matrícula e código de ativação já estarão preenchidos. ` +
    `Você só precisa criar sua senha para acessar.\n\n${link}\n\n` +
    `O link vale por 48 horas e é pessoal — não compartilhe com outra pessoa.`;
  if (navigator.share) {
    try {
      await navigator.share({ title: "Portal do Colaborador — Primeiro acesso", text: texto });
      return "compartilhado";
    } catch (err) {
      if (err && err.name === "AbortError") return "cancelado";
    }
  }
  await navigator.clipboard.writeText(texto);
  return "copiado";
}
