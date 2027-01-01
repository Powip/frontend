"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import {
  deliveryLinkError,
  deliveryLinkMessage,
  getDeliveryLink,
  whatsappUrl,
  type DeliveryLinkSummary,
} from "@/services/deliveryLinksService";

/**
 * Copiar y enviar por WhatsApp. La URL no viaja en la lista: se pide al detalle (que audita la consulta)
 * y solo existe mientras el link sigue activo.
 */
export function useDeliveryLinkShare() {
  const [busyId, setBusyId] = useState<string | null>(null);

  const resolveUrl = useCallback(async (link: DeliveryLinkSummary) => {
    setBusyId(link.id);
    try {
      const detail = await getDeliveryLink(link.id);
      if (!detail.url) {
        toast.error("El link ya no está activo.");
        return null;
      }
      return detail.url;
    } catch (error) {
      toast.error(deliveryLinkError(error, "No se pudo obtener el link."));
      return null;
    } finally {
      setBusyId(null);
    }
  }, []);

  const copy = useCallback(
    async (link: DeliveryLinkSummary) => {
      const url = await resolveUrl(link);
      if (!url) return;
      try {
        await navigator.clipboard.writeText(url);
        toast.success("Link copiado");
      } catch {
        toast.error("No se pudo copiar. Ábrelo desde el detalle.");
      }
    },
    [resolveUrl],
  );

  // La ventana se abre antes del await para que el navegador no la bloquee.
  const openWith = useCallback(
    async (link: DeliveryLinkSummary, target: (url: string) => string) => {
      const popup = window.open("about:blank", "_blank");
      if (popup) popup.opener = null;
      const url = await resolveUrl(link);
      if (!url) {
        popup?.close();
        return;
      }
      if (popup) popup.location.href = target(url);
      else window.location.href = target(url);
    },
    [resolveUrl],
  );
  const sendWhatsApp = useCallback(
    (link: DeliveryLinkSummary) =>
      openWith(link, (url) => whatsappUrl(link.driverPhone, deliveryLinkMessage(link, url))),
    [openWith],
  );
  const open = useCallback((link: DeliveryLinkSummary) => openWith(link, (url) => url), [openWith]);

  return { busyId, copy, sendWhatsApp, open };
}
