"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import {
  type DeliveryCodeSettingsChange,
  getDeliveryCodeSettings,
  updateDeliveryCodeSettings,
} from "@/services/deliveryCodesService";
import { deliveryLinkError } from "@/services/deliveryLinksService";

export const DELIVERY_CODE_SETTINGS_KEY = ["delivery-code-settings"] as const;

/**
 * Ajustes por empresa de la entrega: ¿el repartidor pide el código de 4 dígitos del cliente y toma la foto de la entrega?
 * Los dos están activados por defecto. Son el valor de partida: al generar el link de una guía se puede cambiar solo para
 * esa guía. Apagados, el repartidor confirma sin código y/o sin foto; el cobro sigue igual. Solo el dueño los cambia
 * (esta pantalla ya es solo del dueño; el servidor también lo valida y responde 403 al resto).
 */
export function DeliveryCodeSettingsCard() {
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: DELIVERY_CODE_SETTINGS_KEY,
    queryFn: getDeliveryCodeSettings,
    retry: false,
  });
  const save = useMutation({
    mutationFn: (change: DeliveryCodeSettingsChange) => updateDeliveryCodeSettings(change),
    onSuccess: (data, change) => {
      queryClient.setQueryData(DELIVERY_CODE_SETTINGS_KEY, data);
      if (change.requireDeliveryCode !== undefined) {
        toast.success(
          data.requireDeliveryCode
            ? "Listo: el repartidor volverá a pedir el código del cliente."
            : "Listo: el repartidor ya no pide el código del cliente.",
        );
      } else {
        toast.success(
          data.requireDeliveryPhoto
            ? "Listo: el repartidor volverá a tomar la foto de la entrega."
            : "Listo: la foto de la entrega ya no es obligatoria.",
        );
      }
    },
    onError: (error) => toast.error(deliveryLinkError(error, "No se pudo guardar el ajuste.")),
  });

  const codeRequired = settings.data?.requireDeliveryCode ?? true;
  const photoRequired = settings.data?.requireDeliveryPhoto ?? true;

  return (
    <section
      className="space-y-4 rounded-xl border bg-card p-4"
      data-testid="delivery-code-settings"
    >
      {settings.isPending ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Cargando…
        </p>
      ) : settings.isError ? (
        <p className="text-sm text-red-700">
          {deliveryLinkError(settings.error, "No se pudo cargar el ajuste.")}
        </p>
      ) : (
        <>
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <KeyRound className="size-5 text-primary" />
              <h2 className="font-heading text-base font-semibold">
                ¿El repartidor pide el código del cliente?
              </h2>
            </div>
            <div className="flex items-start gap-3">
              <Switch
                id="require-delivery-code"
                checked={codeRequired}
                disabled={save.isPending}
                onCheckedChange={(value) => save.mutate({ requireDeliveryCode: value })}
                aria-label="El repartidor pide el código del cliente"
              />
              <div className="space-y-1 text-sm">
                <label htmlFor="require-delivery-code" className="font-semibold">
                  {codeRequired ? "Activado: pide el código" : "Desactivado: entrega sin código"}
                </label>
                <p className="text-muted-foreground">
                  {codeRequired
                    ? "El cliente dicta su código de 4 dígitos para confirmar la entrega. Así es hoy."
                    : "El repartidor confirma la entrega sin pedir el código. El cobro sigue siendo obligatorio y el historial del pedido dice que se entregó sin código."}
                </p>
              </div>
            </div>
          </div>
          <div className="space-y-3 border-t pt-4">
            <div className="flex items-center gap-2">
              <Camera className="size-5 text-primary" />
              <h2 className="font-heading text-base font-semibold">
                ¿El repartidor toma la foto de la entrega?
              </h2>
            </div>
            <div className="flex items-start gap-3">
              <Switch
                id="require-delivery-photo"
                checked={photoRequired}
                disabled={save.isPending}
                onCheckedChange={(value) => save.mutate({ requireDeliveryPhoto: value })}
                aria-label="El repartidor toma la foto de la entrega"
              />
              <div className="space-y-1 text-sm">
                <label htmlFor="require-delivery-photo" className="font-semibold">
                  {photoRequired ? "Activado: pide la foto" : "Desactivado: foto opcional"}
                </label>
                <p className="text-muted-foreground">
                  {photoRequired
                    ? "El repartidor toma la foto de la entrega o explica por qué no puede. Así es hoy."
                    : "El repartidor puede confirmar la entrega sin foto. Si la toma igual, se guarda. El cobro sigue siendo obligatorio."}
                </p>
              </div>
            </div>
          </div>
        </>
      )}
      <p className="text-xs text-muted-foreground">
        Estos ajustes son el valor de partida de la tienda: al generar el link de una guía puedes
        cambiarlos solo para esa guía. El cambio vale de inmediato también para los links ya enviados
        que no tengan una elección propia. Solo el dueño del negocio puede cambiarlos.
      </p>
    </section>
  );
}
