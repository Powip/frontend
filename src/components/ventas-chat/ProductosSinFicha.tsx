"use client";
import Link from "next/link";
import { useStoreProducts } from "@/hooks/useCrmStoreProducts";
import type { Sheet } from "@/types/crmContent";
import type { StoreProduct } from "@/types/crmStoreProducts";
import { formatMoney } from "./format";

export const productEditHref = (storeId: string, productId: string, tab = "ficha") =>
  `/comercial/ventas-chat/productos?tienda=${encodeURIComponent(storeId)}&editar=${encodeURIComponent(productId)}&tab=${tab}`;

/** CRM v19 (cap. 51, criterio 3): productos activos en «Productos en venta» que aún no tienen ficha. */
export function withoutSheet(list: StoreProduct[] | undefined, sheets: Sheet[] | undefined, search = ""): StoreProduct[] {
  const linked = new Set((sheets ?? []).map((s) => s.coreProductId).filter(Boolean));
  const q = search.trim().toLowerCase();
  return (list ?? []).filter(
    (p) => p.active && p.inCatalog && !linked.has(p.productId) && (!q || (p.name ?? "").toLowerCase().includes(q)),
  );
}

function StoreBlock({ storeId, storeName, sheets, search }: { storeId: string; storeName: string; sheets?: Sheet[]; search: string }) {
  const q = useStoreProducts(storeId);
  const rows = withoutSheet(q.data, sheets, search);
  if (rows.length === 0) return null;
  return (
    <>
      {rows.map((p) => (
        <li key={p.id} data-testid="sin-ficha-row" className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
          <span className="min-w-0">
            <span className="block break-words font-medium">{p.name ?? "Producto"}</span>
            <span className="block text-[11px] text-muted-foreground">
              {[storeName, p.salePrice != null ? formatMoney(p.salePrice) : null].filter(Boolean).join(" · ")}
            </span>
          </span>
          <Link
            href={productEditHref(storeId, p.productId)}
            aria-label={`Completar la ficha de ${p.name ?? "este producto"}`}
            className="shrink-0 text-xs font-medium text-primary underline"
          >
            Completar su ficha
          </Link>
        </li>
      ))}
    </>
  );
}

export default function ProductosSinFicha({
  stores,
  storeId,
  sheets,
  search,
}: {
  stores: Array<{ id: string; name: string }>;
  storeId: string;
  sheets?: Sheet[];
  search: string;
}) {
  const list = storeId ? stores.filter((s) => s.id === storeId) : stores;
  if (list.length === 0) return null;
  return (
    <section aria-labelledby="ficha-sin-ficha" className="space-y-2" data-testid="productos-sin-ficha">
      <h3 id="ficha-sin-ficha" className="text-sm font-semibold">
        En venta, sin ficha todavía
      </h3>
      <p className="text-xs text-muted-foreground">
        Están activos en Productos en venta. Completa su ficha para que la vendedora y Pau tengan qué decir.
      </p>
      <ul aria-label="Productos en venta sin ficha" className="space-y-1">
        {list.map((s) => (
          <StoreBlock key={s.id} storeId={s.id} storeName={s.name} sheets={sheets} search={search} />
        ))}
      </ul>
    </section>
  );
}
