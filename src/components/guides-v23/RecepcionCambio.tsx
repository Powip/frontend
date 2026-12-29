"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCompanyWarehouses } from "@/hooks/useCompanyWarehouses";
import { type Cambio, recibirCambio, type ResultadoRecepcion } from "@/services/cambiosService";
import { conRecojo, productoQueVuelve } from "./cambios";
import { Opcion } from "./piezas";
import type { useAccionCambio } from "./useAccionCambio";

type Llego = "correcto" | "otro" | "no" | "";
interface Fila { llego: Llego; estado: "stock" | "merma" | "" }
const select = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

/** FEAT-44 T3 — almacén dice qué llegó de lo que devolvió el cliente. Con diferencia no se mueve stock hasta aclararlo. */
export function RecepcionCambio({ cambio: c, admin, accion, onListo }: {
  cambio: Cambio; admin: boolean; accion: Pick<ReturnType<typeof useAccionCambio>, "hacer" | "ocupado">; onListo: () => void;
}) {
  const productos = c.lineas.filter((l) => conRecojo(l.solucion));
  const [filas, setFilas] = useState<Record<string, Fila>>({});
  const [almacenId, setAlmacenId] = useState("");
  const [nota, setNota] = useState("");
  const [perdida, setPerdida] = useState(false);
  // El caso es largo: sin esto queda tapado más abajo.
  const panel = useRef<HTMLElement>(null);
  useEffect(() => { panel.current?.scrollIntoView?.({ block: "start" }); }, []);
  const { warehouses } = useCompanyWarehouses();
  const activos = warehouses.filter((w) => w.status !== false);
  const fila = (id: string): Fila => filas[id] ?? { llego: "", estado: "" };
  const poner = (id: string, f: Partial<Fila>) => { setPerdida(false); setFilas((v) => ({ ...v, [id]: { ...(v[id] ?? { llego: "", estado: "" }), ...f } })); };

  const mal = productos.filter((l) => ["otro", "no"].includes(fila(l.itemId).llego));
  const falta = productos.find((l) => !fila(l.itemId).llego || (fila(l.itemId).llego === "correcto" && !fila(l.itemId).estado));
  const mandar = async (malos: "diferencia" | "perdida") => {
    const motivo = mal.map((l) => `${fila(l.itemId).llego === "otro" ? "Llegó otro producto en lugar de" : "No llegó"} ${productoQueVuelve(l)}`).join(". ");
    const listo = await accion.hacer(() => recibirCambio(c.id, {
      lineas: productos.map((l) => ({ itemId: l.itemId, resultado: (fila(l.itemId).llego === "correcto" ? fila(l.itemId).estado : malos) as ResultadoRecepcion })),
      ...(almacenId ? { almacenId } : {}),
      ...(mal.length ? { nota: [motivo, nota.trim()].filter(Boolean).join(". ").slice(0, 300) } : {}),
    }), mal.length && malos === "diferencia" ? "Quedó con diferencia. El caso sigue abierto." : "Recepción registrada.");
    if (listo) onListo();
  };

  return (
    <section ref={panel} className="space-y-4 rounded-lg border bg-muted/40 px-4 py-3 text-sm" aria-label="Recibir en almacén">
      <div>
        <h3 className="text-base font-bold">Recibir en almacén</h3>
        <p className="text-muted-foreground">{[c.vinculado ?? c.codigo, c.cliente, `Lo trae ${c.vinculadoCourier || "el repartidor"}`].filter(Boolean).join(" · ")}</p>
      </div>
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
              <Opcion activa={f.llego === "no"} titulo="No llegó" nota="No lo trajeron" onClick={() => poner(l.itemId, { llego: "no", estado: "" })} />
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
      {activos.length > 1 && (!mal.length || (perdida && mal.length < productos.length)) && (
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
          <p className="font-medium text-destructive">El caso queda abierto y el producto sigue a cargo del repartidor hasta aclararlo.</p>
          <div className="space-y-1">
            <Label htmlFor="rec-nota">Detalle (opcional)</Label>
            <Input id="rec-nota" maxLength={150} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Qué llegó o qué dijo el repartidor" />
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
        <p className="flex-1 text-muted-foreground" aria-live="polite">{falta ? `Indica qué pasó con ${productoQueVuelve(falta)}.` : ""}</p>
        <Button size="sm" variant="outline" disabled={accion.ocupado} onClick={onListo}>Cancelar</Button>
        {c.etapa === "diferencia" && admin && mal.length > 0 && !falta && !perdida && (
          <Button size="sm" variant="outline" className="text-destructive" disabled={accion.ocupado} onClick={() => setPerdida(true)}>Cerrar como pérdida (administrador)</Button>
        )}
        <Button size="sm" disabled={!!falta || accion.ocupado || perdida} onClick={() => void mandar("diferencia")}>{mal.length ? "Dejar con diferencia" : "Confirmar recepción"}</Button>
      </div>
    </section>
  );
}
