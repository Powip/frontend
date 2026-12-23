"use client";

import { useId, useState } from "react";
import { DiscountEditor } from "@/components/registrar-venta/CartLines";
import type { AccionesFicha } from "@/hooks/useFichaCod";
import type { CartItem } from "@/interfaces/IOrder";
import { type CambioPrecio, cambiarPreciosCod, type ProductoFicha } from "@/services/codService";
import { entre } from "./CodAjustes";

const FALLO = "No se pudo cambiar el precio.";
const numero = (texto: string) => Number(texto.replace(",", "."));

/** «Precio general» de Registrar venta: un precio o un % para todos los productos del pedido. */
export function PrecioGeneral({ leadId, acciones: { ocupado, accion } }: { leadId: string; acciones: AccionesFicha }) {
  const id = useId();
  const [precio, setPrecio] = useState("");
  const [rebaja, setRebaja] = useState("");
  const malPrecio = precio ? entre(0.01, 99_999, 2)(precio) : null;
  const malRebaja = rebaja ? entre(0, 99, 2)(rebaja) : null;
  const aplicar = async (cambio: CambioPrecio) => {
    if (await accion(() => cambiarPreciosCod(leadId, cambio), FALLO)) { setPrecio(""); setRebaja(""); }
  };
  return (
    <fieldset className="precios" disabled={ocupado}>
      <legend className="sr-only">Precio general</legend>
      <span className="b">Precio general</span>
      <form className="fila" onSubmit={(e) => { e.preventDefault(); if (precio && !malPrecio) void aplicar({ modo: "precio", valor: numero(precio) }); }}>
        <label htmlFor={`${id}-p`} className="mut">S/<span className="sr-only"> para todos los productos</span></label>
        <input id={`${id}-p`} className="num" inputMode="decimal" autoComplete="off" placeholder="0.00" value={precio} aria-invalid={!!malPrecio} onChange={(e) => setPrecio(e.target.value)} />
        <button type="submit" className="btn xs p" disabled={!precio || !!malPrecio}>Aplicar a todos</button>
      </form>
      <form className="fila" onSubmit={(e) => { e.preventDefault(); if (rebaja && !malRebaja) void aplicar({ modo: "porcentaje", valor: numero(rebaja) }); }}>
        <label htmlFor={`${id}-r`} className="sr-only">% de descuento para todos los productos</label>
        <input id={`${id}-r`} className="num" inputMode="decimal" autoComplete="off" placeholder="% desc" value={rebaja} aria-invalid={!!malRebaja} onChange={(e) => setRebaja(e.target.value)} />
        <button type="submit" className="btn xs p" disabled={!rebaja || !!malRebaja}>Aplicar %</button>
      </form>
      <button type="button" className="btn xs" onClick={() => void aplicar({ modo: "restaurar" })}>Restaurar PVP</button>
      {malPrecio || malRebaja ? <p className="e" role="alert">{malPrecio ?? malRebaja}</p> : null}
    </fieldset>
  );
}

/** El editor de precio de Registrar venta para una línea del lead. */
export function PrecioLinea({ leadId, producto: p, acciones: { ocupado, accion }, onCerrar }: {
  leadId: string; producto: ProductoFicha; acciones: AccionesFicha; onCerrar: () => void;
}) {
  const aplicar = async (cambio: CambioPrecio) => {
    if (!ocupado && await accion(() => cambiarPreciosCod(leadId, { ...cambio, itemId: p.id }), FALLO)) onCerrar();
  };
  const linea: CartItem = {
    id: p.id, inventoryItemId: p.id, variantId: p.variantId ?? "", productName: p.nombre, sku: p.sku ?? "", quantity: p.cantidad, discount: 0,
    price: p.precio, pvp: p.pvp ?? p.precio,
  };
  return (
    <section className="editor" aria-label={`Precio de ${p.nombre}`} aria-busy={ocupado}>
      <DiscountEditor line={linea} onClose={onCerrar} onClear={() => void aplicar({ modo: "restaurar" })} onSetPrice={(valor) => void aplicar({ modo: "precio", valor })}
        onApply={(modo, valor) => void aplicar({ modo: modo === "pct" ? "porcentaje" : "monto", valor })} />
    </section>
  );
}
