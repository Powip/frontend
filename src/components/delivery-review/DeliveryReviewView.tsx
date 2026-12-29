"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck, Loader2 } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useRef, useState } from "react";
import { toast } from "sonner";
import { OrderDetailButton } from "@/components/orders/OrderDetailModal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  type DeliveryRouteMoney,
  deliveryLinkError,
  listDeliveryRouteOrders,
} from "@/services/deliveryLinksService";
import {
  approveDeliveryReviews,
  DELIVERED_VIA_LABEL,
  DELIVERY_REVIEW_STATUS,
  type DeliveryReviewListItem,
  isPhotoNotRequired,
  listDeliveryReviews,
} from "@/services/deliveryReviewService";
import { DELIVERY_POLL_OPTIONS } from "../delivery-links/delivery-polling";
import { isShort, money, RouteOrderStatus } from "../delivery-links/routeMoney";
import { DeliveryPhotoState } from "./DeliveryPhotoState";
import { DeliveryReviewDialog } from "./DeliveryReviewDialog";
import { ShortCollectionsCard } from "./ShortCollectionsCard";

type Scope = "pending" | "all";
type View = Scope | "codes";

/** Tope de pedidos por aprobación en bloque (el mismo del servidor). */
const APPROVE_LIMIT = 50;

/** Se aprueba con un clic si tiene foto o si la tienda no la pedía en esa entrega. */
const canApprove = (row: DeliveryReviewListItem) => row.photos > 0 || isPhotoNotRequired(row.photo);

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

