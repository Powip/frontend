"use client";
import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { errorMessage } from "@/components/quotations/quotationHelpers";
import { getCrmSalesCatalog } from "@/services/crmService";
import type { PackView } from "@/services/packsService";
import { NATIVE_SELECT_CLASS } from "./format";
import { packInfoOf, packPickError, packUnitRows, rowVariant, type CartPackInfo } from "./packsChat";

interface Props {
  pack: PackView;
  storeId: string;
  inventoryId: string;
  /** Elección anterior (para «Cambiar»). */
  initial?: CartPackInfo;
  /** Cuántos packs hay en la línea (el stock se valida por todos). */
  packs?: number;
  onCancel: () => void;
  onAccept: (info: CartPackInfo) => void;
}

/**
 * «Tallas y colores · {pack}» (CRM v16, 18.2): una fila por prenda; las variantes fijas se
 * muestran sin selector; las agotadas quedan deshabilitadas y con ≤ 3 se avisa «quedan {n}».
 */
export default function PackTallasDialog({ pack, storeId, inventoryId, initial, packs = 1, onCancel, onAccept }: Props) {
  const rows = useMemo(() => packUnitRows(pack), [pack]);
  const [picks, setPicks] = useState<Record<string, string>>(() => initialPicks(rows, initial));
  const [stock, setStock] = useState<Map<string, number | null>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const products = [...new Map(rows.map((r) => [r.productId.toLowerCase(), r.productName])).entries()];
    setLoading(true);
    Promise.all(
      products.map(([productId, name]) =>
        getCrmSalesCatalog({ storeId, inventoryId, search: name, page: 1, limit: 50 }, controller.signal).then(
          (items) => (Array.isArray(items) ? items : []).filter((i) => i.productId?.toLowerCase() === productId),
        ),
      ),
    )
      .then((lists) => {
        if (!active) return;
        const map = new Map<string, number | null>();
        for (const item of lists.flat()) map.set(item.productVariantId, item.stockAvailable ?? null);
        setStock(map);
      })
      .catch((e) => {
        if (active) setError(errorMessage(e, "No se pudo leer el stock de las prendas."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [rows, storeId, inventoryId]);

  const accept = () => {
    const failed = packPickError(rows, picks, stock, packs);
    setError(failed ?? "");
    if (!failed) onAccept(packInfoOf(pack, rows, picks));
  };

  const stockText = (variantId: string) => {
    const n = stock.get(variantId);
    if (n === null || n === undefined) return "";
    if (n <= 0) return " · agotado";
    return n <= 3 ? ` · quedan ${n}` : "";
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-2xl sm:max-w-lg" data-testid="pack-tallas-dialog">
        <DialogHeader>
          <DialogTitle>Tallas y colores · {pack.name}</DialogTitle>
          <DialogDescription>Elige la talla y el color de cada prenda del pack.</DialogDescription>
        </DialogHeader>
        {loading && (
          <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Revisando stock…
          </p>
        )}
        <ul className="space-y-2" aria-label="Prendas del pack">
          {rows.map((row) => {
            const id = `pack-row-${row.key}`;
            return (
              <li key={row.key} className="grid gap-1 sm:grid-cols-[1fr_200px] sm:items-center" data-testid="pack-row">
                <label htmlFor={id} className="min-w-0 text-sm">
                  <span className="font-medium">{row.productName}</span>
                  {row.of > 1 && (
                    <span className="ml-1 text-xs text-muted-foreground">
                      {row.index} de {row.of}
                    </span>
                  )}
                </label>
                {row.fixed ? (
                  <p id={id} className="text-sm text-muted-foreground">
                    {row.fixed.label}
                    {stockText(row.fixed.variantId)}
                  </p>
                ) : (
                  <select
                    id={id}
                    className={NATIVE_SELECT_CLASS}
                    value={rowVariant(row, picks) ?? ""}
                    onChange={(e) => setPicks((prev) => ({ ...prev, [row.key]: e.target.value }))}
                  >
                    <option value="" disabled>
                      Elige talla y color
                    </option>
                    {row.options.map((o) => (
                      <option key={o.variantId} value={o.variantId} disabled={(stock.get(o.variantId) ?? 1) <= 0}>
                        {o.label}
                        {stockText(o.variantId)}
                      </option>
                    ))}
                  </select>
                )}
              </li>
            );
          })}
        </ul>
        {error && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="button" onClick={accept} disabled={loading}>
            Agregar al pedido
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Vuelve a poner la elección anterior en las filas (mismo orden). */
function initialPicks(rows: ReturnType<typeof packUnitRows>, initial?: CartPackInfo): Record<string, string> {
  if (!initial?.packChoice?.length) return {};
  const pool = initial.packChoice.flatMap((c) => Array.from({ length: c.quantity }, () => c));
  const picks: Record<string, string> = {};
  for (const row of rows) {
    if (row.fixed) continue;
    const at = pool.findIndex((c) => c.slot === row.slot);
    if (at < 0) continue;
    picks[row.key] = pool[at].variantId;
    pool.splice(at, 1);
  }
  return picks;
}
