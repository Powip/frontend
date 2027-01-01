"use client";

import { type ReactNode, useState } from "react";
import { useAhora } from "@/hooks/useCod";
import { iniciales } from "./codFormat";
import { errorDeRango, etiquetaPeriodo, hoyLima, PERIODOS, type PeriodoCod, type PeriodoId, pct, periodoDe } from "./codPeriodos";

/** Piezas comunes de Movimientos, Cierre del día y Upsell. */
export function Tarjeta({ nombre, valor, detalle, tono, chico, morada }: { nombre: string; valor: ReactNode; detalle: string; tono?: string; chico?: boolean; morada?: boolean }) {
  return <div className={`card kpi ${morada ? "morada" : ""}`}><div className="l">{nombre}</div><div className={`v ${chico ? "chico" : ""} ${tono ?? ""}`}>{valor}</div><div className="s">{detalle}</div></div>;
}

export function Espera({ error, onReintentar }: { error: boolean; onReintentar: () => void }) {
  return error
    ? <div className="card empty" role="alert"><p>No se pudo cargar el reporte.</p><button type="button" className="btn" onClick={onReintentar}>Reintentar</button></div>
    : <div className="card empty">Cargando…</div>;
}

export function Persona({ nombre }: { nombre: string }) {
  return <div className="quien"><span className="av sm" aria-hidden="true">{iniciales(nombre)}</span>{nombre}</div>;
}

export function Seg<T extends string>({ opciones, valor, onElegir, nombre }: { opciones: { id: T; nombre: string }[]; valor: T; onElegir: (id: T) => void; nombre: string }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: un fieldset cambiaría el estilo del mockup.
    <div className="seg" role="group" aria-label={nombre}>
      {opciones.map((o) => <button type="button" key={o.id} className={o.id === valor ? "on" : ""} aria-pressed={o.id === valor} onClick={() => onElegir(o.id)}>{o.nombre}</button>)}
    </div>
  );
}

export interface Tramo { nombre: string; color: string; n: number; /** Fondo claro: el número va en oscuro. */ claro?: boolean }

/** Barra por partes. El color nunca va solo: cada parte lleva número, leyenda con nombre y cantidad, y `title`. */
export function BarraTramos({ nombre, tramos, alto, vacio, enPorcentaje }: { nombre: string; tramos: Tramo[]; alto: number; vacio: string; enPorcentaje?: boolean }) {
  const total = tramos.reduce((s, t) => s + t.n, 0);
  return (
    <>
      <div className="tramos" style={{ height: alto }} role="img" aria-label={total ? `${nombre}: ${tramos.map((t) => `${t.nombre} ${t.n}`).join(", ")}` : vacio}>
        {total
          ? tramos.filter((t) => t.n).map((t) => (
            <div key={t.nombre} className={t.claro ? "claro" : ""} style={{ flexGrow: t.n, background: t.color }} title={`${t.nombre}: ${t.n} (${pct(t.n, total)})`}>
              {t.n / total >= 0.06 ? (enPorcentaje ? pct(t.n, total) : t.n) : null}
            </div>
          ))
          : <div className="nada">{vacio}</div>}
      </div>
      <div className="leyenda">{tramos.map((t) => <span key={t.nombre}><i style={{ background: t.color }} />{t.nombre} <b>{t.n}</b></span>)}</div>
    </>
  );
}

const CON_RANGO: { id: PeriodoId | "rango"; nombre: string }[] = [...PERIODOS, { id: "rango", nombre: "Rango" }];

export function usePeriodoCod(inicial: PeriodoId) {
  const hoy = hoyLima(useAhora());
  const [id, setId] = useState<PeriodoId | "rango">(inicial);
  const [rango, setRango] = useState<PeriodoCod>({ desde: hoy, hasta: hoy });
  const periodo = id === "rango" ? rango : periodoDe(id, hoy);
  const elegir = (nuevo: PeriodoId | "rango") => { if (nuevo === "rango") setRango(periodo); setId(nuevo); };
  return { hoy, id, periodo, error: errorDeRango(periodo), elegir, setRango };
}

export function Fechas({ periodo, hoy, onCambio }: { periodo: PeriodoCod; hoy: string; onCambio: (p: PeriodoCod) => void }) {
  return (
    <span className="fechas">
      <input type="date" className="sel" aria-label="Desde" max={hoy} value={periodo.desde} onChange={(e) => onCambio({ ...periodo, desde: e.target.value })} />
      <span className="mut xs">a</span>
      <input type="date" className="sel" aria-label="Hasta" max={hoy} value={periodo.hasta} onChange={(e) => onCambio({ ...periodo, hasta: e.target.value })} />
    </span>
  );
}

export function ElegirPeriodo({ p }: { p: ReturnType<typeof usePeriodoCod> }) {
  return (
    <>
      <Seg nombre="Periodo" opciones={CON_RANGO} valor={p.id} onElegir={p.elegir} />
      {p.id === "rango" ? <Fechas periodo={p.periodo} hoy={p.hoy} onCambio={p.setRango} /> : <span className="mut xs">{etiquetaPeriodo(p.periodo)}</span>}
    </>
  );
}

export const AvisoRango = ({ error }: { error: string }) => <div className="note w" role="alert"><span aria-hidden="true">⚠</span><div>{error}</div></div>;
