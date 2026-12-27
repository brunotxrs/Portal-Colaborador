import test from "node:test";
import assert from "node:assert/strict";
import {
  formatarDataSomenteDia, dataSomenteDiaISO, formatarEquivalenciaMinutos,
} from "../src/js/formatos.js";
import { ordenarDemandas, chaveOrdemProgramacao } from "../src/js/demandas-comum.js";

test("data-somente-dia nunca mostra um dia antes (fuso nao entra)", () => {
  // 09/12 lancado: ISO meia-noite UTC exibia 08/12 em UTC-4/UTC-3.
  assert.equal(formatarDataSomenteDia("2026-12-09T00:00:00.000Z"), "09/12/2026");
  assert.equal(formatarDataSomenteDia("2026-12-09"), "09/12/2026");
  assert.equal(formatarDataSomenteDia("09/12/2026"), "09/12/2026");
  assert.equal(formatarDataSomenteDia(""), "");
  assert.equal(dataSomenteDiaISO("2026-12-09T00:00:00.000Z"), "2026-12-09");
  assert.equal(dataSomenteDiaISO("09/12/2026"), "2026-12-09");
});

test("equivalencia minutos -> horas dos inputs da ADM Jornadas", () => {
  assert.equal(formatarEquivalenciaMinutos(120), "2 horas");
  assert.equal(formatarEquivalenciaMinutos(480), "8 horas");
  assert.equal(formatarEquivalenciaMinutos(600), "10 horas");
  assert.equal(formatarEquivalenciaMinutos(90), "1h30");
  assert.equal(formatarEquivalenciaMinutos(60), "1 hora");
  assert.equal(formatarEquivalenciaMinutos(45), "45 min");
  assert.equal(formatarEquivalenciaMinutos(""), "");
});

test("demandas: pendentes por ETA/ATA proxima -> distante, sem data no fim", () => {
  const referencia = new Date(2026, 11, 27);
  const demandas = [
    { navio: "ECO SPITFIRE", os: "2", eta: "30/12/2026", pendente: true },
    { navio: "SCYTHIA GRAECA II", os: "1", eta: "23/12/2026", pendente: true },
    { navio: "SEM DATA", os: "3", eta: "", pendente: true },
    { navio: "CONCLUIDA CEDO", os: "4", eta: "20/12/2026", pendente: false },
    { navio: "SO ETC", os: "5", eta: "", etc: "28/12/2026", pendente: true },
  ];
  assert.deepEqual(
    ordenarDemandas(demandas, referencia).map((d) => d.navio),
    ["SCYTHIA GRAECA II", "SO ETC", "ECO SPITFIRE", "SEM DATA", "CONCLUIDA CEDO"]);
  // Aviso do bonequinho destaca ordenarDemandas(novas)[0]: a mais proxima.
  assert.equal(ordenarDemandas(demandas.filter((d) => d.pendente), referencia)[0].navio,
    "SCYTHIA GRAECA II");
  assert.equal(chaveOrdemProgramacao({ eta: "" }, referencia), Number.POSITIVE_INFINITY);
});
