"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { ShippingQuote } from "../types";

interface Props {
  /** Venta guardada sin «Recalcular»: se muestra lo guardado. */
  editing: boolean;
  /** Hay datos para cotizar (para ofrecer «Recalcular»). */
  canRecalculate: boolean;
  /** Se cotiza con la regla ahora (venta nueva con destino en soles, o «Recalcular»). */
  quoting: boolean;
  loading: boolean;
  error: string | null;
  /** La cotización vigente (la de los datos de ahora). */
  quote: ShippingQuote | null;
  /** La vendedora escribió el monto. */
  manual: boolean;
  /** Lo escrito en el campo. */
  amountText: string;
  /** Lo cobrado ahora (regla, monto escrito o guardado). */
  charged: number;
  savedRule: string | null;
  courierName: string | null;
  moneyPrefix: string;
  disabled?: boolean;
  /** Por qué no se cotiza (sin destino, otra moneda…): se muestra con el campo abierto. */
  idleHint?: string;
  /** Texto nuevo del campo (solo números con hasta un punto decimal). */
  onAmountChange: (text: string) => void;
  /**
   * Volver a lo calculado (la regla o, en una venta guardada, lo guardado): «Volver al calculado» o el monto escrito y
   * borrado al salir del campo (V5: vacío no vale). Si no hay calculado, la página lo sigue pidiendo.
   */
  onBackToQuote: () => void;
  onRecalculate: () => void;
  /** FEAT-43 T2: «¿Quién paga el envío?», debajo del título. */
  pagador?: ReactNode;
  /** FEAT-43 T2: con «Envío gratis» o «Cliente paga» en agencia no se escribe un monto; muestra este texto. */
  sinMonto?: string | null;
}

type View = "edit" | "free" | "loading" | "ok" | "coordinar" | "noEnvio" | "error" | "manual";

export const SALE_SHIPPING_INPUT_ID = "sale-shipping-total";
const AMOUNT_PATTERN = /^\d*\.?\d*$/;

const money = (prefix: string, value: number) => `${prefix} ${value.toFixed(2)}`;

/** Al salir del campo: «10.» → «10», «.5» → «0.5»; un «0» escrito se conserva (gratis acordado, D-B / V5). */
function normalizeAmountText(text: string): string {
  if (!text.trim()) return "";
  const value = Number.parseFloat(text);
  return Number.isFinite(value) ? String(value) : "0";
}

function viewOf(props: Props): View {
  const { editing, manual, amountText, quoting, loading, quote, error } = props;
  if (editing && !manual) return "edit";
  if (manual && amountText.trim() !== "") return "manual";
  if (!quoting) return manual ? "manual" : "free";
  if (loading) return "loading";
  if (quote?.status === "OK") return manual ? "manual" : "ok";
  if (quote?.status === "POR_COORDINAR") return "coordinar";
  if (quote?.status === "NO_ENVIO") return "noEnvio";
  if (error) return "error";
  return manual ? "manual" : "free";
}

/**
 * FEAT-39 T6 (6.4, spec §6.4) — «Envío cobrado al cliente» en Detalles de la venta: lo que calculó la regla del canal
 * (con la regla aplicada), «por coordinar» o «no disponible», el error de la cotización, el monto escrito a mano y, en
 * una venta guardada, el monto y la regla guardados. Debajo, el costo estimado del courier y el margen de envío, solo si
 * ms-courier los manda (permiso de costos).
 */
