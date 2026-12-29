"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCompanyWarehouses } from "@/hooks/useCompanyWarehouses";
import { type Cambio, claveNoFunciona, type ParteCambio, rechazarDevolucion, recibirCambio, type ResultadoRecepcion } from "@/services/cambiosService";
import { conRecojo, despacharCambio, PARTES, productoQueVuelve, seEntrega } from "./cambios";
import { ClaveCliente } from "./DevolucionShalomPanel";
import { Opcion } from "./piezas";
import type { useAccionCambio } from "./useAccionCambio";

type Llego = "correcto" | "otro" | "no" | "";
interface Fila { llego: Llego; estado: "stock" | "merma" | "" }
const select = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

/** FEAT-44 T3 — almacén dice qué llegó de lo que devolvió el cliente. Con diferencia no se mueve stock hasta aclararlo. */
export function RecepcionCambio({ cambio: c, admin, accion, onListo, onClose }: {
  cambio: Cambio; admin: boolean; accion: Pick<ReturnType<typeof useAccionCambio>, "hacer" | "ocupado">; onListo: () => void; onClose?: () => void;
}) {
  const productos = c.lineas.filter((l) => conRecojo(l.solucion));
  const [filas, setFilas] = useState<Record<string, Fila>>({});
  const [almacenId, setAlmacenId] = useState("");
  const [nota, setNota] = useState("");
  const [perdida, setPerdida] = useState(false);
  const router = useRouter();
  /** En la agencia, antes de retirarlo: se rechaza entero o la clave no sirve. */
  const [enAgencia, setEnAgencia] = useState<"" | "rechazo" | "clave">("");
  const [paga, setPaga] = useState<ParteCambio>(c.pagaEnvio ?? "cliente");
  const sh = c.porAgencia ? c.devolucion : null;
  // El caso es largo: sin esto queda tapado más abajo.
  const panel = useRef<HTMLElement>(null);
  useEffect(() => { panel.current?.scrollIntoView?.({ block: "start" }); }, []);
  const { warehouses } = useCompanyWarehouses();
  const activos = warehouses.filter((w) => w.status !== false);
  const fila = (id: string): Fila => filas[id] ?? { llego: "", estado: "" };
  const poner = (id: string, f: Partial<Fila>) => { setPerdida(false); setEnAgencia(""); setFilas((v) => ({ ...v, [id]: { ...(v[id] ?? { llego: "", estado: "" }), ...f } })); };

  const mal = productos.filter((l) => ["otro", "no"].includes(fila(l.itemId).llego));
  const falta = productos.find((l) => !fila(l.itemId).llego || (fila(l.itemId).llego === "correcto" && !fila(l.itemId).estado));
  const elegirEnAgencia = (que: "rechazo" | "clave") => { setPerdida(false); setFilas({}); setEnAgencia(que); };
  const mandarEnAgencia = async () => {
    const listo = enAgencia === "clave"
      ? await accion.hacer(() => claveNoFunciona(c.id), "Clave borrada. Pídesela otra vez al cliente.")
      : await accion.hacer(() => rechazarDevolucion(c.id, { paga, ...(nota.trim() ? { nota: nota.trim() } : {}) }), "Cambio rechazado. Pide a Shalom el retorno al cliente.");
    if (listo) onListo();
  };
  // Por Shalom el nuevo espera esta recepción; con el repartidor ya salió.
  const despacha = !!sh && !!c.vinculado && seEntrega(c).length > 0;
  const mandar = async (malos: "diferencia" | "perdida", despachar = false) => {
    const motivo = mal.map((l) => `${fila(l.itemId).llego === "otro" ? "Llegó otro producto en lugar de" : "No llegó"} ${productoQueVuelve(l)}`).join(". ");
    let quedo: Cambio | undefined;
    const listo = await accion.hacer(async () => { quedo = await recibirCambio(c.id, {
      lineas: productos.map((l) => ({ itemId: l.itemId, resultado: (fila(l.itemId).llego === "correcto" ? fila(l.itemId).estado : malos) as ResultadoRecepcion })),
      ...(almacenId ? { almacenId } : {}),
      ...(mal.length ? { nota: [motivo, nota.trim()].filter(Boolean).join(". ").slice(0, 300) } : {}),
    }); }, mal.length && malos === "diferencia" ? "Quedó con diferencia. El caso sigue abierto." : "Recepción registrada.");
    if (!listo) return;
    onListo();
    if (!despachar) return;
    if (quedo?.vinculadoEstado === "PREPARADO") { router.push(despacharCambio(quedo)); onClose?.(); }
    else toast.error(quedo?.pagoPendiente ? "Todavía no puede salir: falta validar el pago." : "Inventario lo está terminando. En un momento podrás asignarle guía.");
  };

  return (
    <section ref={panel} className="space-y-4 rounded-lg border bg-muted/40 px-4 py-3 text-sm" aria-label="Recibir en almacén">
      <div>
        <h3 className="text-base font-bold">Recibir en almacén</h3>
        <p className="text-muted-foreground">{[c.vinculado ?? c.codigo, c.cliente, sh ? "Recojo en agencia Shalom" : `Lo trae ${c.vinculadoCourier || "el repartidor"}`].filter(Boolean).join(" · ")}</p>
      </div>
      {sh && (
        <dl className="grid gap-x-6 gap-y-2 rounded-lg border bg-background px-4 py-3 sm:grid-cols-2">
          {([["Agencia", sh.agencia], ["Nro tracking", sh.guia ?? "Falta"], ["Código", sh.codigo ?? "Falta"], ["Clave", <ClaveCliente key="clave" cambio={c} puede />],
            ["Flete", c.pagaEnvio === "cliente" ? "Lo pagó el cliente" : "Se paga al recoger"]] as const).map(([t, v]) => (
            <div key={t}><dt className="text-xs text-muted-foreground">{t}</dt><dd className="font-semibold">{v}</dd></div>
          ))}
        </dl>
      )}
      {productos.map((l) => {
        const f = fila(l.itemId);
        const nombre = productoQueVuelve(l);
        return (
          <div key={l.itemId} role="group" className="space-y-2" aria-label={nombre}>
            <p><span className="text-muted-foreground">Debe llegar</span> <b>{l.cantidad} × {nombre}</b></p>
            <p className="font-semibold">¿Qué llegó?</p>
            <div className="grid gap-2 sm:grid-cols-3">
              <Opcion activa={f.llego === "correcto"} titulo="Es el correcto" nota="El que tenía que volver" onClick={() => poner(l.itemId, { llego: "correcto" })} />
              <Opcion activa={f.llego === "otro"} titulo="Llegó otro producto" nota="No es el que se cambió" onClick={() => poner(l.itemId, { llego: "otro", estado: "" })} />
              <Opcion activa={f.llego === "no"} titulo="No llegó" nota={sh ? "No está en el paquete" : "No lo trajeron"} onClick={() => poner(l.itemId, { llego: "no", estado: "" })} />
            </div>
            {f.llego === "correcto" && (
              <>
                <p className="font-semibold">¿En qué estado está?</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Opcion activa={f.estado === "stock"} titulo="Vuelve al stock" nota="Se puede vender" onClick={() => poner(l.itemId, { estado: "stock" })} />
                  <Opcion activa={f.estado === "merma"} titulo="Merma" nota="Producto fallado" onClick={() => poner(l.itemId, { estado: "merma" })} />
                </div>
              </>
            )}
          </div>
        );
      })}
      {sh && c.etapa === "agencia" && (
        <div className="grid gap-2 sm:grid-cols-2">
          <Opcion activa={enAgencia === "rechazo"} titulo="No está como se entregó" nota="Usado, sin etiqueta o sin empaque" onClick={() => elegirEnAgencia("rechazo")} />
          {sh.conClave && <Opcion activa={enAgencia === "clave"} titulo="La clave no funciona" nota="Shalom no lo entrega" onClick={() => elegirEnAgencia("clave")} />}
        </div>
      )}
      {enAgencia === "clave" && <p className="font-medium">Se le vuelve a pedir la clave al cliente.</p>}
      {enAgencia === "rechazo" && (
        <>
          <p className="font-medium text-destructive">No hay cambio ni devolución de dinero. No lo retires: pide a Shalom el retorno al cliente.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="rec-paga">Paga el retorno</Label>
              <select id="rec-paga" className={select} value={paga} onChange={(e) => setPaga(e.target.value as ParteCambio)}>
                {Object.entries(PARTES).map(([id, t]) => <option key={id} value={id}>{t}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="rec-nota-rechazo">Detalle (opcional)</Label>
              <Input id="rec-nota-rechazo" maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} />
            </div>
          </div>
        </>
      )}
      {activos.length > 1 && !enAgencia && (!mal.length || (perdida && mal.length < productos.length)) && (
        <div className="space-y-1">
          <Label htmlFor="rec-almacen">Almacén que recibe</Label>
          <select id="rec-almacen" className={select} value={almacenId} onChange={(e) => setAlmacenId(e.target.value)}>
            <option value="">El mismo del pedido</option>
            {activos.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </div>
      )}
      {mal.length > 0 && (
        <>
          <p className="font-medium text-destructive">{sh ? "El caso queda abierto. No se entrega el nuevo ni se devuelve dinero hasta aclararlo." : "El caso queda abierto y el producto sigue a cargo del repartidor hasta aclararlo."}</p>
          <div className="space-y-1">
            <Label htmlFor="rec-nota">Detalle (opcional)</Label>
            <Input id="rec-nota" maxLength={150} value={nota} onChange={(e) => setNota(e.target.value)} placeholder={sh ? "Qué llegó" : "Qué llegó o qué dijo el repartidor"} />
          </div>
        </>
      )}
      {perdida && (
        <div className="space-y-2">
          <p><b>¿Cerrar como pérdida?</b> {mal.map(productoQueVuelve).join(", ")} no vuelve al stock y el caso sigue sin él.</p>
          <div className="flex gap-2">
            <Button size="sm" variant="destructive" disabled={accion.ocupado} onClick={() => void mandar("perdida")}>Sí, cerrar como pérdida</Button>
            <Button size="sm" variant="outline" disabled={accion.ocupado} onClick={() => setPerdida(false)}>No</Button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 text-muted-foreground" aria-live="polite">{falta && !enAgencia ? `Indica qué pasó con ${productoQueVuelve(falta)}.` : ""}</p>
        <Button size="sm" variant="outline" disabled={accion.ocupado} onClick={onListo}>Cancelar</Button>
        {c.etapa === "diferencia" && admin && mal.length > 0 && !falta && !perdida && (
          <Button size="sm" variant="outline" className="text-destructive" disabled={accion.ocupado} onClick={() => setPerdida(true)}>Cerrar como pérdida (administrador)</Button>
        )}
        {enAgencia ? (
          <Button size="sm" variant={enAgencia === "rechazo" ? "destructive" : "default"} disabled={accion.ocupado} onClick={() => void mandarEnAgencia()}>{enAgencia === "rechazo" ? "Rechazar el cambio" : "Pedir la clave otra vez"}</Button>
        ) : (
          <>
            <Button size="sm" variant={despacha && !mal.length ? "outline" : "default"} disabled={!!falta || accion.ocupado || perdida} onClick={() => void mandar("diferencia")}>{mal.length ? "Dejar con diferencia" : "Confirmar recepción"}</Button>
            {despacha && !mal.length && <Button size="sm" disabled={!!falta || accion.ocupado} onClick={() => void mandar("diferencia", true)}>Recibir y despachar el cambio</Button>}
          </>
        )}
      </div>
    </section>
  );
}
