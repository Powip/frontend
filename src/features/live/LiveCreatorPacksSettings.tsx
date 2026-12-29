"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { LivePanel, LiveSaveState } from "./LiveShared";
import { liveError, updateLiveCreatorPacks } from "./liveService";
import type { LiveCreatorPackMode, LiveCreatorPacksConfig } from "./types";

const MODES: { value: LiveCreatorPackMode; label: string; hint: string }[] = [
  { value: "negocio", label: "Solo el negocio crea", hint: "Las creadoras venden los packs que arma el negocio (como hasta ahora)." },
  { value: "aprobacion", label: "Con aprobación", hint: "La creadora arma su pack y no se vende hasta que lo apruebes en Comercial › Packs." },
  { value: "limites", label: "Con límites", hint: "El pack se publica solo si no baja del descuento máximo sobre el precio live." },
];

/**
 * Punto 17: quién arma los packs de las creadoras («Mis packs» en su portal). Apagado por defecto = solo el negocio.
 * Los packs «De creadoras» por aprobar se revisan en Comercial › Packs.
 */
export default function LiveCreatorPacksSettings({
  storeId,
  value,
  disabled,
  onSaved,
}: {
  storeId: string;
  value: LiveCreatorPacksConfig;
  disabled: boolean;
  onSaved: (config: LiveCreatorPacksConfig) => void;
}) {
  const [mode, setMode] = useState<LiveCreatorPackMode>(value.mode);
  const [pct, setPct] = useState(String(value.maxDiscountPct));
  const [busy, setBusy] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const number = Number(pct);
  const pctInvalid = mode === "limites" && (!pct.trim() || !Number.isInteger(number) || number < 0 || number > 90);
  const dirty = mode !== value.mode || (mode === "limites" && number !== value.maxDiscountPct);
  return (
    <LivePanel
      title="Packs de las creadoras"
      description="¿Quién arma los packs que se venden con el link de una creadora? Cada pack solo sale en el link de su creadora. Los que esperan aprobación los ves en Comercial › Packs, filtro «De creadoras»."
      aside={<LiveSaveState dirty={dirty} savedAt={savedAt} />}
    >
      <div role="group" aria-label="¿Quién arma los packs?" className="grid gap-2 sm:grid-cols-3">
        {MODES.map((option) => (
          <button
            key={option.value}
            type="button"
            disabled={disabled || busy}
            aria-pressed={mode === option.value}
            onClick={() => setMode(option.value)}
            className="rounded-xl border-[1.5px] px-3 py-2.5 text-left text-sm transition-colors hover:bg-muted/60 aria-pressed:border-teal-600 aria-pressed:bg-teal-50 aria-pressed:text-teal-900 disabled:opacity-60"
          >
            <b className="block font-semibold">{option.label}</b>
            <small className="text-muted-foreground">{option.hint}</small>
          </button>
        ))}
      </div>
      {mode === "limites" ? (
        <div className="mt-3 grid max-w-xs gap-1.5">
          <label htmlFor="creator-packs-pct" className="text-sm font-medium">
            Descuento máximo (%)
          </label>
          <input
            id="creator-packs-pct"
            type="number"
            inputMode="numeric"
            min={0}
            max={90}
            step={1}
            value={pct}
            disabled={disabled || busy}
            aria-invalid={pctInvalid}
            onChange={(e) => setPct(e.target.value)}
            className="min-h-11 w-full rounded-[14px] border-[1.5px] bg-background px-3.5 text-base outline-none focus:border-teal-600 aria-[invalid=true]:border-red-500"
          />
          <small className="text-muted-foreground">
            Lo máximo que el pack puede bajar del precio live de sus productos juntos (0 a 90, entero).
          </small>
        </div>
      ) : null}
      {disabled ? null : (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            disabled={!dirty || pctInvalid || busy}
            onClick={async () => {
              setBusy(true);
              try {
                const saved = await updateLiveCreatorPacks(storeId, {
                  mode,
                  maxDiscountPct: mode === "limites" ? number : value.maxDiscountPct,
                });
                setSavedAt(new Date().toLocaleTimeString("es-PE", { hour: "numeric", minute: "2-digit" }));
                onSaved(saved.creatorPacks);
                toast.success("Packs de las creadoras guardado");
              } catch (e) {
                toast.error(liveError(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Guardar
          </Button>
          {dirty ? (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setMode(value.mode);
                setPct(String(value.maxDiscountPct));
              }}
            >
              Descartar
            </Button>
          ) : null}
        </div>
      )}
    </LivePanel>
  );
}
