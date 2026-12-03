"use client";

import { useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { DeliveryLinksView } from "@/components/delivery-links/DeliveryLinksView";
import type { DeliveryLinkGuideOption, DeliveryLinkOrderOption } from "@/components/delivery-links/NuevoLinkDialog";
import { useBusinessGuides } from "@/hooks/useBusinessGuides";
import { useBusinessOrders } from "@/hooks/useBusinessOrders";
import { DELIVERY_LINK_GUIDE_STATUSES } from "@/services/deliveryLinksService";

interface GuideRow extends DeliveryLinkGuideOption {
  status: string;
  orderIds?: string[];
  created_at?: string;
}

/** Módulo Repartidor (item 140), parte 1. Visible para todos los roles de la empresa. */
export default function LinksRepartidoresPage() {
  const { auth } = useAuth();
  const companyId = auth?.company?.id;
  const guideQuery = useBusinessGuides<GuideRow>();
  const orderQuery = useBusinessOrders();

  const guides = useMemo(
    () =>
      guideQuery.guides
        .filter((guide) => DELIVERY_LINK_GUIDE_STATUSES.includes(guide.status))
        .sort((a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime()),
    [guideQuery.guides],
  );
  const ordersByGuide = useMemo(() => {
    const byId = new Map(orderQuery.orders.map((order) => [order.id, order]));
    const result: Record<string, DeliveryLinkOrderOption[]> = {};
    for (const guide of guides) {
      const options = (guide.orderIds ?? []).flatMap((id) => {
        const order = byId.get(id);
        return order ? [{ id, orderNumber: order.orderNumber, customerName: order.customer?.fullName ?? null, status: order.status }] : [];
      });
      // Si falta algún pedido en la consulta del negocio, no se ofrece lista parcial: el link lleva todos los listos.
      if (options.length === (guide.orderIds ?? []).length) result[guide.id] = options;
    }
    return result;
  }, [guides, orderQuery.orders]);

  if (!companyId) return <p role="status">Selecciona una empresa para ver los links de repartidores.</p>;
  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-heading text-2xl font-bold">Links de repartidores</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Links temporales por courier con los pedidos asignados de una guía.
        </p>
      </header>
      <DeliveryLinksView key={companyId} companyId={companyId} guides={guides} ordersByGuide={ordersByGuide} />
    </div>
  );
}
