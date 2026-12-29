"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { dateTimeLabel, soles } from "@/components/liquidaciones-courier/liquidationFormat";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDevoluciones } from "@/hooks/useCambios";
import { anularCambio, type Cambio, cerrarSinCambio, consultarShalom, devolverDineroCambio, reprogramarCambio, retornoPedido } from "@/services/cambiosService";
import type { OrderStatus } from "@/interfaces/IOrder";
import { buildTrackingUrl } from "@/lib/trackingToken";
import { getStatusLabel } from "@/utils/domain/orders-status-flow";
import {
  diasTexto, ETAPAS, mensajeCliente, movimientosStock, PARTES, type PasoCambio, precioAcordado, quePasoTexto, seEntrega, siguientePaso, SOLUCIONES, TIPO_CAMBIO, tonoCambio,
} from "./cambios";
import { copiarMensaje } from "./MensajeCliente";
import { ReporteCliente } from "./ReporteCliente";
import { DevolucionShalomPanel } from "./DevolucionShalomPanel";
import { Aviso, Pildora } from "./piezas";
import { RecepcionCambio } from "./RecepcionCambio";
import { useAccionCambio, usePermisosCambio } from "./useAccionCambio";

const FALLA: Record<string, string> = { mal: "El producto no pasó la revisión", no_tiene: "El cliente no tenía el producto" };

