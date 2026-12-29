"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
import { calcularCambio, type CambiosPedido, crearCambio, type ItemPedidoCambio, type ParteCambio, type QuePaso, type Solucion } from "@/services/cambiosService";
import { CambioDetalle } from "./CambioDetalle";
import {
  armarCambio, conEnvio, conRecojo, faltaCambio, FORM_VACIO, type CambioForm, type LineaForm, lineasListas, lineaVacia, mensajeCliente, MOTIVOS, PARTES,
  QUE_PASO, SOLUCIONES,
} from "./cambios";
import { MensajeCliente } from "./MensajeCliente";
import { Opcion } from "./piezas";
import { leerCosto } from "./solicitudes";

const select = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60";

/** FEAT-44 T2 — registrar un faltante o cambio de un pedido que ya salió, o ver uno (`cambioId`). */
export function CambioDialog({ orderId, cambioId, onClose, onGuardada }: {
  orderId: string; cambioId?: string | null; onClose: () => void; onGuardada?: () => void;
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
        ) : caso ? (
          <CambioDetalle cambio={caso} enAgencia={data.enAgencia} onCambio={onGuardada} onClose={onClose} />
        ) : (
          <Formulario pedido={data} onClose={onClose} onGuardada={onGuardada} onVer={setVer} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Formulario({ pedido, onClose, onGuardada, onVer }: { pedido: CambiosPedido; onClose: () => void; onGuardada?: () => void; onVer: (id: string) => void }) {
  const queryClient = useQueryClient();
  const invalidarPedidos = useInvalidateBusinessData();
  const [f, setF] = useState<CambioForm>(FORM_VACIO);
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
  const costo = leerCosto(f.costo);
  const listas = lineasListas(f, items);
  const envio = conEnvio(f, items);
  // Solo lo que mueve el dinero: cambiar el motivo o la nota no vuelve a calcular.
  const paraCalcular = JSON.stringify(armarCambio({ ...f, motivo: "", nota: "", medio: "", aFavor: "" }, items, costo, 0));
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
  });
  const alDia = listas && aCalcular === paraCalcular;
  const calculo = alDia && !cuenta.isFetching ? cuenta.data : undefined;
  const errorCalculo = alDia && cuenta.isError ? apiErrorMessage(cuenta.error, "No se pudo calcular. Intenta de nuevo.") : "";
  const falta = errorCalculo || faltaCambio(f, items, costo, calculo);
  const { cliente } = pedido;
  const entrega = useMemo(
    () => items.flatMap((i) => (f.lineas[i.id]?.solucion === "enviar" ? [`${f.lineas[i.id].cantidad} × ${i.nombre}`] : [])),
    [items, f.lineas],
  );

  const guardar = async () => {
    if (enCurso.current) return;
    if (!incierto) {
      if (falta || !calculo) return;
      enviado.current = { ...armarCambio(f, items, costo, calculo.aFavor), operationId: clave.current };
    }
    if (!enviado.current) return;
    enCurso.current = true;
    setGuardando(true);
    try {
      const c = await crearCambio(pedido.orderId, enviado.current);
      toast.success(c.vinculado ? `Listo. ${c.vinculado} ya está en Preparados.` : c.estado === "procesando" ? "Guardado. Inventario lo está terminando." : "Listo. El pedido quedó actualizado.");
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
        <DialogTitle>Faltante o cambio</DialogTitle>
        <DialogDescription>{[pedido.orderNumber, cliente].filter(Boolean).join(" · ")}</DialogDescription>
      </DialogHeader>
      {pedido.motivoNo && !incierto ? (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">{pedido.motivoNo}</p>
      ) : (
        <fieldset disabled={guardando || !!incierto} className="min-w-0 space-y-4">
          <div className="space-y-3">
            {items.map((i) => (
              <Producto key={i.id} item={i} linea={f.lineas[i.id] ?? lineaVacia(i.libres)} codigo={pedido.cambios.find((c) => c.estado !== "anulado" && c.lineas.some((l) => l.itemId === i.id))?.codigo}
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
                    <Campo id="cam-costo" titulo="Costo del envío (S/)">
                      <Input id="cam-costo" inputMode="decimal" maxLength={8} value={f.costo} onChange={(e) => poner({ costo: e.target.value })} aria-invalid={costo === null} />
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
                      </select>
                    </Campo>
                  </>
                )}
              </div>
              {calculo && calculo.aFavor > 0 && (
                <div>
                  <p className="mb-2 text-sm font-semibold">{soles(calculo.aFavor)} a favor del cliente</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Opcion activa={f.aFavor === "devolver"} titulo="Devolver el dinero" nota="Lo registra Administración o Finanzas" onClick={() => poner({ aFavor: "devolver" })} />
                    <Opcion activa={f.aFavor === "saldo"} titulo="Saldo para su próxima compra" nota="Queda a nombre del cliente" onClick={() => poner({ aFavor: "saldo" })} />
                  </div>
                </div>
              )}
              {calculo && (
                <dl className="space-y-1 rounded-lg bg-muted/60 px-4 py-3 text-sm" data-testid="cambio-resumen">
                  {entrega.length > 0 && <Fila t="Se entrega">{entrega.join(", ")}</Fila>}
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
                  cliente, orderNumber: pedido.orderNumber, entrega, pagaEnvio: envio ? (f.paga || f.causa || null) : null, costoEnvio: costo ?? 0, enAgencia: pedido.enAgencia,
                  cobrar: calculo.cobrar, aFavor: calculo.aFavor, destinoAFavor: f.aFavor || null,
                })} />
              )}
            </>
          )}
        </fieldset>
      )}
      {incierto && <p role="alert" className="text-sm font-medium text-destructive">{incierto}</p>}
      <div className="flex flex-wrap items-center gap-2 border-t pt-4">
        <p className="min-w-0 flex-[1_1_200px] text-sm text-muted-foreground" aria-live="polite">{!pedido.motivoNo && !incierto && falta}</p>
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

