// FEAT-37 T5-7 — junta las páginas del historial de las dos fuentes (ms-subscription y ms-auth), cada una con su cursor.
// Cada servidor ordena por `created_at desc, id desc` y pagina con `before=<createdAt,id>`: lo que todavía no se pidió
// de una fuente viene siempre después de lo último que se trajo de ella. Por eso solo se muestra lo que ya no puede
// quedar detrás de algo sin pedir, y «Cargar más» pide solo a la fuente que frena (no se pierde ni se repite nada).

import type { AdminAction } from "./types";

export type FuenteHistorial = AdminAction["source"];

export interface PaginasDeFuente {
  fuente: FuenteHistorial;
  /** Todo lo traído de esa fuente, página tras página. */
  acciones: AdminAction[];
  /** El servidor mandó `nextCursor`: quedan más en esa fuente. */
  hayMas: boolean;
}

export interface HistorialMezclado {
  /** Lo que ya se puede mostrar, lo más nuevo primero. */
  visibles: AdminAction[];
  /** Las fuentes a las que «Cargar más» tiene que pedir la página siguiente; vacío = no hay más. */
  siguientes: FuenteHistorial[];
}

const ISO = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})?$/;

/**
 * Una clave de tiempo que se compara como texto: «yyyy-MM-ddTHH:mm:ss.fffffffff» en UTC. Hace falta porque Jackson manda
 * los instantes sin los ceros del final («…:00Z», «…:00.12Z», «…:00.123456Z») y comparados tal cual «.» queda antes que
 * «Z». Conserva los microsegundos (Postgres los guarda; `Date` no). Sin zona = UTC.
 */
export function claveDeTiempo(iso: string): string {
  const m = ISO.exec(iso);
  if (!m) return iso;
  const [, base, fraccion = "", zona = "Z"] = m;
  const decimales = fraccion.padEnd(9, "0");
  if (zona === "Z" || zona === "+00:00" || zona === "-00:00") return `${base}.${decimales}`;
  const utc = new Date(`${base}${zona}`).toISOString().slice(0, 19);
  return `${utc}.${decimales}`;
}

/**
 * El orden de los dos servidores: `createdAt` y después `id`, de mayor a menor. Negativo = `a` va antes. Los `id` son UUID
 * en minúsculas: Postgres los compara byte a byte, igual que el texto.
 */
export function compararAcciones(a: AdminAction, b: AdminAction): number {
  const ta = claveDeTiempo(a.createdAt);
  const tb = claveDeTiempo(b.createdAt);
  if (ta !== tb) return ta > tb ? -1 : 1;
  const ia = a.id.toLowerCase();
  const ib = b.id.toLowerCase();
  if (ia !== ib) return ia > ib ? -1 : 1;
  // Mismo instante y mismo id en las dos fuentes (no debería pasar): un orden fijo.
  return a.source === b.source ? 0 : a.source === "suscripciones" ? -1 : 1;
}

/**
 * Mezcla lo traído de cada fuente. La «frontera» es lo último traído de cada fuente que todavía tiene más; se muestra
 * hasta la frontera más nueva (inclusive): nada sin pedir puede ir antes. «Cargar más» pide a la(s) fuente(s) cuya última
 * fila es esa frontera; las demás esperan con lo que ya trajeron.
 */
export function mezclarHistorial(fuentes: PaginasDeFuente[]): HistorialMezclado {
  const vistas = new Set<string>();
  const todas: AdminAction[] = [];
  for (const f of fuentes) {
    for (const a of f.acciones) {
      // Una página que se volvió a pedir no repite filas.
      const clave = `${a.source}:${a.id}`;
      if (vistas.has(clave)) continue;
      vistas.add(clave);
      todas.push(a);
    }
  }
  todas.sort(compararAcciones);

  const ultimas = fuentes
    .filter((f) => f.hayMas && f.acciones.length > 0)
    .map((f) => ({ fuente: f.fuente, ultima: [...f.acciones].sort(compararAcciones).at(-1) as AdminAction }));
  if (ultimas.length === 0) return { visibles: todas, siguientes: [] };

  const frontera = ultimas.reduce((mas, f) => (compararAcciones(f.ultima, mas.ultima) < 0 ? f : mas)).ultima;
  return {
    visibles: todas.filter((a) => compararAcciones(a, frontera) <= 0),
    siguientes: ultimas.filter((f) => compararAcciones(f.ultima, frontera) === 0).map((f) => f.fuente),
  };
}
