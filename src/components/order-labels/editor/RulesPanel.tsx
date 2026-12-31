"use client";

/**
 * FEAT-40 F3 — panel «Reglas de visualización» del editor de etiquetas (mockup `vEtq`, último `card panel`, y
 * `optRow`): ocultar líneas en S/ 0.00, ocultar campos vacíos y el orden en que se escribe la ubicación. No guarda
 * nada: cada cambio pide una edición de la plantilla con `onChange`.
 */
import { useId, type ChangeEvent } from "react";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import type { LabelTemplate, TemplateConfig } from "@/lib/order-labels/types";
import { setOpt } from "./templateEdits";

export interface RulesPanelProps {
  template: LabelTemplate;
  onChange(edit: (t: LabelTemplate) => LabelTemplate): void;
}

type Opts = TemplateConfig["opts"];
type Loc = Opts["loc"];

const LOC_OPTIONS: { value: Loc; label: string }[] = [
  { value: "dpd", label: "Distrito · Provincia · Departamento" },
  { value: "dpr", label: "Departamento · Provincia · Distrito" },
];

const isLoc = (value: string): value is Loc => LOC_OPTIONS.some((option) => option.value === value);

interface OptRowProps {
  title: string;
  description: string;
  checked: boolean;
  onCheckedChange(checked: boolean): void;
}

function OptRow({ title, description, checked, onCheckedChange }: OptRowProps) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3 border-b py-[9px]">
      <div>
        <div id={`${id}-t`} className="text-[13.5px] font-medium">
          {title}
        </div>
        <div id={`${id}-d`} className="text-xs text-muted-foreground">
          {description}
        </div>
      </div>
      <Switch
        aria-labelledby={`${id}-t`}
        aria-describedby={`${id}-d`}
        checked={checked}
        onCheckedChange={onCheckedChange}
      />
    </div>
  );
}

export function RulesPanel({ template, onChange }: RulesPanelProps) {
  const locId = useId();
  const { opts } = template.config;
  const set = <K extends keyof Opts>(key: K, value: Opts[K]) => onChange((t) => setOpt(t, key, value));
  const chooseLoc = (event: ChangeEvent<HTMLSelectElement>) => {
    const value = event.target.value;
    if (isLoc(value)) set("loc", value);
  };

  return (
    <Card className="mb-4 gap-0 p-5">
      <h4 className="mb-1 text-[15px] font-semibold">Reglas de visualización</h4>
      <p className="mb-3.5 text-xs text-muted-foreground">Evitan datos vacíos o confusos en la etiqueta.</p>

      <OptRow
        title="Ocultar líneas en S/ 0.00"
        description="Ej. no imprimir “IGV S/ 0.00” ni “Envío S/ 0.00”. El Total y el Por cobrar siempre se muestran."
        checked={opts.hideZero}
        onCheckedChange={(checked) => set("hideZero", checked)}
      />
      <OptRow
        title="Ocultar campos vacíos"
        description="Ej. si el producto no tiene SKU o el pedido aún no tiene guía, no se imprime la línea."
        checked={opts.hideEmpty}
        onCheckedChange={(checked) => set("hideEmpty", checked)}
      />

      <div className="flex items-center justify-between gap-3 pt-2.5">
        <div>
          <div id={`${locId}-t`} className="text-[13.5px] font-medium">
            Orden de la ubicación
          </div>
          <div id={`${locId}-d`} className="text-xs text-muted-foreground">
            Cómo se escribe el destino
          </div>
        </div>
        <select
          aria-labelledby={`${locId}-t`}
          aria-describedby={`${locId}-d`}
          value={opts.loc}
          onChange={chooseLoc}
          className="w-auto rounded-[9px] border bg-background px-2.5 py-2 text-[13px]"
        >
          {LOC_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
    </Card>
  );
}
