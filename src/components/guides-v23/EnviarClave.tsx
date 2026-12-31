"use client";

import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { ShippingKeyPadlock } from "@/components/couriers/ShippingKeyPadlock";
import { pickupKeyLinkMessage, pickupKeyMessage } from "@/components/liquidaciones-courier/liquidationFormat";
import { WhatsAppMessageModal, type WhatsAppRecipient } from "@/components/liquidaciones-courier/WhatsAppMessageModal";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { ensureTrackingTokens } from "@/lib/ensureTrackingTokens";
import { isSalesOnlyAuth, salioParaClave } from "@/lib/salesOnly";
import { buildTrackingUrl } from "@/lib/trackingToken";

// FEAT-43 C1 — enviar la clave de recojo sin verla: el cliente la abre desde su link de rastreo.

type ConClave = Parameters<typeof pickupKeyMessage>[0] & { orderId: string; customerPhone: string | null };

/** Mensajes de la clave: con la clave a la vista (dueño) va en el texto; sin ella va el link. Sin token no hay mensaje. */
export function useMensajesClave() {
  const { auth } = useAuth();
  const [preparando, setPreparando] = useState(false);
  const negocio = auth?.company?.name ?? "Tu negocio";
  const preparar = async (orders: ConClave[]): Promise<WhatsAppRecipient[]> => {
    setPreparando(true);
    try {
      const sinClave = orders.filter((o) => !o.shippingKey);
      const sinToken = new Set(sinClave.length ? await ensureTrackingTokens(sinClave, (auth?.company?.stores ?? []).map((s) => s.id)) : []);
      if (sinToken.size) toast.error(`No se pudo preparar el link de ${[...sinToken].join(", ")}. Intenta de nuevo.`);
      return orders
        .filter((o) => o.shippingKey || !sinToken.has(o.orderNumber))
        .map((o) => ({
          key: o.orderId,
          label: `${o.orderNumber} · ${o.customerName ?? "Cliente"}`,
          phone: o.customerPhone,
          message: o.shippingKey ? pickupKeyMessage(o, negocio) : pickupKeyLinkMessage(o, buildTrackingUrl(o.orderNumber), negocio),
        }));
    } finally {
      setPreparando(false);
    }
  };
  return { preparar, preparando };
}

export interface PedidoClave {
  id: string;
  orderNumber: string;
  status: string;
  guideNumber?: string | null;
  externalTrackingNumber?: string | null;
  shalomStatus?: string | null;
  customerName: string | null;
  phone: string | null;
}

export function EnviarClaveButton({ order, listo }: { order: PedidoClave; listo: boolean }) {
  const { preparar, preparando } = useMensajesClave();
  const [destinatarios, setDestinatarios] = useState<WhatsAppRecipient[] | null>(null);
  if (order.status === "ENTREGADO" || order.status === "ANULADO") return <span className="text-xs text-muted-foreground">Pedido cerrado</span>;
  if (order.status === "EN_RETORNO" || order.status === "DEVUELTO_POR_RESOLVER") return <span className="text-xs text-muted-foreground">Vuelve a la tienda</span>;
  const abrir = async () => {
    const lista = await preparar([{
      orderId: order.id, orderNumber: order.orderNumber, customerName: order.customerName, customerPhone: order.phone,
      agencyName: null, province: null, district: null, olvaStatus: null, shippingKey: null,
    }]);
    if (lista.length) setDestinatarios(lista);
  };
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 w-24 px-1.5 text-[10px] leading-tight"
        aria-label={`Enviar clave de ${order.orderNumber} al cliente`}
        title={listo ? "El cliente ve su clave en su link de rastreo." : "Se envía cuando el pedido no tenga saldo por cobrar."}
        disabled={!listo || preparando}
        onClick={(e) => { e.stopPropagation(); void abrir(); }}
      >
        Enviar clave
      </Button>
      <WhatsAppMessageModal open={!!destinatarios} title="Clave de recojo" recipients={destinatarios ?? []} onClose={() => setDestinatarios(null)} />
    </>
  );
}

function SegunVersion({ oculto, children }: { oculto: ReactNode; children: ReactNode }) {
  return useGuiasV23() ? oculto : children;
}

/** Con la versión 2.3, Ventas no ve la clave de un pedido que ya salió: en su lugar va `oculto`. Los demás, igual que siempre. */
export function ClaveOculta({ order, oculto = null, children }: { order: Omit<PedidoClave, "customerName" | "phone" | "id" | "orderNumber"> | null | undefined; oculto?: ReactNode; children: ReactNode }) {
  const { auth } = useAuth();
  if (!isSalesOnlyAuth(auth) || !salioParaClave(order)) return children;
  return <SegunVersion oculto={oculto}>{children}</SegunVersion>;
}

/** Candado de la clave; para Ventas con el pedido en camino, «Enviar clave». `listo`: sin saldo por cobrar. */
export function ClaveOEnviar({ order, listo, onRevealed }: { order: PedidoClave; listo: boolean; onRevealed: (key: string) => void }) {
  return (
    <ClaveOculta order={order} oculto={<EnviarClaveButton order={order} listo={listo} />}>
      <ShippingKeyPadlock orderId={order.id} orderNumber={order.orderNumber} onRevealed={onRevealed} />
    </ClaveOculta>
  );
}
