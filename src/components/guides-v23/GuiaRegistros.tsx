"use client";

import { useRef, useState } from "react";
import { format } from "date-fns";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import ShalomManualRegisterForm from "@/components/shalom/ShalomManualRegisterForm";
import {
  confirmarNoCreada,
  corregirGuiaManual,
  costoSinInformar,
  eliminarGuiaManual,
  ESTADO_REGISTRO,
  guardarGuiaManual,
  REGISTRO_VENCIDO,
  type DatosGuiaManual,
  type RegistroGuia,
} from "./registros";

interface GuiaRegistrosProps {
  guideId: string;
  order: { id: string; orderNumber: string; shalomStatus?: string | null; shippingOffice?: string | null; customer: { fullName: string } };
  registros: readonly RegistroGuia[];
  /** La guía vigente venció: no se corrige ni se elimina, solo se registra otra. */
  vencido?: boolean;
  /** Hora de Lima en que vence la vigente, si todavía no ingresó. */
  vence?: string | null;
  onChanged: () => void;
}

/** Una acción a la vez: muestra el motivo del servidor si falla y recarga la guía si salió bien. */
function useAccion(onChanged: () => void) {
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const run = async (accion: () => Promise<unknown>, listo: string): Promise<boolean> => {
    if (busy.current) return false;
    busy.current = true;
    setSaving(true);
    try {
      await accion();
      toast.success(listo);
      onChanged();
      return true;
    } catch (error) {
      const message = (error as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
      toast.error(typeof message === "string" ? message : "No se pudo guardar. Actualiza la guía y vuelve a intentar.");
      return false;
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };
  return { saving, run };
}

/** Shalom no confirmó el registro: una persona guarda el número o indica que no se creó. */
export function RegistroPorVerificar({ guideId, order, onChanged }: Omit<GuiaRegistrosProps, "registros" | "vencido" | "vence">) {
  const { saving, run } = useAccion(onChanged);
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="px-3 pb-3 pl-14 text-[13px] text-[#9a3f05] dark:text-orange-300">
      <p>Shalom no confirmó el registro. Revisa en Shalom Pro si la guía se creó antes de registrarlo otra vez.</p>
      <div className="flex flex-wrap items-start gap-2">
        <ShalomManualRegisterForm
          idPrefix={`verificar-${order.id}`}
          disabled={saving}
          extended={{ oficina: order.shippingOffice }}
          openLabel="Sí se creó: guardar la guía"
          onSubmit={async (numero, codigo, extra) => {
            await run(() => guardarGuiaManual(guideId, order.id, { numero, codigo, ...extra }), `Guía de ${order.orderNumber} guardada`);
          }}
        />
        <Button type="button" size="sm" variant="outline" className="mt-2" disabled={saving} onClick={() => setConfirming(true)}>
          No se creó
        </Button>
      </div>
      <AlertDialog open={confirming} onOpenChange={(open) => !saving && setConfirming(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿La guía de {order.orderNumber} no se creó?</AlertDialogTitle>
            <AlertDialogDescription>
              Confirma solo si lo revisaste en Shalom Pro. El pedido se podrá registrar otra vez; si la guía existe, quedarían dos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancelar</AlertDialogCancel>
            <Button
              type="button"
              disabled={saving}
              onClick={() =>
                void run(() => confirmarNoCreada(guideId, order.id), `${order.orderNumber} se puede registrar otra vez`).then(() => setConfirming(false))
              }
            >
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Sí, no se creó
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function textoCosto(registro: RegistroGuia): string | null {
  if (registro.costoEnvio) return `Envío S/ ${Number(registro.costoEnvio).toFixed(2)}`;
  const falta = costoSinInformar(registro);
  if (!falta) return null;
  return falta === "Trayendo de API" ? `Envío: ${falta}` : `Envío — · ${falta}`;
}

/** Guías de Shalom del pedido, la más nueva primero. Una escrita a mano que no ingresó se puede corregir o eliminar. */
export function GuiaRegistros({ guideId, order, registros, vencido = false, vence, onChanged }: GuiaRegistrosProps) {
  const { saving, run } = useAccion(onChanged);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  if (registros.length === 0) return null;

  const vigente = registros.find((r) => r.estado === "vigente");
  const yaVencio = vencido || !!vigente?.vencidoEn;
  const editable =
    !yaVencio && vigente?.origen === "manual" && (!order.shalomStatus || ["PENDIENTE", "EXITOSO"].includes(order.shalomStatus)) ? vigente : null;

  return (
    <div className="border-t pt-2" onClick={(e) => e.stopPropagation()}>
      <p className="mb-1.5 text-xs font-medium text-muted-foreground">Guías de Shalom ({registros.length})</p>
      <ul className="divide-y rounded-[10px] border bg-background">
        {registros.map((r) => {
          const estado = r === vigente && yaVencio ? REGISTRO_VENCIDO : ESTADO_REGISTRO[r.estado];
          const vieja = ["anulado", "eliminado", "cerrado_retorno"].includes(r.estado);
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[13px]">
              <span className={vieja ? "text-muted-foreground line-through" : "font-medium"}>
                {r.numeroGuia ? `${r.numeroGuia}${r.codigo ? ` · ${r.codigo}` : ""}` : "Sin número"}
              </span>
              <Badge variant="outline" className={`text-xs ${estado.clase}`}>{estado.texto}</Badge>
              <span className="text-muted-foreground">
                {[
                  format(new Date(r.creadoEn), "dd/MM HH:mm"),
                  r.origen === "manual" ? "A mano" : null,
                  r.oficina,
                  r === vigente && yaVencio && !r.costoEnvio ? null : textoCosto(r),
                  r === vigente && vence ? `Vence ${vence}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {r === editable && !editing && (
                <span className="ml-auto flex gap-2">
                  <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => setEditing(true)}>Corregir</Button>
                  <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => setDeleting(true)}>Eliminar</Button>
                </span>
              )}
              {r.errorMensaje && (r.estado === "fallo" || r.estado === "por_verificar") && (
                <span className="basis-full text-red-700 dark:text-red-400">{r.errorMensaje}</span>
              )}
            </li>
          );
        })}
      </ul>
      {editable && editing && (
        <ShalomManualRegisterForm
          idPrefix={`corregir-${order.id}`}
          disabled={saving}
          defaultOpen
          initialGuideNumber={editable.numeroGuia}
          extended={{ oficina: editable.oficina ?? order.shippingOffice, codigo: editable.codigo }}
          onCancel={() => setEditing(false)}
          onSubmit={async (numero, codigo, extra) => {
            const datos: DatosGuiaManual = { numero, codigo, ...extra };
            if (await run(() => corregirGuiaManual(guideId, order.id, datos), `Guía de ${order.orderNumber} corregida`)) setEditing(false);
          }}
        />
      )}
      <AlertDialog open={deleting} onOpenChange={(open) => !saving && setDeleting(open)}>
        <AlertDialogContent className="sm:max-w-[560px]">
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar guía manual</AlertDialogTitle>
            <AlertDialogDescription>
              {order.orderNumber}, {order.customer.fullName}. Guía actual: <strong>{vigente?.numeroGuia}</strong>. Se borra solo el número.
              El pedido sigue en su guía como Sin enviar, para registrarlo otra vez o quitarlo de la guía.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancelar</AlertDialogCancel>
            <Button
              type="button"
              disabled={saving}
              onClick={() =>
                void run(
                  () => eliminarGuiaManual(guideId, order.id),
                  "Número eliminado. El pedido quedó como Sin enviar",
                ).then(() => setDeleting(false))
              }
            >
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Eliminar guía
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
