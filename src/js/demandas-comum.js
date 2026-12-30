/* Formato comum das demandas (Suas Demandas / Daily / aviso).
   Contrato API:
   - POST   /daily-update/demandas        { itemId, colaboradorIds[] } (líder)
             -> { demandas: [...criadas], jaDirecionados: [...] }
   - GET    /demandas/minhas              -> { demandas: [...] }
   - GET    /daily-update/demandas        -> { demandas: [...] } (líder)
   - GET    /home/programacoes            -> { programacoes: [{ navio, os,
             servico, status, eta, etb, etc, eta_rotulo, etb_rotulo,
             executores: [{ nome, perfil }] }] }
   - PATCH  /demandas/:id/concluir
   - PATCH  /demandas/:id/nao-concluir    { motivo }
   - PATCH  /demandas/:id/redirecionar    { colaboradorIds[] } (líder,
             pendente; conjunto final de executores da OS)
   - DELETE /demandas/:id                 (líder, pendente)
   Os campos abaixo aceitam camelCase e snake_case para não
   quebrar a tela se a API nomear um campo de outro jeito;
   o relatório de entrega lista o que foi assumido. */

export function listaDemandas(dados) {
  if (Array.isArray(dados)) return dados;
  if (Array.isArray(dados?.demandas)) return dados.demandas;
  if (Array.isArray(dados?.itens)) return dados.itens;
  return [];
}

function texto(...valores) {
  for (const valor of valores) {
    if (valor !== undefined && valor !== null && String(valor).trim() !== "") {
      return String(valor).trim();
    }
  }
  return "";
}

export function normalizarDemanda(bruta = {}) {
  const statusBruto = texto(bruta.status, bruta.situacao).toUpperCase();
  const concluida = /CONCLU|ATENDID|REALIZAD|FINALIZAD/.test(statusBruto)
    && !/NAO|NÃO/.test(statusBruto);
  const naoConcluida = /NAO|NÃO/.test(statusBruto)
    || statusBruto === "CANCELADA" || statusBruto === "CANCELADO";
  return {
    id: bruta.id ?? bruta.demandaId ?? bruta.demanda_id ?? null,
    itemId: bruta.itemId ?? bruta.item_id ?? bruta.moldeId ?? bruta.molde_id
      ?? bruta.osId ?? bruta.os_id ?? null,
    navio: texto(bruta.navio, bruta.nomeNavio, bruta.vessel),
    os: texto(bruta.os, bruta.osEqt, bruta.os_eqt),
    servico: texto(bruta.servico, bruta.atividade, bruta.service),
    cliente: texto(bruta.cliente, bruta.client),
    porto: texto(bruta.porto, bruta.local, bruta.place),
    eta: texto(bruta.eta, bruta.ata),
    etb: texto(bruta.etb, bruta.atb),
    etc: texto(bruta.etc, bruta.ets),
    status: statusBruto || "PENDENTE",
    pendente: !concluida && !naoConcluida,
    concluida,
    naoConcluida,
    motivo: texto(bruta.motivo, bruta.motivoNaoConclusao, bruta.motivo_nao_conclusao,
      bruta.motivoNaoAtendido, bruta.motivo_nao_atendido),
    colaboradorId: bruta.colaboradorId ?? bruta.colaborador_id ?? bruta.usuarioId
      ?? bruta.usuario_id ?? null,
    colaboradorNome: texto(bruta.colaboradorNome, bruta.colaborador_nome,
      bruta.nomeColaborador, bruta.colaborador?.nome, bruta.usuario?.nome),
    direcionadoPorNome: texto(bruta.direcionadoPorNome, bruta.direcionado_por_nome,
      bruta.liderNome, bruta.lider_nome),
    criadoEm: texto(bruta.criadoEm, bruta.criado_em, bruta.createdAt, bruta.created_at),
    concluidoEm: texto(bruta.concluidoEm, bruta.concluido_em, bruta.finalizadoEm,
      bruta.finalizado_em),
  };
}

/* Data do Daily ("26/12/2026 AM", "26/12", ISO) -> Date à meia-noite
   local, ou null. Sem ano: assume o ano corrente, ajustando a
   virada de ano (dezembro visto em janeiro e vice-versa). */
export function dataDailyParaDia(valor, referencia = new Date()) {
  const s = String(valor || "").trim();
  if (!s || s === "-") return null;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const m = s.match(/(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{2,4}))?/);
  if (!m) return null;
  const dia = Number(m[1]);
  const mes = Number(m[2]);
  if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return null;
  let ano = m[3] ? (Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]))
    : referencia.getFullYear();
  if (!m[3] && mes < referencia.getMonth() + 1 - 6) ano += 1;
  if (!m[3] && mes > referencia.getMonth() + 1 + 6) ano -= 1;
  const data = new Date(ano, mes - 1, dia);
  return Number.isNaN(data.getTime()) ? null : data;
}

export function hojeMeiaNoite(referencia = new Date()) {
  return new Date(referencia.getFullYear(), referencia.getMonth(), referencia.getDate());
}

