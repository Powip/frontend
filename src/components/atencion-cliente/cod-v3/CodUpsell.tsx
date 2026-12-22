"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useUpsellCod } from "@/hooks/useCod";
import { type ContextoCod, getAsesorasCod, type UpsellCod } from "@/services/codService";
import { AvisoRango, ElegirPeriodo, Espera, Persona, Tarjeta, usePeriodoCod } from "./CodPiezas";
import { fechaHora, soles } from "./codFormat";
import { pct } from "./codPeriodos";

/** «Upsell» del mockup (`renderUps`). */
export function CodUpsell({ contexto, tienda, onAbrir }: { contexto: ContextoCod; tienda: string; onAbrir: (id: string) => void }) {
  const gestor = contexto.rol === "gestor";
  const p = usePeriodoCod("mes");
  const [asesora, setAsesora] = useState("");
  const asesoras = useQuery({ queryKey: ["cod", "asesoras"], queryFn: ({ signal }) => getAsesorasCod(signal), enabled: gestor, retry: false }).data ?? [];
  const { data, isError, isPlaceholderData, refetch } = useUpsellCod({ ...p.periodo, ...(tienda ? { tienda } : {}), ...(asesora ? { asesora } : {}) }, !p.error);
  return (
    <>
      <div className="bar">
        <ElegirPeriodo p={p} />
        {gestor ? (
          <select className="sel" aria-label="Asesora" value={asesora} onChange={(e) => setAsesora(e.target.value)}>
            <option value="">Todas las asesoras</option>
            {asesoras.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
          </select>
        ) : null}
        <span className="mut xs">Upsell = productos que la asesora agrega al pedido al confirmar, para subir el ticket. Antes estaba en «Promos».</span>
      </div>
      {p.error ? <AvisoRango error={p.error} />
        : data ? <div className={isPlaceholderData ? "viejo" : ""}><Reporte d={data} onAbrir={onAbrir} esMes={p.id === "mes"} /></div>
        : <Espera error={isError} onReintentar={() => void refetch()} />}
    </>
  );
}

function Reporte({ d, onAbrir, esMes }: { d: UpsellCod; onAbrir: (id: string) => void; esMes: boolean }) {
  const k = d.kpis;
  return (
    <>
      <div className="kpis cuatro">
        <Tarjeta tono="morado" nombre="Upsell vendido" valor={soles(k.monto)} detalle={`${k.unidades} unidades`} />
        <Tarjeta tono="morado" nombre="Pedidos con upsell" valor={k.pedidos} detalle={`de ${k.confirmados} confirmados · ${pct(k.pedidos, k.confirmados)}`} />
        <Tarjeta tono="morado" nombre="Upsell por pedido" valor={soles(k.pedidos ? k.monto / k.pedidos : 0)} detalle="Cuando hay upsell" />
        <Tarjeta tono="morado" nombre="Peso en la facturación" valor={pct(k.monto, k.facturacion)} detalle="Del total confirmado" />
      </div>
      <div className="dos amplio">
        <div className="card tbl-card">
          <div className="tbl-t"><b>Detalle de upsell</b></div>
          {d.detalle.length ? (
            <table aria-label="Detalle de upsell">
              <thead><tr>{["Fecha", "Orden", "Cliente", "Producto", "Cant.", "Precio", "Subtotal", "Agregó", "Tienda"].map((t) => <th key={t}>{t}</th>)}</tr></thead>
              <tbody>
                {d.detalle.map((x, i) => (
                  // El mismo producto puede ir dos veces en un pedido.
                  // biome-ignore lint/suspicious/noArrayIndexKey: la fila no trae id propio.
                  <tr className="row" key={`${x.pedidoId}-${i}`} onClick={() => onAbrir(x.pedidoId)}>
                    <td className="xs fijo">{fechaHora(x.confirmadoAt)}</td>
                    <td className="fijo"><button type="button" className="b" onClick={(e) => { e.stopPropagation(); onAbrir(x.pedidoId); }}>{x.numero}</button></td>
                    <td>{x.cliente ?? "—"}</td><td>{x.producto}</td><td>{x.cantidad}</td><td className="fijo">{soles(x.precio)}</td><td className="b morado fijo">{soles(x.subtotal)}</td><td>{x.agrego ?? "—"}</td><td>{x.tienda}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <div className="empty">{`No hubo upsell en este periodo.${esMes ? "" : " Prueba «Este mes»."}`}</div>}
        </div>
        <div className="lado">
          <div className="card tbl-card">
            <div className="tbl-t"><b>Ranking por asesora</b></div>
            <table aria-label="Ranking por asesora">
              <thead><tr>{["Asesora", "Pedidos con upsell", "% de sus confirmados", "Upsell S/"].map((t) => <th key={t}>{t}</th>)}</tr></thead>
              <tbody>
                {d.ranking.map((r) => <tr key={r.id}><td><Persona nombre={r.nombre} /></td><td>{r.pedidos}</td><td>{pct(r.pedidos, r.confirmados)}</td><td className="b fijo">{soles(r.monto)}</td></tr>)}
                {d.ranking.length ? null : <tr><td colSpan={4} className="mut xs">Sin datos</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="card tbl-card">
            <div className="tbl-t"><b>Productos más agregados</b></div>
            <table aria-label="Productos más agregados">
              <thead><tr><th>Producto</th><th>Unidades</th><th>S/</th></tr></thead>
              <tbody>
                {/* biome-ignore lint/suspicious/noArrayIndexKey: dos productos pueden llamarse igual. */}
                {d.productos.map((x, i) => <tr key={`${x.producto}-${i}`}><td>{x.producto}</td><td>{x.unidades}</td><td className="b fijo">{soles(x.monto)}</td></tr>)}
                {d.productos.length ? null : <tr><td colSpan={3} className="mut xs">Sin datos</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
