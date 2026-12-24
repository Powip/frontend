"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck, Loader2 } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { toast } from "sonner";
import { OrderDetailButton } from "@/components/orders/OrderDetailModal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { deliveryLinkError } from "@/services/deliveryLinksService";
import {
  approveDeliveryReviews,
  DELIVERED_VIA_LABEL,
  DELIVERY_REVIEW_STATUS,
  type DeliveryReviewListItem,
  listDeliveryReviews,
} from "@/services/deliveryReviewService";
import { DELIVERY_POLL_OPTIONS } from "../delivery-links/delivery-polling";
import { DeliveryPhotoState } from "./DeliveryPhotoState";
import { DeliveryReviewDialog } from "./DeliveryReviewDialog";

type Scope = "pending" | "all";
type View = Scope | "codes";

/** Tope de pedidos por aprobación en bloque (el mismo del servidor). */
const APPROVE_LIMIT = 50;

const TABS: Array<{ value: View; label: string }> = [
  { value: "pending", label: "Por validar" },
  { value: "all", label: "Revisadas (7 días)" },
  { value: "codes", label: "Códigos de entrega" },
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

/** Una ruta por link, en el orden en que llegan. */
function byRoute(items: DeliveryReviewListItem[]) {
  const routes = new Map<string, DeliveryReviewListItem[]>();
  for (const item of items) routes.set(item.linkId, [...(routes.get(item.linkId) ?? []), item]);
  return [...routes.values()];
}

interface DeliveryReviewViewProps {
  initialView?: View;
  /** Contenido de «Códigos de entrega»; sin él, la pestaña no se muestra (solo el dueño del negocio). */
  codes?: ReactNode;
}

/** «Entregas por validar»: lo que la tienda revisa, por ruta, lo ya revisado y los códigos de entrega. */
export function DeliveryReviewView({ initialView = "pending", codes }: DeliveryReviewViewProps) {
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>(
    initialView === "codes" && !codes ? "pending" : initialView,
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const sending = useRef(false);
  const scope: Scope = view === "all" ? "all" : "pending";

  const list = useQuery({
    queryKey: ["delivery-reviews", scope],
    queryFn: () => listDeliveryReviews(scope),
    enabled: view !== "codes",
    retry: false,
    ...DELIVERY_POLL_OPTIONS,
  });
  const approve = useMutation({
    mutationFn: ({ ids }: { linkId: string; ids: string[] }) => approveDeliveryReviews(ids),
    onSuccess: ({ approved, skipped }) => {
      if (approved.length)
        toast.success(
          approved.length === 1 ? "1 entrega aprobada." : `${approved.length} entregas aprobadas.`,
        );
      if (skipped.length)
        toast.warning(
          `${skipped.length === 1 ? "1 no se aprobó" : `${skipped.length} no se aprobaron`}: ${[...new Set(skipped.map((row) => row.reason))].join(" ")}`,
        );
    },
    onError: (error) =>
      toast.error(deliveryLinkError(error, "No se pudieron aprobar las entregas.")),
    onSettled: () => {
      sending.current = false;
      for (const queryKey of [["delivery-reviews"], ["delivery-links"], ["delivery-link-detail"]])
        void queryClient.invalidateQueries({ queryKey });
    },
  });
  const approveRoute = (linkId: string, ids: string[]) => {
    if (sending.current || !ids.length) return;
    sending.current = true;
    approve.mutate({ linkId, ids });
  };

  const all = list.data?.items ?? [];
  const items = all.filter((row) => (row.reviewStatus === "PENDING") === (scope === "pending"));
  const groups = scope === "pending" ? byRoute(items) : items.length ? [items] : [];

  return (
    <div className="space-y-5">
      <div role="tablist" className="inline-flex rounded-lg bg-muted p-1">
        {TABS.filter(({ value }) => value !== "codes" || codes).map(({ value, label }) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={view === value}
            onClick={() => setView(value)}
            className={`rounded-md px-4 py-1.5 text-sm font-medium ${view === value ? "bg-background text-primary shadow-sm" : "text-muted-foreground"}`}
          >
            {label}
            {value === "pending" && (list.data?.pending ?? 0) > 0 && (
              <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                {list.data?.pending}
              </span>
            )}
          </button>
        ))}
      </div>

      {view === "codes" ? (
        codes
      ) : groups.length === 0 ? (
        <div className="rounded-xl border bg-card">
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
          ) : null}
        </div>
      ) : (
        groups.map((rows) => {
          const { linkId, driverName, courierName, linkLabel } = rows[0];
          const withPhoto = rows.filter((row) => row.photos > 0).slice(0, APPROVE_LIMIT);
          const withoutPhoto = rows.filter((row) => row.photos === 0).length;
          const approving = approve.isPending && approve.variables.linkId === linkId;
          return (
            <section
              key={scope === "pending" ? linkId : "reviewed"}
              className="rounded-xl border bg-card"
              data-testid="delivery-review-route"
            >
              {scope === "pending" && (
                <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
                  <h2 className="font-heading text-base font-semibold">
                    Cerrar ruta · {driverName} · {courierName}
                  </h2>
                  <span className="text-sm text-muted-foreground">{linkLabel}</span>
                </header>
              )}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] text-sm">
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
                    {rows.map((row) => {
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
                              <OrderDetailButton
                                orderId={row.orderId}
                                orderNumber={row.orderNumber}
                              />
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
                              {row.photos > 0 && `${row.photos} foto${row.photos === 1 ? "" : "s"}`}
                              {row.photos > 0 && row.pendingPayments > 0 && " · "}
                              {row.pendingPayments > 0 &&
                                `${row.pendingPayments} pago(s) por validar`}
                            </p>
                            <DeliveryPhotoState
                              linkId={row.linkId}
                              orderId={row.orderId}
                              orderNumber={row.orderNumber}
                              photo={row.photo}
                              canUpload={row.reviewStatus === "PENDING"}
                            />
                          </td>
                          <td className="px-4 py-3">
                            {row.clientConfirmedAt ? (
                              <span className="text-green-700">
                                Sí · {time(row.clientConfirmedAt)}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">No</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={status.badge}>{status.label}</Badge>
                            {row.reviewStatus === "REJECTED" && row.reviewReason && (
                              <p
                                className="mt-1 max-w-48 text-xs text-red-700"
                                title={row.reviewReason}
                              >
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
                              <ClipboardCheck />{" "}
                              {row.reviewStatus === "PENDING" ? "Revisar" : "Ver"}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {scope === "pending" && (
                <footer className="flex flex-wrap items-center gap-3 border-t px-4 py-3">
                  <Button
                    disabled={!withPhoto.length || approve.isPending}
                    onClick={() =>
                      approveRoute(
                        linkId,
                        withPhoto.map((row) => row.orderId),
                      )
                    }
                  >
                    {approving && <Loader2 className="animate-spin" />}
                    Aprobar {withPhoto.length} {withPhoto.length === 1 ? "entrega" : "entregas"} con
                    foto
                  </Button>
                  <p className="flex-1 basis-64 text-xs text-muted-foreground">
                    {withoutPhoto > 0 && `${withoutPhoto} sin foto: revísalas una por una. `}
                    Al confirmar, pasan a Entregado.
                  </p>
                </footer>
              )}
            </section>
          );
        })
      )}

      <DeliveryReviewDialog orderId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
