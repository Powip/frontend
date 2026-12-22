import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import {
  type ContextoCod, type FiltroLeadsCod, type FiltroLlamadasOps, type FiltroPeriodoCod, type FiltroResumenCod, getCierreCod, getContextoCod, getLeadsCod, getLlamadasOps, getLlamadasOpsActiva, getMovimientosCod, getResumenCod, getUpsellCod, presenciaCod,
} from "@/services/codService";

const CADA_MS = 20_000;
const LATIDO_MS = 60_000;
/** Los reportes leen todo el periodo: se refrescan más despacio que la Bandeja. */
const REPORTE_MS = 60_000;

/** Contexto de Gestión COD v3; `null` si la empresa no la tiene, mientras carga o si falla: se ve la pantalla de siempre. */
export function useContextoCod(): ContextoCod | null {
  const { auth } = useAuth();
  const { data } = useQuery({
    queryKey: ["cod-contexto", auth?.company?.id, auth?.user?.id],
    queryFn: ({ signal }) => getContextoCod(signal),
    enabled: !!auth?.accessToken,
    retry: false,
    staleTime: 5 * 60_000,
  });
  return data?.habilitado ? data : null;
}

export function useLeadsCod(filtro: FiltroLeadsCod) {
  return useQuery({
    queryKey: ["cod", "leads", filtro], queryFn: ({ signal }) => getLeadsCod(filtro, signal),
    refetchInterval: CADA_MS, placeholderData: keepPreviousData, retry: false,
  });
}

export function useResumenCod(filtro: FiltroResumenCod) {
  return useQuery({
    queryKey: ["cod", "resumen", filtro], queryFn: ({ signal }) => getResumenCod(filtro, signal),
    refetchInterval: CADA_MS, placeholderData: keepPreviousData, retry: false,
  });
}

const reporte = { refetchInterval: REPORTE_MS, staleTime: 15_000, placeholderData: keepPreviousData, retry: false } as const;
export const useMovimientosCod = (filtro: FiltroPeriodoCod, enabled: boolean) =>
  useQuery({ queryKey: ["cod", "movimientos", filtro], queryFn: ({ signal }) => getMovimientosCod(filtro, signal), enabled, ...reporte });
export const useCierreCod = (filtro: FiltroPeriodoCod, enabled: boolean) =>
  useQuery({ queryKey: ["cod", "cierre", filtro], queryFn: ({ signal }) => getCierreCod(filtro, signal), enabled, ...reporte });
export const useUpsellCod = (filtro: FiltroPeriodoCod & { asesora?: string }, enabled: boolean) =>
  useQuery({ queryKey: ["cod", "upsell", filtro], queryFn: ({ signal }) => getUpsellCod(filtro, signal), enabled, ...reporte });

/** Si la empresa usa «Llamadas de Operaciones». Mientras carga o si falla: no. */
export function useLlamadasOpsActiva(): boolean {
  const { data } = useQuery({ queryKey: ["cod", "llamadas-ops-activa"], queryFn: ({ signal }) => getLlamadasOpsActiva(signal), staleTime: 5 * 60_000, retry: false });
  return data === true;
}
export const useLlamadasOps = (filtro: FiltroLlamadasOps, enabled = true) =>
  useQuery({ queryKey: ["cod", "llamadas-ops", filtro], queryFn: ({ signal }) => getLlamadasOps(filtro, signal), enabled, refetchInterval: CADA_MS, placeholderData: keepPreviousData, retry: false });

export function useRefrescarCod() {
  const client = useQueryClient();
  return useCallback(() => client.invalidateQueries({ queryKey: ["cod"] }), [client]);
}

/** Mantiene «conectada» a quien tiene la pantalla a la vista. */
export function usePresenciaCod() {
  useEffect(() => {
    // Un latido perdido no importa: el siguiente sale en un minuto.
    const latido = () => { if (document.visibilityState === "visible") presenciaCod().catch(() => undefined); };
    latido();
    const cada = setInterval(latido, LATIDO_MS);
    document.addEventListener("visibilitychange", latido);
    return () => { clearInterval(cada); document.removeEventListener("visibilitychange", latido); };
  }, []);
}

/** La hora, que avanza sola: las antigüedades y los relojes no quedan congelados entre refrescos. */
export function useAhora(cadaMs = 30_000) {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const cada = setInterval(() => setAhora(new Date()), cadaMs);
    return () => clearInterval(cada);
  }, [cadaMs]);
  return ahora;
}
