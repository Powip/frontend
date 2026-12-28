import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { WhatsAppMessageModal, type WhatsAppRecipient } from "@/components/liquidaciones-courier/WhatsAppMessageModal";
import { useAuth } from "@/contexts/AuthContext";
import { getPickupKeys, liquidationErrorMessage, logWhatsapp } from "@/services/courierLiquidationsService";
import { useMensajesClave } from "./EnviarClave";
import { PickupNotice } from "./pickupKeys";

/** FEAT-43 T3 — Rastreo: claves de recojo de Shalom listas para enviar (saldo validado y flete resuelto). */
export function PickupKeysBar() {
  const { auth } = useAuth();
  const companyId = auth?.company?.id;
  const { preparar, preparando } = useMensajesClave();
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
  // La clave solo viaja al dueño de la cuenta; los demás envían el link donde el cliente la ve.
  const open = async () => {
    const list = await preparar(ready.map((o) => ({ ...o, province: null, district: null, olvaStatus: null })));
    if (list.length) setRecipients(list);
  };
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
          <Button size="sm" disabled={!ready.length || preparando} onClick={() => void open()}>
            Enviar claves ({ready.length})
          </Button>
        }
      >
        Se envía cuando Finanzas validó el saldo y el flete está resuelto. No es el código de entrega del repartidor.
        {ready.some((o) => !o.shippingKey) && " El cliente la ve en su link de rastreo."}
      </PickupNotice>
      <WhatsAppMessageModal open={!!recipients} title="Clave de recojo" recipients={recipients ?? []} onClose={() => setRecipients(null)} onSent={onSent} />
    </>
  );
}
