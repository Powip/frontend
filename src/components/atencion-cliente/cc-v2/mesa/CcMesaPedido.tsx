"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CalendarClock, Check, FileText, Gift, Link2, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useOrderDetailModal } from "@/components/orders/OrderDetailModal";
import type { MesaItem } from "@/services/atencionClienteService";
import type { OrderHeader } from "@/interfaces/IOrder";
import { DatosIncompletosBlock } from "../DatosIncompletosBlock";
import { CcSaleConfirmationPanel } from "../CcSaleConfirmationPanel";
import { CcShalomAgencyPicker } from "../CcShalomAgencyPicker";
import { hasCompleteDeliveryLocation, isJunkLocationValue, shalomAgencyOptions } from "../ccDeliveryData";
import { adelantoOk, faltaParaConfirmar, primerNombre, soles } from "./mesaRules";
import type { useMesaAcciones } from "./useMesaAcciones";
import { CcMesaHistorial } from "./CcMesaHistorial";

interface Props {
  item: MesaItem;
  storeName: string;
  sellerName?: string | null;
  /** Adelanto que pide la tienda (0 = no lo pide); null = aún cargando la política. */
  requerido: number | null;
  puedeGestionar: boolean;
  /** Supervisor o administrador: puede confirmar sin adelanto. */
  esSupervisor: boolean;
  acciones: ReturnType<typeof useMesaAcciones>;
  onRegistrarPago: (order: OrderHeader) => void;
  onEnviarLink: () => void;
  onAnular: () => void;
  onConfirmado: () => void;
  onDatos: () => void;
}

const lugar = (v?: string | null) => (isJunkLocationValue(v) ? "" : v!.trim());

