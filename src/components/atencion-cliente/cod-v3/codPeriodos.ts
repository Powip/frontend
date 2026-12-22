/** Periodos de los reportes COD: días de Lima (UTC−5) en texto `aaaa-mm-dd`. El servidor acepta hasta 92. */
export interface PeriodoCod { desde: string; hasta: string }
export type PeriodoId = "hoy" | "7" | "15" | "mes" | "mesant";

const DIA_MS = 86_400_000;
const MAX_DIAS = 92;
export const PERIODOS: { id: PeriodoId; nombre: string }[] = [
  { id: "hoy", nombre: "Hoy" }, { id: "7", nombre: "7 días" }, { id: "15", nombre: "15 días" }, { id: "mes", nombre: "Este mes" }, { id: "mesant", nombre: "Mes anterior" },
];

const texto = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const numero = (dia: string) => Date.parse(`${dia}T00:00:00Z`);
export const hoyLima = (ahora: Date) => texto(ahora.getTime() - 5 * 3_600_000);

/** Mes completo `aaaa-mm`; el mes en curso llega hasta hoy. */
export function periodoDelMes(mes: string, hoy: string): PeriodoCod {
  const [a, m] = mes.split("-").map(Number);
  const fin = texto(Date.UTC(a, m, 0));
  return { desde: `${mes}-01`, hasta: fin > hoy ? hoy : fin };
}
export function mesAnterior(mes: string, atras = 1) {
  const [a, m] = mes.split("-").map(Number);
  return texto(Date.UTC(a, m - 1 - atras, 1)).slice(0, 7);
}
export function nombreMes(mes: string) {
  const nombre = new Intl.DateTimeFormat("es-PE", { month: "long", timeZone: "UTC" }).format(numero(`${mes}-01`));
  return `${nombre[0].toUpperCase()}${nombre.slice(1)} ${mes.slice(0, 4)}`;
}

export function periodoDe(id: PeriodoId, hoy: string): PeriodoCod {
  const mes = hoy.slice(0, 7);
  if (id === "mes") return periodoDelMes(mes, hoy);
  if (id === "mesant") return periodoDelMes(mesAnterior(mes), hoy);
  return { desde: texto(numero(hoy) - (id === "hoy" ? 0 : Number(id) - 1) * DIA_MS), hasta: hoy };
}

export const diaCorto = (dia: string) => dia.split("-").reverse().join("/");
export const etiquetaPeriodo = (p: PeriodoCod) => (p.desde === p.hasta ? diaCorto(p.desde) : `${diaCorto(p.desde)} – ${diaCorto(p.hasta)}`);

export function errorDeRango({ desde, hasta }: PeriodoCod): string | null {
  if (!desde || !hasta) return "Elige las dos fechas.";
  if (hasta < desde) return "La fecha final no puede ser anterior a la inicial.";
  return (numero(hasta) - numero(desde)) / DIA_MS >= MAX_DIAS ? `Elige un rango de hasta ${MAX_DIAS} días.` : null;
}

export const pct = (parte: number, total: number) => `${total ? Math.round((parte / total) * 100) : 0}%`;

/** `null` = no se puede saber: falta un costo o la publicidad. No se inventa un margen. */
export function rentabilidad(ingreso: number, costo: number | null, publicidad: number | null) {
  const bruto = costo === null ? null : redondear(ingreso - costo);
  return { bruto, neto: bruto === null || publicidad === null ? null : redondear(bruto - publicidad) };
}
export const redondear = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
