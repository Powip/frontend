import { useRef, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { SOLICITUDES_KEY } from "@/hooks/useGuiasT4";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { useInvalidateBusinessData } from "@/hooks/useInvalidateBusinessData";
import { apiErrorMessage } from "@/lib/orderStock";
import { type FiltrosRetornos, getRetornos, getRetornosPedido, getRetornosResumen, type Retorno } from "@/services/retornosService";

export const RETORNOS_KEY = "retornos-pedidos";
/** Inventario lo está terminando: se vuelve a mirar solo hasta que cambie. */
const esperando = (items?: Retorno[]) => (items?.some((r) => r.stock === "procesando") ? 10_000 : false);

// FEAT-48 — pedidos que vuelven a la tienda.
export function useRetornos(filtros: FiltrosRetornos, activa = true) {
  const { auth } = useAuth();
  const v23 = useGuiasV23(activa);
  return useQuery({
    queryKey: [RETORNOS_KEY, auth?.company?.id, auth?.user?.id, "lista", filtros],
    queryFn: ({ signal }) => getRetornos(filtros, signal),
    enabled: activa && v23 && !!auth?.company?.id,
    retry: false,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    refetchInterval: (q) => esperando(q.state.data?.items),
  });
}

export function useRetornosResumen(activa = true) {
  const { auth } = useAuth();
  const v23 = useGuiasV23(activa);
  return useQuery({
    queryKey: [RETORNOS_KEY, auth?.company?.id, auth?.user?.id, "resumen"],
    queryFn: ({ signal }) => getRetornosResumen(signal),
    enabled: activa && v23 && !!auth?.company?.id,
    retry: false,
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
  });
}

export function useRetornosPedido(orderId: string | null | undefined, activa = true) {
  const { auth } = useAuth();
  const v23 = useGuiasV23(activa);
  return useQuery({
    queryKey: [RETORNOS_KEY, auth?.company?.id, auth?.user?.id, "pedido", orderId],
    queryFn: ({ signal }) => getRetornosPedido(orderId!, signal),
    enabled: activa && v23 && !!auth?.company?.id && !!orderId,
    retry: false,
    staleTime: 30_000,
    refetchInterval: (q) => esperando(q.state.data?.retornos),
  });
}

/** Guarda una acción y renueva todo lo que muestra el retorno. */
export function useAccionRetorno() {
  const { auth } = useAuth();
  const queryClient = useQueryClient();
  const invalidarPedidos = useInvalidateBusinessData();
  const [ocupado, setOcupado] = useState(false);
  /** El doble clic llega antes de que se vuelva a dibujar el botón deshabilitado. */
  const enCurso = useRef(false);
  const hacer = async <T,>(accion: () => Promise<T>, listo?: string | ((r: T) => string | null)): Promise<T | null> => {
    if (enCurso.current) return null;
    enCurso.current = true;
    setOcupado(true);
    try {
      const r = await accion();
      const texto = typeof listo === "function" ? listo(r) : listo;
      if (texto) toast.success(texto);
      return r;
    } catch (error) {
      toast.error(apiErrorMessage(error, "No se pudo guardar. Intenta de nuevo."));
      return null;
    } finally {
      // También si falló: otra persona pudo haberlo cambiado.
      void queryClient.invalidateQueries({ queryKey: [RETORNOS_KEY] });
      void queryClient.invalidateQueries({ queryKey: [SOLICITUDES_KEY] });
      void queryClient.invalidateQueries({ queryKey: ["courier-liquidations", auth?.company?.id] });
      void invalidarPedidos();
      enCurso.current = false;
      setOcupado(false);
    }
  };
  return { ocupado, hacer };
}
