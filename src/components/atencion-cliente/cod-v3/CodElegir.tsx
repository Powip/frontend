"use client";

import { useEffect, useId, useRef, useState } from "react";

export interface OpcionCod { valor: string; texto: string; /** Segunda línea; también se busca en ella. */ detalle?: string; grupo?: string }

/** Para comparar y buscar: sin tildes, mayúsculas ni espacios de más. */
export const plano = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Una lista que se elige o se busca escribiendo. Lo escrito que no es una opción no se guarda: vuelve a lo que estaba. */
export function CodElegir({ etiqueta, opciones, valor, texto, onElegir, disabled, error, ayuda, placeholder = "Elige o busca…", vacio = "No hay resultados.", ancha }: {
  etiqueta: string; opciones: OpcionCod[]; /** El valor elegido, si es una de las opciones. */ valor: string | null;
  /** Lo que se ve elegido. */ texto: string;
  onElegir: (valor: string) => void; disabled?: boolean; error?: string | null; ayuda?: React.ReactNode; placeholder?: string; vacio?: string;
  /** Lista más ancha que el campo, para textos largos. */ ancha?: boolean;
}) {
  const id = useId();
  const [abierta, setAbierta] = useState(false);
  const [busca, setBusca] = useState<string | null>(null);
  const [activa, setActiva] = useState(0);
  const lista = useRef<HTMLDivElement>(null);
  const palabras = plano(busca ?? "").split(" ").filter(Boolean);
  const visibles = palabras.length ? opciones.filter((o) => { const donde = plano(`${o.texto} ${o.detalle ?? ""}`); return palabras.every((p) => donde.includes(p)); }) : opciones;
  const marcada = Math.min(activa, visibles.length - 1);

  useEffect(() => { if (abierta) lista.current?.scrollIntoView?.({ block: "nearest" }); }, [abierta]);
  useEffect(() => { if (abierta) lista.current?.querySelector(`[data-i="${marcada}"]`)?.scrollIntoView?.({ block: "nearest" }); }, [abierta, marcada]);

  const abrir = () => { if (disabled || abierta) return; setActiva(Math.max(0, opciones.findIndex((o) => o.valor === valor))); setAbierta(true); };
  const cerrar = () => { setAbierta(false); setBusca(null); };
  const elegir = (o: OpcionCod) => { cerrar(); if (o.valor !== valor) onElegir(o.valor); };
  const alSalir = () => {
    // Escribirlo completo y pasar al siguiente campo también lo elige.
    const iguales = busca ? opciones.filter((o) => plano(o.texto) === plano(busca)) : [];
    if (iguales.length === 1) elegir(iguales[0]); else cerrar();
  };
  const tecla = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!abierta) abrir();
      else setActiva(Math.max(0, Math.min(visibles.length - 1, marcada + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "Enter" && abierta) {
      e.preventDefault();
      if (visibles[marcada]) elegir(visibles[marcada]);
    } else if (e.key === "Escape" && abierta) cerrar();
  };

  return (
    <div className="f elegir">
      <label htmlFor={id}>{etiqueta}</label>
      <input id={id} role="combobox" aria-expanded={abierta} aria-controls={`${id}-l`} aria-autocomplete="list" autoComplete="off" disabled={disabled}
        aria-activedescendant={abierta && marcada >= 0 ? `${id}-${marcada}` : undefined} aria-invalid={!!error} aria-describedby={error ? `${id}-e` : undefined}
        className={error ? "err" : undefined} value={busca ?? texto} placeholder={placeholder} title={abierta ? undefined : texto || undefined}
        onFocus={(e) => e.currentTarget.select()} onClick={(e) => { if (busca === null) e.currentTarget.select(); abrir(); }} onKeyDown={tecla} onBlur={alSalir}
        onChange={(e) => { setBusca(e.target.value); setActiva(0); setAbierta(true); }} />
      {abierta ? (
        <div className={`opciones ${ancha ? "ancha" : ""}`} ref={lista} role="listbox" id={`${id}-l`} aria-label={etiqueta} onMouseDown={(e) => e.preventDefault()}>
          {visibles.length ? visibles.map((o, i) => (
            <div key={o.valor} role="presentation">
              {o.grupo && o.grupo !== visibles[i - 1]?.grupo ? <div className="grupo" role="presentation">{o.grupo}</div> : null}
              <div role="option" id={`${id}-${i}`} data-i={i} aria-selected={o.valor === valor} className={`op ${i === marcada ? "on" : ""}`} onClick={() => elegir(o)}>
                {o.texto}{o.detalle ? <span className="mut xs">{o.detalle}</span> : null}
              </div>
            </div>
          )) : <p className="mut xs">{vacio}</p>}
        </div>
      ) : null}
      {error ? <p className="e" id={`${id}-e`}>{error}</p> : ayuda ? <div className="h">{ayuda}</div> : null}
    </div>
  );
}