/* FUNCAO UNICA da regra data+hora (update, Home e badges):
   estimado cujo dia+hora ja passou vira actual — ETA->ATA,
   ETB->ATB, ETC->ATC. Com hora no texto, compara o instante
   (ETA hoje 05:54 gerado as 14:00 ja e ATA). Sem hora, so vira
   actual quando o dia inteiro passou; hoje sem hora mantem E*,
   sem cravar fato que a fonte nao deu. Rotulo actual gravado
   no molde e mantido. */
export function dataHoraDaily(valor, referencia = new Date()) {
  const dia = dataDailyParaDia(valor, referencia);
  if (!dia) return null;
  const s = String(valor || "");
  const hora = s.match(/(\d{1,2}):(\d{2})/);
  if (hora) {
    let h = Number(hora[1]);
    const periodo = s.match(/\b(AM|PM)\b/i)?.[1]?.toUpperCase();
    if (periodo === "PM" && h < 12) h += 12;
    if (periodo === "AM" && h === 12) h = 0;
    return { instante: new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), h, Number(hora[2])), temHora: true };
  }
  return { instante: dia, temHora: false };
}

export function rotuloDataProgramacao(campo, valor, rotuloGravado, referencia = new Date()) {
  const gravado = String(rotuloGravado || "").toUpperCase();
  if (gravado === "ATA" || gravado === "ATB" || gravado === "ATC") return gravado;
  const dh = dataHoraDaily(valor, referencia);
  const venceu = dh && (dh.temHora
    ? referencia > dh.instante
    : hojeMeiaNoite(referencia) > dh.instante);
  if (venceu) return { ETA: "ATA", ETB: "ATB", ETC: "ATC" }[campo] || campo;
  return campo;
}

/* Status efetivo: AWAITING/WAITING so vira LOADING/DISCHARGING
   quando o ETB virou ATB pela regra acima. A operacao vem do
   servico; sem sinal claro, mantem o status gravado. */
export function statusEfetivoProgramacao(item, referencia = new Date()) {
  const status = String(item?.status || "").trim().toUpperCase();
  if (status !== "AWAITING" && status !== "WAITING") return item?.status || "";
  if (rotuloDataProgramacao("ETB", item?.etb, item?.etb_rotulo, referencia) !== "ATB") {
    return item?.status || "";
  }
  const servico = String(item?.servico || "").toUpperCase();
  if (/DISCHARG|DESCARGA|OFF HIRE/.test(servico)) return "DISCHARGING";
  if (/LOAD|CARREG|ON HIRE/.test(servico)) return "LOADING";
  return item?.status || "";
}

/* Conclusão só depois de passar o dia do ETC (hoje > dia do ETC).
   Sem ETC legível, devolve null: quem decide é a API. */
export function podeConcluirDemanda(demanda, referencia = new Date()) {
  const etc = dataDailyParaDia(demanda?.etc, referencia);
  if (!etc) return null;
  return hojeMeiaNoite(referencia) > etc;
}

/* Chave unica de ordem por ETA/ATA (Home, Suas Demandas, aviso
   do bonequinho e molde do Daily): data mais proxima primeiro,
   com ETB e ETC de reserva quando nao ha ETA/ATA; sem data
   legivel vai para o fim. Hora do texto ("30/12 18:00", "AM")
   desempata dentro do mesmo dia. */
function minutosDoTextoData(valor) {
  const s = String(valor || "");
  const hora = s.match(/(\d{1,2}):(\d{2})/);
  if (hora) {
    let h = Number(hora[1]);
    const periodo = s.match(/\b(AM|PM)\b/i)?.[1]?.toUpperCase();
    if (periodo === "PM" && h < 12) h += 12;
    if (periodo === "AM" && h === 12) h = 0;
    return h * 60 + Number(hora[2]);
  }
  const periodo = s.match(/\b(AM|PM)\b/i)?.[1]?.toUpperCase();
  return periodo === "PM" ? 12 * 60 : 0;
}

export function chaveOrdemProgramacao(item, referencia = new Date()) {
  for (const campo of ["eta", "etb", "etc"]) {
    const dia = dataDailyParaDia(item?.[campo], referencia);
    if (dia) return dia.getTime() + minutosDoTextoData(item[campo]) * 60000;
  }
  return Number.POSITIVE_INFINITY;
}

/* Pendentes primeiro; dentro de cada grupo, ETA/ATA mais
   proxima primeiro (sem data no fim), depois navio/OS. */
export function ordenarDemandas(demandas, referencia = new Date()) {
  const peso = (d) => (d.pendente ? 0 : 1);
  return [...demandas].sort((a, b) =>
    peso(a) - peso(b)
    || chaveOrdemProgramacao(a, referencia) - chaveOrdemProgramacao(b, referencia)
    || String(a.navio || "").localeCompare(String(b.navio || ""))
    || String(a.os || "").localeCompare(String(b.os || "")));
}

export function rotuloStatusDemanda(demanda) {
  if (demanda.concluida) return "✅ Concluída";
  if (demanda.naoConcluida) return "❌ Não concluída";
  return "⏳ Pendente";
}
