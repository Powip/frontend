"use client";

/**
 * FEAT-40 F4 — diálogo de medida de papel propia del editor de etiquetas (mockup `#ovSize`, `openSize` y `saveSize`).
 *
 * Sirve para crear (`size` null) y para editar una medida: nombre, ancho, alto o «Alto automático» (rollo continuo,
 * `alto_mm` null). No guarda nada por su cuenta: «Guardar medida» entrega lo escrito ya limpio (`paperSizeInput`) y la
 * pantalla lo pone en el borrador; «Eliminar medida» (solo al editar) también se resuelve afuera, con confirmación.
 *
 * El formulario se rearma cada vez que el diálogo se abre (vacío, o con los datos de la medida) y no antes: lo escrito
 * y el aviso de un intento anterior no sobreviven. El aviso (`paperSizeProblem`) solo sale después de intentar guardar
 * y se va cuando el dato queda bien. La validación es propia (`noValidate`) para que no la tape la del navegador.
 */
import { useId, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { LabelPaperSize } from "@/lib/order-labels/types";
import type { LabelPaperSizeInput } from "@/services/orderLabelsService";
import { paperSizeInput, paperSizeProblem, paperSizeProblemField, type PaperSizeForm } from "./advancedEdits";

export interface PaperSizeDialogProps {
  open: boolean;
  /** La medida que se edita; `null` = medida nueva. */
  size: LabelPaperSize | null;
  onSave(input: LabelPaperSizeInput): void;
  onDelete(): void;
  onClose(): void;
  /** Opcional: a dónde va el foco al cerrar (`preventDefault` y enfocar); sin él, el comportamiento de Radix. */
  onCloseAutoFocus?(event: Event): void;
}

const NAME_MAX = 60;   // contratos §6.2
const LABEL = "mb-1 block text-[11.5px] font-semibold text-muted-foreground";

/** Lo que muestra el formulario al abrirse: vacío para una medida nueva; con los datos de la medida al editar. */
const formOf = (size: LabelPaperSize | null): PaperSizeForm =>
  size === null
    ? { nombre: "", ancho: "", alto: "", auto: false }
    : {
        nombre: size.nombre,
        ancho: String(size.ancho_mm),
        alto: size.alto_mm === null ? "" : String(size.alto_mm),
        auto: size.alto_mm === null,
      };

export function PaperSizeDialog({ open, size, onSave, onDelete, onClose, onCloseAutoFocus }: PaperSizeDialogProps) {
  const ids = useId();
  const nameId = `${ids}-nombre`;
  const widthId = `${ids}-ancho`;
  const heightId = `${ids}-alto`;
  const autoId = `${ids}-auto`;
  const errorId = `${ids}-error`;

  const sizeId = size?.id ?? null;
  const [form, setForm] = useState<PaperSizeForm>(() => formOf(size));
  const [attempted, setAttempted] = useState(false);
  // Lo último que se vio, para rearmar el formulario al abrir (o al pasar a otra medida estando abierto).
  const [seen, setSeen] = useState({ open, sizeId });
  if (seen.open !== open || seen.sizeId !== sizeId) {
    setSeen({ open, sizeId });
    if (open) {
      setForm(formOf(size));
      setAttempted(false);
    }
  }

  const problem = attempted ? paperSizeProblem(form) : null;
  const problemField = attempted ? paperSizeProblemField(form) : null;
  // El campo con el problema apunta al aviso mientras se ve (lectores de pantalla); los demás quedan como están.
  const invalidProps = (field: "nombre" | "ancho" | "alto") =>
    problemField === field ? { "aria-invalid": true as const, "aria-describedby": errorId } : {};
  const change = (patch: Partial<PaperSizeForm>) => setForm((current) => ({ ...current, ...patch }));

  const submit = () => {
    setAttempted(true);
    if (paperSizeProblem(form) === null) onSave(paperSizeInput(form));
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-[460px]" onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>{size === null ? "Nueva medida de papel" : "Editar medida"}</DialogTitle>
          <DialogDescription>
            Usa la medida exacta del rollo o etiqueta de tu impresora. Ancho de 40 a 210 mm.
          </DialogDescription>
        </DialogHeader>

        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
          className="grid gap-4"
        >
          <div>
            <label htmlFor={nameId} className={LABEL}>
              Nombre
            </label>
            <Input
              id={nameId}
              value={form.nombre}
              maxLength={NAME_MAX}
              placeholder="Ej. Etiqueta Olva 10 × 12"
              onChange={(event) => change({ nombre: event.target.value })}
              {...invalidProps("nombre")}
            />

            <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2.5">
              <div>
                <label htmlFor={widthId} className={LABEL}>
                  Ancho (mm)
                </label>
                <Input
                  id={widthId}
                  type="number"
                  min={40}
                  max={210}
                  placeholder="100"
                  value={form.ancho}
                  onChange={(event) => change({ ancho: event.target.value })}
                  {...invalidProps("ancho")}
                />
              </div>
              <div>
                <label htmlFor={heightId} className={LABEL}>
                  Alto (mm)
                </label>
                <Input
                  id={heightId}
                  type="number"
                  min={30}
                  max={297}
                  placeholder="120"
                  value={form.alto}
                  disabled={form.auto}
                  onChange={(event) => change({ alto: event.target.value })}
                  {...invalidProps("alto")}
                />
              </div>
            </div>

            <div className="mt-3 flex items-center gap-2">
              <Checkbox id={autoId} checked={form.auto} onCheckedChange={(checked) => change({ auto: checked === true })} />
              <label htmlFor={autoId} className="cursor-pointer text-[13px]">
                Alto automático (rollo continuo, se corta según el contenido)
              </label>
            </div>

            {problem !== null && (
              <p id={errorId} role="alert" className="mt-2 text-[12.5px] text-red-600 dark:text-red-400">
                {problem}
              </p>
            )}
          </div>

          <DialogFooter className="sm:items-center">
            {size !== null && (
              <Button type="button" variant="ghost" size="sm" className="text-red-600 hover:text-red-700 sm:mr-auto dark:text-red-400 dark:hover:text-red-300" onClick={onDelete}>
                <Trash2 aria-hidden="true" />
                Eliminar medida
              </Button>
            )}
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit">Guardar medida</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
