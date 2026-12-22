"use client";

import { MessageCircle } from "lucide-react";
import { Fragment } from "react";
import type { AsesoraEquipo, LeadCod } from "@/services/codService";
import { antiguedad, fechaYHora, GRUPOS_AGENDA, type GrupoAgenda, grupoAgenda, iniciales, linkWhatsApp, minutosParaReasignar, nombreCanal, primerNombre, relativoSeguimiento, SEGUIMIENTOS, soles, tonoAntiguedad } from "./codFormat";

interface Props {
  leads: LeadCod[];
  agenda: boolean;
  /** «Sin asignar» / «Disponibles»: suma la fecha en que entró a Powip. */
  libres?: boolean;
  gestor: boolean;
  ahora: Date;
  /** Asesoras que reciben leads (solo supervisor). */
  asesoras: AsesoraEquipo[];
  elegidos: ReadonlyMap<string, LeadCod>;
  ocupado: boolean;
  tiendaDe: (id: string) => string;
  onElegir: (leads: LeadCod[], elegir: boolean) => void;
  onAbrir: (id: string) => void;
  onTomar: (lead: LeadCod) => void;
  onAsignar: (lead: LeadCod, asesoraId: string) => void;
}

export function EstadoPill({ estado }: { estado: LeadCod["estado"] }) {
  if (!estado) return <span className="mut">—</span>;
  return <span className="pill" style={{ "--c": estado.color } as React.CSSProperties}><i />{estado.nombre}</span>;
}

export function Intentos({ n, max }: { n: number; max: number }) {
  // biome-ignore lint/suspicious/noArrayIndexKey: son puntos iguales; su posición es su identidad.
  const puntos = Array.from({ length: max }, (_, i) => <i key={i} className={i < n ? "f" : ""} />);
  return (
    <span className="intentos" title={`${n} de ${max} intentos`}>
      <span className="dots" aria-hidden="true">{puntos}</span>
      <span className="xs mut">{`${n}/${max}`}</span>
    </span>
  );
}

