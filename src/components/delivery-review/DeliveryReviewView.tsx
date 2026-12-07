"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ClipboardCheck, Loader2, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { OrderDetailButton } from "@/components/orders/OrderDetailModal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { deliveryLinkError } from "@/services/deliveryLinksService";
import {
  DELIVERED_VIA_LABEL,
  DELIVERY_REVIEW_MODE_LABEL,
  DELIVERY_REVIEW_STATUS,
  type DeliveryReviewMode,
  getDeliverySettings,
  listDeliveryReviews,
  updateDeliverySettings,
} from "@/services/deliveryReviewService";
import { DELIVERY_POLL_OPTIONS } from "../delivery-links/delivery-polling";
import { DeliveryReviewDialog } from "./DeliveryReviewDialog";

type Scope = "pending" | "all";

const TABS: Array<{ value: Scope; label: string }> = [
  { value: "pending", label: "Por validar" },
  { value: "all", label: "Revisadas (7 días)" },
];

const MODES: Array<{ value: DeliveryReviewMode; help: string }> = [
  {
    value: "DOUBLE_CHECK",
    help: "Lo que marca el repartidor queda «Entregado, por validar». El pedido, el link y la liquidación se cierran cuando tú lo apruebas.",
  },
  {
    value: "DIRECT",
    help: "Lo que marca el repartidor queda entregado al instante. El código, la foto y el comprobante se siguen pidiendo.",
  },
];

