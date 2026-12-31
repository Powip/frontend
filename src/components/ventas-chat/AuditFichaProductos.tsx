"use client";
import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { useCompleteness } from "@/hooks/useCrmSaleProduct";
import { useStoreProducts } from "@/hooks/useCrmStoreProducts";
import type { CompletenessKey, CompletenessRow } from "@/types/crmSaleProduct";
import { MISSING_TAB } from "./ProductFichaTabs";

/** Columnas de «Ficha de cada producto», en el orden del mockup v19. */
export const FICHA_COLUMNS: [CompletenessKey, string][] = [
  ["venta", "Venta"],
  ["guion", "Guion"],
  ["objeciones", "Objeciones"],
  ["manual", "Manual"],
  ["material", "Material"],
  ["ficha", "Ficha"],
  ["seguimiento", "Seguimiento"],
];

export function fichaCellText(row: CompletenessRow, key: CompletenessKey): string {
  const d = row.detail;
  if (key === "manual") return `${d.manual.done}/${d.manual.need}`;
  return String(d[key]);
}

const TONE: Record<CompletenessRow["tone"], string> = {
  green: "text-emerald-700 dark:text-emerald-400",
  amber: "text-amber-700 dark:text-amber-400",
  red: "text-red-700 dark:text-red-400",
};

function StoreRows({ storeId, storeName }: { storeId: string; storeName: string }) {
  const comp = useCompleteness(storeId);
  const list = useStoreProducts(storeId);
  const names = new Map((list.data ?? []).map((p) => [p.productId.toLowerCase(), p.name]));
  const rows = comp.data ?? [];
  if (comp.isError) {
    return (
      <TableRow>
        <TableCell colSpan={FICHA_COLUMNS.length + 2} className="text-sm text-muted-foreground">
          {storeName}: no se pudo leer la ficha de sus productos.
        </TableCell>
      </TableRow>
    );
  }
  return (
    <>
      {rows.map((r) => (
        <TableRow key={`${storeId}-${r.productId}`} data-testid="ficha-producto-row">
          <TableCell>
            <p className="font-medium">{names.get(r.productId.toLowerCase()) ?? "Producto"}</p>
            <p className="text-xs text-muted-foreground">{storeName}</p>
          </TableCell>
          {FICHA_COLUMNS.map(([key, label]) => {
            const ok = !r.missing.includes(key);
            const text = fichaCellText(r, key);
            return (
              <TableCell key={key} className="text-center">
                <Link
                  href={`/comercial/ventas-chat/productos?tienda=${encodeURIComponent(storeId)}&editar=${encodeURIComponent(r.productId)}&tab=${MISSING_TAB[key]}`}
                  aria-label={`${label}: ${text}${ok ? "" : " (falta)"}`}
                  className={cn(
                    "inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold",
                    ok
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                      : "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
                  )}
                >
                  {ok ? "✓ " : ""}
                  {text}
                </Link>
              </TableCell>
            );
          })}
          <TableCell className={cn("text-right font-semibold tabular-nums", TONE[r.tone])}>{r.percent} %</TableCell>
        </TableRow>
      ))}
    </>
  );
}

/** CRM v19 (mockup, Auditoría): «Ficha de cada producto» lee la misma ficha que Productos en venta. */
export default function AuditFichaProductos({ stores, storeId }: { stores: { id: string; name: string }[]; storeId: string }) {
  const shown = storeId ? stores.filter((s) => s.id === storeId) : stores;
  if (!shown.length) return null;
  return (
    <section aria-labelledby="audit-ficha" className="space-y-2 rounded-md border bg-card p-4" data-testid="audit-ficha">
      <div>
        <h2 id="audit-ficha" className="text-base font-semibold">
          Ficha de cada producto
        </h2>
        <p className="text-sm text-muted-foreground">Lo que le falta a cada producto en venta. Toca una casilla para completarla.</p>
      </div>
      <div className="min-w-0 overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Producto</TableHead>
              {FICHA_COLUMNS.map(([key, label]) => (
                <TableHead key={key} className="text-center">
                  {label}
                </TableHead>
              ))}
              <TableHead className="text-right">Lista</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((s) => (
              <StoreRows key={s.id} storeId={s.id} storeName={s.name} />
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
