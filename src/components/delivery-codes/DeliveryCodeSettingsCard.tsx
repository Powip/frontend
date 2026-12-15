"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { getDeliveryCodeSettings, updateDeliveryCodeSettings } from "@/services/deliveryCodesService";
import { deliveryLinkError } from "@/services/deliveryLinksService";

export const DELIVERY_CODE_SETTINGS_KEY = ["delivery-code-settings"] as const;

/**
 * Ajuste por empresa: ¿el repartidor pide el código de 4 dígitos del cliente al entregar?
 * Activado por defecto. Apagado: el repartidor confirma con foto y cobro, sin código. Solo el dueño lo cambia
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
    mutationFn: (value: boolean) => updateDeliveryCodeSettings(value),
    onSuccess: (data) => {
      queryClient.setQueryData(DELIVERY_CODE_SETTINGS_KEY, data);
      toast.success(
        data.requireDeliveryCode
          ? "Listo: el repartidor volverá a pedir el código del cliente."
          : "Listo: el repartidor ya no pide el código del cliente.",
      );
    },
    onError: (error) => toast.error(deliveryLinkError(error, "No se pudo guardar el ajuste.")),
  });

  const required = settings.data?.requireDeliveryCode ?? true;

  return (
    <section
      className="space-y-3 rounded-xl border bg-card p-4"
      data-testid="delivery-code-settings"
    >
      <div className="flex items-center gap-2">
        <KeyRound className="size-5 text-primary" />
        <h2 className="font-heading text-base font-semibold">
          ¿El repartidor pide el código del cliente?
        </h2>
      </div>
      {settings.isPending ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Cargando…
        </p>
      ) : settings.isError ? (
        <p className="text-sm text-red-700">
          {deliveryLinkError(settings.error, "No se pudo cargar el ajuste.")}
        </p>
      ) : (
        <div className="flex items-start gap-3">
          <Switch
            id="require-delivery-code"
            checked={required}
            disabled={save.isPending}
            onCheckedChange={(value) => save.mutate(value)}
            aria-label="El repartidor pide el código del cliente"
          />
          <div className="space-y-1 text-sm">
            <label htmlFor="require-delivery-code" className="font-semibold">
              {required ? "Activado: pide el código" : "Desactivado: entrega sin código"}
            </label>
            <p className="text-muted-foreground">
              {required
                ? "El cliente dicta su código de 4 dígitos para confirmar la entrega. Así es hoy."
                : "El repartidor confirma la entrega con la foto, sin pedir el código. El cobro sigue siendo obligatorio y el historial del pedido dice que se entregó sin código."}
            </p>
          </div>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        El cambio vale de inmediato, también para los links de repartidor que ya enviaste. Solo el
        dueño del negocio puede cambiarlo.
      </p>
    </section>
  );
}
