"use client";

import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { pasarelaQueCobra } from "@/lib/superadmin/acciones";
import type { RevisionDeFlow } from "@/lib/superadmin/acciones";
import { diaCorto } from "@/lib/superadmin/fechas";

// FEAT-37 tanda 2 — piezas comunes de los diálogos de acciones del superadmin.

export const ESTILO_CAMPO =
  "h-9 w-full rounded-lg border border-pc-border bg-pc-card px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-pc-primary";

/** Diálogo que no se cierra mientras guarda (ni con Escape ni con clic afuera). */
export function DialogoAccion({
  titulo,
  descripcion,
  guardando,
  onClose,
  ancho,
  children,
}: {
  titulo: string;
  descripcion: string;
  guardando: boolean;
  onClose: () => void;
  /** Clases del cuadro cuando el formulario es largo (el alta); por defecto, angosto. */
  ancho?: string;
  children: ReactNode;
}) {
  return (
    <Dialog
      open
      onOpenChange={(abierto) => {
        if (!abierto && !guardando) onClose();
      }}
    >
      <DialogContent className={ancho ?? "sm:max-w-md"}>
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>{descripcion}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-[13px]">{children}</div>
      </DialogContent>
    </Dialog>
  );
}

/** Campos del formulario; quedan bloqueados después de una falla sin respuesta clara (ver `useAccion`). */
export function CamposAccion({ bloqueado, children }: { bloqueado: boolean; children: ReactNode }) {
  return (
    <fieldset disabled={bloqueado} className="m-0 min-w-0 space-y-3 border-0 p-0">
      {children}
    </fieldset>
  );
}

export function Campo({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}

export function Nota({ tono = "neutro", children }: { tono?: "neutro" | "warn"; children: ReactNode }) {
  const color = tono === "warn" ? "border-amber-300 bg-amber-50 text-amber-900" : "border-pc-border-soft bg-pc-bg text-pc-text-muted";
  return <p className={`rounded-lg border px-3 py-2 text-[12px] ${color}`}>{children}</p>;
}

export function ErrorAccion({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-[12px] text-red-800">
      {error}
    </p>
  );
}

/**
 * FEAT-37 E3 — `FLOW_REVIEW_NEEDED`: los ids de Flow que hay que mirar antes de volver a intentar. El texto de qué hacer
 * es el del error (`ErrorAccion`); acá solo van los datos para buscarlo en Flow. Sin ids no pinta nada.
 */
export function IdsDeFlow({ revision }: { revision: RevisionDeFlow | null }) {
  if (!revision || (revision.ids.length === 0 && !revision.toPlan && !revision.addOnCode)) return null;
  return (
    <div className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
      {revision.ids.length > 0 && (
        <>
          <p className="font-semibold">Para mirar en Flow:</p>
          <ul className="list-inside list-disc">
            {revision.ids.map((id) => (
              <li key={id} className="break-all tabular-nums">
                {id}
              </li>
            ))}
          </ul>
        </>
      )}
      {revision.toPlan && <p>{`Plan al que se quería pasar: ${revision.toPlan}`}</p>}
      {revision.addOnCode && <p>{`Add-on: ${revision.addOnCode}`}</p>}
    </div>
  );
}

export function Botones({
  onClose,
  onConfirm,
  guardando,
  deshabilitado,
  confirmar = "Confirmar",
  cancelar = "Cancelar",
  peligro,
}: {
  onClose: () => void;
  onConfirm?: () => void;
  guardando: boolean;
  deshabilitado?: boolean;
  confirmar?: string;
  /** Texto del botón que cierra cuando hay otro botón de confirmar. */
  cancelar?: string;
  peligro?: boolean;
}) {
  return (
    <div className="flex justify-end gap-2 pt-1">
      <button
        type="button"
        onClick={onClose}
        disabled={guardando}
        className="rounded-lg border border-pc-border px-3 py-1.5 text-[13px] font-semibold disabled:opacity-50"
      >
        {onConfirm ? cancelar : "Cerrar"}
      </button>
      {onConfirm && (
        <button
          type="button"
          onClick={onConfirm}
          disabled={guardando || deshabilitado}
          className={`rounded-lg px-3 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50 ${peligro ? "bg-red-600" : "bg-pc-primary"}`}
        >
          {guardando ? "Guardando…" : confirmar}
        </button>
      )}
    </div>
  );
}

/** Motivo obligatorio de una acción (queda en el historial). */
export function Motivo({ id, value, onChange }: { id: string; value: string; onChange: (valor: string) => void }) {
  return (
    <Campo id={id} label="Motivo">
      <textarea
        id={id}
        rows={2}
        maxLength={500}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-pc-border bg-pc-card px-3 py-2 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-pc-primary"
      />
    </Campo>
  );
}

/**
 * Con una Flow (o una Shopify) que le va a cobrar, la acción manual no se ofrece: solo el aviso y Cerrar. `gateway` es
 * la pasarela de ese cobro (`flowCharging.gateway`); si no viene, el texto nombra a Flow.
 */
export function ConFlowCobrando({
  titulo,
  cuando,
  queNo,
  gateway,
  onClose,
}: {
  titulo: string;
  cuando: string | null;
  queNo: string;
  gateway?: string | null;
  onClose: () => void;
}) {
  const pasarela = pasarelaQueCobra(gateway);
  return (
    // Texto a revisar (Octa)
    <DialogoAccion titulo={titulo} descripcion={`Este cliente paga con ${pasarela}.`} guardando={false} onClose={onClose}>
      <Nota tono="warn">
        {cuando ? `${pasarela} le cobra el ${diaCorto(cuando)}. ${queNo}` : `${pasarela} le va a cobrar. ${queNo}`}
      </Nota>
      <Botones onClose={onClose} guardando={false} />
    </DialogoAccion>
  );
}
