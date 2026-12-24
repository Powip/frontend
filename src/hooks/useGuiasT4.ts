import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { getAgencyPickup } from "@/services/courierLiquidationsService";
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
