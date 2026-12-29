"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { soles } from "@/components/liquidaciones-courier/liquidationFormat";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { searchResultLabel, VariantSearchPicker } from "@/components/variant-search/VariantSearchPicker";
import { useCambiosPedido } from "@/hooks/useCambios";
import { SOLICITUDES_KEY } from "@/hooks/useGuiasT4";
import { useInvalidateBusinessData } from "@/hooks/useInvalidateBusinessData";
import { classifyExchangeError, newExchangeKey } from "@/lib/orderExchange";
import { apiErrorMessage } from "@/lib/orderStock";
import { buildTrackingUrl } from "@/lib/trackingToken";
import { anularCambio, calcularCambio, type Cambio, type CambiosPedido, crearCambio, type DatosDevolucion, getDatosDevolucion, getTarifaEnvio, guardarDatosDevolucion, type ItemPedidoCambio, type ParteCambio, type QuePaso, type Solucion } from "@/services/cambiosService";
import { CambioDetalle } from "./CambioDetalle";
import {
  armarCambio, type CambioForm, conEnvio, faltaCambio, faltaDatos, formDeFaltan, type LineaForm, lineasListas, lineaVacia, loReporto, mensajeCliente, mezclaShalom, MOTIVOS,
  movimientos, nombreNuevo, nuevoCuestaMas, PARTES, type PasoCambio, pideNuevo, puedeCompensar, puedeDevolverDinero, QUE_PASO, quedaAFavor, recortar, SOLUCIONES, textoCompensa,
} from "./cambios";
import { DATOS_VACIOS, DatosDevolucionForm } from "./DatosDevolucionForm";
import { MensajeCliente } from "./MensajeCliente";
import { Opcion } from "./piezas";
import { ReporteCliente } from "./ReporteCliente";
import { ProductoNuevoPicker } from "./ProductoNuevoPicker";
import { leerCosto } from "./solicitudes";
import { useAccionCambio, usePermisosCambio } from "./useAccionCambio";

const select = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60";

