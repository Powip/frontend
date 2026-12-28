import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { getAgencyPickup } from "@/services/courierLiquidationsService";
import { trackShalomMassive } from "@/services/shalomService";
import { getSolicitudes, getSolicitudesResumen } from "@/services/solicitudesService";

// FEAT-43 T4 — una sola consulta por dato, compartida entre pestañas, avisos y pedido. Se renueva sola tras cada acción;
// si no, dura 5 minutos: nada de sondeo.
const CINCO_MIN = 5 * 60_000;
export const SOLICITUDES_KEY = "solicitudes-pedido";
export const porRecogerKey = (companyId?: string) => ["courier-liquidations", companyId, "agency-pickup"];

export function usePorRecoger(activa = true) {
  const { auth } = useAuth();
  const v23 = useGuiasV23(activa);
  const companyId = auth?.company?.id;
  return useQuery({
    queryKey: porRecogerKey(companyId),
    queryFn: ({ signal }) => getAgencyPickup(companyId!, signal),
    enabled: activa && v23 && !!companyId,
    retry: false,
    staleTime: CINCO_MIN,
  });
}

/**
 * Al abrir «Por recoger», pregunta una vez a Shalom por los pedidos que figuran entregados y Shalom no cerró: al pasar a
 * Entregado dejan de consultarse solos. El servidor guarda cada respuesta 3 horas.
 */
export function useConfirmarEnShalom(porConfirmar?: Array<{ orderNumber: string; orderCode: string }>) {
  const { auth } = useAuth();
  const queryClient = useQueryClient();
  const hecho = useRef(false);
  const token = auth?.accessToken;
  const companyId = auth?.company?.id;
  useEffect(() => {
    if (hecho.current || !token || !companyId || !porConfirmar?.length) return;
    hecho.current = true;
    void (async () => {
      try {
        for (let i = 0; i < porConfirmar.length; i += 50) await trackShalomMassive(token, porConfirmar.slice(i, i + 50));
        // El estado nuevo llega al pedido un instante después de la respuesta.
        await new Promise((listo) => setTimeout(listo, 1500));
        await queryClient.invalidateQueries({ queryKey: porRecogerKey(companyId) });
      } catch (error) {
        // La lista ya está en pantalla con la fecha de su último dato.
        console.error("No se pudo confirmar en Shalom", error instanceof Error ? error.message : error);
      }
    })();
  }, [porConfirmar, token, companyId, queryClient]);
}

export function useSolicitudes(orderId?: string, activa = true) {
  const { auth } = useAuth();
  const v23 = useGuiasV23(activa);
  return useQuery({
    queryKey: [SOLICITUDES_KEY, auth?.company?.id, auth?.user?.id, "lista", orderId ?? null],
    queryFn: ({ signal }) => getSolicitudes(orderId ? { orderId } : {}, signal),
    enabled: activa && v23 && !!auth?.company?.id,
    retry: false,
    staleTime: orderId ? 30_000 : 60_000,
  });
}

/** Solo las abiertas: para marcar los pedidos en Ventas. */
export function useSolicitudesAbiertas(activa = true) {
  const { auth } = useAuth();
  const v23 = useGuiasV23(activa);
  return useQuery({
    queryKey: [SOLICITUDES_KEY, auth?.company?.id, auth?.user?.id, "abiertas"],
    queryFn: ({ signal }) => getSolicitudes({ abiertas: true }, signal),
    enabled: activa && v23 && !!auth?.company?.id,
    retry: false,
    staleTime: 60_000,
  });
}

export function useSolicitudesResumen(activa = true) {
  const { auth } = useAuth();
  const v23 = useGuiasV23(activa);
  return useQuery({
    queryKey: [SOLICITUDES_KEY, auth?.company?.id, auth?.user?.id, "resumen"],
    queryFn: ({ signal }) => getSolicitudesResumen(signal),
    enabled: activa && v23 && !!auth?.company?.id,
    retry: false,
    staleTime: CINCO_MIN,
  });
}