function Producto({ item, linea, codigo, onCambio }: { item: ItemPedidoCambio; linea: LineaForm; codigo?: string; onCambio: (c: Partial<LineaForm>) => void }) {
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
            <select id={`${id}-paso`} className={select} value={linea.quePaso} onChange={(e) => onCambio({ ...lineaVacia(item.libres), quePaso: e.target.value as QuePaso | "" })}>
              <option value="">Llegó bien</option>
              {QUE_PASO.map(([v, t]) => {
                const pronto = SOLUCIONES[v].every(([s]) => conRecojo(s));
                return <option key={v} value={v} disabled={pronto}>{t}{pronto ? " (pronto)" : ""}</option>;
              })}
            </select>
          </Campo>
          {linea.quePaso && (
            <Campo id={`${id}-quiere`} titulo="Qué quiere el cliente">
              <select id={`${id}-quiere`} className={select} value={linea.solucion} onChange={(e) => onCambio({ solucion: e.target.value as Solucion })}>
                <option value="" disabled>Elegir...</option>
                {SOLUCIONES[linea.quePaso].map(([v, t]) => <option key={v} value={v} disabled={conRecojo(v)}>{t}{conRecojo(v) ? " (pronto)" : ""}</option>)}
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
                {Array.from({ length: item.libres }, (_, n) => <option key={n + 1}>{n + 1}</option>)}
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
          {linea.solucion === "enviar" && <p className="text-xs text-muted-foreground sm:col-span-2">Sale en un pedido vinculado.</p>}
          {linea.quePaso === "falto" && linea.solucion === "cancelar" && <p className="text-xs text-muted-foreground sm:col-span-2">Se queda con lo que llegó.</p>}
        </div>
      )}
    </section>
  );
}

function Campo({ id, titulo, children }: { id: string; titulo: string; children: ReactNode }) {
  return <div className="space-y-1"><Label htmlFor={id}>{titulo}</Label>{children}</div>;
}
function Fila({ t, children }: { t: string; children: ReactNode }) {
  return <div className="flex flex-wrap justify-between gap-x-4"><dt className="text-muted-foreground">{t}</dt><dd className="font-semibold tabular-nums">{children}</dd></div>;
}
