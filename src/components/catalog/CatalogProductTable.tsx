"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMoney } from "@/lib/money";
import { categoryPath, type CatalogCategoryNode } from "@/lib/catalog/categoryTree";
import { hasSkuConflict, liveVariants, productChannel, productKind, visibleProductSku } from "@/lib/catalog/catalogProducts";
import type { ProductChannelStates } from "@/lib/catalog/productChannels";
import { ProductChannelStrip } from "./ChannelIcons";
import ProductCostCell from "./ProductCostCell";
import type { AverageCosts } from "@/lib/catalog/productCost";
import type { VariantCostInput } from "@/services/purchasesService";
import type { BusinessProduct } from "@/services/businessProductsService";
import { ChannelBadge, KindBadge, ProductThumb, SkuConflictBadge, StatusBadge } from "./CatalogBadges";

/** En pantallas chicas quedan producto, disponible, precio y estado; lo demás está en la ficha. */
const MEDIUM = "hidden md:table-cell";
const WIDE = "hidden lg:table-cell";

export const productFichaHref = (productId: string) => `/productos/${encodeURIComponent(productId)}`;

/**
 * FEAT-24 H4 (H4-D11) — tabla del catálogo (mockup `vCatProductos`): foto, nombre y SKU base, marca,
 * categoría propia, tipo, origen, variantes, disponible, precio en soles y estado. Sin almacén ni «$».
 * FEAT-32 M2 (§7.1): «Canal» pasa a «Origen» y, con `channelStates`, se suma «Canales» y «Varía por canal».
 * FEAT-32 M3 (§7.1): con `promoTags`, la etiqueta de la campaña activa bajo el precio.
 * `leadingHead`/`leadingCell` dejan una columna al inicio para quien la necesite (p. ej. selección).
 * Con `onCostSaved` (solo Administrador), «Precio costo» editable con un clic y doble confirmación.
 */
