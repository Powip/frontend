"use client";

/**
 * Objetivo diario de ventas por canal (Ventas › Control diario).
 *
 * FEAT-34 tanda 2: las metas por canal están en un solo lugar, la meta mensual de Panel de control › Configuración ›
 * Metas. Aquí se lee y se reparte por los días de cada mes (`objetivoDelDia`). El canal se compara con su clave
 * normalizada (`claveCanal`), así «LIVE TIKTOK» y «TIKTOK_LIVE» comparten meta; «Todos los canales» es la suma.
 * El objetivo diario que guardaba Administración (`panel_metas`, tipo `admin_objetivo_dia`, 0 filas) ya no se lee.
 *
 * Lo que quedó en el navegador (clave `powip:admin:objetivo-canal:<empresa>:<canal>`, versión anterior) solo se lee
 * para subirlo una vez (`leerObjetivo`, `ImportarNavegador`). La versión de antes de esa guardaba
 * `{ objetivoCpv, presupuestoMes, metaVentasMes }`: el CPV y el presupuesto se ignoran (D2) y la meta mensual se respeta
 * repartida por los días de cada mes.
 */

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { getCanalesFichas } from "@/features/panel-control/canales/sources/canales-fichas.source";
import { claveCanal } from "./canales";
import { useMetasDelPanel } from "./metaRetorno";
import { type DiaKey, diasDelMes, partes } from "./periodo";

/** Clave de «Todos los canales». En minúsculas: `claveCanal` siempre devuelve mayúsculas, así que no choca. */
export const TODOS_LOS_CANALES = "todos";

export interface ObjetivoCanal {
  /** Objetivo de ventas por día (S/), o null si no hay. */
  ventasDia: number | null;
  /** Meta mensual guardada por la versión anterior (solo lectura). */
  metaVentasMes: number | null;
}

export const OBJETIVO_VACIO: ObjetivoCanal = { ventasDia: null, metaVentasMes: null };

export function claveObjetivo(canal: string): string {
  return canal === TODOS_LOS_CANALES ? TODOS_LOS_CANALES : claveCanal(canal);
}

export function storageKeyObjetivo(companyId: string, canal: string): string {
  return `powip:admin:objetivo-canal:${companyId || "anon"}:${claveObjetivo(canal)}`;
}

const positivo = (valor: unknown): number | null => {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Lo guardado (de esta versión o de la anterior) llevado a la forma actual. */
export function normalizarObjetivo(valor: unknown): ObjetivoCanal {
  if (!valor || typeof valor !== "object") return OBJETIVO_VACIO;
  const v = valor as Record<string, unknown>;
  return { ventasDia: positivo(v.ventasDia), metaVentasMes: positivo(v.metaVentasMes) };
}

export function hayObjetivo(objetivo: ObjetivoCanal): boolean {
  return objetivo.ventasDia !== null || objetivo.metaVentasMes !== null;
}

/** Objetivo de ventas de un día: el diario, o la meta mensual anterior ÷ días de ese mes. */
export function objetivoDelDia(objetivo: ObjetivoCanal, dia: DiaKey): number | null {
  if (objetivo.ventasDia !== null) return objetivo.ventasDia;
  if (objetivo.metaVentasMes === null) return null;
  const [anio, mes] = partes(dia);
  return objetivo.metaVentasMes / diasDelMes(anio, mes);
}

/** Suma de los objetivos de varios días; null si no hay objetivo. */
export function objetivoDeDias(objetivo: ObjetivoCanal, dias: DiaKey[]): number | null {
  if (!hayObjetivo(objetivo)) return null;
  return dias.reduce((s, dia) => s + (objetivoDelDia(objetivo, dia) ?? 0), 0);
}

/** Avance contra el objetivo como fracción (1 = cumplido); null sin objetivo. */
export function avanceObjetivo(logrado: number, objetivo: number | null): number | null {
  return objetivo !== null && objetivo > 0 ? logrado / objetivo : null;
}

export function leerObjetivo(companyId: string, canal: string): ObjetivoCanal {
  if (typeof window === "undefined") return OBJETIVO_VACIO;
  try {
    const raw = window.localStorage.getItem(storageKeyObjetivo(companyId, canal));
    return raw ? normalizarObjetivo(JSON.parse(raw)) : OBJETIVO_VACIO;
  } catch {
    return OBJETIVO_VACIO;
  }
}

const PREFIJO_TEXTO = "txt:";

/**
 * Meta mensual de un canal de Administración con las metas por canal del Panel, cuyas claves son ids de ficha o
 * `txt:<canal>`. «Todos los canales» suma todas. Null si no hay ninguna.
 */
export function metaMensualDeCanal(
  porCanal: Record<string, number> | undefined,
  clavesDeFicha: ReadonlyMap<string, string>,
  canal: string,
): number | null {
  const buscada = claveObjetivo(canal);
  let total = 0;
  for (const [id, monto] of Object.entries(porCanal ?? {})) {
    const n = positivo(monto);
    if (n === null) continue;
    if (buscada !== TODOS_LOS_CANALES) {
      const texto = id.startsWith(PREFIJO_TEXTO) ? id.slice(PREFIJO_TEXTO.length) : clavesDeFicha.get(id);
      if (!texto || claveCanal(texto) !== buscada) continue;
    }
    total += n;
  }
  return total > 0 ? total : null;
}

/** Objetivo del canal: la meta mensual del Panel, para repartir por los días del mes (solo lectura). */
export function useObjetivoCanal(companyId: string, canal: string) {
  const metas = useMetasDelPanel();
  const porCanal = metas.data?.mensuales?.porCanal;
  const conFichas = Object.keys(porCanal ?? {}).some((id) => !id.startsWith(PREFIJO_TEXTO));
  const fichas = useQuery({
    queryKey: ["admin-canales-fichas", companyId],
    queryFn: () => getCanalesFichas(companyId),
    enabled: conFichas && !!companyId,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const claves = useMemo(
    () => new Map((fichas.data ?? []).map((ficha) => [ficha.id, ficha.clave] as const)),
    [fichas.data],
  );
  const metaVentasMes = metaMensualDeCanal(porCanal, claves, canal);
  return {
    objetivo: metaVentasMes === null ? OBJETIVO_VACIO : { ventasDia: null, metaVentasMes },
    cargado: !metas.isLoading && !fichas.isLoading,
    error: metas.error ?? fichas.error ?? null,
  };
}
