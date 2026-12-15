// FEAT-37 — fechas del superadmin, siempre en hora de Lima.
// Las fechas de ms-subscription llegan sin zona y ya son de Lima; las de ms-auth y ms-ventas son instantes.

const ZONA = "America/Lima";
const DIA_MS = 86_400_000;

const formatoDia = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" });
const formatoHora = new Intl.DateTimeFormat("es-PE", { timeZone: ZONA, hour: "2-digit", minute: "2-digit", hour12: false });

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const tieneZona = (valor: string) => /(?:Z|[+-]\d{2}:?\d{2})$/i.test(valor);

/** "yyyy-MM-dd" de Lima. Una fecha sin zona se toma tal cual. */
export function limaDay(valor: string): string {
  if (!tieneZona(valor)) return valor.slice(0, 10);
  return formatoDia.format(new Date(valor));
}

/** "yyyy-MM" de Lima. */
export function limaMonth(valor: string): string {
  return limaDay(valor).slice(0, 7);
}

/** Hoy en Lima. */
export function hoyLima(ahora: Date = new Date()): string {
  return formatoDia.format(ahora);
}

/** "2026-11" → "noviembre". */
export function monthName(mes: string): string {
  return MESES[Number(mes.slice(5, 7)) - 1] ?? mes;
}

/** "2026-11" → "noviembre 2026". */
export function monthLabel(mes: string): string {
  return `${monthName(mes)} ${mes.slice(0, 4)}`;
}

/** "2026-11" → "nov". */
export function monthShort(mes: string): string {
  return monthName(mes).slice(0, 3);
}

export function previousMonth(mes: string): string {
  const año = Number(mes.slice(0, 4));
  const m = Number(mes.slice(5, 7));
  return m === 1 ? `${año - 1}-12` : `${año}-${String(m - 1).padStart(2, "0")}`;
}

/** Suma días a un "yyyy-MM-dd". */
export function addDays(dia: string, n: number): string {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d) + n * DIA_MS).toISOString().slice(0, 10);
}

/** Días enteros de `desde` a `hasta` (dos "yyyy-MM-dd" de Lima); negativo si `hasta` es anterior. */
export function diasEntre(desde: string, hasta: string): number {
  const utc = (dia: string) => {
    const [a, m, d] = dia.split("-").map(Number);
    return Date.UTC(a, m - 1, d);
  };
  return Math.round((utc(hasta) - utc(desde)) / DIA_MS);
}

/** "dd-MM" o "dd-MM-yyyy" para tablas. */
export function diaCorto(dia: string | null | undefined, conAño = false): string {
  if (!dia) return "—";
  const d = limaDay(dia);
  return conAño ? `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}` : `${d.slice(8, 10)}-${d.slice(5, 7)}`;
}

/** Días desde un instante (con fracción). */
export function diasDesde(iso: string, ahora: Date): number {
  return (ahora.getTime() - new Date(iso).getTime()) / DIA_MS;
}

/**
 * Días enteros desde un instante: hacia abajo y sin pasar de 0, los mismos que dice `haceTexto` («hace 7 días»).
 * Lo que se mide en días enteros (Activa, Fría) usa esta cuenta para no contradecir lo que se lee al lado.
 */
export function diasEnteros(iso: string, ahora: Date): number {
  return Math.max(0, Math.floor(diasDesde(iso, ahora)));
}

/** "hace 2 h", "hace 5 meses", "nunca". */
export function haceTexto(iso: string | null | undefined, ahora: Date = new Date()): string {
  if (!iso) return "nunca";
  const minutos = Math.max(0, Math.floor((ahora.getTime() - new Date(iso).getTime()) / 60_000));
  if (minutos < 60) return `hace ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `hace ${horas} h`;
  const dias = diasEnteros(iso, ahora);
  if (dias < 30) return dias === 1 ? "hace 1 día" : `hace ${dias} días`;
  if (dias < 365) {
    const meses = Math.floor(dias / 30);
    return meses === 1 ? "hace 1 mes" : `hace ${meses} meses`;
  }
  const años = Math.floor(dias / 365);
  return años === 1 ? "hace 1 año" : `hace ${años} años`;
}

/** "14:32" en Lima. */
export function horaLima(fecha: Date): string {
  return formatoHora.format(fecha);
}
