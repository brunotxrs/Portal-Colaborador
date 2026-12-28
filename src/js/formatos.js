/* Formatos puros compartilhados (sem DOM): data-somente-dia,
   data/hora de instante real e equivalencia minutos -> horas.
   ui.js reexporta as datas p/ as telas importarem de um lugar so. */

/* Data-somente-dia (coluna DATE da API: 'YYYY-MM-DD' ou o ISO
   meia-noite UTC que o pg serializava): inverte os pedacos SEM
   passar por Date, entao o fuso do aparelho nunca mostra um dia
   antes (09/12 lancado nao vira 08/12 em UTC-4/UTC-3).
   Aceita tambem 'DD/MM/YYYY' (devolve igual) e devolve o valor
   original quando nao reconhece, p/ nao apagar texto da tela. */
export function formatarDataSomenteDia(valor) {
  if (valor === null || valor === undefined || valor === "") return "";
  const texto = String(valor).trim();
  const iso = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const [, ano, mes, dia] = iso;
    if (Number(mes) >= 1 && Number(mes) <= 12
        && Number(dia) >= 1 && Number(dia) <= 31) {
      return `${dia}/${mes}/${ano}`;
    }
    return texto;
  }
  const br = texto.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[1]}/${br[2]}/${br[3]}`;
  return texto;
}

/* 'YYYY-MM-DD' p/ <input type=date>, a partir de ISO ou BR,
   sem passar por Date (nunca um dia antes). */
export function dataSomenteDiaISO(valor) {
  const br = formatarDataSomenteDia(valor).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return br ? `${br[3]}-${br[2]}-${br[1]}` : "";
}

/* Instante real (criado_em, concluido_em...): ai sim e data/hora
   de verdade e o fuso certo e o do aparelho (ou o informado,
   ex.: America/Manaus p/ bater com o filtro do historico Daily).
   Invalido/vazio devolve "" em vez de "Invalid Date". */
export function formatarDataHoraLocal(valor, opcoes = {}) {
  if (valor === null || valor === undefined || valor === "") return "";
  const data = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(data.getTime())) return "";
  return data.toLocaleString("pt-BR", opcoes);
}

export function formatarDataLocal(valor, opcoes = {}) {
  if (valor === null || valor === undefined || valor === "") return "";
  const data = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(data.getTime())) return "";
  return data.toLocaleDateString("pt-BR", opcoes);
}

/* Equivalencia ao vivo dos inputs (min) da ADM Jornadas:
   120 -> "2 horas", 480 -> "8 horas", 90 -> "1h30",
   60 -> "1 hora", 45 -> "45 min", vazio/invalido -> "". */
export function formatarEquivalenciaMinutos(valor) {
  if (valor === null || valor === undefined || String(valor).trim() === "") return "";
  const minutos = Number(valor);
  if (!Number.isFinite(minutos) || minutos < 0) return "";
  const total = Math.round(minutos);
  const horas = Math.floor(total / 60);
  const resto = total % 60;
  if (horas === 0) return `${resto} min`;
  if (resto === 0) return horas === 1 ? "1 hora" : `${horas} horas`;
  return `${horas}h${String(resto).padStart(2, "0")}`;
}

/* Periodo do Ponto/cartao: sempre comeca no dia 26 e termina no
   dia 25 do mes seguinte (26/12/2026 a 25/01/2027 na virada de
   ano). Conta so com os pedacos do texto ISO, sem Date/fuso, p/
   data-somente-dia nunca cair um dia antes. "referencia" e o
   mes/ano do fim (dia 25): e o que espelho e API ja esperam em
   ?mes=/periodoReferencia. Inicio fora do dia 26 -> null. */
export function periodoPontoPorInicio(inicioISO) {
  const m = String(inicioISO || "").trim().match(/^(\d{4})-(\d{2})-26$/);
  if (!m) return null;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  if (mes < 1 || mes > 12) return null;
  const anoFim = mes === 12 ? ano + 1 : ano;
  const mesFim = mes === 12 ? 1 : mes + 1;
  const mmFim = String(mesFim).padStart(2, "0");
  return {
    inicio: `${m[1]}-${m[2]}-26`,
    fim: `${anoFim}-${mmFim}-25`,
    referencia: `${anoFim}-${mmFim}`,
  };
}

/* Periodo 26->25 que contem a data: dia >= 26 abre periodo novo
   no proprio mes; dia <= 25 pertence ao periodo aberto no mes
   anterior (janeiro -> inicio 26/12 do ano anterior). Aceita
   texto ISO data-somente-dia ou Date (componentes locais). */
export function periodoPontoDaData(data) {
  let ano; let mes; let dia;
  if (data instanceof Date) {
    if (Number.isNaN(data.getTime())) return null;
    ano = data.getFullYear(); mes = data.getMonth() + 1; dia = data.getDate();
  } else {
    const m = String(data || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    ano = Number(m[1]); mes = Number(m[2]); dia = Number(m[3]);
    if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  }
  let anoInicio = ano; let mesInicio = mes;
  if (dia < 26) {
    mesInicio = mes === 1 ? 12 : mes - 1;
    anoInicio = mes === 1 ? ano - 1 : ano;
  }
  return periodoPontoPorInicio(
    `${anoInicio}-${String(mesInicio).padStart(2, "0")}-26`);
}

/* Lancamento dentro do periodo, comparando o texto ISO
   data-somente-dia (nunca o mes calendario). */
export function dataNoPeriodoPonto(dataISO, periodo) {
  if (!periodo) return false;
  const data = String(dataISO || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(data)
    && data >= periodo.inicio && data <= periodo.fim;
}
