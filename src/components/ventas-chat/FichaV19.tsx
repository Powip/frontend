"use client";
// CRM v19 (caps. 36 y 48 · estructura del mockup): en la Ficha de venta, después de objeciones,
// «Manual y guías» y «Packs, upsell y rompe visto» del producto elegido. Solo lectura: se editan en Productos en venta.
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { useByProduct, useProductManual } from "@/hooks/useCrmSaleProduct";
import type { Sheet } from "@/types/crmContent";
import { MANUAL_FIELDS } from "./ProductFichaTabs";

export function FichaManual({ productId, canEdit, storeId }: { productId: string | null; canEdit: boolean; storeId: string | null }) {
  const q = useProductManual(productId);
  if (!productId) return null;
  const m = q.data;
  const fields = MANUAL_FIELDS.filter((f) => !f.sizes || m?.hasSizes);
  return (
    <section aria-label="Manual y guías" className="space-y-2" data-testid="ficha-manual">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Manual y guías</h3>
        {m && !m.complete && <Badge variant="outline" className="border-amber-300 text-amber-800 dark:text-amber-200">Falta manual</Badge>}
      </div>
      <p className="text-xs text-muted-foreground">Para responder «cómo se usa», «qué contiene» y tallas.</p>
      {q.isLoading && <p className="text-xs text-muted-foreground">Cargando…</p>}
      {m && (
        <dl className="grid gap-2 sm:grid-cols-2">
          {fields.map((f) => (
            <div key={f.k} className="rounded-md border p-2">
              <dt className="text-xs font-medium text-muted-foreground">{f.label}</dt>
              <dd className="whitespace-pre-wrap text-sm">{m[f.k]?.trim() || "—"}</dd>
            </div>
          ))}
        </dl>
      )}
      {canEdit && storeId && (
        <Link href={`/comercial/ventas-chat/productos?tienda=${storeId}&editar=${productId}&tab=man`} className="text-xs text-primary underline">
          Editar el manual en Productos en venta
        </Link>
      )}
    </section>
  );
}

export function FichaPacksRv({ sheet }: { sheet: Sheet }) {
  const rows = useByProduct(sheet.coreProductId ? sheet.storeId ?? null : null);
  const row = rows.data?.find((r) => r.productId.toLowerCase() === (sheet.coreProductId ?? "").toLowerCase());
  const offers = sheet.offers?.trim();
  if (!offers && !row) return null;
  return (
    <section aria-label="Packs, upsell y rompe visto" className="space-y-2" data-testid="ficha-packs-rv">
      <h3 className="text-sm font-semibold">Packs, upsell y rompe visto</h3>
      <p className="text-xs text-muted-foreground">Qué ofrecer además y qué descuento toca si deja el precio en visto.</p>
      <dl className="grid gap-2 sm:grid-cols-2">
        {offers && (
          <div className="rounded-md border p-2">
            <dt className="text-xs font-medium text-muted-foreground">Packs y upsell</dt>
            <dd className="whitespace-pre-wrap text-sm">{offers}</dd>
          </div>
        )}
        {row && (
          <div className="rounded-md border p-2">
            <dt className="text-xs font-medium text-muted-foreground">Rompe visto</dt>
            <dd className="flex flex-wrap gap-1 text-sm">
              {row.rompeVisto.active && row.rompeVisto.chips.length > 0
                ? row.rompeVisto.chips.map((c) => (
                    <Badge key={c} variant="secondary">
                      {c}
                    </Badge>
                  ))
                : "Sin rompe visto activo"}
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
