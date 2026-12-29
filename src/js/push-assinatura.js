/* Assinatura push com uma nova tentativa:
   "Registration failed - push service error" costuma ser assinatura
   antiga/quebrada presa no aparelho (ex.: service worker trocado).
   Se a primeira tentativa falhar e houver assinatura existente,
   remove essa assinatura, atualiza o registro e tenta uma vez mais.
   Sem assinatura existente, atualiza o registro e tenta uma vez mais
   mesmo assim. Falhando de novo, lança o segundo erro. */
export async function assinarPushComRetry(registro, opcoes) {
  try {
    return await registro.pushManager.subscribe(opcoes);
  } catch (primeiroErro) {
    const existente = await registro.pushManager
      .getSubscription().catch(() => null);
    if (existente) await existente.unsubscribe().catch(() => false);
    if (typeof registro.update === "function") {
      await registro.update().catch(() => {});
    }
    try {
      return await registro.pushManager.subscribe(opcoes);
    } catch {
      throw primeiroErro;
    }
  }
}
