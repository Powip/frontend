"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Ban, Copy, Link2, Loader2, MessageCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DELIVERY_LINK_GUIDE_STATUSES,
  DELIVERY_LINK_STATUS_BADGE,
  DELIVERY_LINK_STATUS_LABEL,
  listGuideDeliveryLinks,
  type DeliveryLinkSummary,
} from "@/services/deliveryLinksService";
import { admiteLinkRepartidor } from "@/utils/courierNormalizer";
import { AnularLinkDialog } from "./AnularLinkDialog";
import { NuevoLinkDialog, type DeliveryLinkGuideOption, type DeliveryLinkOrderOption } from "./NuevoLinkDialog";
import { DELIVERY_POLL_MS } from "./delivery-polling";
import { useDeliveryLinkShare } from "./useDeliveryLinkShare";

interface DeliveryLinkGuideCardProps {
  guide: DeliveryLinkGuideOption & { status: string };
  orders: DeliveryLinkOrderOption[];
  /** FEAT-43 C1: con la versión 2.3 solo la guía de motorizado o courier manual lleva link. */
  guiasV23?: boolean;
}

const time = (value: string) =>
  new Date(value).toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

/** Links del repartidor de una guía, dentro de «Courier / Repartidor» en Detalles de Guía. */
export function DeliveryLinkGuideCard({ guide, orders, guiasV23 = false }: DeliveryLinkGuideCardProps) {
  const [creating, setCreating] = useState(false);
  const [cancelling, setCancelling] = useState<DeliveryLinkSummary | null>(null);
  const share = useDeliveryLinkShare();
  // Estado propio (sin react-query): el modal de guía también se monta fuera del QueryClientProvider.
  const [state, setState] = useState<{ guideId: string; links: DeliveryLinkSummary[] | null; error: boolean }>({
    guideId: guide.id,
    links: null,
    error: false,
  });
  const latestGuide = useRef(guide.id);
  latestGuide.current = guide.id;

  const load = useCallback(async () => {
    const guideId = guide.id;
    try {
      const links = await listGuideDeliveryLinks(guideId);
      if (latestGuide.current === guideId) setState({ guideId, links, error: false });
    } catch {
      // Refresco de fondo fallido: se conserva lo que ya se mostraba en vez de tapar la tarjeta con un error.
      if (latestGuide.current === guideId)
        setState((prev) =>
          prev.guideId === guideId && prev.links ? prev : { guideId, links: null, error: true },
        );
    }
  }, [guide.id]);
  const refresh = useCallback(() => void load(), [load]);

  useEffect(() => {
    void load();
  }, [load]);

  // Auto-refresco solo con la pestaña visible; al volver a ella se actualiza de inmediato.
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void load();
    };
    const id = setInterval(tick, DELIVERY_POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [load]);

  const current = state.guideId === guide.id ? state : { links: null, error: false };
  const query = { isPending: !current.links && !current.error, isError: current.error };
  const links = current.links ?? [];
  const active = links.filter((link) => link.status === "ACTIVE");
  const past = links.filter((link) => link.status !== "ACTIVE").slice(0, 3);
  const admiteLink = !guiasV23 || admiteLinkRepartidor(guide.courierName);
  const canCreate = admiteLink && DELIVERY_LINK_GUIDE_STATUSES.includes(guide.status);
  const ordersByGuide = useMemo(() => ({ [guide.id]: orders }), [guide.id, orders]);

  return (
    <div className="space-y-2 border-t pt-3" data-testid="delivery-link-guide-card">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Link2 className="size-4 text-primary" />
          Link del repartidor
        </p>
        {canCreate && (
          <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
            Crear link
          </Button>
        )}
      </div>

      {query.isPending ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3 animate-spin" /> Cargando links…
        </p>
      ) : query.isError ? (
        <p className="text-xs text-muted-foreground">No se pudieron cargar los links de esta guía.</p>
      ) : links.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {!admiteLink
            ? "El link es solo para motorizado propio o courier manual."
            : canCreate
              ? "Sin links. Crea uno para que el repartidor vea sus pedidos en el celular."
              : "Aprueba la guía para crear un link."}
        </p>
      ) : null}

      {active.map((link) => (
        <div key={link.id} className="space-y-2 rounded-lg border border-primary/20 bg-primary/5 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold">
                {link.driverName} <span className="font-normal text-muted-foreground">· {link.courierName}</span>
              </p>
              <p className="text-xs text-muted-foreground">
                {link.label} · {link.counts.orders} pedidos · {link.counts.delivered} entregados · vence {time(link.expiresAt)}
                {link.openCount > 0 ? ` · abierto ${link.openCount} ${link.openCount === 1 ? "vez" : "veces"}` : " · aún no abierto"}
              </p>
            </div>
            <Badge variant={DELIVERY_LINK_STATUS_BADGE[link.status]}>{DELIVERY_LINK_STATUS_LABEL[link.status]}</Badge>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => share.copy(link)} disabled={share.busyId === link.id}>
              <Copy /> Copiar link
            </Button>
            <Button size="sm" variant="secondary" onClick={() => share.sendWhatsApp(link)} disabled={share.busyId === link.id}>
              <MessageCircle /> WhatsApp
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setCancelling(link)}>
              <Ban /> Anular
            </Button>
          </div>
        </div>
      ))}

      {past.map((link) => (
        <div key={link.id} className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            {link.label} · {link.driverName} · {time(link.createdAt)}
          </span>
          <Badge variant={DELIVERY_LINK_STATUS_BADGE[link.status]}>{DELIVERY_LINK_STATUS_LABEL[link.status]}</Badge>
        </div>
      ))}

      <NuevoLinkDialog open={creating} onOpenChange={setCreating} guide={guide} ordersByGuide={ordersByGuide} soloManual={guiasV23} onCreated={refresh} />
      <AnularLinkDialog link={cancelling} onClose={() => setCancelling(null)} onCancelled={refresh} />
    </div>
  );
}
