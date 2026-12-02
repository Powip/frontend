"use client";

import { prorratearGastos } from "@/app/administracion/_lib/resultados";
import { useContext } from "react";
import { AuthContext } from "@/contexts/AuthContext";
import { useAdminGastos } from "@/hooks/useAdminQueries";
import { type EstadoPublicidad, publicidadTotal, usePublicidadConectadaDe } from "./publicidad";

export interface PublicidadDelPeriodo {
  /** Lo que restan Administración y el Panel; null mientras carga, si falló o si no se pidió. */
  total: number | null;
  /** Consumo de Meta/TikTok (null = sin dato). */
  conectada: number | null;
  /** Gastos › Publicidad prorrateado (null = sin dato). */
  gastos: number | null;
  estadoConectada: EstadoPublicidad;
  /** Meta/TikTok con días sin importar: el consumo puede ser mayor. */
  faltanDias: boolean;
  /** Gasto en otras monedas, que no se suma. */
  otrasMonedas: string[];
  cargando: boolean;
  error: boolean;
}

/**
 * La publicidad del periodo con la regla de Administración (FEAT-34): consumo conectado + Gastos › Publicidad
 * prorrateado por los días de cada mes. `activa: false` no pide nada (sin permiso de costos o con un filtro que
 * la publicidad no puede repartir).
 */
export function usePublicidadDelPeriodo(
  desde: string,
  hasta: string,
  { activa }: { activa: boolean },
): PublicidadDelPeriodo {
  // Sin `AuthProvider` (p. ej. el Panel en pruebas) no hay sesión: no se pide nada y queda «cargando».
  const auth = useContext(AuthContext)?.auth ?? null;
  // Un rango vacío («hasta» antes de «desde») apaga la lectura de Meta/TikTok.
  const conectada = usePublicidadConectadaDe(auth, desde, activa ? hasta : "");
  const gastosQ = useAdminGastos(
    activa ? (auth?.company?.id ?? "") : "",
    desde,
    hasta,
    auth?.accessToken ?? "",
  );

  if (!activa) {
    return {
      total: null,
      conectada: null,
      gastos: null,
      estadoConectada: conectada.estado,
      faltanDias: false,
      otrasMonedas: [],
      cargando: false,
      error: false,
    };
  }
  const cargando = conectada.estado === "cargando" || gastosQ.isLoading;
  const error = !!gastosQ.error;
  const gastos =
    gastosQ.data && !error ? prorratearGastos(gastosQ.data, desde, hasta).publicidad : null;
  return {
    total: cargando || gastos === null ? null : publicidadTotal(conectada.monto, gastos),
    conectada: conectada.monto,
    gastos,
    estadoConectada: conectada.estado,
    faltanDias: conectada.diasFaltantes > 0 || conectada.cobertura === "partial",
    otrasMonedas: conectada.otrasMonedas,
    cargando,
    error,
  };
}
