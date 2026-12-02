import type { PublicidadDelPeriodo } from "@/features/publicidad/usePublicidadDelPeriodo";
import type { EstadoResultados } from "../models/resultado.model";

export interface ResultadoConPublicidad {
  /** Línea «Publicidad» de Administración; null si el servidor ya trae la suya (demo). */
  publicidad: { monto: number | null; nota: string | undefined } | null;
  ganancia: number | null;
  antesDePublicidad: boolean;
  parcial: boolean;
  utilidadOperativa: number | null;
}

const SIN_META_TIKTOK = new Set(["sin_permiso", "sin_servicio", "error"]);

/**
 * El estado de resultados del servidor (antes de publicidad) con la publicidad de Administración restada (FEAT-34):
 * la misma cifra que resta Administración. Con un filtro de dimensión, cargando o sin dato queda antes de publicidad.
 */
export function resultadoConPublicidad(
  er: EstadoResultados,
  pub: PublicidadDelPeriodo | null,
  conFiltro: boolean,
): ResultadoConPublicidad {
  const antes = (nota: string): ResultadoConPublicidad => ({
    publicidad: { monto: null, nota },
    ganancia: er.ganancia,
    antesDePublicidad: true,
    parcial: er.gananciaParcial,
    utilidadOperativa: er.utilidadOperativa,
  });
  if (er.publicidadDirecta !== null || er.publicidadGeneralEstimada !== null) {
    return {
      publicidad: null,
      ganancia: er.ganancia,
      antesDePublicidad: false,
      parcial: er.gananciaParcial,
      utilidadOperativa: er.utilidadOperativa,
    };
  }
  if (conFiltro)
    return antes("Pendiente: la publicidad no se reparte por canal, zona, asesora ni tienda");
  if (!pub || pub.cargando) return antes("Cargando la publicidad de Administración…");
  if (pub.total === null) return antes("No se pudo leer la publicidad de Administración");
  const total = pub.total;
  const faltaAlgo =
    er.entregasSinCosto > 0 || er.entregasSinFlete > 0 || er.entregasSinComision > 0;
  return {
    publicidad: {
      monto: total,
      nota: SIN_META_TIKTOK.has(pub.estadoConectada)
        ? "Solo Gastos › Publicidad: no se pudo leer Meta/TikTok"
        : undefined,
    },
    ganancia: er.ganancia === null ? null : er.ganancia - total,
    antesDePublicidad: false,
    parcial: er.gananciaParcial && faltaAlgo,
    utilidadOperativa: er.utilidadOperativa === null ? null : er.utilidadOperativa - total,
  };
}
