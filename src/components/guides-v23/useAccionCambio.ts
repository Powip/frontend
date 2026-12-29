import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { hasAdminAccess } from "@/config/permissions.config";
import { useAuth } from "@/contexts/AuthContext";
import { SOLICITUDES_KEY } from "@/hooks/useGuiasT4";
import { useInvalidateBusinessData } from "@/hooks/useInvalidateBusinessData";
import { apiErrorMessage } from "@/lib/orderStock";
import { type Devolucion, registrarAviso } from "@/services/cambiosService";
import { ETAPAS, mensajeAviso } from "./cambios";
import { copiarTexto } from "./MensajeCliente";

/** FEAT-44 — guarda una acción sobre un caso y renueva todo lo que lo muestra. */
export function useAccionCambio(alTerminar?: () => void) {
  const queryClient = useQueryClient();
  const invalidarPedidos = useInvalidateBusinessData();
  const [ocupado, setOcupado] = useState(false);
  /** El doble clic llega antes de que se vuelva a dibujar el botón deshabilitado. */
  const enCurso = useRef(false);
  const hacer = async (accion: () => Promise<unknown>, listo: string) => {
    if (enCurso.current) return false;
    enCurso.current = true;
    setOcupado(true);
    try {
      await accion();
      if (listo) toast.success(listo);
      alTerminar?.();
      return true;
    } catch (error) {
      toast.error(apiErrorMessage(error, "No se pudo guardar. Intenta de nuevo."));
      return false;
    } finally {
      // También si falló: otra persona pudo haberlo cambiado.
      await queryClient.invalidateQueries({ queryKey: [SOLICITUDES_KEY] });
      void invalidarPedidos();
      enCurso.current = false;
      setOcupado(false);
    }
  };
  /** Copia el mensaje para quien tiene el producto y deja registrado que se le avisó. */
  const avisar = async (d: Devolucion) => {
    if (enCurso.current || !(await copiarTexto(mensajeAviso(d)))) return;
    await hacer(async () => {
      const { avisos } = await registrarAviso(d.id, ETAPAS[d.etapa].boton);
      toast.success(`Mensaje copiado. Aviso ${avisos ?? (d.avisos ?? 0) + 1} registrado.`);
    }, "");
  };
  return { ocupado, hacer, avisar };
}

/** §13 — quién puede cada paso. ms-ventas vuelve a revisarlo. */
export function usePermisosCambio() {
  const { auth, hasPermission } = useAuth();
  const rol = (auth?.user?.role ?? "").toUpperCase();
  const admin = hasAdminAccess(auth?.user?.role);
  const tiene = (permisos: string[]) => admin || permisos.some((p) => hasPermission(p));
  const recibir = rol === "OPERACIONES" || tiene(["MANAGE_OPERATIONS", "UPDATE_DELIVERY_STATUS"]);
  return {
    admin,
    recibir,
    crear: recibir || rol === "VENTAS" || tiene(["MANAGE_CUSTOMER_SERVICE", "CONFIRM_SALE", "EDIT_SALE"]),
    dinero: tiene(["VIEW_FINANCES"]),
  };
}
export type PermisosCambio = ReturnType<typeof usePermisosCambio>;