/** FEAT-44 — «Ver cambio»: qué se acordó, en qué va y lo que toca hacer. `pasoInicial`: abre directo lo que se tocó en la lista. */
export function CambioDetalle({ cambio: c, enAgencia, pasoInicial, onCambio, onClose }: {
  cambio: Cambio; enAgencia: boolean; pasoInicial?: PasoCambio; onCambio?: () => void; onClose: () => void;
}) {
  const permisos = usePermisosCambio();
  const siguiente = siguientePaso(c);
  const link = buildTrackingUrl(c.orderNumber);
  const puede = !!siguiente && permisos[siguiente.quien];
  const [paso, setPaso] = useState<"" | "anular" | "cerrar" | "devolver" | "recibir" | "guia" | "retorno">(
    puede && siguiente?.paso === pasoInicial && (pasoInicial === "recibir" || pasoInicial === "devolver" || pasoInicial === "guia" || pasoInicial === "retorno") ? pasoInicial : "",
  );
  const [medio, setMedio] = useState("");
  const [operacion, setOperacion] = useState("");
  const accion = useAccionCambio(onCambio);
  const { ocupado } = accion;
  const hacer = async (que: () => Promise<unknown>, listo: string) => { if (await accion.hacer(que, listo)) setPaso(""); };
  const consultar = () => void accion.hacer(async () => {
    const r = await consultarShalom(c.id);
    if (r.consultado) toast.success(`Shalom: ${r.estadoTexto}.`);
    else toast.error("Shalom no respondió. Queda lo último que se sabía; intenta más tarde.");
  }, "");
  // Se tocó «Consultar Shalom» en la lista: se consulta al abrir, una sola vez.
  const consultado = useRef(false);
  useEffect(() => {
    if (pasoInicial !== "consultar" || siguiente?.paso !== "consultar" || !puede || consultado.current) return;
    consultado.current = true;
    consultar();
  });
  const tocar = (p?: PasoCambio) => (p === "consultar" ? consultar() : setPaso(p === "devolver" || p === "guia" || p === "retorno" ? p : "recibir"));
  const devolucion = useDevoluciones(!!c.recoge?.length).data?.items.find((d) => d.id === c.id);
  const entrega = seEntrega(c);
  const recoge = c.recoge ?? [];
  const devuelve = c.aFavor > 0 && c.destinoAFavor === "devolver" && !c.cerradoSinCambio;
  const precio = precioAcordado(c);
  const pagado = c.vinculadoEstado === "ENTREGADO" || (c.momentoPago === "antes" && !!c.vinculado && !c.pagoPendiente);
  // Volvió de la revisión sin aprobar: lo normal es dejarlo así; si no lo tenía a la mano, volver a pasar.
  const cerrarPrimero = c.revision === "mal";

  const salio = c.vinculadoEstado === "EN_ENVIO" || c.vinculadoEstado === "DESPACHADO" || c.vinculadoEstado === "ENTREGADO";
  const linea: Array<[string, boolean, string]> = [
    ...(c.reporte ? [["Lo reportó el cliente en su link", true, dateTimeLabel(c.creadoEn)] as [string, boolean, string]] : []),
    ["Acuerdo con el cliente", !c.faltaAceptar, c.faltaAceptar ? "falta que acepte en su link" : c.aceptadoEn ? `aceptó en su link · ${dateTimeLabel(c.aceptadoEn)}` : c.reporte ? "" : [dateTimeLabel(c.creadoEn), c.creadoNombre].filter(Boolean).join(" · ")],
  ];
  const sh = c.porAgencia ? c.devolucion : null;
  if (sh) {
    const mando = !!c.etapa && c.etapa !== "espera";
    linea.push(
      ["Cliente deja el producto en Shalom y manda guía, código y clave", mando || (!!sh.guia && !sh.falta), sh.guia ? `Guía ${sh.guia}` : ""],
      ["Llega a tu agencia", !!sh.llegoEn || ["agencia", "diferencia", "recibido", "retorno"].includes(c.etapa ?? ""), sh.llegoEn ? dateTimeLabel(sh.llegoEn) : ""],
    );
  }
  if (sh?.retornoPaga) linea.push(
    ["No pasó la revisión: sin cambio", true, `el retorno lo paga ${sh.retornoPaga === "cliente" ? "el cliente" : "el negocio"}`],
    ["Retorno al cliente pedido en Shalom", !!sh.retornoPedidoEn, sh.retornoPedidoEn ? dateTimeLabel(sh.retornoPedidoEn) : ""],
  );
  else if (c.cerradoSinCambio) linea.push(["No se hizo: el cliente se queda con el que tiene", true, dateTimeLabel(c.cerradoEn)]);
  else {
    const recibido: [string, boolean, string] = [sh ? "Se recoge en Shalom y entra a almacén" : "Almacén recibe el producto", c.etapa === "recibido", c.etapa === "recibido" ? [c.recibidoEn && dateTimeLabel(c.recibidoEn), c.recibidoNombre].filter(Boolean).join(" · ") : ""];
    if (sh) linea.push(recibido);
    if (c.vinculado) linea.push(
      [recoge.length && !sh ? (entrega.length ? "Sale a ruta: entrega y recoge" : "Sale a recoger") : "Sale el producto", salio, c.vinculadoCourier ?? ""],
      ["Entregado y validado", c.vinculadoEstado === "ENTREGADO", ""],
    );
    if (recoge.length && !sh) linea.push(recibido);
    if (c.cobrar > 0) linea.push([`Cobro de ${soles(c.cobrar)}`, pagado, c.momentoPago === "antes" ? "antes de enviar" : "al recibir"]);
    if (devuelve) linea.push(["Dinero devuelto", !!c.dineroDevueltoEn, c.dineroDevueltoEn ? [dateTimeLabel(c.dineroDevueltoEn), c.dineroDevueltoMedio].filter(Boolean).join(" · ") : ""]);
    if (c.aFavor > 0 && c.destinoAFavor === "saldo") linea.push(["Saldo a favor registrado", c.estado === "cerrado", ""]);
  }
  const stock = c.cerradoSinCambio ? [] : movimientosStock(c);

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-center gap-2">{c.codigo} <Pildora tono={tonoCambio(c)}>{c.estadoTexto}</Pildora></DialogTitle>
        <DialogDescription>{TIPO_CAMBIO[c.tipo].nombre} de {c.orderNumber}{c.cliente ? ` · ${c.cliente}` : ""}</DialogDescription>
      </DialogHeader>

      {devolucion?.atrasada && (
        <Aviso rojo icono="⏰" testId="cambio-atrasado" titulo={devolucion.etapa === "diferencia" ? ETAPAS.diferencia.texto : `${ETAPAS[devolucion.etapa].texto}: ${diasTexto(devolucion.dias)}.`}
          accion={permisos.crear && <Button size="sm" disabled={ocupado} onClick={() => void accion.avisar(devolucion)}>{ETAPAS[devolucion.etapa].boton}</Button>}>
          Avisos hechos: {devolucion.avisos ?? 0}.
        </Aviso>
      )}
      {c.noSeHizo && <p className="text-sm font-semibold text-destructive">{[FALLA[c.revision ?? ""] ?? "No se pudo entregar", c.revisionNota].filter(Boolean).join(": ")}.</p>}
      {c.etapa === "diferencia" && c.devNota && <p className="text-sm font-semibold text-destructive">{c.devNota}</p>}
      {c.recibiendo && <Caja><p>Inventario está terminando de registrar la recepción.</p></Caja>}
      {c.reporte && <ReporteCliente c={c} />}
      {c.aviso && <Caja><p><b>Revisar:</b> {c.aviso}</p></Caja>}

      <ul className="space-y-1 rounded-lg border px-4 py-3 text-sm">
        {c.lineas.map((l) => (
          <li key={l.itemId}>
            <b>{l.cantidad} × {l.nombre}</b>: {quePasoTexto(l.quePaso).toLowerCase()}{l.llego ? ` (${l.llego})` : ""} → {SOLUCIONES[l.quePaso].find(([s]) => s === l.solucion)?.[1]}{l.nuevo ? `: ${l.nuevo}` : ""}
            {l.ubicacion && <span className="text-muted-foreground"> · {l.ubicacion === "almacen" ? "Se quedó en almacén" : "Se perdió (merma)"}</span>}
          </li>
        ))}
      </ul>

      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {entrega.length > 0 && <Dato t="Se entrega">{entrega.join(", ")}</Dato>}
        {recoge.length > 0 && <Dato t={c.porAgencia ? "Lo envía el cliente" : "Se recoge"}>{recoge.join(", ")}</Dato>}
        {!entrega.length && !recoge.length && <p className="sm:col-span-2">No hay envío. Solo se ajustó el pedido.</p>}
        {c.vinculado && <Dato t="Pedido vinculado">{c.vinculado}{c.vinculadoEstado ? ` · ${getStatusLabel(c.vinculadoEstado as OrderStatus)}` : ""}</Dato>}
        {c.causa && <Dato t="Error de">{PARTES[c.causa]}</Dato>}
        <Dato t="Motivo">{c.motivo}</Dato>
        {c.pagaEnvio && <Dato t="Paga el envío">{PARTES[c.pagaEnvio]} · {soles(c.costoEnvio)}</Dato>}
        {c.acuerdoMedio && <Dato t="Aceptó por">{c.acuerdoMedio === "link" ? `Link (${c.aceptadoEn ? dateTimeLabel(c.aceptadoEn) : "pendiente"})` : c.acuerdoMedio === "whatsapp" ? "WhatsApp" : "Llamada"}</Dato>}
        {c.notaAcuerdo && <Dato t="Nota">{c.notaAcuerdo}</Dato>}
        {precio && <Dato t="Precio">{precio}</Dato>}
        {c.vinculado && !c.cerradoSinCambio && <Dato t="Se cobra">{soles(c.cobrar)}{c.cobrar > 0 && pagado ? " · pagado" : ""}</Dato>}
        {c.aFavor > 0 && !c.cerradoSinCambio && <Dato t="A favor del cliente">{soles(c.aFavor)} · {c.destinoAFavor === "saldo" ? "saldo para su próxima compra" : "se devuelve"}</Dato>}
        {c.ajuste !== 0 && !c.cerradoSinCambio && <Dato t="Cambio en el total del pedido">{c.ajuste > 0 ? "+" : "−"}{soles(Math.abs(c.ajuste))}</Dato>}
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

      {c.estado !== "anulado" && stock.length > 0 && (
        <details className="rounded-lg border px-4 py-3 text-sm">
          <summary className="cursor-pointer font-semibold">Movimientos de stock</summary>
          <ul className="mt-2 space-y-1">{stock.map((m) => <li key={m}>{m}</li>)}</ul>
        </details>
      )}

      {c.porAgencia && paso !== "recibir" && <DevolucionShalomPanel cambio={c} permisos={permisos} accion={accion} editando={paso === "guia"} onEditar={(abrir) => setPaso(abrir ? "guia" : "")} />}
      {paso === "retorno" && siguiente?.paso === "retorno" && (
        <Caja>
          <p><b>¿Ya pediste el retorno a Shalom?</b> El caso se cierra sin cambio{c.vinculado ? ` y ${c.vinculado} se anula` : ""}. El cliente se queda con su producto.</p>
          <div className="flex gap-2">
            <Button size="sm" disabled={ocupado} onClick={() => void hacer(() => retornoPedido(c.id), `${c.codigo} cerrado sin cambio.`)}>Sí, ya lo pedí</Button>
            <Button size="sm" variant="outline" disabled={ocupado} onClick={() => setPaso("")}>No</Button>
          </div>
        </Caja>
      )}
      {paso === "recibir" && c.puedeRecibir && <RecepcionCambio cambio={c} admin={permisos.admin} accion={accion} onListo={() => setPaso("")} onClose={onClose} />}
      {paso === "cerrar" && (
        <Caja>
          <p><b>¿Cerrar sin cambio?</b> El cliente se queda con el producto que tiene, el pedido vuelve a su total de antes{c.vinculado ? ` y ${c.vinculado} se anula` : ""}.</p>
          <div className="flex gap-2">
            <Button size="sm" disabled={ocupado} onClick={() => void hacer(() => cerrarSinCambio(c.id), `${c.codigo} cerrado sin cambio.`)}>Sí, cerrar</Button>
            <Button size="sm" variant="outline" disabled={ocupado} onClick={() => setPaso("")}>No</Button>
          </div>
        </Caja>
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
          <Button variant="outline" onClick={() => void copiarMensaje(mensajeCliente({
            ...c, entrega, recoge: sh && c.etapa === "recibido" ? [] : recoge, sinCambio: c.cerradoSinCambio, enAgencia, retornoPaga: sh?.retornoPaga, link,
          }))}>Copiar mensaje</Button>
        )}
        {c.estado !== "anulado" && <Button variant="outline" onClick={() => void copiarMensaje(link, "Link copiado.")}>Link del cliente</Button>}
        {c.puedeAnular && permisos.crear && !paso && <Button variant="outline" className="text-destructive" onClick={() => setPaso("anular")}>Anular</Button>}
        <span className="flex-1" />
        {!paso && c.noSeHizo && permisos.crear && (
          <>
            {c.puedeCerrarSinCambio && <Button className={cerrarPrimero ? "order-2" : ""} variant={cerrarPrimero ? "default" : "outline"} disabled={ocupado} onClick={() => setPaso("cerrar")}>Cerrar sin cambio</Button>}
            <Button variant={cerrarPrimero && c.puedeCerrarSinCambio ? "outline" : "default"} disabled={ocupado}
              onClick={() => void hacer(() => reprogramarCambio(c.id), "Reprogramado. Vuelve a salir desde Preparados.")}>Reprogramar</Button>
          </>
        )}
        {/* Shalom puede haberlo entregado aunque falte un dato del cliente. */}
        {!paso && c.puedeRecibir && siguiente?.paso !== "recibir" && permisos.recibir && <Button variant="outline" disabled={ocupado} onClick={() => setPaso("recibir")}>Recibir</Button>}
        {!paso && siguiente && !c.noSeHizo && (puede
          ? siguiente.href
            ? <Button asChild><Link href={siguiente.href} onClick={onClose}>{siguiente.texto}</Link></Button>
            : <Button disabled={ocupado} onClick={() => tocar(siguiente.paso)}>{siguiente.texto}</Button>
          : <span className="text-sm text-muted-foreground">{QUIEN[siguiente.quien]}</span>)}
        <Button variant="outline" onClick={onClose}>Cerrar</Button>
      </div>
    </>
  );
}

const QUIEN = {
  admin: "Lo hace el administrador.", dinero: "Lo hace Administración o Finanzas.", recibir: "Lo hace Operaciones.", crear: "Lo hace Ventas u Operaciones.",
};
const Dato = ({ t, children }: { t: string; children: ReactNode }) => <div><dt className="text-xs text-muted-foreground">{t}</dt><dd className="font-semibold">{children}</dd></div>;
const Caja = ({ children }: { children: ReactNode }) => <div className="space-y-3 rounded-lg border bg-muted/40 px-4 py-3 text-sm">{children}</div>;
