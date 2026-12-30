"use client";

import { useQuery } from "@tanstack/react-query";
import { IgvModeSelector } from "@/components/compras/IgvModeSelector";
import { useAuth } from "@/contexts/AuthContext";
import { costWithoutIgv } from "@/lib/catalog/initialCostIgv";
import { formatMoney } from "@/lib/money";
import { IGV_RATE } from "@/lib/purchaseOrders";
import { getInventoryRules } from "@/services/warehousesService";

/**
 * Misma caché que las reglas de inventario. Mientras carga o si no se pueden leer, se asume empresa afecta al IGV
 * (igual que en Compras): se pregunta, y si no lo está el servidor guarda el costo tal como se escribió.
 */
function useIgvAffected(): boolean {
  const { auth } = useAuth();
  const companyId = auth?.company?.id;
  const query = useQuery({
    queryKey: ["inventory-rules", companyId],
    queryFn: () => getInventoryRules(),
    enabled: Boolean(companyId && auth?.accessToken),
    retry: false,
    staleTime: 5 * 60_000,
  });
  return query.data?.igvAffected ?? true;
}

interface InventoryCostHintProps {
  includesIgv: boolean;
  cost?: number | null;
}

/** «En Inventario se verá S/ … (sin IGV)», debajo de un costo. No muestra nada si la empresa no está afecta. */
export function InventoryCostHint({ includesIgv, cost }: InventoryCostHintProps) {
  const igvAffected = useIgvAffected();
  if (!igvAffected || !cost || cost <= 0) return null;
  return (
    <p className="text-xs text-muted-foreground">
      En Inventario se verá {formatMoney(costWithoutIgv(cost, includesIgv, igvAffected))} (sin IGV)
    </p>
  );
}

interface InitialCostIgvProps extends InventoryCostHintProps {
  onChange: (includesIgv: boolean) => void;
  disabled?: boolean;
}

/** Pregunta si el costo escrito incluye IGV. Las empresas no afectas no ven la pregunta. */
export function InitialCostIgv({ includesIgv, onChange, cost, disabled }: InitialCostIgvProps) {
  const igvAffected = useIgvAffected();
  if (!igvAffected) return null;
  const percent = Math.round(IGV_RATE * 100);
  return (
    <div className="space-y-1.5">
      <IgvModeSelector
        id="initial-cost-igv"
        label="¿El costo incluye IGV?"
        help={includesIgv ? `Inventario guarda el costo sin IGV: se quita el ${percent} %.` : "Inventario guarda el costo tal como lo escribes."}
        includesIgv={includesIgv}
        igvAffected={igvAffected}
        disabled={disabled}
        onChange={onChange}
      />
      <InventoryCostHint includesIgv={includesIgv} cost={cost} />
    </div>
  );
}