export function CcMesaPedido({
  item,
  storeName,
  sellerName,
  requerido,
  puedeGestionar,
  esSupervisor,
  acciones,
  onRegistrarPago,
  onEnviarLink,
  onAnular,
  onConfirmado,
  onDatos,
}: Props) {
  const { order } = item;
  const { openOrderDetail } = useOrderDetailModal();
  const [rellamada, setRellamada] = useState("");
  const [sinAdelanto, setSinAdelanto] = useState(false);
  useEffect(() => {
    setRellamada("");
    setSinAdelanto(false);
  }, [order.id]);

  const req = requerido ?? 0;
  const falta = faltaParaConfirmar(item, req);
  const adOk = adelantoOk(item, req);
  const datosFaltan = item.faltan.filter((f) => f !== "Agencia");
  const puedeConfirmar = falta.length === 0 || (sinAdelanto && falta.length === 1 && falta[0] === "adelanto");
  const intentos = order.callAttempts ?? 0;
  const snap = order.deliverySnapshot;
  const place = snap
    ? { dep: snap.department, prov: snap.province, dist: snap.district, dir: snap.address }
    : { dep: order.customer?.city, prov: order.customer?.province, dist: order.customer?.district, dir: order.customer?.address };
  const agency = shalomAgencyOptions(order);
  const pagado = item.adelanto.estado === "pagado" ? item.adelanto.monto : 0;
  const grand = Number(order.grandTotal) || 0;

  return (
    <section aria-label="Pedido" className="min-w-0 space-y-3 overflow-y-auto rounded-xl border bg-white p-3 text-sm dark:bg-slate-800 min-[1201px]:min-h-0">
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">{order.orderNumber}</p>
          <p className="truncate text-xs text-muted-foreground">
            Shopify COD · {storeName}
            {sellerName ? ` · ${sellerName}` : ""}
          </p>
        </div>
        <Button size="sm" variant="outline" className="h-8 shrink-0" onClick={() => openOrderDetail(order.id)}>
          <FileText className="mr-1 h-3.5 w-3.5" />
          Ver pedido
        </Button>
      </header>

      <div className="space-y-1 rounded-lg bg-gray-50 p-2.5 dark:bg-slate-900">
        {(order.items ?? []).map((it) => (
          <div key={it.id} className="flex justify-between gap-2">
            <span className="min-w-0 break-words">
              {it.productName} ×{it.quantity}
            </span>
            <span className="tabular-nums">{soles(Number(it.subtotal) || 0)}</span>
          </div>
        ))}
        <div className="flex justify-between border-t pt-1 font-semibold">
          <span>Total</span>
          <span className="tabular-nums">{soles(grand)}</span>
        </div>
        <div className="flex justify-between text-green-700 dark:text-green-400">
          <span>Adelanto</span>
          <span className="font-semibold tabular-nums">{soles(pagado)}</span>
        </div>
        <Button size="sm" variant="outline" className="mt-1 h-7" onClick={() => openOrderDetail(order.id)}>
          <Gift className="mr-1 h-3.5 w-3.5" />
          Agregar pack o upsell
        </Button>
      </div>

      <Paso n={1} ok={datosFaltan.length === 0} titulo="Datos del cliente">
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
          <Dato label="DNI" value={item.dni} />
          <Dato label="Departamento" value={lugar(place.dep)} />
          <Dato label="Provincia" value={lugar(place.prov)} />
          <Dato label="Distrito" value={lugar(place.dist)} />
          <Dato label="Dirección" value={lugar(place.dir)} optional={item.envio === "agencia"} wide />
          <Dato label="Referencia" value={order.referenciaEntrega ?? ""} optional wide />
        </dl>
        {puedeGestionar ? (
          <div className="mt-2">
            <DatosIncompletosBlock
              orderId={order.id}
              dniCliente={item.dni ?? order.dniCliente}
              customer={order.customer}
              addressOptional={item.envio === "agencia"}
              onDatosCompletos={onDatos}
            />
          </div>
        ) : null}
      </Paso>

      <Paso n={2} ok={item.envio === "domicilio" || !!item.agencia} titulo="Envío">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={chip(item.envio === "domicilio")}>Domicilio</span>
          <span className={chip(item.envio === "agencia")}>Agencia</span>
          {item.envio === "agencia" ? (
            <span className="text-xs text-muted-foreground">{item.agencia ? item.agencia : "Falta elegir la agencia"}</span>
          ) : null}
        </div>
        {item.envio === "agencia" && puedeGestionar && agency ? (
          <div className="mt-2">
            <CcShalomAgencyPicker orderId={order.id} {...agency} onSaved={onDatos} />
          </div>
        ) : null}
        <p className="mt-1 text-[11px] text-muted-foreground">Para cambiar entre domicilio y agencia, usa «Ver pedido».</p>
      </Paso>

      <Paso n={3} ok={adOk} titulo={requerido === null ? "Adelanto" : req > 0 ? `Adelanto de ${soles(req)}` : "Adelanto (la tienda no lo pide)"}>
        <div className="flex flex-wrap gap-1.5">
          {item.adelanto.estado === "pagado" ? (
            <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-700 dark:bg-green-950/50 dark:text-green-300">
              Pagado · validado
            </span>
          ) : item.adelanto.estado === "por_validar" ? (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
              Comprobante por validar en Finanzas
            </span>
          ) : (
            <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300">Sin pagar</span>
          )}
        </div>
        {item.adelanto.estado !== "pagado" && puedeGestionar ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Button size="sm" className="h-7 bg-teal-600 hover:bg-teal-700" onClick={onEnviarLink}>
              <Link2 className="mr-1 h-3.5 w-3.5" />
              Enviar link de pago
            </Button>
            <Button size="sm" variant="outline" className="h-7" onClick={() => onRegistrarPago(order)}>
              Registrar pago
            </Button>
          </div>
        ) : null}
      </Paso>

      <Paso n={4} ok={false} titulo={`Llamada · intentos ${Math.min(intentos, 3)}/3`}>
        {puedeGestionar ? (
          <>
            <div className="flex flex-wrap gap-1.5">
              <Button
                size="sm"
                variant="outline"
                className="h-7 border-green-300 text-green-700 hover:bg-green-50 dark:text-green-400"
                disabled={!!acciones.pendiente}
                onClick={() => void acciones.contesto("teléfono")}
              >
                Contestó · va a pagar
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-7 border-red-300 text-red-700 hover:bg-red-50 dark:text-red-400"
                disabled={!!acciones.pendiente || intentos >= 3}
                onClick={() => void acciones.noContesta("teléfono")}
              >
                <PhoneOff className="mr-1 h-3.5 w-3.5" />
                No contesta ({Math.min(3, intentos + 1)}/3)
              </Button>
            </div>
            {intentos === 2 ? (
              <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">El 3.er «No contesta» anula el pedido.</p>
            ) : null}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Input
                type="datetime-local"
                aria-label="Fecha y hora de la rellamada"
                value={rellamada}
                onChange={(e) => setRellamada(e.target.value)}
                className="h-8 w-[200px] text-xs"
              />
              <Button size="sm" variant="outline" className="h-8" disabled={!rellamada || !!acciones.pendiente} onClick={() => void acciones.agendar(rellamada)}>
                <CalendarClock className="mr-1 h-3.5 w-3.5" />
                Agendar rellamada
              </Button>
            </div>
            {order.subEstadoCc === "reprogramado" && order.callbackAt ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Rellamada:{" "}
                <b>{new Date(order.callbackAt).toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" })}</b>
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-xs text-muted-foreground">Necesitas el permiso Gestionar atención al cliente para registrar llamadas.</p>
        )}
      </Paso>

      <div className="space-y-2 border-t pt-3">
        {falta.length && !puedeConfirmar ? (
          <p className="text-xs text-red-600 dark:text-red-400">Para confirmar falta: {falta.join(", ")}</p>
        ) : null}
        {puedeConfirmar ? (
          <CcSaleConfirmationPanel
            key={order.id}
            embedded
            hideLeadLink
            orderId={order.id}
            commercialLeadId={order.commercialLeadId}
            canalOrigen={order.canalOrigen}
            orderUpdatedAt={order.updated_at}
            datosCompletos={item.faltan.length === 0}
            deliveryDataComplete={hasCompleteDeliveryLocation(order)}
            onUpdated={onConfirmado}
          />
        ) : (
          <Button className="h-10 w-full" disabled>
            <Check className="mr-1 h-4 w-4" />
            Confirmar pedido · pasa a Ventas
          </Button>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {esSupervisor && !adOk && !sinAdelanto ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7"
              disabled={item.faltan.length > 0}
              title={item.faltan.length ? "Primero completa los datos del pedido" : "Solo supervisor o administrador"}
              onClick={() => setSinAdelanto(true)}
            >
              Confirmar sin adelanto
            </Button>
          ) : null}
          {puedeGestionar ? (
            <Button size="sm" variant="ghost" className="ml-auto h-7 text-red-600 hover:text-red-700" onClick={onAnular}>
              Anular pedido
            </Button>
          ) : null}
        </div>
      </div>

      <CcMesaHistorial orderId={order.id} />
      <details className="rounded-lg border px-3 py-2">
        <summary className="cursor-pointer font-semibold">Script sugerido</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs">
          <li>
            «Hola {primerNombre(order.customer?.fullName)}, te llamo de {storeName} por tu pedido de {soles(grand)}.»
          </li>
          <li>Confirma producto, talla y dirección.</li>
          {req > 0 ? <li>«Para despacharlo hoy necesitamos el adelanto de {soles(req)}; te envío el link por WhatsApp.»</li> : null}
          <li>Si duda: el resto paga al recibir.</li>
          <li>Agenda la rellamada si no puede ahora.</li>
        </ol>
      </details>
    </section>
  );
}

const chip = (on: boolean) =>
  `rounded-full border px-2.5 py-0.5 text-xs ${on ? "border-primary bg-primary/10 font-medium text-primary" : "text-muted-foreground"}`;

function Paso({ n, ok, titulo, children }: { n: number; ok: boolean; titulo: string; children: ReactNode }) {
  return (
    <div className={`rounded-lg border p-2.5 ${ok ? "border-green-300 bg-green-50/50 dark:border-green-800 dark:bg-green-950/20" : ""}`}>
      <div className="mb-1.5 flex items-center gap-2">
        <span
          className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold ${
            ok ? "bg-green-600 text-white" : "bg-gray-100 text-gray-700 dark:bg-slate-700 dark:text-slate-200"
          }`}
        >
          {ok ? "✓" : n}
        </span>
        <b>{titulo}</b>
      </div>
      {children}
    </div>
  );
}

function Dato({ label, value, optional, wide }: { label: string; value?: string | null; optional?: boolean; wide?: boolean }) {
  const vacio = !value?.trim();
  return (
    <div className={wide ? "col-span-2 min-w-0" : "min-w-0"}>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={`break-words ${vacio ? (optional ? "text-muted-foreground" : "font-medium text-red-600 dark:text-red-400") : ""}`}>
        {vacio ? (optional ? "—" : "Falta") : value}
      </dd>
    </div>
  );
}
