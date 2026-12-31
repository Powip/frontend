"use client";

import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiErrorMessage } from "@/lib/orderStock";
import { updateSubEstadoCC, type MesaItem } from "@/services/atencionClienteService";
import { useSaleLifecycleRouting } from "@/hooks/useSaleLifecycleRouting";
import type { SaleUnitLifecycleAction } from "@/services/saleUnitLifecycleService";

export const MOTIVOS_ANULACION = ["No contesta", "Canceló", "Datos falsos", "Sin stock", "Otro"] as const;

type Accion = "contesto" | "no_contesta" | "agendar" | "anular";

/**
 * Acciones de la llamada en la Mesa. Todas usan el cambio de sub-estado que ya existe en Gestión COD
 * (mismo registro en el historial y misma regla de 3 intentos → anulado).
 */
export function useMesaAcciones(
  item: MesaItem | null,
  opts: { onCambio: (salio: boolean) => void; onLifecycle: (orderId: string, action: SaleUnitLifecycleAction) => void },
) {
  const queryClient = useQueryClient();
  const routeSaleLifecycle = useSaleLifecycleRouting();
  const [pendiente, setPendiente] = useState<Accion | null>(null);
  const { onCambio, onLifecycle } = opts;

  const run = useCallback(
    async (accion: Accion, fn: () => Promise<{ autoCanceled: boolean } | null>, ok: (r: { autoCanceled: boolean }) => string, salio = false) => {
      if (pendiente) return;
      setPendiente(accion);
      try {
        const r = await fn();
        // null = se detuvo para devolver unidades al almacén (se abre la ventana del ciclo de la unidad).
        if (!r) return;
        void queryClient.invalidateQueries({ queryKey: ["cc-mesa"] });
        void queryClient.invalidateQueries({ queryKey: ["cc-pedidos"] });
        void queryClient.invalidateQueries({ queryKey: ["cc-kpis"] });
        if (r.autoCanceled) {
          void queryClient.invalidateQueries({ queryKey: ["orders"] });
          toast.warning("No contesta, límite de intentos. Se envía a Anulados");
        } else toast.success(ok(r));
        onCambio(salio || r.autoCanceled);
      } catch (error) {
        toast.error(apiErrorMessage(error, "No se pudo guardar el cambio"));
      } finally {
        setPendiente(null);
      }
    },
    [pendiente, queryClient, onCambio],
  );

  const contesto = useCallback(
    (via: string, detalle = "va a pagar el adelanto") => {
      if (!item) return;
      return run("contesto", () => updateSubEstadoCC(item.order.id, "contactado", `Contestó por ${via} · ${detalle}`), () => "Registrado: contestó");
    },
    [item, run],
  );

  const noContesta = useCallback(
    (via: string) => {
      if (!item) return;
      const intento = Math.min(3, (item.order.callAttempts ?? 0) + 1);
      return run(
        "no_contesta",
        async () => {
          // El 3.er intento anula el pedido: antes se revisa si hay unidades que devolver al almacén.
          if (intento >= 3 && (await routeSaleLifecycle(item.order, "ANULADO", (a) => onLifecycle(item.order.id, a))))
            return null;
          return updateSubEstadoCC(item.order.id, "no_contesta", `No contesta (${intento}/3) · llamada por ${via}`);
        },
        () => `Intento ${intento}/3 registrado`,
      );
    },
    [item, run, routeSaleLifecycle, onLifecycle],
  );

  const agendar = useCallback(
    (fechaLocal: string) => {
      if (!item) return;
      const fecha = new Date(fechaLocal);
      if (!fechaLocal || Number.isNaN(fecha.getTime()) || fecha.getTime() <= Date.now()) {
        toast.error("Elige una fecha y hora a futuro para la rellamada.");
        return;
      }
      const texto = fecha.toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" });
      return run(
        "agendar",
        () => updateSubEstadoCC(item.order.id, "reprogramado", `Rellamada agendada ${texto}`, fecha.toISOString()),
        () => `Rellamada agendada · ${texto}`,
      );
    },
    [item, run],
  );

  const anular = useCallback(
    async (motivo: string) => {
      if (!item) return false;
      if (await routeSaleLifecycle(item.order, "ANULADO", (a) => onLifecycle(item.order.id, a))) return true;
      await run("anular", () => updateSubEstadoCC(item.order.id, "anulado_cc", `Anulado · ${motivo}`), () => `Pedido anulado · ${motivo}`, true);
      return true;
    },
    [item, run, routeSaleLifecycle, onLifecycle],
  );

  return { pendiente, contesto, noContesta, agendar, anular };
}
