import { isAxiosError } from "axios";
import Link from "next/link";
import { Button } from "@/components/ui/button";

/**
 * El servidor responde 403 cuando el cobro del punto de venta está pendiente.
 * El gateway puede quitar el campo `code`, así que también se reconoce el mensaje.
 */
export const esCobroPendiente = (error: unknown) => {
  if (!isAxiosError(error) || error.response?.status !== 403) return false;
  const data = error.response?.data as { code?: string; message?: string | string[] } | undefined;
  if (data?.code === "POS_ADDON_REQUIRED") return true;
  const mensaje = Array.isArray(data?.message) ? data.message.join(" ") : (data?.message ?? "");
  return mensaje.includes("El cobro del Punto de Venta está pendiente");
};

export function AvisoCobroPendiente() {
  return (
    <div
      role="alert"
      data-testid="pos-aviso-cobro-pendiente"
      className="flex flex-col gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-foreground">
        El punto de venta está sin pagar. Regulariza el pago de tu suscripción en Mi plan para
        seguir vendiendo.
      </p>
      <Button asChild size="sm" className="shrink-0">
        <Link href="/configuracion/plan">Ir a Mi plan</Link>
      </Button>
    </div>
  );
}
