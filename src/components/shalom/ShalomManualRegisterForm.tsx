"use client";

import React, { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FletePaga } from "@/components/guides-v23/pagador";
import { AVISO_CLIENTE_PAGA } from "@/components/guides-v23/usePagadorShalom";

/** Lo que suma el formulario extendido. `fleteConfirmado`: el negocio ya dejó el envío como pago en destino en Shalom. */
export type ShalomManualExtra = { oficina?: string; clave?: string; fleteConfirmado?: boolean };

export interface ShalomManualRegisterFormProps {
  /** Prefijo para ids y test ids (uno por pedido con error). */
  idPrefix: string;
  /** Deshabilita el formulario mientras otro envío está en curso. */
  disabled?: boolean;
  /** Número de guía que el pedido ya tiene escrito; precarga el campo para no teclearlo otra vez. */
  initialGuideNumber?: string | null;
  /** FEAT-43: suma Oficina de destino y Clave, con lo que ya se sabe del pedido. */
  extended?: {
    oficina?: string | null;
    codigo?: string | null;
    /** FEAT-43 T2: quién paga el flete; la elección la guarda quien muestra el formulario. */
    fletePaga?: FletePaga;
    onFletePaga?: (paga: FletePaga) => void;
  };
  /** Abre directo el formulario; con `onCancel` suma «Cancelar». */
  defaultOpen?: boolean;
  onCancel?: () => void;
  openLabel?: string;
  /** Guarda la guía que el usuario creó a mano en Shalom Pro. No llama a Shalom. */
  onSubmit: (guideNumber: string, trackingCode: string, extra?: ShalomManualExtra) => Promise<void>;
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
export default function ShalomManualRegisterForm({
  idPrefix,
  disabled,
  initialGuideNumber,
  extended,
  defaultOpen = false,
  onCancel,
  openLabel = "Ya lo registré en Shalom",
  onSubmit,
}: ShalomManualRegisterFormProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [oficina, setOficina] = useState(extended?.oficina ?? "");
  const [clave, setClave] = useState("");
  const prefill = initialGuideNumber && isValidManualGuideNumber(initialGuideNumber) ? initialGuideNumber.trim() : "";
  const [guideNumber, setGuideNumber] = useState(prefill);
  const [trackingCode, setTrackingCode] = useState(extended?.codigo ?? "");
  const [sending, setSending] = useState(false);
  const [enShalom, setEnShalom] = useState(false);
  const clientePaga = !!extended?.onFletePaga && extended.fletePaga === "cliente";
  const valid = isValidManualGuideNumber(guideNumber) && isValidManualTrackingCode(trackingCode) &&
    (!extended || (oficina.trim() !== "" && (clave === "" || clave.length === 4)));

  const handleSubmit = async () => {
    if (!valid) return;
    setSending(true);
    try {
      if (extended) {
        await onSubmit(guideNumber.trim(), trackingCode.trim(), {
          oficina: oficina.trim(),
          ...(clave && { clave }),
          ...(clientePaga && enShalom && { fleteConfirmado: true }),
        });
      }
      else await onSubmit(guideNumber.trim(), trackingCode.trim());
    } finally {
      setSending(false);
    }
  };

  if (!open) {
    return (
      <div className="mt-2" data-testid={`${idPrefix}-manual-open`}>
        <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => setOpen(true)}>
          {openLabel}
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
        {extended && (
          <>
            <div className="min-w-[11rem] flex-1 space-y-1">
              <Label htmlFor={`${idPrefix}-office`} className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500">
                Oficina de destino
              </Label>
              <Input
                id={`${idPrefix}-office`}
                maxLength={200}
                value={oficina}
                onChange={(e) => setOficina(e.target.value)}
                className="h-8 bg-white text-sm dark:bg-slate-700 dark:text-slate-100"
              />
            </div>
            <div className="w-28 space-y-1">
              <Label htmlFor={`${idPrefix}-key`} className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500">
                Clave (opcional)
              </Label>
              <Input
                id={`${idPrefix}-key`}
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                placeholder="4 dígitos"
                value={clave}
                onChange={(e) => setClave(e.target.value.replace(/\D/g, ""))}
                className="h-8 bg-white text-sm dark:bg-slate-700 dark:text-slate-100"
              />
            </div>
            {extended.onFletePaga && (
              <div className="min-w-[10rem] flex-1 space-y-1">
                <Label htmlFor={`${idPrefix}-payer`} className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500">
                  ¿Quién paga el flete?
                </Label>
                <select
                  id={`${idPrefix}-payer`}
                  value={extended.fletePaga}
                  disabled={sending || disabled}
                  onChange={(e) => extended.onFletePaga?.(e.target.value as FletePaga)}
                  className="h-8 w-full rounded-md border bg-white px-2 text-sm dark:bg-slate-700 dark:text-slate-100"
                >
                  <option value="negocio">Negocio</option>
                  <option value="cliente">Cliente al recibir</option>
                </select>
              </div>
            )}
          </>
        )}
        {clientePaga && (
          <div
            className="basis-full space-y-1.5 rounded-md border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
            data-testid={`${idPrefix}-flete-shalom`}
          >
            <p>{AVISO_CLIENTE_PAGA}</p>
            <label className="flex cursor-pointer items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={enShalom}
                disabled={sending || disabled}
                onChange={(e) => setEnShalom(e.target.checked)}
                className="h-3.5 w-3.5 accent-amber-600"
              />
              Ya lo dejé como pago en destino en la página de Shalom
            </label>
          </div>
        )}
        <Button type="button" size="sm" disabled={!valid || sending || disabled} onClick={handleSubmit}>
          {sending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
          Guardar guía
        </Button>
        {onCancel && (
          <Button type="button" size="sm" variant="ghost" disabled={sending} onClick={onCancel}>
            Cancelar
          </Button>
        )}
      </div>
    </div>
  );
}
