"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Link2, Loader2, MessageCircle, Repeat2, Undo2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  type DeliveryFailedOrderActionResult,
  type DeliveryLinkSummary,
  deliveryLinkError,
  deliveryLinkMessage,
  listDeliveryLinks,
  reassignDeliveryLinkOrder,
  renewDeliveryLinkOrder,
  returnDeliveryLinkOrderToPrepared,
  whatsappUrl,
} from "@/services/deliveryLinksService";
import { DELIVERY_POLL_OPTIONS } from "./delivery-polling";

export interface RenewedDeliveryLink {
  link: DeliveryLinkSummary;
  url: string;
}

interface FailedOrderActionsProps {
  link: DeliveryLinkSummary;
  orderId: string;
  orderNumber: string;
  /**
   * Entrega validada (A): el link nuevo se guarda en quien abre el modal. Al recargar, el pedido queda «REASSIGNED» y
   * este componente deja de verse; sin esto la tienda perdía la URL que debe mandar al repartidor.
   */
  onRenewed?: (result: RenewedDeliveryLink) => void;
}

type Mode = "idle" | "reassign" | "return";

/**
 * Qué hacer con un pedido que no se entregó (paso 5 del cierre): pasarlo al link de otro repartidor o devolverlo a
 * preparado. Las dos acciones piden confirmación, se bloquean mientras se envían (doble clic) y refrescan el modal,
 * la lista de links y el cierre del día.
 */
export function FailedOrderActions({
  link,
  orderId,
  orderNumber,
  onRenewed,
}: FailedOrderActionsProps) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode>("idle");
  const [targetId, setTargetId] = useState("");
  // Entrega validada (A): link nuevo creado desde aquí cuando el del pedido venció o se cerró.
  const [renewed, setRenewed] = useState<RenewedDeliveryLink | null>(null);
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
  // Link vencido o cerrado sin otro activo: se crea un link nuevo solo con este pedido (mismo repartidor) y se mueve.
  const renew = useMutation({
    mutationFn: () => renewDeliveryLinkOrder(link.id, orderId),
    onSuccess: (result) => {
      sending.current = false;
      toast.success(`${orderNumber} pasó a un link nuevo. Envíalo al repartidor.`);
      if (onRenewed) onRenewed(result);
      else setRenewed(result);
      refresh();
    },
    onError: onFail("No se pudo crear el link nuevo."),
  });
  const canRenew = link.status !== "ACTIVE";
  const busy = reassign.isPending || giveBack.isPending || renew.isPending;
  const send = (action: () => void) => {
    if (sending.current) return;
    sending.current = true;
    action();
  };

  if (renewed) return <RenewedLinkCard renewed={renewed} orderNumber={orderNumber} />;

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
            {canRenew
              ? "No hay otro link activo. Crea un link nuevo aquí mismo y el pedido pasa ahí."
              : "No hay otro link activo. Crea uno nuevo para este pedido."}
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
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          disabled={busy || !targetId}
          onClick={() => send(() => reassign.mutate())}
        >
          {reassign.isPending && <Loader2 className="size-4 animate-spin" />} Reasignar
        </Button>
        {canRenew && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => send(() => renew.mutate())}
            data-testid="failed-order-renew"
          >
            {renew.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Link2 className="size-4" />
            )}{" "}
            Crear link nuevo y mover
          </Button>
        )}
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

/** Link nuevo ya creado: URL para copiar o mandar por WhatsApp al repartidor. */
export function RenewedLinkCard({
  renewed,
  orderNumber,
}: {
  renewed: RenewedDeliveryLink;
  orderNumber: string;
}) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(renewed.url);
      toast.success("Link copiado");
    } catch {
      toast.error("No se pudo copiar. Cópialo a mano.");
    }
  };
  return (
    <div
      className="space-y-2 rounded-lg border bg-muted/40 p-3 text-sm"
      data-testid="failed-order-renewed"
    >
      <p>
        Link nuevo para <strong>{renewed.link.driverName}</strong> con {orderNumber}:
      </p>
      <p className="break-all font-mono text-xs" data-testid="failed-order-renewed-url">
        {renewed.url}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => void copy()}>
          <Copy className="size-4" /> Copiar
        </Button>
        <Button asChild variant="outline" size="sm">
          <a
            href={whatsappUrl(renewed.link.driverPhone, deliveryLinkMessage(renewed.link, renewed.url))}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle className="size-4" /> WhatsApp
          </a>
        </Button>
      </div>
    </div>
  );
}
