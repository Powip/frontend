"use client";

/**
 * FEAT-40 F3 — panel «Tamaño de papel» del editor de etiquetas (mockup `vEtq`, primer `card panel`).
 *
 * Los 4 tamaños fijos y las medidas propias de la empresa. El botón marcado sale de `effectiveSize` (F2): una
 * plantilla que apunta a una medida borrada se imprime como «10 × 15 cm» y así se ve acá. Con A4 se elige cuántas
 * etiquetas van por hoja. No guarda nada: cada clic pide una edición de la plantilla con `onChange`.
 *
 * F4 — medidas propias: con `onEditSize`, cada medida lleva su lápiz (un botón al lado del que la elige, nunca
 * adentro: no se anidan botones) y con `onCreateSize` se agrega «Otra medida». Sin esas funciones no se dibujan.
 * Se deshabilitan con el `<fieldset>` de la pantalla mientras se guarda.
 */
import { AlertTriangle, Pencil, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { BUILTIN_SIZE_OPTIONS } from "@/lib/order-labels/catalog";
import { effectiveSize, num, perSheet, sizeName } from "@/lib/order-labels/sizes";
import type { LabelPaperSize, LabelTemplate, LabelTipo, SizeKey } from "@/lib/order-labels/types";
import { cn } from "@/lib/utils";
import { setA4PerSheet, setPaperSize } from "./templateEdits";

export interface PaperSizePanelProps {
  tipo: LabelTipo;
  template: LabelTemplate;
  paperSizes: LabelPaperSize[];
  onChange(edit: (t: LabelTemplate) => LabelTemplate): void;
  /** «Otra medida»: abre el alta de una medida propia. Sin esta función no se dibuja. */
  onCreateSize?(): void;
  /** El lápiz de una medida propia (recibe su id). Sin esta función no se dibuja. */
  onEditSize?(id: string): void;
}

const TIPO_HELP: Record<LabelTipo, string> = {
  picking: "La etiqueta de picking se pega o acompaña al paquete mientras se prepara.",
  despacho: "La etiqueta de despacho va pegada en el paquete que entregas al courier.",
};
const CONTINUATION_HELP = " Si el contenido no entra, POWIP imprime una etiqueta de continuación (2/2). Nunca corta una etiqueta a la mitad.";
const PRINTER_WARNING = "Configura en tu impresora el mismo tamaño de papel. Si la impresora tiene otro, achica o corta la etiqueta.";

const PER_SHEET_OPTIONS = [1, 2, 4] as const;

const SEG_BUTTON = "rounded-[10px] border bg-background px-3 py-2 text-left";
const SEG_SELECTED = "border-primary bg-primary/10 ring-1 ring-inset ring-primary";

/** «50 × 80 mm · personalizada» o «50 × alto automático · personalizada» (rollo continuo). */
const customHint = (p: LabelPaperSize): string =>
  `${num(p.ancho_mm)} × ${p.alto_mm === null ? "alto automático" : `${num(p.alto_mm)} mm`} · personalizada`;

interface SizeButtonProps {
  title: string;
  hint: string;
  selected: boolean;
  onClick(): void;
  className?: string;
}

function SizeButton({ title, hint, selected, onClick, className }: SizeButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(SEG_BUTTON, "min-w-[120px]", selected && SEG_SELECTED, className)}
    >
      <span className="block text-[13.5px] font-semibold">{title}</span>
      <span className="text-[11.5px] text-muted-foreground">{hint}</span>
    </button>
  );
}

export function PaperSizePanel({ tipo, template, paperSizes, onChange, onCreateSize, onEditSize }: PaperSizePanelProps) {
  const selected: SizeKey = effectiveSize(template.size, paperSizes);
  const choose = (size: SizeKey) => onChange((t) => setPaperSize(t, size));

  return (
    <Card className="mb-4 gap-0 p-5">
      <h4 className="mb-1 text-[15px] font-semibold">Tamaño de papel</h4>
      <p className="mb-3.5 text-xs text-muted-foreground">
        {TIPO_HELP[tipo]}
        {CONTINUATION_HELP}
      </p>

      <div className="flex flex-wrap gap-2">
        {BUILTIN_SIZE_OPTIONS.map((option) => (
          <SizeButton
            key={option.key}
            title={sizeName(option.key, paperSizes)}
            hint={option.hint}
            selected={selected === option.key}
            onClick={() => choose(option.key)}
          />
        ))}
        {paperSizes.map((own) => (
          // Mockup `.szc`: el lápiz va encima, en la esquina, pero como hermano del botón que elige la medida.
          <div key={own.id} className="relative flex">
            <SizeButton
              title={own.nombre}
              hint={customHint(own)}
              selected={selected === own.id}
              onClick={() => choose(own.id)}
              className={cn("flex-1", onEditSize && "pr-9")}
            />
            {onEditSize && (
              <button
                type="button"
                title="Editar medida"
                aria-label={`Editar medida ${own.nombre}`}
                data-size-edit={own.id}
                onClick={() => onEditSize(own.id)}
                className="absolute right-2 top-2 grid size-[22px] place-items-center rounded-md text-muted-foreground hover:bg-background hover:text-primary disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Pencil className="size-[13px]" aria-hidden="true" />
              </button>
            )}
          </div>
        ))}
        {onCreateSize && (
          <button
            type="button"
            data-size-create=""
            onClick={onCreateSize}
            className={cn(SEG_BUTTON, "min-w-[120px] border-dashed text-primary disabled:cursor-not-allowed disabled:opacity-45")}
          >
            <span className="flex items-center gap-1.5 text-[13.5px] font-semibold">
              <Plus className="size-[15px]" aria-hidden="true" />
              Otra medida
            </span>
            <span className="text-[11.5px] text-muted-foreground">Ingresa ancho y alto</span>
          </button>
        )}
      </div>

      {selected === "a4" && (
        <div className="mt-3 flex items-center gap-2.5">
          <span className="text-[13px] text-muted-foreground">Etiquetas por hoja A4:</span>
          <div className="flex flex-wrap gap-2">
            {PER_SHEET_OPTIONS.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={perSheet(template.a4_por_hoja) === n}
                onClick={() => onChange((t) => setA4PerSheet(t, n))}
                className={cn(SEG_BUTTON, "min-w-[56px] text-center", perSheet(template.a4_por_hoja) === n && SEG_SELECTED)}
              >
                <span className="block text-[13.5px] font-semibold">{n}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3.5 flex items-start gap-2.5 rounded-[10px] bg-amber-50 p-3 text-[12.5px] leading-relaxed text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <div>{PRINTER_WARNING}</div>
      </div>
    </Card>
  );
}