/** Lo que cobró, depositó y le falta rendir al repartidor en esta ruta. */
function RouteSummary({ route }: { route: DeliveryRouteMoney }) {
  const proofs = route.deposits.filter((deposit) => deposit.status !== "REJECTED");
  const cells = [
    { label: "Cobró a clientes", value: money(route.collected) },
    { label: "Depositó", value: proofs.length ? money(route.deposited) : "—", proofs },
    {
      // Con un depósito menor a lo cobrado, lo que falta ya es deuda del repartidor.
      label: proofs.length && route.toRender > 0 ? "Te debe el repartidor" : "Por rendir",
      value: money(route.toRender),
      alert: route.toRender > 0,
    },
    { label: "Faltó cobrar al cliente", value: money(route.shortage) },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 border-t bg-muted/40 px-4 py-3 lg:grid-cols-4">
      {cells.map((cell) => (
        <div key={cell.label} className="text-xs text-muted-foreground">
          {cell.label}
          <b
            className={`block text-base ${cell.alert ? "text-red-700 dark:text-red-400" : "text-foreground"}`}
          >
            {cell.value}
          </b>
          {cell.proofs?.map((deposit, index) => (
            <a
              key={deposit.id}
              href={deposit.proofUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mr-2 text-primary underline"
            >
              Ver comprobante{proofs.length > 1 ? ` ${index + 1}` : ""}
            </a>
          ))}
        </div>
      ))}
    </div>
  );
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
  const shorts = scope === "pending" ? (list.data?.shortCollections ?? []) : [];

  // El resto de la ruta: lo que sigue en camino o no se entregó.
  const linkIds = scope === "pending" ? groups.map((rows) => rows[0].linkId).slice(0, 50) : [];
  const others = useQuery({
    queryKey: ["delivery-reviews", "route-orders", linkIds],
    queryFn: () => listDeliveryRouteOrders(linkIds),
    enabled: view === "pending" && linkIds.length > 0,
    retry: false,
    ...DELIVERY_POLL_OPTIONS,
    refetchInterval: 30_000,
  });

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

      {view === "pending" && shorts.length > 0 && <ShortCollectionsCard items={shorts} />}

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
          const withPhoto = rows.filter(canApprove).slice(0, APPROVE_LIMIT);
          const withoutPhoto = rows.filter((row) => !canApprove(row)).length;
          const route = list.data?.routes?.find((item) => item.linkId === linkId);
          const rest =
            others.data?.orders.filter(
              (order) => order.linkId === linkId && ["ASSIGNED", "FAILED"].includes(order.status),
            ) ?? [];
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
                <table className="w-full min-w-[960px] text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <th className="px-4 py-3 font-medium">Pedido</th>
                      {scope === "pending" ? (
                        <>
                          <th className="px-4 py-3 font-medium">Estado</th>
                          <th className="px-4 py-3 font-medium">Evidencia</th>
                          <th className="px-4 py-3 text-right font-medium">Debía cobrar</th>
                          <th className="px-4 py-3 text-right font-medium">Cobró</th>
                        </>
                      ) : (
                        <>
                          <th className="px-4 py-3 font-medium">Repartidor</th>
                          <th className="px-4 py-3 font-medium">Entregado</th>
                          <th className="px-4 py-3 text-right font-medium">Cobró</th>
                          <th className="px-4 py-3 font-medium">Fotos</th>
                          <th className="px-4 py-3 font-medium">Resultado</th>
                        </>
                      )}
                      <th className="px-4 py-3 text-right font-medium">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const status = DELIVERY_REVIEW_STATUS[row.reviewStatus];
                      const collected = (
                        <td
                          className={`px-4 py-3 text-right ${isShort(row) ? "font-semibold text-red-700 dark:text-red-400" : ""}`}
                        >
                          {money(row.collected)}
                        </td>
                      );
                      const evidence = (
                        <td className="px-4 py-3 text-xs">
                          {row.deliveredVia && (
                            <p>{DELIVERED_VIA_LABEL[row.deliveredVia] ?? row.deliveredVia}</p>
                          )}
                          <p className="text-muted-foreground">
                            {row.photos > 0 && `${row.photos} foto${row.photos === 1 ? "" : "s"}`}
                            {row.photos > 0 && row.pendingPayments > 0 && " · "}
                            {row.pendingPayments > 0 &&
                              `${row.pendingPayments} pago(s) por validar`}
                          </p>
                          {row.clientConfirmedAt && (
                            <p className="text-green-700 dark:text-green-400">
                              El cliente confirmó · {time(row.clientConfirmedAt)}
                            </p>
                          )}
                          <DeliveryPhotoState
                            linkId={row.linkId}
                            orderId={row.orderId}
                            orderNumber={row.orderNumber}
                            photo={row.photo}
                            canUpload={row.reviewStatus === "PENDING"}
                          />
                        </td>
                      );
                      return (
                        <tr
                          key={`${row.linkId}-${row.orderId}`}
                          className="border-b last:border-0"
                          data-testid="delivery-review-row"
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2 font-semibold">
                              <span>{row.orderNumber}</span>
                              <OrderDetailButton
                                orderId={row.orderId}
                                orderNumber={row.orderNumber}
                              />
                            </div>
                            <p className="text-xs text-muted-foreground">{row.clientName ?? "–"}</p>
                          </td>
                          {scope === "pending" ? (
                            <>
                              <td className="px-4 py-3">
                                <Badge variant={status.badge}>{status.label}</Badge>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  {time(row.deliveredAt)}
                                </p>
                              </td>
                              {evidence}
                              <td className="px-4 py-3 text-right">{money(row.toCollect)}</td>
                              {collected}
                            </>
                          ) : (
                            <>
                              <td className="px-4 py-3">
                                <p>
                                  {row.driverName} · {row.courierName}
                                </p>
                                <p className="text-xs text-muted-foreground">{row.linkLabel}</p>
                              </td>
                              <td className="px-4 py-3">{time(row.deliveredAt)}</td>
                              {collected}
                              {evidence}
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
                            </>
                          )}
                          <td className="px-4 py-3">
                            <div className="flex justify-end gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setOpenId(row.orderId)}
                                aria-label={`Revisar entrega de ${row.orderNumber}`}
                              >
                                <ClipboardCheck />{" "}
                                {row.reviewStatus === "PENDING" ? "Revisar" : "Ver"}
                              </Button>
                              {row.reviewStatus === "PENDING" && canApprove(row) && (
                                <Button
                                  size="sm"
                                  disabled={approve.isPending}
                                  onClick={() => approveRoute(linkId, [row.orderId])}
                                  aria-label={`Marcar conforme ${row.orderNumber}`}
                                >
                                  Conforme
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {rest.map((order) => (
                      <tr key={order.orderId} className="border-b last:border-0">
                        <td className="px-4 py-3">
                          <b>{order.orderNumber}</b>
                          <p className="text-xs text-muted-foreground">{order.clientName ?? "–"}</p>
                        </td>
                        <td className="px-4 py-3">
                          <RouteOrderStatus order={order} />
                        </td>
                        <td className="px-4 py-3">—</td>
                        <td className="px-4 py-3 text-right">{money(order.toCollect)}</td>
                        <td className="px-4 py-3 text-right">
                          {order.collected > 0 ? money(order.collected) : "—"}
                        </td>
                        <td className="px-4 py-3 text-right text-xs text-muted-foreground">
                          {order.status === "FAILED" && (
                            <Link
                              href="/operaciones/links-repartidores"
                              className="text-primary underline"
                            >
                              Pasar a otro repartidor o a Preparados
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {scope === "pending" && route && <RouteSummary route={route} />}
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
                    Aprobar {withPhoto.length} {withPhoto.length === 1 ? "entrega" : "entregas"}
                    {withPhoto.every((row) => row.photos > 0) && " con foto"}
                  </Button>
                  <p className="flex-1 basis-64 text-xs text-muted-foreground">
                    {withoutPhoto > 0 && `${withoutPhoto} sin foto: revísalas una por una. `}
                    Al confirmar, pasan a Entregado con la fecha que marcó el repartidor. Los pagos
                    que registró el repartidor se validan antes de aprobar.
                    {rest.some((order) => order.status === "ASSIGNED") &&
                      " El repartidor todavía está en ruta."}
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
