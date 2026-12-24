"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DELIVERY_POLL_OPTIONS } from "./delivery-polling";
import { Ban, Copy, Flag, Info, List, Loader2, MessageCircle, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DELIVERY_LINK_STATUS_BADGE,
  DELIVERY_LINK_STATUS_LABEL,
  listDeliveryLinks,
  type DeliveryLinkSummary,
} from "@/services/deliveryLinksService";
import { useAuth } from "@/contexts/AuthContext";
import { AnularLinkDialog } from "./AnularLinkDialog";
import { DeliveryLinkClosingDialog } from "./DeliveryLinkClosingDialog";
import { DeliveryLinkOrdersDialog } from "./DeliveryLinkOrdersDialog";
import { PhotoFailuresCard } from "./PhotoFailuresCard";
import { NuevoLinkDialog, type DeliveryLinkGuideOption, type DeliveryLinkOrderOption } from "./NuevoLinkDialog";
import { useDeliveryLinkShare } from "./useDeliveryLinkShare";

type Tab = "active" | "history";

interface DeliveryLinksViewProps {
  companyId: string;
  guides: DeliveryLinkGuideOption[];
  ordersByGuide: Record<string, DeliveryLinkOrderOption[]>;
}

const dateTime = (value: string) =>
  new Date(value).toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

export const deliveryLinksQueryKey = (companyId: string, tab: Tab) => ["delivery-links", companyId, tab] as const;

export function DeliveryLinksView({ companyId, guides, ordersByGuide }: DeliveryLinksViewProps) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("active");
  const [creating, setCreating] = useState(false);
  const [cancelling, setCancelling] = useState<DeliveryLinkSummary | null>(null);
  const [viewing, setViewing] = useState<DeliveryLinkSummary | null>(null);
  const [closing, setClosing] = useState<DeliveryLinkSummary | null>(null);
  const { hasPermission } = useAuth();
  const share = useDeliveryLinkShare();

  const query = useQuery({
    queryKey: deliveryLinksQueryKey(companyId, tab),
    queryFn: () => listDeliveryLinks(tab),
    retry: false,
    ...DELIVERY_POLL_OPTIONS,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["delivery-links", companyId] });
  const kpis = query.data?.kpis;
  const items = query.data?.items ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-lg border border-secondary/30 bg-secondary/10 p-4 text-sm text-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-secondary" />
        <p>
          Cada repartidor recibe un link temporal con sus pedidos. El link muestra cliente, DNI, dirección, comentario y monto. Vence
          solo («Solo hoy» o 48 horas) y puedes anularlo cuando quieras.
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
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{kpi.label}</p>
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
              onClick={() => setTab(value)}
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

      <div className="overflow-x-auto rounded-xl border bg-card">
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
        ) : items.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted-foreground">
            {tab === "active" ? "No hay links activos. Crea uno desde una guía." : "Todavía no hay links en el historial."}
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3 font-medium">Repartidor</th>
                <th className="px-4 py-3 font-medium">Guía</th>
                <th className="px-4 py-3 font-medium">Pedidos</th>
                <th className="px-4 py-3 font-medium">Entregados</th>
                <th className="px-4 py-3 font-medium">Estado</th>
                <th className="px-4 py-3 font-medium">{tab === "active" ? "Vence" : "Creado"}</th>
                <th className="px-4 py-3 text-right font-medium">Link</th>
              </tr>
            </thead>
            <tbody>
              {items.map((link) => (
                <tr key={link.id} className="border-b last:border-0" data-testid="delivery-link-row">
                  <td className="px-4 py-3">
                    <p className="font-semibold">{link.driverName}</p>
                    <p className="text-xs text-muted-foreground">
                      {link.courierName} · {link.label}
                    </p>
                  </td>
                  <td className="px-4 py-3">{link.guideNumber ?? "–"}</td>
                  <td className="px-4 py-3">{link.counts.orders}</td>
                  <td className="px-4 py-3 font-semibold">
                    {link.counts.delivered}/{link.counts.orders}
                    {link.counts.failed > 0 && (
                      <p className="whitespace-nowrap text-xs font-medium text-red-700">
                        {link.counts.failed} no {link.counts.failed === 1 ? "entregado" : "entregados"}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={DELIVERY_LINK_STATUS_BADGE[link.status]}>{DELIVERY_LINK_STATUS_LABEL[link.status]}</Badge>
                    {link.status === "CANCELLED" && link.cancelReason && (
                      <p className="mt-1 max-w-48 text-xs text-muted-foreground" title={link.cancelReason}>
                        {link.cancelReason}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{dateTime(tab === "active" ? link.expiresAt : link.createdAt)}</td>
                  <td className="px-4 py-3">
                    {link.status === "ACTIVE" ? (
                      <div className="flex justify-end gap-2">
                        <Button variant="outline" size="sm" onClick={() => setViewing(link)} aria-label={`Ver pedidos del link ${link.label}`}>
                          <List /> Pedidos
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => setClosing(link)} aria-label={`Cierre del día del link ${link.label}`}>
                          <Flag /> Cierre
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => share.copy(link)} disabled={share.busyId === link.id}>
                          <Copy /> Copiar
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => share.sendWhatsApp(link)} disabled={share.busyId === link.id}>
                          <MessageCircle /> WhatsApp
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setCancelling(link)} aria-label={`Anular link ${link.label}`}>
                          <Ban /> Anular
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-end gap-2">
                        <Button variant="outline" size="sm" onClick={() => setViewing(link)} aria-label={`Ver pedidos del link ${link.label}`}>
                          <List /> Pedidos
                        </Button>
                        {link.status !== "CANCELLED" && (
                          <Button variant="outline" size="sm" onClick={() => setClosing(link)} aria-label={`Cierre del día del link ${link.label}`}>
                            <Flag /> Cierre
                          </Button>
                        )}
                        <p className="text-xs text-muted-foreground">Sin acceso</p>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <PhotoFailuresCard companyId={companyId} />

      <NuevoLinkDialog
        open={creating}
        onOpenChange={setCreating}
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
      <AnularLinkDialog link={cancelling} onClose={() => setCancelling(null)} onCancelled={() => void refresh()} />
    </div>
  );
}
