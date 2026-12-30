import test from "node:test";
import assert from "node:assert/strict";
import { rotuloDataProgramacao, statusEfetivoProgramacao } from "../src/js/demandas-comum.js";

const ref = new Date(2026, 11, 30, 14, 0);
test("ETA hoje 05:54 gerado as 14:00 vira ATA (data+hora)", () => {
  assert.equal(rotuloDataProgramacao("ETA", "30/12/2026 05:54", null, ref), "ATA");
  assert.equal(rotuloDataProgramacao("ETA", "30/12/2026 18:00", null, ref), "ETA");
  assert.equal(rotuloDataProgramacao("ETC", "30/12/2026 05:54", null, ref), "ATC");
});
test("sem hora: hoje mantem E*, dia passado vira actual", () => {
  assert.equal(rotuloDataProgramacao("ETB", "01/01/2027", null, ref), "ETB");
  assert.equal(rotuloDataProgramacao("ETB", "30/12/2026", null, ref), "ETB");
  assert.equal(rotuloDataProgramacao("ETB", "29/12/2026", null, ref), "ATB");
});
test("AWAITING so vira operacao quando ETB vira ATB", () => {
  const base = { status: "AWAITING", servico: "DRAFT SURVEY INITIAL" };
  assert.equal(statusEfetivoProgramacao({ ...base, etb: "30/12/2026 18:00" }, ref), "AWAITING");
  assert.equal(statusEfetivoProgramacao({ ...base, servico: "OFF HIRE BUNKER", etb: "30/12/2026 07:00" }, ref), "DISCHARGING");
  assert.equal(statusEfetivoProgramacao({ ...base, servico: "LOADING SUPERVISION", etb: "29/12/2026" }, ref), "LOADING");
});

import { readFileSync } from "node:fs";
test("sem HE, opcao Freelance e checkbox ficam desabilitados", () => {
  const js = readFileSync(new URL("../src/js/ponto.js", import.meta.url), "utf8");
  assert.match(js, /atualizarDisponibilidadeFreelance/);
  assert.match(js, /\["Freelance", "Remanejar"\]/);
  assert.match(js, /chkTodas\.disabled = semExtras/);
});
