"use client";

import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { WhatsAppIcon } from "@/components/shared/WhatsAppIcon";
import { Button } from "@/components/ui/button";
import { SOLICITUDES_KEY } from "@/hooks/useGuiasT4";
import { toWhatsAppDigits } from "@/lib/phone";
import { getQueResponder } from "@/services/solicitudesService";

/** FEAT-43 T4 — en qué está el pedido y qué responderle al cliente. El texto lo arma ms-ventas y nunca trae la clave. */
export function QueResponderPanel({ orderId }: { orderId: string }) {
  const { data, isError, refetch } = useQuery({
    queryKey: [SOLICITUDES_KEY, "que-responder", orderId],
    queryFn: ({ signal }) => getQueResponder(orderId, signal),
    retry: false,
    staleTime: 60_000,
  });
  if (!data)
    return (
      <div className="p-4 text-sm text-muted-foreground">
        {isError ? <>No se pudo leer el pedido. <Button size="sm" variant="link" onClick={() => void refetch()}>Reintentar</Button></> : "Leyendo el pedido..."}
      </div>
    );
  const { mensaje, aviso, detalle: d } = data;
  const digitos = toWhatsAppDigits(data.telefono);
  const filas: Array<[string, string | null]> = [
    ["Situación", data.situacion],
    ["Va a", d.destino],
    ["Courier", d.courier],
    ["Nro Tracking", d.tracking],
    ["En agencia", d.diasEnAgencia === null ? null : `${d.diasEnAgencia} ${d.diasEnAgencia === 1 ? "día" : "días"}${d.limite ? ` de ${d.limite}` : ""}`],
    ["También recibe", d.segundoContacto],
  ];
  return (
    <div className="grid gap-5 p-4 text-left md:grid-cols-2" data-testid="que-responder">
      <div>
        <p className="mb-2 text-sm font-bold">Qué responder al cliente</p>
        {mensaje && (
          <>
            <p className="whitespace-pre-line rounded-[10px] bg-[#e7f8ec] px-3.5 py-3 text-sm text-foreground dark:bg-emerald-500/15">{mensaje}</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Button size="sm" variant="outline"
                onClick={() => navigator.clipboard.writeText(mensaje).then(() => toast.success("Mensaje copiado."), () => toast.error("No se pudo copiar."))}>
                Copiar
              </Button>
              <Button size="sm" className="gap-1.5 bg-[#27ae60] text-white hover:bg-[#219150]" disabled={!digitos} title={digitos ? undefined : "Falta un teléfono válido"}
                onClick={() => window.open(`https://wa.me/${digitos}?text=${encodeURIComponent(mensaje)}`, "_blank", "noopener,noreferrer")}>
                <WhatsAppIcon className="h-4 w-4" /> Enviar por WhatsApp
              </Button>
            </div>
          </>
        )}
        {aviso && (
          <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">{aviso}</p>
        )}
      </div>
      <div>
        <p className="mb-2 text-sm font-bold">Para ti</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {filas.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="font-medium break-words">{v}</dd></div>
          ))}
        </dl>
      </div>
    </div>
  );
}
