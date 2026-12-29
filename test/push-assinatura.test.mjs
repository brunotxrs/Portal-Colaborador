import test from "node:test";
import assert from "node:assert/strict";
import { assinarPushComRetry } from "../src/js/push-assinatura.js";

function registroFalso({ falhas = 0, existente = null } = {}) {
  const chamadas = { subscribe: 0, unsubscribe: 0, update: 0 };
  return {
    chamadas,
    async update() { chamadas.update++; },
    pushManager: {
      async subscribe() {
        chamadas.subscribe++;
        if (chamadas.subscribe <= falhas) {
          throw new Error("Registration failed - push service error");
        }
        return { endpoint: "https://push.exemplo/nova" };
      },
      async getSubscription() {
        return existente
          ? { endpoint: existente, async unsubscribe() { chamadas.unsubscribe++; return true; } }
          : null;
      },
    },
  };
}

test("push: sucesso de primeira nao mexe em assinatura existente", async () => {
  const r = registroFalso({ existente: "https://push.exemplo/antiga" });
  const a = await assinarPushComRetry(r, { userVisibleOnly: true });
  assert.equal(a.endpoint, "https://push.exemplo/nova");
  assert.deepEqual(r.chamadas, { subscribe: 1, unsubscribe: 0, update: 0 });
});

test("push: falha com assinatura antiga remove, atualiza e tenta de novo", async () => {
  const r = registroFalso({ falhas: 1, existente: "https://push.exemplo/antiga" });
  const a = await assinarPushComRetry(r, { userVisibleOnly: true });
  assert.equal(a.endpoint, "https://push.exemplo/nova");
  assert.deepEqual(r.chamadas, { subscribe: 2, unsubscribe: 1, update: 1 });
});

test("push: falha sem assinatura existente atualiza e tenta uma vez mais", async () => {
  const r = registroFalso({ falhas: 1 });
  const a = await assinarPushComRetry(r, { userVisibleOnly: true });
  assert.equal(a.endpoint, "https://push.exemplo/nova");
  assert.deepEqual(r.chamadas, { subscribe: 2, unsubscribe: 0, update: 1 });
});

test("push: falhando duas vezes lanca o erro original", async () => {
  const r = registroFalso({ falhas: 2, existente: "https://push.exemplo/antiga" });
  await assert.rejects(
    assinarPushComRetry(r, { userVisibleOnly: true }),
    /Registration failed - push service error/);
  assert.equal(r.chamadas.subscribe, 2);
});
