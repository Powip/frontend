"use client";

import { useState, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseBulkPrice, type BulkPriceField } from "@/lib/catalog/variantBulkPrice";

const FIELD_LABEL: Record<BulkPriceField, string> = { priceBase: "Costo", priceVta: "Precio venta" };

interface Props {
  /** Variantes que se pueden editar (sin las unificadas). */
  editableCount: number;
  /** Variantes que reciben el costo (las nuevas). 0 si no hay ninguna o el rol no ve costos: el campo no aparece. */
  costCount: number;
  onApply: (field: BulkPriceField, price: number) => void;
}

/** «Mismo precio para todas»: un precio de venta o un costo se copia a todas las variantes de una vez. */
export function VariantBulkPrice({ editableCount, costCount, onApply }: Props) {
  const fields: BulkPriceField[] = costCount > 0 ? ["priceBase", "priceVta"] : ["priceVta"];
  return (
    <div className="space-y-2 rounded-lg border border-dashed p-3">
      <div>
        <p className="text-sm font-medium">Mismo precio para todas</p>
        <p className="text-xs text-muted-foreground">
          Escribe un precio y aplícalo a las {editableCount} variantes. Después puedes cambiar cualquiera a mano.
        </p>
        {costCount > 0 && costCount < editableCount ? (
          <p className="text-xs text-muted-foreground">El costo se aplica solo a las variantes nuevas ({costCount}).</p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-4">
        {fields.map((field) => (
          <BulkPriceInput key={field} field={field} onApply={onApply} />
        ))}
      </div>
    </div>
  );
}

function BulkPriceInput({ field, onApply }: { field: BulkPriceField; onApply: Props["onApply"] }) {
  const [raw, setRaw] = useState("");
  const label = FIELD_LABEL[field];
  const id = `bulk-${field}`;

  const apply = () => {
    const price = parseBulkPrice(raw);
    if (price === null) {
      toast.error("Escribe un precio mayor a 0, con hasta 2 decimales.");
      return;
    }
    onApply(field, price);
  };

  // El campo vive dentro del formulario del producto: Enter aplica el precio en lugar de crear el producto.
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    apply();
  };

  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">
        {`${label} para todas`}
      </Label>
      <div className="flex gap-2">
        <Input
          id={id}
          className="w-32"
          inputMode="decimal"
          placeholder="0.00"
          value={raw}
          onChange={(event) => setRaw(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <Button type="button" variant="outline" size="sm" className="h-9" aria-label={`Aplicar ${label.toLowerCase()} a todas`} onClick={apply}>
          Aplicar a todas
        </Button>
      </div>
    </div>
  );
}
