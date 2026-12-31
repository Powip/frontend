"use client";

import { ArrowRight } from "lucide-react";
import { useMemo } from "react";
import { WhatsAppIcon } from "@/components/shared/WhatsAppIcon";
import { Button } from "@/components/ui/button";
import { useCcMesa } from "@/hooks/useCcMesa";
import { useStorePolicy } from "@/hooks/useCrmOrderPanel";
import type { MesaItem } from "@/services/atencionClienteService";
import { adelantoOk, adelantoRequerido } from "./mesaRules";

/** Enlace a la Mesa con el pedido elegido (lo lee la página de Gestión CC). */
export function mesaHref(orderId: string): string {
  return `/atencion-cliente?vista=mesa&pedido=${encodeURIComponent(orderId)}`;
}

/**
 * Aviso a Gestión CC cuando ya está abierta: `router.push` a la misma ruta solo cambia la URL
 * y la página no vuelve a leerla. La página escucha este evento y abre la Mesa con ese pedido.
 */
export const ABRIR_MESA_EVENTO = "powip:abrir-mesa";

/**
 * Texto del aviso (cap. 22.6): primero los datos que faltan, luego el adelanto.
 * `requerido` null = no se pudo leer la política de la tienda: no se afirma nada del adelanto.
 */
export function textoAvisoMesa(
  item: Pick<MesaItem, "faltan" | "adelanto">,
  requerido: number | null,
): string {
  if (item.faltan.length) return `Para confirmar falta: ${item.faltan.join(", ")}.`;
  if (requerido === null) return "";
  return adelantoOk(item, requerido) ? "Listo para confirmar." : "Falta el adelanto.";
}

interface Props {
  orderId: string;
  storeId: string;
  onOpenMesa: (href: string) => void;
}

/**
 * CRM v16 fase 8 (cap. 22.6): en el modal «Ver pedido» de un COD por confirmar,
 * aviso de qué falta y botón para abrir ese pedido en la Mesa de trabajo.
 * Usa la misma cola de la Mesa: si el pedido no está en ella (o no hay permiso), no se muestra.
 */
export function MesaOrderBanner({ orderId, storeId, onOpenMesa }: Props) {
  const mesa = useCcMesa({ storeIds: [storeId] });
  const item = useMemo(
    () => mesa.data?.items.find((i) => i.order.id === orderId) ?? null,
    [mesa.data, orderId],
  );
  const policy = useStorePolicy(storeId, !!item);
  if (!item) return null;
  const requerido = policy.isSuccess ? adelantoRequerido(policy.data) : null;
  const texto = textoAvisoMesa(item, requerido);
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100"
    >
      <WhatsAppIcon className="h-4 w-4 shrink-0 text-emerald-600" />
      <p className="m-0 min-w-[12rem] flex-1">
        <span className="font-semibold">Gestión por WhatsApp.</span>
        {texto ? ` ${texto}` : null}
      </p>
      <Button
        type="button"
        size="sm"
        className="shrink-0"
        onClick={() => {
          onOpenMesa(mesaHref(orderId));
          window.dispatchEvent(new CustomEvent<string>(ABRIR_MESA_EVENTO, { detail: orderId }));
        }}
      >
        Abrir en la mesa de trabajo <ArrowRight className="ml-1 h-4 w-4" />
      </Button>
    </div>
  );
}
