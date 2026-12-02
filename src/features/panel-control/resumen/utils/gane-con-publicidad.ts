import { avisoPublicidad } from "@/features/publicidad/aviso-publicidad";
import type { PublicidadDelPeriodo } from "@/features/publicidad/usePublicidadDelPeriodo";
import { formatNumber } from "../../shared/utils/format";
import type { PanelQuery } from "../../shared/models/panel-query.model";
import type { ResumenGane } from "../models/resumen.model";

export interface GaneMostrado {
  ganancia: number;
  margen: number | null;
  /** null = antes de publicidad. */
  publicidad: number | null;
  nota: string | null;
  cargando: boolean;
  /** Falta costo, flete o comisión en alguna entrega: la cifra es un tope (la misma regla que Resultado). */
  parcial: boolean;
}

const faltantes = (gane: ResumenGane) => [
  { n: gane.entregasSinCosto, que: "sin costo cargado" },
  { n: gane.entregasSinFlete ?? 0, que: "sin flete informado" },
  { n: gane.entregasSinComision ?? 0, que: "sin comisión" },
];

/** «40 entregas sin flete informado: la cifra es un tope…», o null si no falta nada. */
export function avisoParcial(gane: ResumenGane): string | null {
  const partes = faltantes(gane)
    .filter((f) => f.n > 0)
    .map((f, i) =>
      i === 0
        ? `${formatNumber(f.n)} ${f.n === 1 ? "entrega" : "entregas"} ${f.que}`
        : `${formatNumber(f.n)} ${f.que}`,
    );
  if (partes.length === 0) return null;
  const lista =
    partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}`;
  return `${lista}: la cifra es un tope, no la ganancia final`;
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
  const parcial = faltantes(gane).some((f) => f.n > 0);
  if (gane.publicidad !== null) {
    return {
      ganancia: gane.ganancia,
      margen: gane.margen,
      publicidad: gane.publicidad,
      nota: null,
      cargando: false,
      parcial,
    };
  }
  const antes = {
    ganancia: gane.ganancia,
    margen: gane.margen,
    publicidad: null,
    cargando: false,
    parcial,
  };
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
    nota: avisoPublicidad(publicidad),
    cargando: false,
    parcial,
  };
}
