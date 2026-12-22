"use client";

import { useState } from "react";
import { toast } from "./toastCod";
import { useMovimientosCod } from "@/hooks/useCod";
import { apiErrorMessage } from "@/lib/orderStock";
import { type ContextoCod, type DetalleMovimientoCod, getDetalleMovimientosCod, type MovimientosCod } from "@/services/codService";
import { AvisoRango, BarraTramos, ElegirPeriodo, Espera, Persona, Tarjeta, usePeriodoCod } from "./CodPiezas";
import { descargarMovimientos } from "./codExcel";
import { soles } from "./codFormat";
import { etiquetaPeriodo, pct } from "./codPeriodos";

const INTENTOS = ["Al primer contacto", "Tras 1 intento sin respuesta", "Tras 2 intentos", "Tras 3 o más"];

/** «Movimientos» del mockup (`renderMov`). Todos los números salen del servidor, del mismo universo que el Cierre y Upsell. */
export function CodMovimientos({ contexto, tienda, onCriticos }: { contexto: ContextoCod; tienda: string; onCriticos: () => void }) {
  const p = usePeriodoCod("hoy");
  const filtro = { ...p.periodo, ...(tienda ? { tienda } : {}) };
  const { data, isError, isPlaceholderData, refetch } = useMovimientosCod(filtro, !p.error);
  const [bajando, setBajando] = useState(false);
  const excel = async () => {
    if (!data) return;
    setBajando(true);
    try {
      const detalle: DetalleMovimientoCod[] = await getDetalleMovimientosCod(filtro);
      await descargarMovimientos({ datos: data, detalle, periodo: etiquetaPeriodo(p.periodo), tienda: contexto.tiendas.find((t) => t.id === tienda)?.nombre ?? "Todas" });
    } catch (e) { toast.error(apiErrorMessage(e, "No se pudo armar el Excel")); } finally { setBajando(false); }
  };
  return (
    <>
      <div className="bar">
        <ElegirPeriodo p={p} />
        <button type="button" className="btn sm der-bar" disabled={!data || !!p.error || isPlaceholderData || bajando} onClick={() => void excel()}>{bajando ? "Preparando…" : "⤓ Excel"}</button>
      </div>
      <div className="note g"><span aria-hidden="true">✓</span><div><b>Un lead no es venta.</b> «Facturación confirmada» solo suma pedidos confirmados, en la fecha en que se confirmaron y para la asesora que los confirmó. Lo que sigue por confirmar va aparte como «Pendiente» y nunca entra a Ventas ni al dashboard.</div></div>
      {p.error ? <AvisoRango error={p.error} />
        : data ? <div className={isPlaceholderData ? "viejo" : ""}><Reporte d={data} onCriticos={onCriticos} /></div>
        : <Espera error={isError} onReintentar={() => void refetch()} />}
    </>
  );
}

