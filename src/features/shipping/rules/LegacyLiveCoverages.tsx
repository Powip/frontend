"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Label } from "@/components/ui/label";
import StoreDeliverySettings from "@/components/forms/StoreDeliverySettings";
import { selectClass } from "../couriers/fields";

type Coverage = Parameters<typeof StoreDeliverySettings>[0]["initial"][number];

/**
 * FEAT-39 T3c — coberturas viejas de Live: cerradas por defecto y de a una tienda (antes iba un formulario entero por
 * tienda, uno debajo del otro). Live las usa solo en las tiendas que todavía no cobran con las reglas; se quitan en T3c-5.
 */
export default function LegacyLiveCoverages({
  stores,
  onSaved,
}: {
  stores: { id: string; name: string; coverages: Coverage[] }[];
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [storeId, setStoreId] = useState("");
  if (!stores.length) return null;
  const current = stores.find((s) => s.id === storeId) ?? stores[0];

  return (
    <section aria-label="Coberturas viejas de Live" className="rounded-lg border">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/40"
      >
        <span className="min-w-0">
          <span className="block text-sm font-semibold">Coberturas viejas de Live</span>
          <span className="block text-xs text-muted-foreground">
            Live las usa solo en las tiendas que todavía no cobran con las reglas de arriba. Se quitan cuando todas pasen a
            las reglas.
          </span>
        </span>
        <ChevronDown className={`size-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div className="space-y-4 border-t px-4 py-4">
          {stores.length > 1 && (
            <div className="max-w-sm space-y-1.5">
              <Label htmlFor="legacy-coverages-store">Tienda</Label>
              <select
                id="legacy-coverages-store"
                className={selectClass}
                value={current.id}
                onChange={(event) => setStoreId(event.target.value)}
              >
                {stores.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.name} ({store.coverages.length})
                  </option>
                ))}
              </select>
            </div>
          )}
          <StoreDeliverySettings key={current.id} storeId={current.id} initial={current.coverages} onSaved={onSaved} />
        </div>
      )}
    </section>
  );
}