export default function SaleShippingBox(props: Props) {
  const { quote, moneyPrefix, manual, amountText, charged, disabled } = props;
  const [open, setOpen] = useState(false);
  // Al dejar el monto manual (volver al calculado, «Recalcular» o recargar el pedido) el campo se cierra.
  const [wasManual, setWasManual] = useState(manual);
  if (wasManual !== manual) {
    setWasManual(manual);
    if (!manual) setOpen(false);
  }
  const view = viewOf(props);

  // «Por coordinar» y el error abren el campo vacío: no se muestra un monto que no salió de la regla ni se escribió.
  const forcedOpen = view === "coordinar" || view === "error";
  const showInput = forcedOpen || view === "manual" || view === "free" || (open && (view === "edit" || view === "ok" || view === "noEnvio"));
  const inputValue = forcedOpen && !manual ? "" : amountText;
  const canOpen = !showInput && (view === "edit" || view === "ok" || view === "noEnvio");
  const quoted = quote?.status === "OK" && quote.charged != null ? quote.charged : null;

  const estimate = quote?.estimate ?? null;
  const showCost = !!estimate && view !== "edit" && view !== "loading" && view !== "free";
  const amountKnown = view === "ok" || view === "manual";
  const costText = estimate?.cost != null
    ? money(moneyPrefix, estimate.cost)
    : estimate?.status === "POR_VIAJE"
      ? "se calcula al generar la guía"
      : "—";
  const marginText = estimate?.cost != null && amountKnown ? money(moneyPrefix, charged - estimate.cost) : "—";

  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 rounded-lg border bg-muted/30 p-3" aria-live="polite">
      <Label htmlFor={SALE_SHIPPING_INPUT_ID} className="text-sm font-semibold">
        Envío cobrado al cliente
      </Label>
      <div className="flex items-center gap-2">
        {canOpen && !props.sinMonto && (
          <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" disabled={disabled} onClick={() => setOpen(true)}>
            Cambiar monto
          </Button>
        )}
        {view === "manual" && quoted != null && (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto p-0 text-xs"
            disabled={disabled}
            onClick={() => {
              setOpen(false);
              props.onBackToQuote();
            }}
          >
            Volver al calculado ({money(moneyPrefix, quoted)})
          </Button>
        )}
      </div>

      {props.pagador && <div className="col-span-2 my-1">{props.pagador}</div>}

      {props.sinMonto && view !== "loading" ? (
        <div className="col-span-2 space-y-1">
          <p className="text-2xl font-extrabold tracking-tight">{money(moneyPrefix, 0)}</p>
          <p className="text-xs text-muted-foreground">{props.sinMonto}</p>
        </div>
      ) : (
      <div className="col-span-2 space-y-1">
        {view === "loading" && <p className="text-sm text-muted-foreground">Calculando el envío…</p>}

        {view === "coordinar" && <p className="text-lg font-bold text-amber-600 dark:text-amber-400">Por coordinar</p>}
        {view === "error" && <p className="text-sm font-semibold text-amber-700 dark:text-amber-400">No se pudo calcular el envío</p>}
        {view === "noEnvio" && quote && (
          <div role="alert" className="space-y-0.5">
            <p className="text-lg font-bold text-destructive">No disponible</p>
            <p className="text-xs text-destructive">{quote.rule.label}. Elige otro courier o escribe el monto.</p>
          </div>
        )}

        {showInput ? (
          <Input
            id={SALE_SHIPPING_INPUT_ID}
            type="text"
            inputMode="decimal"
            placeholder={`${moneyPrefix} 0.00`}
            value={inputValue}
            disabled={disabled}
            className="max-w-[200px]"
            onChange={(event) => {
              const text = event.target.value;
              if (AMOUNT_PATTERN.test(text)) props.onAmountChange(text);
            }}
            onBlur={(event) => {
              const text = event.target.value;
              // Se borró lo escrito: vuelve lo calculado (no se guarda un 0 que nadie escribió). Mientras se escribe, no.
              if (manual && !text.trim()) {
                setOpen(false);
                props.onBackToQuote();
                return;
              }
              const normalized = normalizeAmountText(text);
              if (normalized !== text) props.onAmountChange(normalized);
            }}
          />
        ) : (
          (view === "ok" || view === "edit") && (
            <p className="text-2xl font-extrabold tracking-tight">
              {money(moneyPrefix, view === "ok" && quoted != null ? quoted : charged)}
            </p>
          )
        )}

        {view === "ok" && quote && <p className="text-xs text-muted-foreground">Regla: {quote.rule.label}</p>}
        {view === "coordinar" && (
          <p className="text-xs text-amber-700 dark:text-amber-400">Escribe el monto acordado (0 si es gratis).</p>
        )}
        {view === "error" && (
          <p className="text-xs text-amber-700 dark:text-amber-400">Escribe el monto cobrado al cliente (0 si es gratis).</p>
        )}
        {view === "manual" && <p className="text-xs text-muted-foreground">Monto manual</p>}
        {view === "free" && props.idleHint && <p className="text-xs text-muted-foreground">{props.idleHint}</p>}
        {view === "edit" && props.savedRule && <p className="text-xs text-muted-foreground">Regla guardada: {props.savedRule}</p>}
        {props.editing && props.canRecalculate && (view === "edit" || view === "manual") && (
          <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" disabled={disabled} onClick={props.onRecalculate}>
            Recalcular
          </Button>
        )}

        {showCost && (
          <p
            className={cn(
              "mt-1 border-t border-dashed pt-1.5 text-xs",
              estimate?.cost != null && amountKnown && charged - estimate.cost < 0 ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {`Costo estimado de ${props.courierName || "el courier"}: ${costText} · Margen de envío: ${marginText}`}
          </p>
        )}
      </div>
      )}
    </div>
  );
}
