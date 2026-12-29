import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { SOLICITUDES_KEY } from "@/hooks/useGuiasT4";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { getCambios, getCambiosPedido, getDevoluciones } from "@/services/cambiosService";

// FEAT-44 T2 — comparten clave con las solicitudes: guardar una u otra renueva las dos.
export function useCambios(activa = true) {
  const { auth } = useAuth();
  const v23 = useGuiasV23(activa);
  return useQuery({
    queryKey: [SOLICITUDES_KEY, auth?.company?.id, auth?.user?.id, "cambios"],
    queryFn: ({ signal }) => getCambios(signal),
    enabled: activa && v23 && !!auth?.company?.id,
    retry: false,
    staleTime: 60_000,
  });
}

export function useCambiosPedido(orderId: string | null | undefined, activa = true) {
  const { auth } = useAuth();
  const v23 = useGuiasV23(activa);
  return useQuery({
    queryKey: [SOLICITUDES_KEY, auth?.company?.id, auth?.user?.id, "cambios", orderId],
    queryFn: ({ signal }) => getCambiosPedido(orderId!, signal),
    enabled: activa && v23 && !!auth?.company?.id && !!orderId,
    retry: false,
    staleTime: 30_000,
  });
}

/** Lo que tiene que volver a almacén: bandeja, alerta roja y campana. */
export function useDevoluciones(activa = true) {
  const { auth } = useAuth();
  const v23 = useGuiasV23(activa);
  return useQuery({
    queryKey: [SOLICITUDES_KEY, auth?.company?.id, auth?.user?.id, "devoluciones"],
    queryFn: ({ signal }) => getDevoluciones(signal),
    enabled: activa && v23 && !!auth?.company?.id,
    retry: false,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });
}
