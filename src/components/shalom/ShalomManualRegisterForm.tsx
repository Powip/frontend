"use client";

import React, { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface ShalomManualRegisterFormProps {
  /** Prefijo para ids y test ids (uno por pedido con error). */
  idPrefix: string;
  /** Deshabilita el formulario mientras otro envío está en curso. */
  disabled?: boolean;
  /** Número de guía que el pedido ya tiene escrito; precarga el campo para no teclearlo otra vez. */
  initialGuideNumber?: string | null;
  /** Guarda la guía que el usuario creó a mano en Shalom Pro. No llama a Shalom. */
  onSubmit: (guideNumber: string, trackingCode: string) => Promise<void>;
}

/**
 * Número de guía: solo dígitos, desde 6. La pantalla no sabe si la empresa usa la API oficial (la doc de Shalom pone
 * de ejemplo «0001234», 7 dígitos) o el intermediario (mínimo 8): ms-integrations aplica el mínimo de cada modo y su
 * mensaje se muestra tal cual. Código de seguimiento: 4 caracteres.
 */
export const MANUAL_GUIDE_NUMBER_MIN = 6;
export const isValidManualGuideNumber = (value: string): boolean =>
  new RegExp(`^[0-9]{${MANUAL_GUIDE_NUMBER_MIN},}$`).test(value.trim());
export const isValidManualTrackingCode = (value: string): boolean => value.trim().length === 4;

/**
 * «Ya lo registré en Shalom»: aparece debajo de un pedido que falló. Pide el número de guía y el
 * código de seguimiento que el usuario sacó a mano en Shalom Pro, y guarda la guía en Powip.
 */
export default function ShalomManualRegisterForm({ idPrefix, disabled, initialGuideNumber, onSubmit }: ShalomManualRegisterFormProps) {
  const [open, setOpen] = useState(false);
  const prefill = initialGuideNumber && isValidManualGuideNumber(initialGuideNumber) ? initialGuideNumber.trim() : "";
  const [guideNumber, setGuideNumber] = useState(prefill);
  const [trackingCode, setTrackingCode] = useState("");
  const [sending, setSending] = useState(false);
  const valid = isValidManualGuideNumber(guideNumber) && isValidManualTrackingCode(trackingCode);

  const handleSubmit = async () => {
    if (!valid) return;
    setSending(true);
    try {
      await onSubmit(guideNumber.trim(), trackingCode.trim());
    } finally {
      setSending(false);
    }
  };

  if (!open) {
    return (
      <div className="mt-2" data-testid={`${idPrefix}-manual-open`}>
        <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => setOpen(true)}>
          Ya lo registré en Shalom
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-2 space-y-1.5 text-left" data-testid={`${idPrefix}-manual-register`}>
      <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
        {prefill
          ? "El número de guía ya está en el pedido: revísalo y escribe el código de 4 caracteres de Shalom Pro. Powip no vuelve a llamar a Shalom."
          : "Escribe la guía y el código que anotaste en Shalom Pro. Powip no vuelve a llamar a Shalom."}
      </p>
      {/* Se acomoda al ancho del contenedor (el recuadro del modal es angosto), no al de la pantalla. */}
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[9rem] flex-1 space-y-1">
          <Label
            htmlFor={`${idPrefix}-guide`}
            className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500"
          >
            Número de guía
          </Label>
          <Input
            id={`${idPrefix}-guide`}
            inputMode="numeric"
            placeholder="solo dígitos"
            value={guideNumber}
            onChange={(e) => setGuideNumber(e.target.value.replace(/\D/g, ""))}
            className="h-8 bg-white text-sm dark:bg-slate-700 dark:text-slate-100"
          />
        </div>
        <div className="w-28 space-y-1">
          <Label
            htmlFor={`${idPrefix}-code`}
            className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500"
          >
            Código
          </Label>
          <Input
            id={`${idPrefix}-code`}
            maxLength={4}
            placeholder="4 caracteres"
            value={trackingCode}
            onChange={(e) => setTrackingCode(e.target.value.trim().slice(0, 4))}
            className="h-8 bg-white text-sm dark:bg-slate-700 dark:text-slate-100"
          />
        </div>
        <Button type="button" size="sm" disabled={!valid || sending || disabled} onClick={handleSubmit}>
          {sending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
          Guardar guía
        </Button>
      </div>
    </div>
  );
}
