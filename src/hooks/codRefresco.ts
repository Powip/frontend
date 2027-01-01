import type { Query } from "@tanstack/react-query";

const MAXIMO_MS = 3 * 60_000;
const SIN_DATOS_MS = 60_000;
/** Las pantallas que abren juntas no preguntan todas en el mismo segundo. */
const REPARTO_MS = 5_000;

/**
 * Cada cuánto se vuelve a pedir algo de Gestión COD. Si está fallando, espera tanto como lleva fallando (hasta 3 minutos): un servidor con
 * problemas no recibe además todas las pantallas insistiendo. Con la pestaña del navegador oculta, React Query no pide nada.
 */
export const cadaCuanto = (cadaMs: number) => ({ state }: Pick<Query, "state">): number => {
  const { dataUpdatedAt, errorUpdatedAt, status } = state;
  if (status !== "error") return cadaMs + (dataUpdatedAt % REPARTO_MS);
  const espera = dataUpdatedAt ? Math.min(MAXIMO_MS, Math.max(cadaMs, errorUpdatedAt - dataUpdatedAt)) : Math.max(cadaMs, SIN_DATOS_MS);
  return espera + (errorUpdatedAt % REPARTO_MS);
};

/** El estado HTTP de un error, si lo hubo. */
export const estadoHttp = (error: unknown) => (error as { response?: { status?: number } } | null)?.response?.status;
