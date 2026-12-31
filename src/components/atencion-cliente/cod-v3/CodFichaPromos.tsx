"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "./toastCod";
import type { AccionesFicha } from "@/hooks/useFichaCod";
import { agregarItemCod, type FichaCod, getPromosLeadCod, type PromoOfrecida } from "@/services/codService";
import { soles } from "./codFormat";

/** «Promo del día»: lo que conviene ofrecer en la llamada, al precio que puso el supervisor. */
export function CodFichaPromos({ ficha, acciones, onConfigurar }: { ficha: FichaCod; acciones: AccionesFicha; onConfigurar?: () => void }) {
  // Con «cod» adelante, se vuelve a pedir cada vez que cambia la ficha.
  const { data } = useQuery({ queryKey: ["cod", "promos-lead", ficha.id], queryFn: ({ signal }) => getPromosLeadCod(ficha.id, signal), retry: false });
  if (!data) return null;
  if (!data.length) {
    return (
      <section className="promo" aria-label="Promo del día">
        <h4>🎁 Promo del día</h4>
        <p className="xs mut">{ficha.tiendaNombre} no tiene promos activas hoy. {onConfigurar ? <button type="button" className="enlace" onClick={onConfigurar}>Configurar</button> : null}</p>
      </section>
    );
  }
  return (
    <section className="promo" aria-label="Promo del día">
      <h4>🎁 Promo del día — ofrécela en la llamada <span className="tag der-bar">Sube el ticket</span></h4>
      <p className="xs">Se agrega al mismo pedido, a precio promo, y cuenta como upsell tuyo al confirmar.</p>
      <div className="pcards">{data.map((p) => <Tarjeta key={p.id} promo={p} ficha={ficha} acciones={acciones} />)}</div>
    </section>
  );
}

function Tarjeta({ promo: p, ficha, acciones: { ocupado, accion } }: { promo: PromoOfrecida; ficha: FichaCod; acciones: AccionesFicha }) {
  const hay = (v: PromoOfrecida["variantes"][number]) => v.stock === null || v.stock > 0;
  const [elegida, setElegida] = useState("");
  const variante = p.variantes.find((v) => v.variantId === elegida) ?? p.variantes.find(hay) ?? p.variantes[0];
  const agregar = async () => {
    if (await accion(() => agregarItemCod(ficha.id, variante.variantId, 1, p.id), "No se pudo agregar la promo.")) toast.success(`Promo agregada: +${soles(p.precio)} al ticket`);
  };
  return (
    <div className={`pcard ${p.agregado ? "added" : ""}`}>
      <div className="b xs">{p.nombre}</div>
      {p.mensaje ? <div className="xs mut">{p.mensaje}</div> : null}
      <div>{variante.precio > p.precio ? <s>{soles(variante.precio)}</s> : null} <span className="pp">{soles(p.precio)}</span></div>
      {p.agregado ? <span className="tag t-ok">✓ Agregado</span> : !hay(variante) ? <span className="tag t-gray">Sin stock</span> : (
        <>
          {p.variantes.length > 1 ? (
            <select className="sel xs" aria-label={`Variante de la promo ${p.nombre}`} value={variante.variantId} disabled={ocupado} onChange={(e) => setElegida(e.target.value)}>
              {p.variantes.map((v) => <option key={v.variantId} value={v.variantId} disabled={!hay(v)}>{`${v.variante ?? "Única"}${hay(v) ? "" : " · sin stock"}`}</option>)}
            </select>
          ) : null}
          <div className="xs mut">Ticket: {soles(ficha.montos.total)} → <b>{soles(ficha.montos.total + p.precio)}</b></div>
          <button type="button" className="btn sm rosa" disabled={ocupado} onClick={() => void agregar()}>＋ Agregar</button>
        </>
      )}
    </div>
  );
}
