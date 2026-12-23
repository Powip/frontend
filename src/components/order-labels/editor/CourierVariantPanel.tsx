"use client";

/**
 * FEAT-40 F4 — panel «Plantilla por courier» de la pestaña Despacho (mockup `despVariantPanel`).
 *
 * Chips «General» y uno por courier activo (en el orden de `couriers`), con la bajada «variante propia» o «usa
 * General» en minúscula como el mockup (ruling R6(d)). Debajo, según lo elegido: la nota de la General; la invitación
 * a crear una variante (copia de la General) o volver a la General; o la nota de la variante con «Eliminar variante»,
 * que pide confirmación. Un `selected` que no está en `couriers` cuenta como General.
 *
 * No cambia nada por su cuenta: avisa con `onSelect`, `onCreate` y `onDelete`. Con `editsDisabled` (mientras se
 * guarda) no se puede crear ni eliminar; elegir un chip sigue permitido.
 */
import { useState } from "react";
import { Copy, Info, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import ConfirmDialog from "@/components/ventas-chat/ConfirmDialog";
import type { LabelTemplate } from "@/lib/order-labels/types";
import { cn } from "@/lib/utils";

export interface CourierOption { id: string; name: string }

export interface CourierVariantPanelProps {
  couriers: CourierOption[];
  variants: Record<string, LabelTemplate>;
  selected: string | null;   // null = General
  onSelect(courierId: string | null): void;
  onCreate(courierId: string): void;
  onDelete(courierId: string): void;
  /** Crear y eliminar deshabilitados (mientras se guarda); elegir un courier sigue permitido. */
  editsDisabled?: boolean;
}

const NOTE = "flex items-start gap-2.5 rounded-[10px] p-3 text-[12.5px] leading-relaxed";

const hasVariant = (variants: Record<string, LabelTemplate>, courierId: string): boolean =>
  Object.prototype.hasOwnProperty.call(variants, courierId);

interface ChipProps {
  name: string;
  hint: string;
  selected: boolean;
  onClick(): void;
}

function Chip({ name, hint, selected, onClick }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "flex items-center gap-2 rounded-[10px] border bg-background px-3 py-2 text-[13px]",
        selected && "border-primary bg-primary/10 font-semibold ring-1 ring-inset ring-primary",
      )}
    >
      {name}{" "}
      <small className="text-[11px] text-muted-foreground">{hint}</small>
    </button>
  );
}

export function CourierVariantPanel({
  couriers,
  variants,
  selected,
  onSelect,
  onCreate,
  onDelete,
  editsDisabled = false,
}: CourierVariantPanelProps) {
  const [deleting, setDeleting] = useState<CourierOption | null>(null);

  const current = selected === null ? null : (couriers.find((c) => c.id === selected) ?? null);
  // El diálogo conserva el nombre mientras se cierra.
  const confirmName = (deleting ?? current)?.name ?? "";

  const confirmDelete = () => {
    if (deleting) onDelete(deleting.id);
    setDeleting(null);
  };

  let body;
  if (current === null) {
    body = (
      <div className={cn(NOTE, "bg-primary/5 text-primary dark:bg-primary/20 dark:text-foreground")}>
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <div>
          La plantilla <b>General</b> se usa para todos los couriers que no tienen variante propia. Aquí puedes{" "}
          <b>quitar</b> datos (interruptores), <b>editar</b> los títulos que se imprimen y <b>agregar</b> información
          con Campos propios.
        </div>
      </div>
    );
  } else if (!hasVariant(variants, current.id)) {
    body = (
      <>
        <div className={cn(NOTE, "bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300")}>
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div>
            <b>{current.name}</b> usa hoy la plantilla General. Para cambiar su etiqueta solo para {current.name}, crea
            una variante. Se copia la General y luego la ajustas.
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" disabled={editsDisabled} onClick={() => onCreate(current.id)}>
            <Copy aria-hidden="true" />
            Crear variante para {current.name}
          </Button>
          <Button variant="outline" size="sm" onClick={() => onSelect(null)}>
            <Pencil aria-hidden="true" />
            Editar la General (afecta a todos)
          </Button>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <div className={cn(NOTE, "bg-primary/5 text-primary dark:bg-primary/20 dark:text-foreground")}>
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div>
            Variante de <b>{current.name}</b>: se imprime en todas las guías de {current.name}. Los cambios en la General
            ya no la afectan.
          </div>
        </div>
        <div className="mt-2.5 flex">
          <Button variant="outline" size="sm" disabled={editsDisabled} onClick={() => setDeleting(current)}>
            <Trash2 aria-hidden="true" />
            Eliminar variante
          </Button>
        </div>
      </>
    );
  }

  return (
    <Card className="mb-4 gap-0 p-5">
      <h4 className="mb-1 text-[15px] font-semibold">Plantilla por courier</h4>
      <p className="mb-3.5 text-xs text-muted-foreground">
        Algunos couriers piden datos específicos en la etiqueta. Cada courier puede tener su propia variante.
      </p>

      <div role="group" aria-label="Plantilla por courier" className="mb-3.5 flex flex-wrap gap-2">
        <Chip name="General" hint="base para todos" selected={current === null} onClick={() => onSelect(null)} />
        {couriers.map((c) => (
          <Chip
            key={c.id}
            name={c.name}
            hint={hasVariant(variants, c.id) ? "variante propia" : "usa General"}
            selected={current?.id === c.id}
            onClick={() => onSelect(c.id)}
          />
        ))}
      </div>

      {body}

      <ConfirmDialog
        open={deleting !== null}
        title={`Eliminar variante de ${confirmName}`}
        description={`${confirmName} volverá a usar la plantilla General.`}
        confirmLabel="Confirmar"
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </Card>
  );
}
