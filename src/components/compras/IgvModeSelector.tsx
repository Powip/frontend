"use client";

import { Check } from "lucide-react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";

import { IGV_RATE } from "@/lib/purchaseOrders";
import { cn } from "@/lib/utils";

interface IgvModeSelectorProps {
  /** `true` = los precios que se escriben ya incluyen IGV. */
  includesIgv: boolean;
  onChange: (includesIgv: boolean) => void;
  /** `false` = la empresa no está afecta al IGV: no se separa y el selector queda fijo en «Sin IGV». */
  igvAffected: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
  /** Título y texto de ayuda, si la pantalla no habla de una compra. */
  label?: string;
  help?: string;
}

const OPTIONS = [
  { value: "sin", label: "Sin IGV" },
  { value: "con", label: "Con IGV" },
] as const;

export function IgvModeSelector({ includesIgv, onChange, igvAffected, disabled = false, id = "igv-mode", className, label = "Precios de compra", help: helpText }: IgvModeSelectorProps) {
  const checked = igvAffected && includesIgv;
  const percent = Math.round(IGV_RATE * 100);
  const defaultHelp = !igvAffected
    ? "Tu empresa no está afecta al IGV: no se separa y el costo es lo que pagas."
    : checked
      ? `Los precios ya incluyen IGV: se separa el ${percent} %`
      : `Los precios que escribes no incluyen IGV: se suma el ${percent} %`;

  return (
    <div className={cn("space-y-1.5", className)} data-testid="igv-mode">
      <span id={`${id}-label`} className="block text-sm font-medium text-foreground">
        {label}
      </span>
      <RadioGroupPrimitive.Root
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-help`}
        value={checked ? "con" : "sin"}
        disabled={disabled || !igvAffected}
        onValueChange={(value) => onChange(value === "con")}
        className="grid w-full max-w-xs grid-cols-2 gap-1 rounded-lg border border-border bg-muted p-1"
      >
        {OPTIONS.map((option) => (
          <RadioGroupPrimitive.Item
            key={option.value}
            id={`${id}-${option.value}`}
            value={option.value}
            className={cn(
              "inline-flex h-9 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-semibold text-foreground outline-none transition-colors",
              "hover:bg-background focus-visible:ring-[3px] focus-visible:ring-ring/50",
              "data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=checked]:shadow-sm data-[state=checked]:hover:bg-primary",
              "disabled:cursor-not-allowed disabled:opacity-60",
            )}
          >
            <Check aria-hidden="true" className={cn("size-4", (option.value === "con") === checked ? "" : "hidden")} />
            {option.label}
          </RadioGroupPrimitive.Item>
        ))}
      </RadioGroupPrimitive.Root>
      <p id={`${id}-help`} className="text-sm text-foreground/80">
        {helpText ?? defaultHelp}
      </p>
    </div>
  );
}
