"use client";

import { useEffect, useId, useState } from "react";

/** Piezas de Configuración: cada cambio se guarda solo. */
export function Interruptor({ nombre, valor, disabled, onCambiar }: { nombre: string; valor: boolean; disabled?: boolean; onCambiar: (valor: boolean) => void }) {
  return <button type="button" role="switch" className={`sw ${valor ? "on" : ""}`} aria-label={nombre} aria-checked={valor} disabled={disabled} onClick={() => onCambiar(!valor)} />;
}

/** Se guarda al salir o con Enter. Si no se pudo, vuelve lo que estaba; `error` frena lo que no vale. */
export function CampoAjuste({ nombre, valor, error, onGuardar, ...input }: {
  nombre: string; valor: string; error?: (texto: string) => string | null; onGuardar: (texto: string) => Promise<boolean>;
} & Pick<React.InputHTMLAttributes<HTMLInputElement>, "type" | "className" | "inputMode" | "maxLength" | "placeholder" | "title">) {
  const id = useId();
  const [borrador, setBorrador] = useState<string | null>(null);
  const [mal, setMal] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: el borrador vive hasta que llega el valor guardado
  useEffect(() => { setBorrador(null); setMal(null); }, [valor]);
  const guardar = async () => {
    if (borrador === null) return;
    const texto = borrador.trim();
    if (texto === valor) { setBorrador(null); setMal(null); return; }
    const motivo = error?.(texto) ?? null;
    setMal(motivo);
    if (!motivo && !(await onGuardar(texto))) setBorrador(null);
  };
  return (
    <span className="ajuste">
      <input {...input} aria-label={nombre} aria-invalid={!!mal} aria-describedby={mal ? id : undefined} value={borrador ?? valor}
        onChange={(e) => setBorrador(e.target.value)} onBlur={() => void guardar()} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
      {mal ? <span className="malo xs" id={id} role="alert">{mal}</span> : null}
    </span>
  );
}

export const entre = (min: number, max: number, decimales = 0) => (texto: string) => {
  const n = Number(texto.replace(",", "."));
  const paso = 10 ** decimales;
  if (!texto || !Number.isFinite(n) || n < min || n > max) return `Entre ${min} y ${max}`;
  return Math.abs(n * paso - Math.round(n * paso)) > 1e-6 ? (decimales ? `Hasta ${decimales} decimales` : "Sin decimales") : null;
};
export function NumeroAjuste({ nombre, valor, min, max, decimales, onGuardar }: {
  nombre: string; valor: number; min: number; max: number; decimales?: number; onGuardar: (n: number) => Promise<boolean>;
}) {
  return <CampoAjuste nombre={nombre} className="num" inputMode={decimales ? "decimal" : "numeric"} valor={String(valor)} error={entre(min, max, decimales)}
    onGuardar={(texto) => onGuardar(Number(texto.replace(",", ".")))} />;
}

export function Opcion({ titulo, ayuda, children }: { titulo: React.ReactNode; ayuda?: string; children: React.ReactNode }) {
  return <div className="optrow"><div className="tx"><b>{titulo}</b>{ayuda ? <span>{ayuda}</span> : null}</div>{children}</div>;
}