const time = (value: string | null) =>
  value
    ? new Date(value).toLocaleString("es-PE", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "–";

/** «Entregas por validar» (entrega validada, 7-dic): modo del negocio y la lista de entregas que la tienda revisa. */
export function DeliveryReviewView() {
  const queryClient = useQueryClient();
  const [scope, setScope] = useState<Scope>("pending");
  const [openId, setOpenId] = useState<string | null>(null);

  const settings = useQuery({
    queryKey: ["delivery-settings"],
    queryFn: getDeliverySettings,
    retry: false,
  });
  const list = useQuery({
    queryKey: ["delivery-reviews", scope],
    queryFn: () => listDeliveryReviews(scope),
    retry: false,
    ...DELIVERY_POLL_OPTIONS,
  });
  const saveMode = useMutation({
    mutationFn: (mode: DeliveryReviewMode) => updateDeliverySettings(mode),
    onSuccess: (data) => {
      queryClient.setQueryData(["delivery-settings"], data);
      toast.success(
        `Modo guardado: ${DELIVERY_REVIEW_MODE_LABEL[data.reviewMode]}. Vale para los links nuevos.`,
      );
    },
    onError: (error) => toast.error(deliveryLinkError(error, "No se pudo guardar el modo.")),
  });

  const items = list.data?.items ?? [];
  const mode = settings.data?.reviewMode;

  return (
    <div className="space-y-5">
      <section
        className="space-y-3 rounded-xl border bg-card p-4"
        data-testid="delivery-review-mode"
      >
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-5 text-primary" />
          <h2 className="font-heading text-base font-semibold">
            ¿Cómo se cierran las entregas del repartidor?
          </h2>
        </div>
        {settings.isPending ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Cargando…
          </p>
        ) : settings.isError ? (
          <p className="text-sm text-red-700">
            {deliveryLinkError(settings.error, "No se pudo cargar el modo.")}
          </p>
        ) : (
          <div
            className="grid gap-3 md:grid-cols-2"
            role="radiogroup"
            aria-label="Modo de cierre de entregas"
          >
            {MODES.map((option) => {
              const selected = mode === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={saveMode.isPending}
                  onClick={() => !selected && saveMode.mutate(option.value)}
                  className={`rounded-lg border p-3 text-left text-sm transition-colors ${selected ? "border-primary bg-primary/5" : "hover:bg-muted/50"}`}
                >
                  <span className="flex items-center gap-2 font-semibold">
                    {selected && <CheckCircle2 className="size-4 text-primary" />}
                    {DELIVERY_REVIEW_MODE_LABEL[option.value]}
                    {option.value === "DOUBLE_CHECK" && (
                      <Badge variant="info" className="ml-1">
                        Recomendado
                      </Badge>
                    )}
                  </span>
                  <span className="mt-1 block text-muted-foreground">{option.help}</span>
                </button>
              );
            })}
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          El cambio vale para los links que crees desde ahora. Los links ya enviados siguen con el
          modo con que se crearon.
        </p>
      </section>

      <div role="tablist" className="inline-flex rounded-lg bg-muted p-1">
        {TABS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={scope === value}
            onClick={() => setScope(value)}
            className={`rounded-md px-4 py-1.5 text-sm font-medium ${scope === value ? "bg-background text-primary shadow-sm" : "text-muted-foreground"}`}
          >
            {label}
            {value === "pending" && (list.data?.pending ?? 0) > 0 && scope === "pending" && (
              <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                {list.data?.pending}
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card">
        {list.isPending ? (
          <div className="flex items-center justify-center gap-2 p-10 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Cargando entregas…
          </div>
        ) : list.isError && !list.data ? (
          <div className="space-y-3 p-10 text-center text-sm">
            <p>{deliveryLinkError(list.error, "No se pudieron cargar las entregas.")}</p>
            <Button variant="outline" size="sm" onClick={() => list.refetch()}>
              Reintentar
            </Button>
          </div>
        ) : items.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted-foreground">
            {scope === "pending"
              ? "No hay entregas por validar."
              : "No hay entregas revisadas en los últimos 7 días."}
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3 font-medium">Pedido</th>
                <th className="px-4 py-3 font-medium">Cliente</th>
                <th className="px-4 py-3 font-medium">Repartidor</th>
                <th className="px-4 py-3 font-medium">Entregado</th>
                <th className="px-4 py-3 font-medium">Cliente confirmó</th>
                <th className="px-4 py-3 font-medium">Estado</th>
                <th className="px-4 py-3 text-right font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => {
                const status = DELIVERY_REVIEW_STATUS[row.reviewStatus];
                return (
                  <tr
                    key={`${row.linkId}-${row.orderId}`}
                    className="border-b last:border-0"
                    data-testid="delivery-review-row"
                  >
                    <td className="px-4 py-3 font-semibold">
                      <div className="flex items-center gap-2">
                        <span>{row.orderNumber}</span>
                        <OrderDetailButton orderId={row.orderId} orderNumber={row.orderNumber} />
                      </div>
                    </td>
                    <td className="px-4 py-3">{row.clientName ?? "–"}</td>
                    <td className="px-4 py-3">
                      <p>{row.driverName}</p>
                      <p className="text-xs text-muted-foreground">{row.linkLabel}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p>{time(row.deliveredAt)}</p>
                      {row.deliveredVia && (
                        <p className="text-xs text-muted-foreground">
                          {DELIVERED_VIA_LABEL[row.deliveredVia] ?? row.deliveredVia}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground">
                        {row.photos} foto{row.photos === 1 ? "" : "s"}
                        {row.pendingPayments > 0 && ` · ${row.pendingPayments} pago(s) por validar`}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      {row.clientConfirmedAt ? (
                        <span className="text-green-700">Sí · {time(row.clientConfirmedAt)}</span>
                      ) : (
                        <span className="text-muted-foreground">No</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={status.badge}>{status.label}</Badge>
                      {row.reviewStatus === "REJECTED" && row.reviewReason && (
                        <p className="mt-1 max-w-48 text-xs text-red-700" title={row.reviewReason}>
                          {row.reviewReason}
                        </p>
                      )}
                      {row.reviewedByEmail && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {row.reviewedByEmail} · {time(row.reviewedAt)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant={row.reviewStatus === "PENDING" ? "default" : "outline"}
                        onClick={() => setOpenId(row.orderId)}
                        aria-label={`Revisar entrega de ${row.orderNumber}`}
                      >
                        <ClipboardCheck /> {row.reviewStatus === "PENDING" ? "Revisar" : "Ver"}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <DeliveryReviewDialog orderId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