/** FEAT-44 T2 — registrar un faltante o cambio de un pedido que ya salió, o ver uno (`cambioId`). */
export function CambioDialog({ orderId, cambioId, paso, onClose, onGuardada }: {
  orderId: string; cambioId?: string | null; paso?: PasoCambio; onClose: () => void; onGuardada?: () => void;
}) {
  const [ver, setVer] = useState(cambioId ?? null);
  const { data, isError, error, refetch } = useCambiosPedido(orderId);
  // Desde el pedido vinculado se abre el caso con el id del original o del vinculado: los dos traen sus casos.
  const caso = ver ? data?.cambios.find((c) => c.id === ver) : undefined;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        {!data || (ver && !caso) ? (
          <>
            <DialogHeader>
              <DialogTitle>{ver ? "Ver cambio" : "Faltante o cambio"}</DialogTitle>
              <DialogDescription>
                {isError ? apiErrorMessage(error, "No se pudo leer el pedido.") : data ? "Ese cambio ya no está en el pedido." : "Leyendo el pedido..."}
              </DialogDescription>
            </DialogHeader>
            {(isError || data) && <Button variant="outline" onClick={() => void refetch()}>Reintentar</Button>}
          </>
        ) : caso && caso.estado !== "por_definir" ? (
          <CambioDetalle cambio={caso} pasoInicial={paso} enAgencia={data.enAgencia} onCambio={onGuardada} onClose={onClose} />
        ) : (
          <Formulario pedido={data} caso={caso ?? data.cambios.find((c) => c.estado === "por_definir")} onClose={onClose} onGuardada={onGuardada} onVer={setVer} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** `caso`: el que abrió el repartidor porque faltó un producto; se define con este mismo formulario. */
function Formulario({ pedido, caso: porDefinir, onClose, onGuardada, onVer }: { pedido: CambiosPedido; caso?: Cambio; onClose: () => void; onGuardada?: () => void; onVer: (id: string) => void }) {
  const queryClient = useQueryClient();
  const invalidarPedidos = useInvalidateBusinessData();
  const [escrito, setF] = useState<CambioForm>(() => formDeFaltan(porDefinir));
  // El caso que se está definiendo: al guardarlo deja de estar «Por definir», pero la pantalla sigue hablando de él.
  const [caso] = useState(porDefinir);
  const [anulando, setAnulando] = useState(false);
  const anular = useAccionCambio(() => { onGuardada?.(); onClose(); });
  const [guardando, setGuardando] = useState(false);
  /** Sin respuesta del servidor: solo se puede reintentar lo mismo, para no duplicarlo. */
  const [incierto, setIncierto] = useState("");
  const clave = useRef(newExchangeKey());
  /** Lo que se mandó: si no hubo respuesta, se repite tal cual aunque el pedido ya se haya renovado. */
  const enviado = useRef<Parameters<typeof crearCambio>[1] | null>(null);
  /** El doble clic llega antes de que se vuelva a dibujar el botón deshabilitado. */
  const enCurso = useRef(false);
  const poner = (c: Partial<CambioForm>) => setF((v) => ({ ...v, ...c }));
  const ponerLinea = (item: ItemPedidoCambio, c: Partial<LineaForm>) =>
    setF((v) => ({ ...v, lineas: { ...v.lineas, [item.id]: { ...(v.lineas[item.id] ?? lineaVacia(item.libres)), ...c } } }));

  const { items } = pedido;
  const conDevolucion = puedeDevolverDinero(escrito, items);
  const { recoge: porRecoger } = movimientos(escrito, items);
  // §5: si su pedido va a una agencia, nadie pasa a recoger: el cliente lo manda por Shalom a la agencia del negocio.
  const porShalom = pedido.enAgencia && porRecoger.length > 0;
  const permisos = usePermisosCambio();
  const guardados = useQuery({
    queryKey: [SOLICITUDES_KEY, "datos-devolucion"], queryFn: ({ signal }) => getDatosDevolucion(signal), enabled: pedido.enAgencia, retry: 1, staleTime: 5 * 60_000,
  });
  const datos: DatosDevolucion = escrito.devolucion ?? guardados.data ?? DATOS_VACIOS;
  const datosNuevos = JSON.stringify(recortar(datos)) !== JSON.stringify(guardados.data ? recortar(guardados.data) : null);
  const [recordar, setRecordar] = useState(true);
  const conCompensa = puedeCompensar(escrito, items);
  const aFavor = escrito.aFavor === "compensar" && conCompensa ? "compensar" as const : !conDevolucion ? "saldo" as const : escrito.aFavor === "compensar" ? "" as const : escrito.aFavor;
  const f: CambioForm = { ...escrito, aFavor, devolucion: porShalom ? datos : undefined };
  const costo = leerCosto(f.costo);
  const listas = lineasListas(f, items);
  const envio = conEnvio(f, items);
  // §4: si el courier tiene tarifa, viene puesta; lo que ya escribió la persona no se toca.
  const tarifa = useQuery({
    queryKey: [SOLICITUDES_KEY, "tarifa", pedido.orderId],
    queryFn: ({ signal }) => getTarifaEnvio(pedido.orderId, signal),
    enabled: listas && envio,
    retry: false,
    staleTime: 5 * 60_000,
  }).data;
  const costoTocado = useRef(false);
  useEffect(() => {
    if (tarifa && !costoTocado.current) setF((v) => (v.costo ? v : { ...v, costo: String(tarifa) }));
  }, [tarifa]);
  // Solo lo que mueve el dinero: cambiar el motivo o la nota no vuelve a calcular.
  const paraCalcular = JSON.stringify(armarCambio({ ...f, motivo: "", nota: "", medio: "", devolucion: undefined }, items, costo, { aFavor: aFavor === "compensar" ? 1 : 0, cobrar: 0 }));
  const [aCalcular, setACalcular] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setACalcular(listas ? paraCalcular : ""), 250);
    return () => clearTimeout(t);
  }, [paraCalcular, listas]);
  const cuenta = useQuery({
    queryKey: [SOLICITUDES_KEY, "calcular", pedido.orderId, aCalcular],
    queryFn: ({ signal }) => calcularCambio(pedido.orderId, JSON.parse(aCalcular), signal),
    enabled: !!aCalcular,
    retry: false,
    staleTime: 0,
    placeholderData: keepPreviousData,
  });
  const alDia = listas && aCalcular === paraCalcular;
  const calculo = alDia && !cuenta.isFetching ? cuenta.data : undefined;
  /** Mientras se recalcula sigue a la vista lo que se eligió: si no, el bloque parpadea al elegir el producto. */
  const aLaVista = calculo ?? (listas && !cuenta.isError ? cuenta.data : undefined);
  const errorCalculo = alDia && cuenta.isError ? apiErrorMessage(cuenta.error, "No se pudo calcular. Intenta de nuevo.") : "";
  const mezcla = porShalom && mezclaShalom(f, items) ? "Por Shalom, registra aparte lo que faltó: sale enseguida, sin esperar la devolución." : "";
  const falta = mezcla || errorCalculo || faltaCambio(f, items, costo, calculo);
  const { cliente } = pedido;
  const mov = movimientos(f, items);
  const { recoge } = mov;
  const entrega = calculo?.compensado && f.compensa ? [...mov.entrega, `1 × ${nombreNuevo(f.compensa)}`] : mov.entrega;
  // En agencia nadie cobra al entregar: se paga antes de enviarlo.
  const momentoPago = pedido.enAgencia ? "antes" : f.momentoPago;

  const guardar = async () => {
    if (enCurso.current) return;
    if (!incierto) {
      if (falta || !calculo) return;
      enviado.current = { ...armarCambio({ ...f, momentoPago }, items, costo, calculo), operationId: clave.current };
    }
    if (!enviado.current) return;
    enCurso.current = true;
    setGuardando(true);
    try {
      const c = await crearCambio(pedido.orderId, enviado.current);
      const usados = enviado.current.devolucion;
      if (usados && recordar && permisos.recibir && datosNuevos)
        await guardarDatosDevolucion(usados).catch(() => toast.error("El cambio quedó guardado, pero tus datos de devolución no. Se piden de nuevo en el próximo."));
      toast.success(c.faltaAceptar ? "Listo. Copia el mensaje: sigue cuando el cliente acepte en su link." : c.porAgencia ? "Listo. Copia el mensaje para que el cliente lo envíe por Shalom." : c.vinculado ? (c.pagoPendiente ? `Listo. ${c.vinculado} sale cuando Finanzas valide el pago.` : `Listo. ${c.vinculado} ya está en Preparados.`) : c.estado === "procesando" ? "Guardado. Inventario lo está terminando." : "Listo. El pedido quedó actualizado.");
      // Primero se renueva el pedido: el caso nuevo tiene que estar en la lista para poder mostrarlo.
      await queryClient.invalidateQueries({ queryKey: [SOLICITUDES_KEY] });
      void invalidarPedidos();
      onGuardada?.();
      onVer(c.id);
    } catch (error) {
      const fallo = classifyExchangeError(error);
      if (fallo.kind === "rejected") {
        clave.current = newExchangeKey();
        setIncierto("");
        toast.error(fallo.message);
        void queryClient.invalidateQueries({ queryKey: [SOLICITUDES_KEY] });
      } else {
        setIncierto(fallo.message);
        // Pudo haberse guardado: las listas de atrás se renuevan igual.
        void queryClient.invalidateQueries({ queryKey: [SOLICITUDES_KEY] });
      }
      enCurso.current = false;
      setGuardando(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{caso ? `Definir ${caso.codigo}` : "Faltante o cambio"}</DialogTitle>
        <DialogDescription>{[pedido.orderNumber, cliente, caso && loReporto(caso)].filter(Boolean).join(" · ")}</DialogDescription>
      </DialogHeader>
      {pedido.motivoNo && !incierto ? (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">{pedido.motivoNo}</p>
      ) : (
        <fieldset disabled={guardando || !!incierto} className="min-w-0 space-y-4">
          {caso && <ReporteCliente c={caso} />}
          <div className="space-y-3">
            {items.map((i) => (
              <Producto key={i.id} orderId={pedido.orderId} minimo={caso?.faltan?.find((x) => x.itemId === i.id)?.cantidad ?? 0} item={i} linea={f.lineas[i.id] ?? lineaVacia(i.libres)} codigo={pedido.cambios.find((c) => c.estado !== "anulado" && c.lineas.some((l) => l.itemId === i.id))?.codigo}
                onCambio={(c) => ponerLinea(i, c)} />
            ))}
          </div>

          {listas && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo id="cam-causa" titulo="Error de">
                  <select id="cam-causa" className={select} value={f.causa} onChange={(e) => poner({ causa: e.target.value as ParteCambio, motivo: "", paga: "", nota: "" })}>
                    <option value="" disabled>Elegir...</option>
                    {Object.entries(PARTES).map(([id, t]) => <option key={id} value={id}>{t}</option>)}
                  </select>
                </Campo>
                <Campo id="cam-motivo" titulo="Motivo">
                  <select id="cam-motivo" className={select} value={f.motivo} disabled={!f.causa} onChange={(e) => poner({ motivo: e.target.value })}>
                    <option value="" disabled>Elegir...</option>
                    {f.causa && MOTIVOS[f.causa].map((m) => <option key={m}>{m}</option>)}
                  </select>
                </Campo>
                {envio && (
                  <>
                    <Campo id="cam-costo" titulo={recoge.length ? "Costo del envío, ida y vuelta (S/)" : "Costo del envío (S/)"}>
                      <Input id="cam-costo" inputMode="decimal" maxLength={8} value={f.costo} onChange={(e) => { costoTocado.current = true; poner({ costo: e.target.value }); }} aria-invalid={costo === null} />
                      {!!tarifa && costo === tarifa && <p className="mt-1 text-xs text-muted-foreground">{recoge.length ? porShalom ? "Tarifa del courier por un viaje. Súmale el envío del cliente." : "Tarifa del courier por un viaje. Súmale el recojo si lo cobra aparte." : "Tarifa del courier."}</p>}
                    </Campo>
                    <Campo id="cam-paga" titulo="Paga el envío">
                      <select id="cam-paga" className={select} value={f.paga || f.causa} disabled={!f.causa} onChange={(e) => poner({ paga: e.target.value as ParteCambio })}>
                        {!f.causa && <option value="">Elegir...</option>}
                        {Object.entries(PARTES).map(([id, t]) => <option key={id} value={id}>{t}</option>)}
                      </select>
                    </Campo>
                    {f.paga && f.paga !== f.causa && (
                      <div className="sm:col-span-2">
                        <Campo id="cam-nota" titulo="Por qué se acordó así">
                          <Input id="cam-nota" maxLength={500} value={f.nota} onChange={(e) => poner({ nota: e.target.value })} />
                        </Campo>
                      </div>
                    )}
                    <Campo id="cam-medio" titulo="El cliente aceptó por">
                      <select id="cam-medio" className={select} value={f.medio} onChange={(e) => poner({ medio: e.target.value as CambioForm["medio"] })}>
                        <option value="" disabled>Elegir...</option>
                        <option value="whatsapp">WhatsApp</option>
                        <option value="llamada">Llamada</option>
                        <option value="link">Pedirle que acepte en su link</option>
                      </select>
                    </Campo>
                    {nuevoCuestaMas(f, items) && (
                      <Campo id="cam-regla" titulo="El nuevo cuesta más">
                        <select id="cam-regla" className={select} value={f.reglaPrecio} onChange={(e) => poner({ reglaPrecio: e.target.value as CambioForm["reglaPrecio"] })}>
                          <option value="respeta">Se respeta lo que pagó</option>
                          <option value="cobra_diferencia">Cobrar la diferencia</option>
                        </select>
                      </Campo>
                    )}
                    {calculo && calculo.cobrar > 0 && (
                      <Campo id="cam-momento" titulo={`Cuándo paga ${soles(calculo.cobrar)}`}>
                        <select id="cam-momento" className={select} value={momentoPago} disabled={pedido.enAgencia} onChange={(e) => poner({ momentoPago: e.target.value as CambioForm["momentoPago"] })}>
                          {!pedido.enAgencia && <option value="al_recibir">Al recibir</option>}
                          <option value="antes">Antes de enviar</option>
                        </select>
                      </Campo>
                    )}
                  </>
                )}
              </div>
              {porShalom && !mezcla && (
                <section className="space-y-3 rounded-lg border p-3" aria-label="Datos para la devolución">
                  <div>
                    <p className="text-sm font-semibold">El cliente lo envía por Shalom a estos datos</p>
                    <p className="text-xs text-muted-foreground">{movimientos(f, items).entrega.length ? "El producto nuevo sale cuando recojas y revises este." : "El caso se cierra cuando lo recojas y lo revises."}</p>
                  </div>
                  <DatosDevolucionForm datos={datos} onCambio={(c) => poner({ devolucion: { ...datos, ...c } })} />
                  {permisos.recibir && datosNuevos && !faltaDatos(datos) && (
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={recordar} onChange={(e) => setRecordar(e.target.checked)} /> Usar estos datos en los próximos cambios</label>
                  )}
                </section>
              )}
              {((aLaVista && quedaAFavor(aLaVista) > 0) || (errorCalculo && f.compensa)) && (
                <div>
                  <p className="mb-2 text-sm font-semibold">{aLaVista ? `${soles(quedaAFavor(aLaVista))} a favor del cliente` : "Saldo a favor del cliente"}</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {conDevolucion && <Opcion activa={f.aFavor === "devolver"} titulo="Devolver el dinero" nota="Lo registra Administración o Finanzas" onClick={() => poner({ aFavor: "devolver" })} />}
                    <Opcion activa={f.aFavor === "saldo"} titulo="Saldo para su próxima compra" nota="Queda a nombre del cliente" onClick={() => poner({ aFavor: "saldo" })} />
                    {conCompensa && <Opcion activa={f.aFavor === "compensar"} titulo="Enviar otro producto para compensar" nota="Sale en el mismo envío" onClick={() => poner({ aFavor: "compensar" })} />}
                  </div>
                  {f.aFavor === "compensar" && (
                    <div className="mt-3">
                      {f.compensa ? (
                        <>
                          <p className="flex flex-wrap items-center gap-2 text-sm">Producto para compensar: <b>{nombreNuevo(f.compensa)}</b>
                            <span className="text-muted-foreground">{soles(f.compensa.precio)}</span>
                            <Button type="button" size="sm" variant="link" className="h-auto px-0" onClick={() => poner({ compensa: null })}>Cambiar</Button>
                          </p>
                          {!!calculo?.compensado && <p className="text-sm text-muted-foreground">{textoCompensa(calculo, f.compensa.precio)}</p>}
                        </>
                      ) : <ProductoNuevoPicker orderId={pedido.orderId} item={items.find((i) => f.lineas[i.id]?.quePaso) ?? items[0]} cantidad={1} titulo="Producto para compensar" conPrecio onElegir={(compensa) => poner({ compensa })} />}
                    </div>
                  )}
                </div>
              )}
              {calculo && calculo.cobrar > 0 && momentoPago === "antes" && (
                <p className="text-sm text-muted-foreground">Sale cuando Finanzas valide el pago. Regístralo en el pedido vinculado.</p>
              )}
              {calculo && (
                <dl className="space-y-1 rounded-lg bg-muted/60 px-4 py-3 text-sm" data-testid="cambio-resumen">
                  {entrega.length > 0 && <Fila t="Se entrega">{entrega.join(", ")}</Fila>}
                  {recoge.length > 0 && <Fila t={porShalom ? "Lo envía el cliente por Shalom" : "Se recoge en su casa"}>{recoge.join(", ")}</Fila>}
                  <Fila t="Total del pedido">{calculo.total !== calculo.totalNuevo ? `${soles(calculo.total)} → ${soles(calculo.totalNuevo)}` : soles(calculo.total)}</Fila>
                  {calculo.aFavor > 0
                    ? <Fila t="A favor del cliente">{soles(calculo.aFavor)}{calculo.envioCliente > 0 && `, ya descontado su envío de ${soles(calculo.envioCliente)}`}</Fila>
                    : <Fila t="Se cobra">{soles(calculo.cobrar)}{calculo.cobrar > 0 && calculo.envioCliente > 0 && `, incluye envío de ${soles(calculo.envioCliente)}`}</Fila>}
                  {saldoOriginal(calculo) > 0 && <Fila t="Saldo que cobra el pedido original">{soles(saldoOriginal(calculo))}</Fila>}
                </dl>
              )}
              {calculo && calculo.totalNuevo < calculo.total && (
                <p className="text-sm text-muted-foreground">Si ya tiene boleta o factura, emite la nota de crédito parcial.</p>
              )}
              {!falta && calculo && (
                <MensajeCliente texto={mensajeCliente({
                  cliente, orderNumber: pedido.orderNumber, entrega, recoge, pagaEnvio: envio ? (f.paga || f.causa || null) : null, costoEnvio: costo ?? 0, enAgencia: pedido.enAgencia,
                  cobrar: calculo.cobrar, aFavor: calculo.aFavor, destinoAFavor: f.aFavor === "compensar" ? "saldo" : f.aFavor || null, devolucion: f.devolucion,
                  faltaAceptar: envio && f.medio === "link", link: buildTrackingUrl(pedido.orderNumber),
                })} />
              )}
            </>
          )}
        </fieldset>
      )}
      {incierto && <p role="alert" className="text-sm font-medium text-destructive">{incierto}</p>}
      {anulando && caso && (
        <div className="space-y-3 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
          <p><b>¿Anular {caso.codigo}?</b> {caso.reporte ? "No se hará nada con lo que reportó el cliente." : "El pedido vuelve a cobrar su total: úsalo si el producto sí había llegado."}</p>
          <div className="flex gap-2">
            <Button size="sm" variant="destructive" disabled={anular.ocupado} onClick={() => void anular.hacer(() => anularCambio(caso.id), `${caso.codigo} anulado.`)}>Sí, anular</Button>
            <Button size="sm" variant="outline" disabled={anular.ocupado} onClick={() => setAnulando(false)}>No</Button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t pt-4">
        <p className="min-w-0 flex-[1_1_200px] text-sm text-muted-foreground" aria-live="polite">{!pedido.motivoNo && !incierto && falta}</p>
        {caso?.puedeAnular && !anulando && !guardando && !incierto && <Button variant="outline" className="text-destructive" onClick={() => setAnulando(true)}>Anular</Button>}
        <Button variant="outline" onClick={onClose} disabled={guardando}>{pedido.motivoNo || incierto ? "Cerrar" : "Cancelar"}</Button>
        {(!pedido.motivoNo || incierto) && (
          <Button onClick={() => void guardar()} disabled={guardando || (!incierto && !!falta)}>{guardando ? "Guardando..." : incierto ? "Reintentar" : envio ? "Crear" : "Confirmar"}</Button>
        )}
      </div>
    </>
  );
}

/** Lo que falta cobrar en el original después de pasar al cambio lo que le toca. */
const saldoOriginal = (c: { totalNuevo: number; cubierto: number; cobrarDelOriginal: number }) => Math.max(0, Math.round((c.totalNuevo - c.cubierto - c.cobrarDelOriginal) * 100) / 100);

function Producto({ orderId, minimo, item, linea, codigo, onCambio }: {
  orderId: string; /** Unidades que el repartidor marcó como faltantes: no se pueden dejar de resolver. */ minimo: number; item: ItemPedidoCambio; linea: LineaForm; codigo?: string; onCambio: (c: Partial<LineaForm>) => void;
}) {
  const id = `cam-${item.id}`;
  const detalle = Object.values(item.atributos ?? {}).filter(Boolean).join(" · ");
  const fuera = !item.variantId ? "No tiene stock: no admite cambios." : item.esPack ? "Es un pack: por ahora no admite cambios." : item.libres <= 0 ? `Ya se resolvió${codigo ? ` en ${codigo}` : " en otro cambio"}.` : "";
  return (
    <section className="rounded-lg border p-3" aria-label={item.nombre}>
      <p className="text-sm font-semibold">{item.nombre}{detalle && <span className="font-normal text-muted-foreground"> · {detalle}</span>}</p>
      <p className="text-xs text-muted-foreground">Pidió {item.cantidad} · {soles(item.cantidad ? item.pagado / item.cantidad : 0)} c/u</p>
      {fuera ? <p className="mt-2 text-sm">{fuera}</p> : (
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Campo id={`${id}-paso`} titulo="Qué pasó">
            <select id={`${id}-paso`} className={select} value={linea.quePaso} disabled={minimo > 0} onChange={(e) => onCambio({ ...lineaVacia(item.libres), quePaso: e.target.value as QuePaso | "" })}>
              <option value="">Llegó bien</option>
              {QUE_PASO.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </Campo>
          {linea.quePaso && (
            <Campo id={`${id}-quiere`} titulo="Qué quiere el cliente">
              <select id={`${id}-quiere`} className={select} value={linea.solucion} onChange={(e) => onCambio({ solucion: e.target.value as Solucion, nuevo: null })}>
                <option value="" disabled>Elegir...</option>
                {SOLUCIONES[linea.quePaso].map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
            </Campo>
          )}
          {linea.quePaso === "falto" && (
            <Campo id={`${id}-donde`} titulo="Dónde está el producto">
              <select id={`${id}-donde`} className={select} value={linea.ubicacion} onChange={(e) => onCambio({ ubicacion: e.target.value as LineaForm["ubicacion"] })}>
                <option value="" disabled>Elegir...</option>
                <option value="almacen">Se quedó en almacén</option>
                <option value="perdido">Salió y se perdió (merma)</option>
              </select>
            </Campo>
          )}
          {linea.quePaso && item.cantidad > 1 && (
            <Campo id={`${id}-cant`} titulo="Cantidad">
              <select id={`${id}-cant`} className={select} value={linea.cantidad} onChange={(e) => onCambio({ cantidad: Number(e.target.value) })}>
                {Array.from({ length: item.libres }, (_, n) => n + 1).filter((n) => n >= minimo).map((n) => <option key={n}>{n}</option>)}
              </select>
            </Campo>
          )}
          {linea.quePaso === "llego_otro" && (
            <div className="sm:col-span-2">
              {linea.llego ? (
                <p className="flex flex-wrap items-center gap-2 text-sm">Le llegó: <b>{linea.llego.nombre}</b>
                  <Button type="button" size="sm" variant="link" className="h-auto px-0" onClick={() => onCambio({ llego: null })}>Cambiar</Button>
                </p>
              ) : (
                <VariantSearchPicker label="Qué le llegó" excludeIds={item.variantId ? [item.variantId] : []} onSelect={(r) => onCambio({ llego: { id: r.variant_id, nombre: searchResultLabel(r) } })} />
              )}
            </div>
          )}
          {pideNuevo(linea) && (
            <div className="sm:col-span-2">
              {linea.nuevo ? (
                <p className="flex flex-wrap items-center gap-2 text-sm">Producto nuevo: <b>{nombreNuevo(linea.nuevo)}</b>
                  {!linea.nuevo.mismoProducto && <span className="text-muted-foreground">{soles(linea.nuevo.precio)}</span>}
                  <Button type="button" size="sm" variant="link" className="h-auto px-0" onClick={() => onCambio({ nuevo: null })}>Cambiar</Button>
                </p>
              ) : <ProductoNuevoPicker orderId={orderId} item={item} cantidad={linea.cantidad} onElegir={(nuevo) => onCambio({ nuevo })} />}
            </div>
          )}
          {NOTA_SOLUCION[`${linea.quePaso}-${linea.solucion}`] && <p className="text-xs text-muted-foreground sm:col-span-2">{NOTA_SOLUCION[`${linea.quePaso}-${linea.solucion}`]}</p>}
        </div>
      )}
    </section>
  );
}

const NOTA_SOLUCION: Record<string, string> = {
  "falto-enviar": "Sale en un pedido vinculado.",
  "falto-cancelar": "Se queda con lo que llegó.",
  "llego_otro-cambiar": "Se lleva el correcto y se recoge el otro.",
  "llego_otro-quedar": "No se mueve nada.",
  "llego_otro-devolver": "No se le envía otro producto.",
  "quiere_cambiar-cambiar": "Otra talla, color o producto.",
  "quiere_cambiar-devolver": "No se le envía otro producto.",
};

function Campo({ id, titulo, children }: { id: string; titulo: string; children: ReactNode }) {
  return <div className="space-y-1"><Label htmlFor={id}>{titulo}</Label>{children}</div>;
}
function Fila({ t, children }: { t: string; children: ReactNode }) {
  return <div className="flex flex-wrap justify-between gap-x-4"><dt className="text-muted-foreground">{t}</dt><dd className="font-semibold tabular-nums">{children}</dd></div>;
}
