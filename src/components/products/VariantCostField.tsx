"use client";

import { useContext, useState } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { warehouseErrorMessage } from "@/components/forms/warehouseUi";
import { InitialCostIgv, useInventoryIgv } from "@/components/products/InitialCostIgv";
import { costWithoutIgv } from "@/lib/catalog/initialCostIgv";
import { costFieldText } from "@/lib/catalog/productCost";
import { formatMoney, newOperationId, parseAmount } from "@/lib/purchaseOrders";
import { setVariantCosts } from "@/services/purchasesService";

// FEAT-24 H3-E (H3-D17) — costo promedio de una variante en la ficha del
// producto. Lo ven Administrador y Operaciones; solo el Administrador lo carga
// a mano (para las variantes sin costo inicial), de a una, con PUT
// /variant-costs. Las compras siguientes promedian desde ese costo.
// FEAT-46 — sin promedio, muestra el costo escrito al crear el producto y deja
// registrarlo en Inventario.

interface Props {
  variantId: string;
  /** `undefined` = cargando; `null` = sin costo. */
  cost: number | null | undefined;
  /** Costo escrito al crear (`writtenCost` de productCost). Solo se ve si no hay promedio. */
  writtenCost?: number | null;
  canEdit: boolean;
  onSaved: (cost: number) => void;
}

export default function VariantCostField({ variantId, cost, writtenCost = null, canEdit, onSaved }: Props) {
  const [editing, setEditing] = useState(false);
  const written = cost === null ? writtenCost : null;

  if (editing) {
    const editor = { variantId, onSaved, onClose: () => setEditing(false) };
    return written !== null ? (
      <RegisterCostEditor {...editor} initialValue={costFieldText(written)} />
    ) : (
      <CostEditor {...editor} initialValue={cost !== null && cost !== undefined ? String(cost) : ""} />
    );
  }

  return (
    <div className="space-y-1 text-xs" data-testid={`variant-cost-${variantId}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground">{written !== null ? "Costo:" : "Costo promedio sin IGV:"}</span>
        <span className="font-medium tabular-nums">
          {cost === undefined ? "…" : written !== null ? formatMoney(written, 4) : cost === null ? "Sin costo" : formatMoney(cost, 4)}
        </span>
        {canEdit && written !== null ? (
          <Button type="button" size="sm" variant="outline" className="h-7 px-2" onClick={() => setEditing(true)}>
            Registrar
          </Button>
        ) : canEdit ? (
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2" aria-label="Cargar costo promedio" onClick={() => setEditing(true)}>
            <Pencil className="mr-1 h-3 w-3" />
            {cost === null ? "Cargar costo" : "Cambiar"}
          </Button>
        ) : null}
      </div>
      {written !== null ? <p className="text-amber-700 dark:text-amber-400">Costo escrito al crear. Falta registrarlo en Inventario.</p> : null}
    </div>
  );
}

interface EditorProps {
  variantId: string;
  initialValue: string;
  onSaved: (cost: number) => void;
  onClose: () => void;
}

/** Registrar el costo escrito al crear: pregunta si incluye IGV, porque Inventario guarda el costo sin IGV. */
function RegisterCostEditor(props: EditorProps) {
  return <CostEditor {...props} igv={useInventoryIgv()} />;
}

/** Sin `igv`, lo que se escribe es el costo promedio sin IGV. Con `igv`, pregunta y se lo quita antes de guardar. */
function CostEditor({ variantId, initialValue, onSaved, onClose, igv }: EditorProps & { igv?: ReturnType<typeof useInventoryIgv> }) {
  const queryClient = useContext(QueryClientContext);
  const [value, setValue] = useState(initialValue);
  const [includesIgv, setIncludesIgv] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Un operationId por envío; reintentar el mismo valor reusa el suyo (no duplica). */
  const [operation, setOperation] = useState<{ id: string; value: number } | null>(null);
  const written = parseAmount(value, 4);
  const parsed = written === null || !igv ? written : costWithoutIgv(written, includesIgv, igv.affected) || null;
  // Sin saber si la empresa está afecta, no se quita el IGV: guardaría un costo equivocado.
  const waitingIgv = igv !== undefined && includesIgv && !igv.known;
  const canSave = parsed !== null && !waitingIgv && !saving;
  const inputId = `variant-cost-${variantId}`;

  const save = async () => {
    if (parsed === null || !canSave) return;
    const operationId = operation && operation.value === parsed ? operation.id : newOperationId();
    setOperation({ id: operationId, value: parsed });
    setSaving(true);
    setError(null);
    try {
      const reason = igv ? "Costo escrito al crear, registrado desde la ficha" : "Carga manual desde la ficha";
      const result = await setVariantCosts({ items: [{ variantId, averageCost: parsed }], reason, operationId });
      // Las otras pantallas con costos (/productos, la ficha) vuelven a pedirlos al abrirse.
      void queryClient?.invalidateQueries({ queryKey: ["variant-costs"], refetchType: "none" });
      // Y los packs que lo usan como componente.
      void queryClient?.invalidateQueries({ queryKey: ["pack-component-costs"], refetchType: "none" });
      onSaved(result.items[0]?.averageCost ?? parsed);
      toast.success("Costo promedio guardado");
      onClose();
    } catch (failure) {
      setError(warehouseErrorMessage(failure, "No se pudo guardar el costo. Inténtalo de nuevo."));
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2 rounded-md border bg-background p-2">
      <Label htmlFor={inputId} className="text-xs">
        {igv ? "Costo" : "Costo promedio sin IGV"}
      </Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id={inputId}
          inputMode="decimal"
          className="w-32"
          placeholder="0.00"
          value={value}
          disabled={saving}
          aria-invalid={value !== "" && parsed === null ? true : undefined}
          onChange={(e) => {
            setError(null);
            setValue(e.target.value);
          }}
          onKeyDown={(e) => {
            // El campo puede estar dentro del formulario del producto: Enter guarda el costo, no el producto.
            if (e.key !== "Enter") return;
            e.preventDefault();
            void save();
          }}
        />
        <Button type="button" size="sm" disabled={!canSave} onClick={() => void save()}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Guardar costo
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={onClose}>
          Cancelar
        </Button>
      </div>
      {igv ? <InitialCostIgv id={`${inputId}-igv`} includesIgv={includesIgv} onChange={setIncludesIgv} cost={written} disabled={saving} /> : null}
      {waitingIgv && igv?.failed ? (
        <p role="alert" className="text-xs text-destructive">
          No se pudo leer si tu empresa está afecta al IGV.{" "}
          <Button type="button" size="sm" variant="link" className="h-auto p-0 text-xs" onClick={igv.retry}>
            Reintentar
          </Button>
        </p>
      ) : null}
      {value !== "" && parsed === null ? (
        <p className="text-xs text-destructive">{igv ? "Un número mayor a 0, con hasta 4 decimales." : "Un número de 0 en adelante, con hasta 4 decimales."}</p>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
