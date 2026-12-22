"use client";

import { useEffect, useId, useState } from "react";

/** Un dato que se guarda solo al salir del campo. Lo que no se pudo guardar se queda escrito, no se pierde. */
export function CodCampo({ etiqueta, opcional, valor, error, ancho = "", onBorrador, onGuardar, ayuda, opciones, limpiar = (t) => t.trim(), ...input }: {
  etiqueta: string; opcional?: boolean; valor: string; ancho?: "" | "span2" | "span3"; ayuda?: string; opciones?: string[];
  error?: (texto: string) => string | null;
  /** Cómo queda lo escrito al guardarlo: un «+51 953 448 082» pegado es un celular válido. */
  limpiar?: (texto: string) => string;
  /** Avisa si hay algo escrito sin guardar. */
  onBorrador: (etiqueta: string, pendiente: boolean) => void;
  onGuardar: (texto: string) => Promise<void>;
} & Pick<React.InputHTMLAttributes<HTMLInputElement>, "placeholder" | "maxLength" | "inputMode" | "disabled" | "autoComplete" | "type">) {
  const id = useId();
  const [borrador, setBorrador] = useState<string | null>(null);
  const texto = borrador ?? valor;
  const mal = input.disabled ? null : error?.(limpiar(texto)) ?? null;

  // Un campo que ya no está en pantalla no puede frenar la confirmación.
  useEffect(() => () => onBorrador(etiqueta, false), [etiqueta, onBorrador]);

  const guardar = async () => {
    if (borrador === null) return;
    const limpio = limpiar(borrador);
    if (limpio === valor) { setBorrador(null); onBorrador(etiqueta, false); return; }
    if (error?.(limpio)) return;
    try {
      await onGuardar(limpio);
      setBorrador((actual) => (actual === borrador ? null : actual));
    } catch { /* Quien guarda ya avisó: lo escrito queda para reintentar. */ }
  };

  return (
    <div className={`f ${ancho}`}>
      <label htmlFor={id}>{etiqueta}{opcional ? <span aria-hidden="true"> (opcional)</span> : null}</label>
      <input {...input} id={id} className={mal ? "err" : undefined} value={texto} aria-invalid={!!mal} aria-describedby={mal ? `${id}-e` : undefined}
        list={opciones ? `${id}-l` : undefined}
        onChange={(e) => { setBorrador(e.target.value); onBorrador(etiqueta, limpiar(e.target.value) !== valor); }}
        onBlur={() => void guardar()} />
      {opciones ? <datalist id={`${id}-l`}>{opciones.map((o) => <option key={o} value={o} />)}</datalist> : null}
      {mal ? <p className="e" id={`${id}-e`}>{mal}</p> : ayuda ? <p className="h">{ayuda}</p> : null}
    </div>
  );
}

export function Seccion({ titulo, lista, ayuda, children, grilla }: {
  titulo: string; /** Sin valor, no lleva marca. */ lista?: boolean; ayuda?: React.ReactNode; children: React.ReactNode; grilla?: boolean;
}) {
  return (
    <section className="sec">
      <div className="sh">
        {lista === undefined ? null : <span className={`st ${lista ? "ok" : "no"}`} role="img" aria-label={lista ? "Completo" : "Falta algo"}>{lista ? "✓" : "!"}</span>}
        <h3>{titulo}</h3>
        {ayuda ? <span className="mut xs der-bar">{ayuda}</span> : null}
      </div>
      <div className={`sb ${grilla ? "grid3" : ""}`}>{children}</div>
    </section>
  );
}
