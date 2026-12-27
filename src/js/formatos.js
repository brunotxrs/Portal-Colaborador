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
