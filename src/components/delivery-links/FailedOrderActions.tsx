"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Repeat2, Undo2 } from "lucide-react";
import { useRef, useState } from "react";
import { DELIVERY_POLL_OPTIONS } from "./delivery-polling";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  type DeliveryFailedOrderActionResult,
  type DeliveryLinkSummary,
  deliveryLinkError,
  listDeliveryLinks,
  reassignDeliveryLinkOrder,
  returnDeliveryLinkOrderToPrepared,
} from "@/services/deliveryLinksService";

interface FailedOrderActionsProps {
  link: DeliveryLinkSummary;
  orderId: string;
  orderNumber: string;
}

type Mode = "idle" | "reassign" | "return";

/**
 * Qué hacer con un pedido que no se entregó (paso 5 del cierre): pasarlo al link de otro repartidor o devolverlo a
 * preparado. Las dos acciones piden confirmación, se bloquean mientras se envían (doble clic) y refrescan el modal,
 * la lista de links y el cierre del día.
 */
export function FailedOrderActions({ link, orderId, orderNumber }: FailedOrderActionsProps) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode>("idle");
  const [targetId, setTargetId] = useState("");
  // Cerrojo síncrono: el estado de la mutación tarda un render en bloquear el botón y un doble clic rápido pasaría dos veces.
  const sending = useRef(false);

  const targets = useQuery({
    queryKey: ["delivery-link-targets"],
    queryFn: () => listDeliveryLinks("active"),
    enabled: mode === "reassign",
    staleTime: 10000,
    ...DELIVERY_POLL_OPTIONS,
  });
  const options = (targets.data?.items ?? []).filter(
    (item) => item.id !== link.id && item.status === "ACTIVE",
  );

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["delivery-link-detail"] });
    void queryClient.invalidateQueries({ queryKey: ["delivery-links"] });
    void queryClient.invalidateQueries({ queryKey: ["delivery-link-closing"] });
  };

  const onDone = (result: DeliveryFailedOrderActionResult) => {
    sending.current = false;
    toast.success(result.message);
    if (result.guide?.state === "BLOCKED" && result.guide.message)
      toast.warning(result.guide.message);
    if (result.guide?.state === "DELIVERED" && !result.alreadyDone)
      toast.success(`La guía ${result.guide.guideNumber} quedó entregada.`);
    setMode("idle");
    setTargetId("");
    refresh();
  };
  const onFail = (fallback: string) => (error: unknown) => {
    sending.current = false;
    toast.error(deliveryLinkError(error, fallback));
    // Otro usuario o el repartidor pudo cambiar el pedido en ese instante: se recarga lo que se ve.
    refresh();
  };

  const reassign = useMutation({
    mutationFn: () => reassignDeliveryLinkOrder(link.id, orderId, targetId),
    onSuccess: onDone,
    onError: onFail("No se pudo reasignar el pedido."),
  });
  const giveBack = useMutation({
    mutationFn: () => returnDeliveryLinkOrderToPrepared(link.id, orderId),
    onSuccess: onDone,
    onError: onFail("No se pudo devolver el pedido a preparado."),
  });
  const busy = reassign.isPending || giveBack.isPending;
  const send = (action: () => void) => {
    if (sending.current) return;
    sending.current = true;
    action();
  };

  if (mode === "idle") {
    return (
      <div className="flex flex-wrap gap-2" data-testid="failed-order-actions">
        <Button type="button" variant="outline" size="sm" onClick={() => setMode("reassign")}>
          <Repeat2 className="size-4" /> Reasignar a otro link
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setMode("return")}>
          <Undo2 className="size-4" /> Devolver a preparado
        </Button>
      </div>
    );
  }

  if (mode === "return") {
    return (
      <div
        className="space-y-2 rounded-lg border bg-muted/40 p-3 text-sm"
        data-testid="failed-order-return"
      >
        <p>
          ¿Devolver <strong>{orderNumber}</strong> a preparado? Sale de la guía y de la ruta de{" "}
          {link.driverName}.
        </p>
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => send(() => giveBack.mutate())}
          >
            {giveBack.isPending && <Loader2 className="size-4 animate-spin" />} Sí, devolver
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => setMode("idle")}
          >
            Cancelar
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="space-y-2 rounded-lg border bg-muted/40 p-3 text-sm"
      data-testid="failed-order-reassign"
    >
      <div className="block space-y-1">
        <span className="font-medium">Pasar {orderNumber} al link de:</span>
        {targets.isPending ? (
          <span className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Buscando links activos…
          </span>
        ) : targets.isError && !targets.data ? (
          <span className="block text-red-700">No se pudieron cargar los links activos.</span>
        ) : options.length === 0 ? (
          <span className="block text-muted-foreground">
            No hay otro link activo. Crea uno nuevo para este pedido.
          </span>
        ) : (
          <select
            className="h-9 w-full rounded-md border bg-background px-2 text-sm"
            value={targetId}
            disabled={busy}
            onChange={(event) => setTargetId(event.target.value)}
            aria-label="Link de destino"
          >
            <option value="">Elige un repartidor…</option>
            {options.map((item) => (
              <option key={item.id} value={item.id}>
                {item.driverName} · {item.label}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          disabled={busy || !targetId}
          onClick={() => send(() => reassign.mutate())}
        >
          {reassign.isPending && <Loader2 className="size-4 animate-spin" />} Reasignar
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => setMode("idle")}
        >
          Cancelar
        </Button>
      </div>
    </div>
  );
}