function Reporte({ d, onCriticos }: { d: MovimientosCod; onCriticos: () => void }) {
  const { kpis: k, embudo: e, distribucion: r, operaciones: o } = d;
  const pasos: [string, number][] = [["Ingresados", e.ingresados], ["Gestionados", e.gestionados], ["Confirmados", e.confirmados], ["Despachados", e.despachados], ["Entregados", e.entregados]];
  const cuadra = r.entrada + r.gestion + r.ganado + r.perdido === e.ingresados;
  const criticos = d.antiguedad[2] + d.antiguedad[3];
  const confirmados = d.intentos.reduce((s, n) => s + n, 0);
  const perdidos = d.perdidas.reduce((s, x) => s + x.n, 0);
  return (
    <>
      <div className="kpis">
        <Tarjeta chico tono="bueno" nombre="Facturación confirmada" valor={soles(k.facturacion)} detalle={`${k.confirmados} pedidos confirmados en el periodo`} />
        <Tarjeta chico tono="aviso" nombre="Pendiente de confirmar" valor={soles(k.pendienteMonto)} detalle={`${k.pendientes} leads abiertos hoy · no es venta${k.anteriores ? ` · ${k.anteriores} de hace más de 30 días van aparte` : ""}`} />
        <Tarjeta chico tono="azul" nombre="Por cobrar" valor={soles(k.porCobrar)} detalle="Saldo de ventas aún no entregadas" />
        <Tarjeta chico tono="malo" nombre="Ventas perdidas" valor={soles(k.perdidasMonto)} detalle={`${k.perdidas} leads cerrados sin venta`} />
        <Tarjeta chico nombre="Ticket promedio" valor={soles(k.ticket)} detalle="Por pedido confirmado" />
      </div>

      <h2 className="titulo">Embudo COD <span className="mut xs">· de los leads que ingresaron en el periodo, ¿cuántos llegaron a cada paso?</span></h2>
      <div className="card embudo">
        {pasos.map(([nombre, n], i) => (
          <div className="paso" key={nombre}>
            <div className="mut xs may">{nombre}</div><div className="v">{n}</div>
            <div className="mut xs">{i ? `${pct(n, pasos[i - 1][1])} del paso anterior` : "Leads que llegaron"}</div>
            {i >= 3 ? <div className="xs azul">Estado real en Operaciones</div> : null}
            <div className="barrita"><i style={{ width: `${e.ingresados ? (n / e.ingresados) * 100 : 0}%` }} /></div>
          </div>
        ))}
        <div className="pie"><b>{`Conversión final (ingresados → entregados): ${pct(e.entregados, e.ingresados)}`}</b><span className="mut xs">{`Confirmados → entregados: ${pct(e.entregados, e.confirmados)}`}</span></div>
      </div>

      <div className="dos">
        <section className="card caja">
          <div className="cab-r"><h2 className="b">Distribución de estados</h2><span className={`xs ${cuadra ? "bueno" : "malo"}`}>{cuadra ? "✓ Cuadra con ingresados" : "No cuadra"}</span></div>
          <BarraTramos nombre="Distribución de estados" alto={22} enPorcentaje vacio="Sin leads en el periodo" tramos={[
            { nombre: "Entrada", color: "#94A3B8", n: r.entrada, claro: true }, { nombre: "En gestión", color: "#2563EB", n: r.gestion },
            { nombre: "Ganado", color: "#16A34A", n: r.ganado }, { nombre: "Perdido", color: "#DC2626", n: r.perdido },
          ]} />
          <h3 className="b xs subt">De los confirmados, ¿qué pasó en Operaciones?</h3>
          <BarraTramos nombre="Confirmados en Operaciones" alto={18} vacio="Aún no hay confirmados de estos leads" tramos={[
            { nombre: "Por despachar", color: "#94A3B8", n: o.porDespachar, claro: true }, { nombre: "En ruta", color: "#2563EB", n: o.enRuta },
            { nombre: "Entregado", color: "#16A34A", n: o.entregado }, { nombre: "Rechazado", color: "#DC2626", n: o.rechazado },
          ]} />
        </section>
        <section className="card caja">
          <h2 className="b">Leads abiertos por antigüedad</h2>
          <div className="mut xs">Leads por gestionar hoy, sin importar el periodo.</div>
          <BarraTramos nombre="Leads abiertos por antigüedad" alto={28} vacio="Sin leads abiertos" tramos={[
            { nombre: "0–1 d normal", color: "#16A34A", n: d.antiguedad[0] }, { nombre: "2 d atención", color: "#F59E0B", n: d.antiguedad[1], claro: true },
            { nombre: "3–5 d crítico", color: "#EA580C", n: d.antiguedad[2] }, { nombre: "6+ d crítico intenso", color: "#DC2626", n: d.antiguedad[3] },
          ]} />
          <div className="zona">
            {criticos
              ? <><span className="tag t-bad">{`Zona crítica: ${criticos} leads de 3+ días`}</span><button type="button" className="enlace xs" onClick={onCriticos}>Verlos en la bandeja →</button></>
              : <span className="tag t-ok">Sin leads críticos</span>}
          </div>
        </section>
      </div>

      <div className="card tbl-card">
        <div className="tbl-t"><b>Por asesora</b> <span className="mut xs">· la venta cuenta para quien confirma</span></div>
        <table aria-label="Por asesora">
          <thead><tr>{["Asesora", "Asignados", "Gestionados", "Confirmados", "Efectividad", "Con upsell", "Upsell S/", "Facturación", "Ticket"].map((t) => <th key={t}>{t}</th>)}</tr></thead>
          <tbody>
            {d.asesoras.map((a) => (
              <tr key={a.id}><td><Persona nombre={a.nombre} /></td><td>{a.asignados}</td><td>{a.gestionados}</td><td className="b bueno">{a.confirmados}</td><td>{a.efectividad}%</td><td>{a.conUpsell}</td><td className="fijo">{soles(a.upsell)}</td><td className="b fijo">{soles(a.facturacion)}</td><td className="fijo">{soles(a.ticket)}</td></tr>
            ))}
            {d.asesoras.length ? null : <tr><td colSpan={9} className="mut xs">Sin asesoras con leads en el periodo.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="card tbl-card">
        <div className="tbl-t"><b>Por tienda</b></div>
        <table aria-label="Por tienda">
          <thead><tr>{["Tienda", "Ingresados", "Confirmados", "Efectividad", "Facturación", "Ticket base", "Ticket con upsell", "Upsell S/", "Pendiente"].map((t) => <th key={t}>{t}</th>)}</tr></thead>
          <tbody>
            {d.tiendas.map((t) => (
              <tr key={t.id}><td className="b">{t.nombre}</td><td>{t.ingresados}</td><td>{t.confirmados}</td><td title="De los leads que ingresaron en el periodo">{t.efectividad}%</td><td className="b fijo">{soles(t.facturacion)}</td><td className="fijo">{soles(t.ticketBase)}</td><td className="fijo">{soles(t.ticket)}</td><td className="fijo">{soles(t.upsell)}</td><td className="fijo">{t.pendientes} · {soles(t.pendienteMonto)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="dos">
        <section className="card caja">
          <h2 className="b">Análisis de intentos</h2><div className="mut xs sep">En qué intento se confirmaron los pedidos del periodo.</div>
          {confirmados ? INTENTOS.map((nombre, i) => (
            <div className="intento" key={nombre}><span className="xs">{nombre}</span><div className="barrita"><i style={{ width: `${(d.intentos[i] / confirmados) * 100}%` }} /></div><b>{d.intentos[i]} <span className="mut xs">{pct(d.intentos[i], confirmados)}</span></b></div>
          )) : <div className="mut xs">No hubo confirmaciones en el periodo.</div>}
        </section>
        <section className="card caja">
          <h2 className="b">Motivos de pérdida</h2><div className="mut xs sep">Leads cerrados sin venta, por estado de tipo «Perdido».</div>
          {d.perdidas.length ? d.perdidas.map((x) => <div className="tot" key={x.nombre}><span>{x.nombre}</span><b>{x.n} <span className="mut xs">{pct(x.n, perdidos)}</span></b></div>) : <div className="mut xs">Sin leads perdidos en el periodo.</div>}
        </section>
      </div>
    </>
  );
}
