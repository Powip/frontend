import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { pickupKeyMessage } from "@/components/liquidaciones-courier/liquidationFormat";
import { WhatsAppMessageModal, type WhatsAppRecipient } from "@/components/liquidaciones-courier/WhatsAppMessageModal";
import { useAuth } from "@/contexts/AuthContext";
import { getPickupKeys, liquidationErrorMessage, logWhatsapp } from "@/services/courierLiquidationsService";
import { PickupNotice } from "./pickupKeys";

/** FEAT-43 T3 — Rastreo: claves de recojo de Shalom listas para enviar (saldo validado y flete resuelto). */
export function PickupKeysBar() {
  const { auth } = useAuth();
  const companyId = auth?.company?.id;
  const business = auth?.company?.name ?? "Tu negocio";
  const queryClient = useQueryClient();
  const key = ["courier-liquidations", companyId, "pickup-keys"];
  const [recipients, setRecipients] = useState<WhatsAppRecipient[] | null>(null);
  const { data } = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => getPickupKeys(companyId!, signal),
    enabled: !!companyId,
    retry: false,
    staleTime: 60_000,
  });
  if (!data?.orders || !companyId) return null;

  const ready = data.orders.filter((o) => o.clave?.estado === "lista");
  // La clave solo viaja al dueño de la cuenta.
  const sendable = ready.filter((o) => o.shippingKey);
  const open = () =>
    setRecipients(
      sendable.map((o) => ({
        key: o.orderId,
        label: `${o.orderNumber} · ${o.customerName ?? "Cliente"}`,
        phone: o.customerPhone,
        message: pickupKeyMessage({ ...o, province: null, district: null, olvaStatus: null }, business),
      })),
    );
  const onSent = (orderIds: string[]) => {
    const guideId = ready.find((o) => o.orderId === orderIds[0])?.guideId;
    logWhatsapp(companyId, { kind: "clave_recojo", guideId, orderIds })
      .catch((error) => toast.error(liquidationErrorMessage(error, "No se pudo registrar el envío de la clave.")))
      .finally(() => queryClient.invalidateQueries({ queryKey: key }));
  };
  return (
    <>
      <PickupNotice
        testId="claves-recojo"
        title={`Clave de recojo de Shalom: ${ready.length} ${ready.length === 1 ? "lista" : "listas"} para enviar.`}
        action={
          <Button size="sm" disabled={!sendable.length} onClick={open}>
            Enviar claves ({ready.length})
          </Button>
        }
      >
        Se envía cuando Finanzas validó el saldo y el flete está resuelto. No es el código de entrega del repartidor.
        {ready.length > sendable.length && " Solo el dueño de la cuenta ve la clave y puede enviarla."}
      </PickupNotice>
      <WhatsAppMessageModal open={!!recipients} title="Clave de recojo" recipients={recipients ?? []} onClose={() => setRecipients(null)} onSent={onSent} />
    </>
  );
}
