"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import type { AccionesFicha } from "@/hooks/useFichaCod";
import { agregarItemCod, cambiarItemCod, type FichaCod, getProductosCod, getVariantesCod, type ProductoFicha, quitarItemCod } from "@/services/codService";
import { Seccion } from "./CodCampo";
import { CodFichaPromos } from "./CodFichaPromos";
import { soles } from "./codFormat";

export function CodFichaProductos({ ficha, editable, lista, acciones, onConfigurarPromos }: { ficha: FichaCod; editable: boolean; lista?: boolean; acciones: AccionesFicha; onConfigurarPromos?: () => void }) {
  const { montos } = ficha;
  return (
    <Seccion titulo="2 · Productos" lista={lista} ayuda={editable ? "Cambia variante o cantidad. Lo que agregues cuenta como upsell." : undefined}>
      <div className="items">
        {ficha.productos.map((p) => (
          <Linea key={p.id} leadId={ficha.id} producto={p} unica={ficha.productos.length === 1} editable={editable} acciones={acciones} />
        ))}
        {ficha.productos.length ? null : <p className="mut">El pedido no tiene productos.</p>}
      </div>
      {editable ? <Buscador ficha={ficha} acciones={acciones} /> : null}
      {editable ? <CodFichaPromos ficha={ficha} acciones={acciones} onConfigurar={onConfigurarPromos} /> : null}
      <div className="totales">
        <div className="tot mut"><span>Pedido original</span><span>{soles(montos.original)}</span></div>
        {montos.upsell > 0 ? <div className="tot morado"><span>Upsell</span><span>+ {soles(montos.upsell)}</span></div> : null}
        <div className="tot mut"><span>Envío</span><span>{montos.envio > 0 ? soles(montos.envio) : "Gratis"}</span></div>
        <div className="tot big"><span>Total</span><span>{soles(montos.total)}</span></div>
      </div>
    </Seccion>
  );
}

function Linea({ leadId, producto: p, unica, editable, acciones: { ocupado, accion } }: {
  leadId: string; producto: ProductoFicha; unica: boolean; editable: boolean; acciones: AccionesFicha;
}) {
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
        <div className="mut xs">{soles(p.precio)} c/u{p.sku ? ` · ${p.sku}` : ""}</div>
      </div>
      {editable && variantes.length > 1
        ? <select className="sel xs" aria-label={`Variante de ${p.nombre}`} value={p.variantId ?? ""} disabled={ocupado} onChange={(e) => cambiar({ variantId: e.target.value })}>
            {variantes.map((v) => (
              <option key={v.variantId} value={v.variantId} disabled={v.stock !== null && v.stock <= 0 && v.variantId !== p.variantId}>
                {`${v.variante ?? "Única"}${v.stock !== null && v.stock <= 0 ? " · sin stock" : ""}`}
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
    </div>
  );
}

function Buscador({ ficha, acciones: { ocupado, accion } }: { ficha: FichaCod; acciones: AccionesFicha }) {
  const id = useId();
  const [texto, setTexto] = useState("");
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState(false);
  useEffect(() => { const espera = setTimeout(() => setQ(texto.trim()), 300); return () => clearTimeout(espera); }, [texto]);
  const { data, isError, isFetching } = useQuery({
    queryKey: ["cod-productos", ficha.id, q], queryFn: ({ signal }) => getProductosCod(ficha.id, q, signal), enabled: abierto, staleTime: 60_000, retry: false,
  });
  const agregar = async (variantId: string) => {
    if (await accion(() => agregarItemCod(ficha.id, variantId, 1), "No se pudo agregar el producto.")) { setTexto(""); setAbierto(false); }
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: solo cierra la lista cuando el foco sale del buscador
    <div className="buscador" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setAbierto(false); }}>
      <label htmlFor={id} className="sr-only">{`Agregar producto de ${ficha.tiendaNombre}`}</label>
      <input id={id} className="sel" type="search" autoComplete="off" placeholder={`＋ Agregar producto de ${ficha.tiendaNombre}: nombre o SKU…`} value={texto}
        onFocus={() => setAbierto(true)} onChange={(e) => { setTexto(e.target.value); setAbierto(true); }} />
      {abierto ? (
        <ul className="resultados">
          {isError ? <li className="malo">No se pudo buscar. Intenta de nuevo.</li> : null}
          {!data && isFetching ? <li className="mut">Buscando…</li> : null}
          {data && !data.length ? <li className="mut">No hay productos con ese nombre.</li> : null}
          {data?.map((p) => (
            <li key={p.variantId}>
              <button type="button" disabled={ocupado || (p.stock !== null && p.stock <= 0)} onClick={() => void agregar(p.variantId)}>
                <span className="crece"><b>{p.nombre}</b>{p.variante ? ` · ${p.variante}` : ""}</span>
                <span className="mut xs">{p.stock === null ? "" : p.stock > 0 ? `${p.stock} en stock` : "sin stock"}</span>
                <span className="b">{soles(p.precio)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
