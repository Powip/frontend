"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { opsErrorMessage } from "@/lib/warehouseOps";
import { addToWarehouse, type AddToWarehouseResult } from "@/services/warehouseOpsService";

interface Props {
  product: { id: string; name: string };
  /** Variantes vigentes del producto (con una sola no se pregunta cuál). */
  variants: Array<{ id: string; label: string }>;
  warehouses: Array<{ id: string; name: string; storeName?: string }>;
  onClose: () => void;
  onAdded: () => void;
}

const ALL = "all";
const SELECT_CLASS = "h-9 w-full rounded-md border bg-background px-3 text-sm";
const count = (n: number) => `${n} variante${n === 1 ? "" : "s"}`;

function notify(result: AddToWarehouseResult, name: string, warehouse: string) {
  if (result.skipped.length > 0) toast.warning(`No se pudo agregar ${count(result.skipped.length)} de ${name} a ${warehouse}.`);
  if (result.added.length > 0) toast.success(`Se agregó ${name} a ${warehouse} (${count(result.added.length)}).`);
  else if (result.skipped.length === 0) toast.info(`${name} ya estaba en ${warehouse}.`);
}

/** «Agregar al almacén» desde la ficha: la inversa de «Quitar del almacén». Entra con stock 0; no mueve unidades. */
export function AddToWarehouseDialog({ product, variants, warehouses, onClose, onAdded }: Props) {
  const [warehouseId, setWarehouseId] = useState(warehouses.length === 1 ? warehouses[0].id : "");
  const [variantId, setVariantId] = useState(ALL);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const warehouse = warehouses.find((item) => item.id === warehouseId);

  const submit = async () => {
    if (!warehouse) return;
    setSubmitting(true);
    setError(null);
    try {
      notify(await addToWarehouse(warehouse.id, variantId === ALL ? { productId: product.id } : { variantId }), product.name, warehouse.name);
      onAdded();
      onClose();
    } catch (err) {
      setError(opsErrorMessage(err, "No se pudo agregar al almacén. Inténtalo de nuevo."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !submitting) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Agregar al almacén</DialogTitle>
          <DialogDescription>
            «{product.name}» aparecerá en el stock del almacén con 0 unidades. Si lo habías quitado, vuelve a verse. Las unidades se cargan después con una compra, un traslado o un ajuste.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <label className="block space-y-1">
            <span className="font-medium">Almacén</span>
            <select className={SELECT_CLASS} value={warehouseId} disabled={submitting} onChange={(event) => setWarehouseId(event.target.value)}>
              <option value="" disabled>Elige un almacén</option>
              {warehouses.map((item) => <option key={item.id} value={item.id}>{item.storeName ? `${item.name} (${item.storeName})` : item.name}</option>)}
            </select>
          </label>
          {variants.length > 1 ? (
            <label className="block space-y-1">
              <span className="font-medium">Variante</span>
              <select className={SELECT_CLASS} value={variantId} disabled={submitting} onChange={(event) => setVariantId(event.target.value)}>
                <option value={ALL}>Todas las variantes</option>
                {variants.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
          ) : null}
          {error ? <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-destructive">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={submitting} onClick={onClose}>Cancelar</Button>
          <Button disabled={submitting || !warehouse} onClick={() => void submit()}>
            {submitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Agregando...</> : "Agregar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
