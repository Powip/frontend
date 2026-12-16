"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { warehouseErrorMessage } from "@/components/forms/warehouseUi";
import { lineLabel, returnableQuantity } from "@/lib/purchaseOrders";
import {
  createSupplierReturn,
  getReturnableUnits,
  type PurchaseOrder,
  type ReturnableUnit,
  type SupplierReturn,
} from "@/services/purchasesService";

// FEAT-24 H3-E — devolución a proveedor desde una compra recibida (mockup
// mDevProv): por línea, cuántas unidades vuelven (hasta lo recibido sin
// devolver) y el motivo. Queda en borrador: el stock sale recién al enviarla.
// Con IMEI/serie no se escribe una cantidad: se marcan las unidades exactas
// (solo las libres en el almacén de la compra) y la cantidad es lo marcado.

interface Props {
  order: PurchaseOrder;
  onClose: () => void;
  onCreated: (created: SupplierReturn) => void;
}

/** A partir de cuántas unidades se muestra el buscador de IMEI/serie. */
const SEARCH_FROM = 6;

export default function SupplierReturnFormDialog({ order, onClose, onCreated }: Props) {
  const lines = order.lines.filter((line) => returnableQuantity(line) > 0);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [search, setSearch] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const unitsQuery = useQuery({
    queryKey: ["purchase-returnable-units", order.id],
    queryFn: ({ signal }) => getReturnableUnits(order.id, signal),
    enabled: order.hasTrackedUnits,
    retry: false,
  });
  const unitsOf = new Map((unitsQuery.data ?? []).map((line) => [line.itemId, line.units]));
  const unitsLoading = order.hasTrackedUnits && unitsQuery.isLoading;
  const unitsFailed = order.hasTrackedUnits && unitsQuery.isError;

  const parsed = lines.map((line) => {
    const max = returnableQuantity(line);
    const units = unitsOf.get(line.id);
    if (units) {
      const chosenIds = picked[line.id] ?? [];
      const problem = chosenIds.length > max ? `Puedes devolver hasta ${max}.` : null;
      return { line, quantity: chosenIds.length, max, problem, units, unitIds: chosenIds };
    }
    const raw = (quantities[line.id] ?? "").trim();
    const quantity = raw === "" ? 0 : /^\d+$/.test(raw) ? Number(raw) : NaN;
    const problem = Number.isNaN(quantity)
      ? "Escribe un número entero."
      : quantity > max
        ? `Puedes devolver hasta ${max}.`
        : null;
    return { line, quantity: Number.isNaN(quantity) ? 0 : quantity, max, problem, units: null, unitIds: null };
  });
  const chosen = parsed.filter((item) => item.quantity > 0);
  const valid =
    !unitsLoading &&
    !unitsFailed &&
    chosen.length > 0 &&
    parsed.every((item) => !item.problem) &&
    reason.trim().length <= 500;

  const toggle = (lineId: string, unitId: string, on: boolean) => {
    setError(null);
    setPicked((current) => {
      const list = current[lineId] ?? [];
      return { ...current, [lineId]: on ? [...list.filter((value) => value !== unitId), unitId] : list.filter((value) => value !== unitId) };
    });
  };

  const save = useMutation({
    mutationFn: () =>
      createSupplierReturn({
        purchaseOrderId: order.id,
        reason: reason.trim() || null,
        lines: chosen.map((item) => ({
          itemId: item.line.id,
          quantity: item.quantity,
          ...(item.unitIds ? { unitIds: item.unitIds } : {}),
        })),
      }),
    onSuccess: (created) => {
      toast.success(`${created.number} creada como borrador`, { description: "El stock sale cuando la marques como enviada." });
      onCreated(created);
    },
    onError: (failure) => setError(warehouseErrorMessage(failure, "No se pudo crear la devolución. Inténtalo de nuevo.")),
  });
  const busy = save.isPending;

  const unitList = (lineId: string, label: string, units: ReturnableUnit[], chosenIds: string[]) => {
    if (!units.length) {
      return (
        <p className="text-xs text-muted-foreground">
          No queda ninguna unidad libre en el almacén de la compra: están vendidas, reservadas o ya en otra devolución.
        </p>
      );
    }
    const term = (search[lineId] ?? "").trim().toLowerCase();
    const visible = term ? units.filter((unit) => unit.code.toLowerCase().includes(term)) : units;
    return (
      <div className="w-full space-y-2">
        {units.length >= SEARCH_FROM ? (
          <Input
            aria-label={`Buscar IMEI o serie: ${label}`}
            placeholder="Buscar IMEI o serie"
            value={search[lineId] ?? ""}
            disabled={busy}
            onChange={(e) => setSearch((current) => ({ ...current, [lineId]: e.target.value }))}
          />
        ) : null}
        <ul className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2" aria-label={`IMEI o serie: ${label}`}>
          {visible.map((unit) => {
            const inputId = `return-unit-${unit.id}`;
            return (
              <li key={unit.id} className="flex items-center gap-2">
                <Checkbox
                  id={inputId}
                  checked={chosenIds.includes(unit.id)}
                  disabled={busy}
                  onCheckedChange={(value) => toggle(lineId, unit.id, value === true)}
                />
                <Label htmlFor={inputId} className="font-mono text-sm font-normal">
                  {unit.code}
                </Label>
              </li>
            );
          })}
          {!visible.length ? <li className="text-xs text-muted-foreground">Ningún IMEI o serie coincide.</li> : null}
        </ul>
      </div>
    );
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Devolver al proveedor · {order.number}</DialogTitle>
          <DialogDescription>
            {order.supplierName ?? "Proveedor"}: elige qué vuelve. Queda en borrador hasta enviarla; luego espera la nota de crédito.
          </DialogDescription>
        </DialogHeader>

        {unitsLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando IMEI y series…
          </p>
        ) : null}
        {unitsFailed ? (
          <p role="alert" className="text-sm text-destructive">
            No se pudieron cargar los IMEI o series de esta compra. Cierra y vuelve a intentarlo.
          </p>
        ) : null}

        <ul className="space-y-2" aria-label="Productos a devolver">
          {parsed.map(({ line, max, problem, units, unitIds, quantity }) => (
            <li key={line.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{lineLabel(line)}</p>
                <p className="text-xs text-muted-foreground">
                  <span className="font-mono">{line.sku}</span> · recibido {line.receivedQuantity} · ya devuelto {line.returnedQuantity}
                  {units ? ` · elegidos ${quantity}` : null}
                </p>
                {problem ? <p className="text-xs text-destructive">{problem}</p> : null}
              </div>
              {units ? (
                unitList(line.id, lineLabel(line), units, unitIds ?? [])
              ) : unitsLoading ? null : (
                <Input
                  aria-label={`Devolver: ${lineLabel(line)}`}
                  className="w-24 text-right"
                  inputMode="numeric"
                  placeholder={`0–${max}`}
                  value={quantities[line.id] ?? ""}
                  disabled={busy}
                  onChange={(e) => {
                    setError(null);
                    setQuantities((current) => ({ ...current, [line.id]: e.target.value }));
                  }}
                />
              )}
            </li>
          ))}
        </ul>

        <div className="space-y-1">
          <Label htmlFor="supplier-return-reason">Motivo</Label>
          <Textarea
            id="supplier-return-reason"
            maxLength={500}
            placeholder="Por ejemplo: costuras abiertas"
            value={reason}
            disabled={busy}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" disabled={!valid || busy} onClick={() => save.mutate()}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Crear devolución
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
