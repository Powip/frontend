"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DELIVERY_POLL_OPTIONS } from "./delivery-polling";
import { Info, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  listDeliveryLinks,
  listDeliveryRouteOrders,
  type DeliveryLinkSummary,
} from "@/services/deliveryLinksService";
import { OrderDetailModalProvider } from "@/components/orders/OrderDetailModal";
import { useAuth } from "@/contexts/AuthContext";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { AnularLinkDialog } from "./AnularLinkDialog";
import { DeliveryLinkCard } from "./DeliveryLinkCard";
import { DeliveryLinkClosingDialog } from "./DeliveryLinkClosingDialog";
import { DeliveryLinkOrdersDialog } from "./DeliveryLinkOrdersDialog";
import { PhotoFailuresCard } from "./PhotoFailuresCard";
import {
  NuevoLinkDialog,
  type DeliveryLinkGuideOption,
  type DeliveryLinkOrderOption,
} from "./NuevoLinkDialog";
import { useDeliveryLinkShare } from "./useDeliveryLinkShare";

type Tab = "active" | "history";

interface DeliveryLinksViewProps {
  companyId: string;
  guides: DeliveryLinkGuideOption[];
  ordersByGuide: Record<string, DeliveryLinkOrderOption[]>;
}

/** Tarjetas por página: con sus pedidos caben en una sola llamada (tope del servidor: 50). */
const PAGE = 20;

export const deliveryLinksQueryKey = (companyId: string, tab: Tab) =>
  ["delivery-links", companyId, tab] as const;

export function DeliveryLinksView({ companyId, guides, ordersByGuide }: DeliveryLinksViewProps) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("active");
  const [creating, setCreating] = useState(false);
  const [cancelling, setCancelling] = useState<DeliveryLinkSummary | null>(null);
  const [viewing, setViewing] = useState<DeliveryLinkSummary | null>(null);
  const [closing, setClosing] = useState<DeliveryLinkSummary | null>(null);
  const [page, setPage] = useState(0);
  const { hasPermission } = useAuth();
  const guiasV23 = useGuiasV23();
  const share = useDeliveryLinkShare();

  const query = useQuery({
    queryKey: deliveryLinksQueryKey(companyId, tab),
    queryFn: () => listDeliveryLinks(tab),
    retry: false,
    ...DELIVERY_POLL_OPTIONS,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["delivery-links", companyId] });
  const kpis = query.data?.kpis;
  const all = query.data?.items ?? [];
  const lastPage = Math.max(0, Math.ceil(all.length / PAGE) - 1);
  const current = Math.min(page, lastPage);
  const items = all.slice(current * PAGE, (current + 1) * PAGE);
  const ids = items.map((link) => link.id);
  // La clave empieza igual que la de los links: lo que refresca los links refresca también sus pedidos.
  const routes = useQuery({
    queryKey: ["delivery-links", companyId, "orders", ids],
    queryFn: () => listDeliveryRouteOrders(ids),
    enabled: ids.length > 0,
    retry: false,
    ...DELIVERY_POLL_OPTIONS,
    refetchInterval: 30_000,
  });

  return (
    <OrderDetailModalProvider isOperaciones showTracking onOrderUpdated={() => void refresh()}>
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-lg border border-secondary/30 bg-secondary/10 p-4 text-sm text-foreground">
          <Info className="mt-0.5 size-4 shrink-0 text-secondary" />
          <p>
            Cada repartidor recibe un link temporal con sus pedidos. El link muestra cliente, DNI,
            dirección, comentario y monto. Vence solo («Solo hoy» o 48 horas) y puedes anularlo cuando
            quieras.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            { label: "Links activos", value: kpis?.activeLinks, tone: "text-primary" },
            { label: "Pedidos en ruta", value: kpis?.ordersInRoute, tone: "text-secondary" },
            { label: "Entregados hoy", value: kpis?.deliveredToday, tone: "text-green-700" },
            { label: "Fallidos hoy", value: kpis?.failedToday, tone: "text-red-700" },
          ].map((kpi) => (
            <div key={kpi.label} className="rounded-xl border bg-card p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {kpi.label}
              </p>
              <p className={`mt-1 font-heading text-2xl font-bold ${kpi.tone}`}>{kpi.value ?? "–"}</p>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" className="inline-flex rounded-lg bg-muted p-1">
            {(["active", "history"] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                onClick={() => {
                  setTab(value);
                  setPage(0);
                }}
                className={`rounded-md px-4 py-1.5 text-sm font-medium ${
                  tab === value ? "bg-background text-primary shadow-sm" : "text-muted-foreground"
                }`}
              >
                {value === "active" ? "Activos" : "Historial"}
              </button>
            ))}
          </div>
          <Button onClick={() => setCreating(true)}>
            <Plus />
            Nuevo link
          </Button>
        </div>

        {items.length === 0 ? (
          <div className="rounded-xl border bg-card">
            {query.isPending ? (
              <div className="flex items-center justify-center gap-2 p-10 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Cargando links…
              </div>
            ) : query.isError && !query.data ? (
              <div className="space-y-3 p-10 text-center text-sm">
                <p>No se pudieron cargar los links.</p>
                <Button variant="outline" size="sm" onClick={() => query.refetch()}>
                  Reintentar
                </Button>
              </div>
            ) : (
              <p className="p-10 text-center text-sm text-muted-foreground">
                {tab === "active"
                  ? "No hay links activos. Crea uno desde una guía."
                  : "Todavía no hay links en el historial."}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((link) => (
              <DeliveryLinkCard
                key={link.id}
                link={link}
                orders={routes.data?.orders.filter((order) => order.linkId === link.id)}
                ordersFailed={routes.isError}
                route={routes.data?.routes.find((route) => route.linkId === link.id)}
                busy={share.busyId === link.id}
                onView={() => setViewing(link)}
                onClosing={() => setClosing(link)}
                onCopy={() => void share.copy(link)}
                onWhatsApp={() => void share.sendWhatsApp(link)}
                onCancel={() => setCancelling(link)}
                onOpen={() => void share.open(link)}
              />
            ))}
            {lastPage > 0 && (
              <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
                <span>
                  Página {current + 1} de {lastPage + 1}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={current === 0}
                  onClick={() => setPage(current - 1)}
                >
                  Anterior
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={current === lastPage}
                  onClick={() => setPage(current + 1)}
                >
                  Siguiente
                </Button>
              </div>
            )}
          </div>
        )}

        <PhotoFailuresCard companyId={companyId} />

        <NuevoLinkDialog
          open={creating}
          onOpenChange={setCreating}
          soloManual={guiasV23}
          guides={guides}
          ordersByGuide={ordersByGuide}
          onCreated={() => {
            setTab("active");
            void refresh();
          }}
        />
        <DeliveryLinkOrdersDialog link={viewing} onClose={() => setViewing(null)} />
        <DeliveryLinkClosingDialog
          link={closing}
          canHandleCash={hasPermission("VIEW_FINANCES")}
          onClose={() => setClosing(null)}
          onChanged={() => void refresh()}
        />
        <AnularLinkDialog
          link={cancelling}
          onClose={() => setCancelling(null)}
          onCancelled={() => void refresh()}
        />
      </div>
    </OrderDetailModalProvider>
  );
}
