"use client";

import { type ReactNode, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { dateTimeLabel, soles } from "@/components/liquidaciones-courier/liquidationFormat";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { hasAdminAccess } from "@/config/permissions.config";
import { useAuth } from "@/contexts/AuthContext";
import { SOLICITUDES_KEY } from "@/hooks/useGuiasT4";
import { useInvalidateBusinessData } from "@/hooks/useInvalidateBusinessData";
import { apiErrorMessage } from "@/lib/orderStock";
import { anularCambio, type Cambio, devolverDineroCambio, reprogramarCambio } from "@/services/cambiosService";
import type { OrderStatus } from "@/interfaces/IOrder";
import { getStatusLabel } from "@/utils/domain/orders-status-flow";
import { mensajeCliente, PARTES, quePasoTexto, seEntrega, SOLUCIONES, TIPO_CAMBIO, tonoCambio } from "./cambios";
import { copiarMensaje } from "./MensajeCliente";
import { Pildora } from "./piezas";

/** FEAT-44 T2 — «Ver cambio»: qué se acordó, en qué va y lo que toca hacer. */
export function CambioDetalle({ cambio: c, enAgencia, onCambio, onClose }: { cambio: Cambio; enAgencia: boolean; onCambio?: () => void; onClose: () => void }) {
  const { auth, hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const invalidarPedidos = useInvalidateBusinessData();
  const [paso, setPaso] = useState<"" | "anular" | "devolver">("");
  const [medio, setMedio] = useState("");
  const [operacion, setOperacion] = useState("");
  const [ocupado, setOcupado] = useState(false);
  /** El doble clic llega antes de que se vuelva a dibujar el botón deshabilitado. */
  const enCurso = useRef(false);
  const entrega = seEntrega(c);
  const devuelve = c.aFavor > 0 && c.destinoAFavor === "devolver";
  const porDevolver = devuelve && !c.dineroDevueltoEn && c.estado === "abierto";
  const registraDinero = hasAdminAccess(auth?.user?.role) || hasPermission("VIEW_FINANCES");

  const hacer = async (accion: () => Promise<unknown>, listo: string) => {
    if (enCurso.current) return;
    enCurso.current = true;
    setOcupado(true);
    try {
      await accion();
      toast.success(listo);
      setPaso("");
      onCambio?.();
    } catch (error) {
      toast.error(apiErrorMessage(error, "No se pudo guardar. Intenta de nuevo."));
    } finally {
      // También si falló: otra persona pudo haberlo cambiado.
      await queryClient.invalidateQueries({ queryKey: [SOLICITUDES_KEY] });
      void invalidarPedidos();
      enCurso.current = false;
      setOcupado(false);
    }
  };

  const salio = c.vinculadoEstado === "EN_ENVIO" || c.vinculadoEstado === "DESPACHADO" || c.vinculadoEstado === "ENTREGADO";
  const linea: Array<[string, boolean, string]> = [
    ["Acuerdo con el cliente", true, [dateTimeLabel(c.creadoEn), c.creadoNombre].filter(Boolean).join(" · ")],
    ...(c.vinculado ? [
      ["Sale el producto", salio, c.vinculadoCourier ?? ""],
      ["Entregado", c.vinculadoEstado === "ENTREGADO", ""],
    ] as Array<[string, boolean, string]> : []),
    ...(devuelve ? [["Dinero devuelto", !!c.dineroDevueltoEn, c.dineroDevueltoEn ? [dateTimeLabel(c.dineroDevueltoEn), c.dineroDevueltoMedio].filter(Boolean).join(" · ") : ""]] as Array<[string, boolean, string]> : []),
    ...(c.aFavor > 0 && c.destinoAFavor === "saldo" ? [["Saldo a favor registrado", c.estado === "cerrado", ""]] as Array<[string, boolean, string]> : []),
  ];

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-center gap-2">{c.codigo} <Pildora tono={tonoCambio(c)}>{c.estadoTexto}</Pildora></DialogTitle>
        <DialogDescription>{TIPO_CAMBIO[c.tipo].nombre} de {c.orderNumber}{c.cliente ? ` · ${c.cliente}` : ""}</DialogDescription>
      </DialogHeader>

      {c.aviso && <Caja><p><b>Revisar:</b> {c.aviso}</p></Caja>}

      <ul className="space-y-1 rounded-lg border px-4 py-3 text-sm">
        {c.lineas.map((l) => (
          <li key={l.itemId}>
            <b>{l.cantidad} × {l.nombre}</b>: {quePasoTexto(l.quePaso).toLowerCase()}{l.llego ? ` (${l.llego})` : ""} → {SOLUCIONES[l.quePaso].find(([s]) => s === l.solucion)?.[1]}
            {l.ubicacion && <span className="text-muted-foreground"> · {l.ubicacion === "almacen" ? "Se quedó en almacén" : "Se perdió (merma)"}</span>}
          </li>
        ))}
      </ul>

      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {entrega.length ? <Dato t="Se entrega">{entrega.join(", ")}</Dato> : <p className="sm:col-span-2">No hay envío. Solo se ajustó el pedido.</p>}
        {c.vinculado && <Dato t="Pedido vinculado">{c.vinculado}{c.vinculadoEstado ? ` · ${getStatusLabel(c.vinculadoEstado as OrderStatus)}` : ""}</Dato>}
        <Dato t="Error de">{PARTES[c.causa]}</Dato>
        <Dato t="Motivo">{c.motivo}</Dato>
        {c.pagaEnvio && <Dato t="Paga el envío">{PARTES[c.pagaEnvio]} · {soles(c.costoEnvio)}</Dato>}
        {c.acuerdoMedio && <Dato t="Aceptó por">{c.acuerdoMedio === "whatsapp" ? "WhatsApp" : "Llamada"}</Dato>}
        {c.notaAcuerdo && <Dato t="Nota">{c.notaAcuerdo}</Dato>}
        {c.vinculado && <Dato t="Se cobra">{soles(c.cobrar)}</Dato>}
        {c.aFavor > 0 && <Dato t="A favor del cliente">{soles(c.aFavor)} · {c.destinoAFavor === "saldo" ? "saldo para su próxima compra" : "se devuelve"}</Dato>}
        {c.ajuste !== 0 && <Dato t="Cambio en el total del pedido">{c.ajuste > 0 ? "+" : "−"}{soles(Math.abs(c.ajuste))}</Dato>}
      </dl>

      {c.estado !== "anulado" && (
        <ol className="space-y-1.5 text-sm" aria-label="Avance">
          {linea.map(([t, hecho, nota]) => (
            <li key={t} className={hecho ? "" : "text-muted-foreground"}>
              <span aria-hidden="true">{hecho ? "✓" : "○"}</span> {t}{!hecho && <span className="sr-only"> (pendiente)</span>}{nota && <span className="text-muted-foreground"> · {nota}</span>}
            </li>
          ))}
        </ol>
      )}

      {paso === "anular" && (
        <Caja>
          <p><b>¿Anular {c.codigo}?</b> El pedido vuelve a su total y a su stock de antes{c.vinculado ? `, y ${c.vinculado} se anula` : ""}.</p>
          <div className="flex gap-2">
            <Button size="sm" variant="destructive" disabled={ocupado} onClick={() => void hacer(() => anularCambio(c.id), `${c.codigo} anulado.`)}>Sí, anular</Button>
            <Button size="sm" variant="outline" disabled={ocupado} onClick={() => setPaso("")}>No</Button>
          </div>
        </Caja>
      )}
      {paso === "devolver" && (
        <Caja>
          <p className="font-semibold">Devolución de {soles(c.aFavor)}</p>
          <p className="text-muted-foreground">Primero haz la devolución. Aquí solo queda registrada.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="dev-medio">Cómo se devolvió</Label>
              <select id="dev-medio" value={medio} onChange={(e) => setMedio(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="" disabled>Elegir...</option>
                {["Yape", "Plin", "Transferencia", "Efectivo"].map((m) => <option key={m}>{m}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="dev-op">N° de operación (opcional)</Label>
              <Input id="dev-op" maxLength={60} value={operacion} onChange={(e) => setOperacion(e.target.value)} />
            </div>
          </div>
          <div className="flex gap-2">
            <Button size="sm" disabled={!medio || ocupado}
              onClick={() => void hacer(() => devolverDineroCambio(c.id, { medio, ...(operacion.trim() ? { operacion: operacion.trim() } : {}) }), "Devolución registrada.")}>Registrar</Button>
            <Button size="sm" variant="outline" disabled={ocupado} onClick={() => setPaso("")}>Cancelar</Button>
          </div>
        </Caja>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t pt-4">
        {c.estado !== "anulado" && (
          <Button variant="outline" onClick={() => void copiarMensaje(mensajeCliente({ ...c, entrega, enAgencia }))}>Copiar mensaje</Button>
        )}
        {c.puedeAnular && !paso && <Button variant="outline" className="text-destructive" onClick={() => setPaso("anular")}>Anular</Button>}
        <span className="flex-1" />
        {c.estadoTexto === "No se hizo el cambio" && (
          <Button disabled={ocupado} onClick={() => void hacer(() => reprogramarCambio(c.id), "Reprogramado. Vuelve a salir desde Preparados.")}>Reprogramar</Button>
        )}
        {porDevolver && !paso && (registraDinero
          ? <Button onClick={() => setPaso("devolver")}>Registrar devolución de dinero</Button>
          : <span className="text-sm text-muted-foreground">La devolución la registra Administración o Finanzas.</span>)}
        <Button variant="outline" onClick={onClose}>Cerrar</Button>
      </div>
    </>
  );
}

const Dato = ({ t, children }: { t: string; children: ReactNode }) => <div><dt className="text-xs text-muted-foreground">{t}</dt><dd className="font-semibold">{children}</dd></div>;
const Caja = ({ children }: { children: ReactNode }) => <div className="space-y-3 rounded-lg border bg-muted/40 px-4 py-3 text-sm">{children}</div>;