function Asesora({ lead, gestor, asesoras, ahora, ocupado, onTomar, onAsignar }: Pick<Props, "gestor" | "asesoras" | "ahora" | "ocupado" | "onTomar" | "onAsignar"> & { lead: LeadCod }) {
  if (!lead.asesora) {
    if (!lead.abierto) return <span className="mut">—</span>;
    if (!gestor) return <button type="button" className="btn xs o" disabled={ocupado} onClick={() => onTomar(lead)}>Tomar</button>;
    return (
      <select className="sel xs" aria-label={`Asignar ${lead.numero}`} value="" disabled={ocupado} onChange={(e) => onAsignar(lead, e.target.value)}>
        <option value="">Asignar…</option>
        {asesoras.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
      </select>
    );
  }
  const quedan = minutosParaReasignar(lead.reasignaAt, ahora);
  return (
    <>
      <span className="quien" title={lead.asesora.nombre}><span className="av sm">{iniciales(lead.asesora.nombre)}</span><span className="xs">{primerNombre(lead.asesora.nombre)}</span></span>
      {quedan === null ? null : <div className={`xs reloj ${quedan <= 10 ? "rojo" : ""}`}>{`⏱ Sin gestionar · se reasigna en ${quedan} min`}</div>}
    </>
  );
}

function Ingreso({ at }: { at?: string }) {
  if (!at) return <span className="mut">—</span>;
  const { fecha, hora } = fechaYHora(at);
  return <><div className="xs fijo">{fecha}</div><div className="mut xs">{hora}</div></>;
}

export function CodTabla(p: Props) {
  const { leads, ahora, elegidos, agenda } = p;
  const todos = leads.length > 0 && leads.every((l) => elegidos.has(l.id));
  let grupo: GrupoAgenda | null = null;
  return (
    <table>
      <thead>
        <tr>
          <th className="c-sel"><input type="checkbox" aria-label="Seleccionar todos" checked={todos} onChange={(e) => p.onElegir(leads, e.target.checked)} /></th>
          <th>Lead</th>{p.libres ? <th title="Cuándo entró el lead a Powip">Fecha</th> : null}<th className="c-cli">Cliente</th><th className="c-ped">Pedido</th><th>Estado</th><th>Intentos</th><th>Antigüedad</th><th>Asesora</th><th className="der">Acciones</th>
        </tr>
      </thead>
      <tbody>
        {leads.map((l) => {
          const seg = l.seguimiento;
          const cuando = seg ? relativoSeguimiento(seg.venceAt, ahora) : null;
          const suyo = agenda && seg ? grupoAgenda(seg.venceAt, ahora) : null;
          const cabecera = suyo !== grupo ? suyo : null;
          grupo = suyo;
          // biome-ignore lint/suspicious/noArrayIndexKey: las líneas llegan sin id y siempre en el mismo orden.
          const productos = l.items.map((i, n) => <div key={n}>{`${i.cantidad}× ${i.nombre}`}{i.upsell ? <> <span className="tag t-p">upsell</span></> : null}</div>);
          const wa = linkWhatsApp(l, p.tiendaDe(l.tiendaId));
          return (
            <Fragment key={l.id}>
              {cabecera ? <tr className={`grupo ${cabecera}`}><td colSpan={9}>{GRUPOS_AGENDA[cabecera]}</td></tr> : null}
              {/* La fila entera abre la ficha; con teclado se entra por «Gestionar». */}
              <tr className={`row ${elegidos.has(l.id) ? "sel" : ""}`} onClick={(e) => { if (!(e.target as Element).closest("button, a, input, select, label")) p.onAbrir(l.id); }}>
                <td className="c-sel"><input type="checkbox" aria-label={`Seleccionar ${l.numero}`} checked={elegidos.has(l.id)} onChange={(e) => p.onElegir([l], e.target.checked)} /></td>
                <td>
                  <div className="b fijo">{l.numero}</div>
                  <div className="mut xs">{l.externo ? `${l.externo} · ` : ""}<span className="tag t-gray">{p.tiendaDe(l.tiendaId)}</span> {nombreCanal(l.canal)}</div>
                </td>
                {p.libres ? <td><Ingreso at={l.ingresoAt} /></td> : null}
                <td>
                  <div className="b">{l.cliente.nombre}</div>
                  <div className="mut xs">{l.cliente.telefono ?? <span className="malo">Sin teléfono</span>}{l.cliente.departamento ? ` · ${l.cliente.departamento}` : ""}</div>
                  <div className="avisos">
                    {l.abierto && l.faltan.length ? <span className="tag t-bad" title={`Falta: ${l.faltan.join(", ")}`}>⚠ Faltan datos</span> : null}
                    {l.recurrente ? <span className="tag t-blue" title="Este cliente ya compró antes">{`↺ Ya compró · ${l.recurrente.numero}`}</span> : null}
                  </div>
                </td>
                <td>
                  <div className="xs">{productos}</div>
                  <div className="b">{soles(l.total)} {l.pagado + l.porValidar > 0 ? <span className="tag t-ok" title={l.porValidar ? `${soles(l.porValidar)} por validar` : undefined}>{`Pagó ${soles(l.pagado + l.porValidar)}`}</span> : null}</div>
                </td>
                <td>
                  <EstadoPill estado={l.estado} />
                  {l.abierto && seg && cuando ? <div><span className={`tag seg ${cuando.tono}`} title={seg.nota ?? undefined}>{`${SEGUIMIENTOS[seg.tipo].icono} ${SEGUIMIENTOS[seg.tipo].corto} · ${cuando.texto}`}</span></div> : null}
                  {agenda && seg?.nota ? <div className="xs mut nota">{`“${seg.nota}”`}</div> : null}
                </td>
                <td>{l.abierto ? <Intentos n={l.intentos} max={l.maxIntentos} /> : <span className="mut">—</span>}</td>
                <td>{l.abierto
                  ? <span className={`age ${tonoAntiguedad(l.llegoAt, ahora)}`}>{`● ${antiguedad(l.llegoAt, ahora)}`}</span>
                  : <span className="mut xs">{l.confirmadoPor ? `Confirmó ${primerNombre(l.confirmadoPor)}` : "Cerrado"}</span>}</td>
                <td><Asesora lead={l} gestor={p.gestor} asesoras={p.asesoras} ahora={ahora} ocupado={p.ocupado} onTomar={p.onTomar} onAsignar={p.onAsignar} /></td>
                <td className="der">
                  {wa ? <a className="icon-btn wa" href={wa} target="_blank" rel="noopener noreferrer" title="WhatsApp" aria-label={`WhatsApp a ${l.cliente.nombre}`}><MessageCircle size={15} aria-hidden="true" /></a>
                    : <span className="icon-btn off" title="Sin teléfono: complétalo en la ficha"><MessageCircle size={15} aria-hidden="true" /></span>}{" "}
                  <button type="button" className={`btn sm ${l.abierto ? "p" : ""}`} onClick={() => p.onAbrir(l.id)}>{l.abierto ? "Gestionar" : "Ver"}</button>
                </td>
              </tr>
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
