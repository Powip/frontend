import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { SOLICITUDES_KEY } from "@/hooks/useGuiasT4";
import { useInvalidateBusinessData } from "@/hooks/useInvalidateBusinessData";
import { apiErrorMessage } from "@/lib/orderStock";
import { resolverSolicitud, type ResolverSolicitud } from "@/services/solicitudesService";

const AVISO: Partial<Record<ResolverSolicitud["accion"], string>> = {
  guardar: "Guardado. Sigue en la cola.",
  reabrir: "Volvió a la cola.",
};

/** Guarda lo que hace el administrador y renueva la cola, los pedidos y Envíos. Devuelve `null` si no se pudo. */
export function useResolverSolicitud() {
  const queryClient = useQueryClient();
  const invalidarPedidos = useInvalidateBusinessData();
  const [guardando, setGuardando] = useState(false);
  const resolver = async (id: string, cuerpo: ResolverSolicitud) => {
    if (guardando) return null;
    setGuardando(true);
    try {
      const r = (await resolverSolicitud(id, cuerpo)) ?? {};
      toast.success(AVISO[cuerpo.accion] ?? "Listo. Ventas ya lo ve en el pedido y en la campana.");
      return r;
    } catch (error) {
      toast.error(apiErrorMessage(error, "No se pudo guardar. Intenta de nuevo."));
      return null;
    } finally {
      setGuardando(false);
      void queryClient.invalidateQueries({ queryKey: [SOLICITUDES_KEY] });
      void queryClient.invalidateQueries({ queryKey: ["courier-liquidations"] });
      void invalidarPedidos();
    }
  };
  return { resolver, guardando };
}
