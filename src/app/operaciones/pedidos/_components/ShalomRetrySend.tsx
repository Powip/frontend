"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import axiosAuth from "@/lib/axiosAuth";
import { API } from "@/lib/api";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import SendToShalomModal from "@/components/shalom/SendToShalomModal";
import type { ShippingGuide } from "@/components/modals/GuideDetailsModal";
import { asShippingRecipient } from "@/utils/shippingRecipient";

interface Loaded {
  guide: ShippingGuide;
  orders: Array<Record<string, unknown>>;
}

/** «Reintentar envío»: abre «Enviar a Shalom Pro» solo con este pedido de su guía. */
export function ShalomRetrySend({
  sale,
  companyId,
  onClose,
  onSent,
}: {
  sale: { id: string; orderNumber: string };
  companyId?: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const conPagador = useGuiasV23();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [guide, receipt] = await Promise.all([
          axiosAuth.get<ShippingGuide | null>(`${API.courier}/shipping-guides/order/${sale.id}`),
          axiosAuth.get<Record<string, unknown>>(`${API.ventas}/order-header/manual/${sale.id}/receipt`),
        ]);
        if (!active) return;
        if (!guide.data?.id) throw new Error("sin guía");
        setLoaded({ guide: guide.data, orders: [{ ...asShippingRecipient(receipt.data as { customer: object }), id: sale.id }] });
      } catch {
        if (!active) return;
        toast.error(`No se pudo abrir el envío de ${sale.orderNumber}. Revisa que tenga una guía de salida.`);
        closeRef.current();
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [sale.id, sale.orderNumber]);

  if (!loaded) return null;

  return (
    <SendToShalomModal
      open
      guideId={loaded.guide.id}
      guide={loaded.guide}
      conPagador={conPagador}
      companyId={companyId}
      orders={loaded.orders}
      onClose={onClose}
      onSuccess={onSent}
    />
  );
}
