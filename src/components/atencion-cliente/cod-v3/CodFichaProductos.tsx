"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { AccionesFicha } from "@/hooks/useFichaCod";
import { cambiarItemCod, type FichaCod, getVariantesCod, type ProductoFicha, quitarItemCod } from "@/services/codService";
import { CodBuscadorProductos } from "./CodBuscadorProductos";
import { Seccion } from "./CodCampo";
import { CodFichaPromos } from "./CodFichaPromos";
import { PrecioGeneral, PrecioLinea } from "./CodPrecios";
import { soles } from "./codFormat";

export function CodFichaProductos({ ficha, editable, lista, acciones, onConfigurarPromos }: { ficha: FichaCod; editable: boolean; lista?: boolean; acciones: AccionesFicha; onConfigurarPromos?: () => void }) {
  const { montos } = ficha;
  return (
    <Seccion titulo="2 · Productos" lista={lista} ayuda={editable ? "Cambia variante, cantidad o precio. Lo que agregues cuenta como upsell." : undefined}>
      {editable && ficha.productos.length ? <PrecioGeneral leadId={ficha.id} acciones={acciones} /> : null}
      <div className="items">
        {ficha.productos.map((p) => (
          <Linea key={p.id} leadId={ficha.id} producto={p} unica={ficha.productos.length === 1} editable={editable} acciones={acciones} />
        ))}
        {ficha.productos.length ? null : <p className="mut">El pedido no tiene productos.</p>}
      </div>
      {editable ? <CodBuscadorProductos ficha={ficha} acciones={acciones} /> : null}
      {editable ? <CodFichaPromos ficha={ficha} acciones={acciones} onConfigurar={onConfigurarPromos} /> : null}
      <div className="totales">
        <div className="tot mut"><span>Pedido original</span><span>{soles(montos.original)}</span></div>
        {montos.upsell > 0 ? <div className="tot morado"><span>Upsell</span><span>+ {soles(montos.upsell)}</span></div> : null}
        <div className="tot mut"><span>Envío</span><span>{ficha.envio.fletePaga === "cliente" ? `Lo paga al recibir${montos.envio > 0 ? ` · ${soles(montos.envio)}` : ""}` : montos.envio > 0 ? soles(montos.envio) : "Gratis"}</span></div>
        <div className="tot big"><span>Total</span><span>{soles(montos.total)}</span></div>
      </div>
    </Seccion>
  );
}

function Linea({ leadId, producto: p, unica, editable, acciones }: {
  leadId: string; producto: ProductoFicha; unica: boolean; editable: boolean; acciones: AccionesFicha;
}) {
  const { ocupado, accion } = acciones;
  const [editando, setEditando] = useState(false);
  const rebajado = (p.pvp ?? p.precio) > p.precio;
  const { data = [] } = useQuery({
    queryKey: ["cod-variantes", leadId, p.id, p.variantId], queryFn: ({ signal }) => getVariantesCod(leadId, p.id, signal),
    enabled: editable && !!p.variantId, staleTime: 5 * 60_000, retry: false,
  });
  const actual = { variantId: p.variantId ?? "", variante: p.variante, stock: null };
  const variantes = data.some((v) => v.variantId === p.variantId) ? data : [actual, ...data];
  const cambiar = (cambio: { variantId?: string; cantidad?: number }) => void accion(() => cambiarItemCod(leadId, p.id, cambio), "No se pudo cambiar el producto.");
  return (
    <div className="it">
      <div>
        <div className="b">{p.nombre} {p.upsell ? <span className="tag t-p" title={p.agregadoPor ? `Lo agregó ${p.agregadoPor}` : undefined}>Upsell</span> : null}
          {p.cambiada ? <span className="tag t-warn">Cambiado</span> : null}</div>
        <div className="mut xs">{rebajado ? <><s>{soles(p.pvp ?? p.precio)}</s> </> : null}<span className={rebajado ? "b bueno" : undefined}>{soles(p.precio)}</span> c/u
          {editable && p.subtotal > 0 ? <button type="button" className="lapiz" aria-label={`Cambiar precio de ${p.nombre}`} title="Cambiar precio" aria-expanded={editando} disabled={ocupado} onClick={() => setEditando((v) => !v)}>✎</button> : null}{p.sku ? ` · ${p.sku}` : ""}</div>
      </div>
      {editable && variantes.length > 1
        ? <select className="sel xs" aria-label={`Variante de ${p.nombre}`} value={p.variantId ?? ""} disabled={ocupado} onChange={(e) => cambiar({ variantId: e.target.value })}>
            {variantes.map((v) => (
              <option key={v.variantId} value={v.variantId}>
                {`${v.variante ?? "Única"}${v.stock !== null && v.stock <= 0 ? " · bajo pedido" : ""}`}
              </option>
            ))}
          </select>
        : <span className="xs mut">{p.variante ?? "Única"}</span>}
      <div className="qty">
        {editable ? <button type="button" aria-label={`Una menos de ${p.nombre}`} disabled={ocupado || p.cantidad <= 1} onClick={() => cambiar({ cantidad: p.cantidad - 1 })}>−</button> : null}
        <span>{editable ? p.cantidad : `× ${p.cantidad}`}</span>
        {editable ? <button type="button" aria-label={`Una más de ${p.nombre}`} disabled={ocupado} onClick={() => cambiar({ cantidad: p.cantidad + 1 })}>+</button> : null}
      </div>
      <div className="b der">{soles(p.subtotal)}</div>
      {editable
        ? <button type="button" className="icon-btn mini" aria-label={`Quitar ${p.nombre}`} disabled={ocupado || unica}
            title={unica ? "El pedido necesita al menos un producto" : "Quitar"} onClick={() => void accion(() => quitarItemCod(leadId, p.id), "No se pudo quitar el producto.")}>✕</button>
        : <span />}
      {editable && editando ? <PrecioLinea leadId={leadId} producto={p} acciones={acciones} onCerrar={() => setEditando(false)} /> : null}
    </div>
  );
}
