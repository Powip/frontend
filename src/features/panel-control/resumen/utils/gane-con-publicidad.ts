import type { PublicidadDelPeriodo } from "@/features/publicidad/usePublicidadDelPeriodo";
import type { PanelQuery } from "../../shared/models/panel-query.model";
import type { ResumenGane } from "../models/resumen.model";

export interface GaneMostrado {
  ganancia: number;
  margen: number | null;
  /** null = antes de publicidad. */
  publicidad: number | null;
  nota: string | null;
  cargando: boolean;
}

/**
 * Filtros que la publicidad y los gastos fijos (de toda la empresa) no pueden repartir: la misma regla que
 * `gastosNoSeReparten` del servidor.
 */
export function filtraDimension(query: PanelQuery): boolean {
  return !!(
    query.canal ||
    query.entrada ||
    query.cobro ||
    query.zona ||
    query.asesor ||
    query.tienda
  );
}

/**
 * «Gané» = la ganancia del servidor (antes de publicidad) − la publicidad de Administración (FEAT-34).
 * Si el servidor ya trae la publicidad, se respeta.
 */
export function ganeConPublicidad(
  gane: ResumenGane,
  publicidad: PublicidadDelPeriodo | null,
  conFiltro: boolean,
): GaneMostrado {
  if (gane.publicidad !== null) {
    return {
      ganancia: gane.ganancia,
      margen: gane.margen,
      publicidad: gane.publicidad,
      nota: null,
      cargando: false,
    };
  }
  const antes = { ganancia: gane.ganancia, margen: gane.margen, publicidad: null, cargando: false };
  if (conFiltro) {
    return {
      ...antes,
      nota: "Antes de publicidad: no se reparte por canal, zona, asesora ni tienda",
    };
  }
  if (!publicidad || publicidad.cargando) return { ...antes, nota: null, cargando: true };
  if (publicidad.total === null) {
    return { ...antes, nota: "Antes de publicidad: no se pudo leer la publicidad" };
  }
  const ganancia = gane.ganancia - publicidad.total;
  const cobrado = gane.entregado + (gane.envioCobrado ?? 0);
  return {
    ganancia,
    margen: cobrado > 0 ? ganancia / cobrado : null,
    publicidad: publicidad.total,
    nota: null,
    cargando: false,
  };
}