export default function CatalogProductTable({
  products,
  brandNames,
  categoryTree,
  availableByProduct,
  availableState = "ready",
  leadingHead,
  leadingCell,
  channelStates,
  promoTags,
  averageCosts,
  onCostSaved,
}: {
  products: BusinessProduct[];
  brandNames: Map<string, string>;
  categoryTree: CatalogCategoryNode[];
  availableByProduct: Map<string, number>;
  /** El stock llega aparte de los productos: mientras tanto (o si falla) «Disponible» no muestra un 0 que no es. */
  availableState?: "ready" | "loading" | "error";
  leadingHead?: ReactNode;
  leadingCell?: (product: BusinessProduct) => ReactNode;
  /** FEAT-32 M2 — estado en los canales de POWIP; sin él no se muestra la columna Canales. */
  channelStates?: (productId: string) => ProductChannelStates;
  /** FEAT-32 M3 — «Cyber Wow −20%» de las campañas activas del producto en el alcance. */
  promoTags?: (productId: string) => string[];
  /** Costo promedio de las variantes que se ven. Sin él, está cargando; `"error"` si no se pudo leer. */
  averageCosts?: AverageCosts | "error";
  /** Muestra la columna «Precio costo» editable; avisa los costos guardados. Sin él, la columna no aparece. */
  onCostSaved?: (items: VariantCostInput[]) => void;
}) {
  const columns = 10 + (leadingHead ? 1 : 0) + (channelStates ? 1 : 0) + (onCostSaved ? 1 : 0);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {leadingHead ? <TableHead className="w-10">{leadingHead}</TableHead> : null}
          <TableHead>Producto · SKU base</TableHead>
          <TableHead className={WIDE}>Marca</TableHead>
          <TableHead className={WIDE}>Categoría</TableHead>
          <TableHead className={WIDE}>Tipo</TableHead>
          <TableHead className={MEDIUM}>Origen</TableHead>
          {channelStates ? <TableHead className={MEDIUM}>Canales</TableHead> : null}
          <TableHead className={`text-right ${MEDIUM}`}>Variantes</TableHead>
          <TableHead className="text-right">Disponible</TableHead>
          <TableHead className="text-right">Precio</TableHead>
          {onCostSaved ? <TableHead className="text-right">Precio costo</TableHead> : null}
          <TableHead>Estado</TableHead>
          <TableHead className="text-right">Acciones</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {products.map((product) => {
          const available = availableByProduct.get(product.id) ?? 0;
          const category = product.categoryId || product.category?.id ? categoryPath(categoryTree, product.categoryId ?? product.category?.id) ?? product.category?.name ?? null : null;
          const brand = product.brandId ? brandNames.get(product.brandId) : undefined;
          const states = channelStates ? channelStates(product.id) : null;
          return (
            <TableRow key={product.id}>
              {leadingCell ? <TableCell>{leadingCell(product)}</TableCell> : null}
              <TableCell>
                <Link href={productFichaHref(product.id)} className="flex items-center gap-3 hover:underline">
                  <ProductThumb src={product.imageUrl} name={product.name} />
                  <span className="min-w-0">
                    <span title={product.name} className="line-clamp-2 min-w-36 max-w-72 whitespace-normal font-medium">{product.name}</span>
                    <span className="flex flex-wrap items-center gap-1 font-mono text-xs text-muted-foreground">{visibleProductSku(product)}{hasSkuConflict(product) ? <SkuConflictBadge /> : null}</span>
                  </span>
                </Link>
              </TableCell>
              <TableCell className={WIDE}>{brand ?? <span className="text-muted-foreground">Sin marca</span>}</TableCell>
              <TableCell className={WIDE}>{category ?? <span className="text-muted-foreground">Sin categoría</span>}</TableCell>
              <TableCell className={WIDE}><KindBadge kind={productKind(product)} /></TableCell>
              <TableCell className={MEDIUM}><ChannelBadge source={product.externalSource} /></TableCell>
              {channelStates ? (
                <TableCell className={MEDIUM}><ProductChannelStrip states={states!} fromShopify={productChannel(product.externalSource) === "shopify"} /></TableCell>
              ) : null}
              <TableCell className={`text-right tabular-nums ${MEDIUM}`}>{liveVariants(product.variants).length}</TableCell>
              {availableState === "ready" ? (
                <TableCell className={`text-right tabular-nums font-medium ${available <= 0 ? "text-red-600" : ""}`}>{available}</TableCell>
              ) : availableState === "loading" ? (
                <TableCell><Skeleton role="img" aria-label="Cargando disponible" className="ml-auto h-4 w-8" /></TableCell>
              ) : (
                <TableCell className="text-right text-muted-foreground" title="No se pudo cargar el stock">—</TableCell>
              )}
              <TableCell className="text-right tabular-nums">
                {formatMoney(product.priceVta)}
                {states?.variesByChannel ? <small className="block text-[11px] font-medium text-[#027778]">Varía por canal</small> : null}
                {(promoTags?.(product.id) ?? []).map((tag) => (
                  <small key={tag} className="mt-0.5 block">
                    <span className="inline-block whitespace-nowrap rounded-full bg-[#fde7f1] px-2 py-0.5 text-[11px] font-semibold text-[#a3185a] dark:bg-pink-950/50 dark:text-pink-200">{tag}</span>
                  </small>
                ))}
              </TableCell>
              {onCostSaved ? <TableCell className="text-right"><ProductCostCell product={product} averageCosts={averageCosts} onSaved={onCostSaved} /></TableCell> : null}
              <TableCell><StatusBadge active={product.status !== false} /></TableCell>
              <TableCell className="text-right"><Link href={productFichaHref(product.id)} className="text-sm font-medium text-primary hover:underline">Ver ficha</Link></TableCell>
            </TableRow>
          );
        })}
        {products.length === 0 ? <TableRow><TableCell colSpan={columns} className="py-8 text-center text-muted-foreground">Sin productos con estos filtros.</TableCell></TableRow> : null}
      </TableBody>
    </Table>
  );
}
