"use client";
import { useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { errorMessage, money } from "@/components/quotations/quotationHelpers";
import { useStoreProducts } from "@/hooks/useCrmStoreProducts";
import { getCrmSalesCatalog } from "@/services/crmService";
import type { QuotationCatalogItem } from "@/types/quotations";
import type { CartLine } from "./chatQuote";
import { upsellOffers, type UpsellOffer } from "./upsellOffers";

interface Props {
  storeId: string;
  inventoryId: string;
  cart: CartLine[];
  setCart: (update: (prev: CartLine[]) => CartLine[]) => void;
}

/**
 * «Ofrece además (upsell)» del pedido (CRM v16, 17.1): lo que la tienda configuró en
 * «Productos en venta» para los productos del carrito, con su precio llevándolo junto.
 */
export default function UpsellBox({ storeId, inventoryId, cart, setCart }: Props) {
  const productsQ = useStoreProducts(storeId || null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ productId: string; text: string } | null>(null);
  const [variants, setVariants] = useState<{ offer: UpsellOffer; items: QuotationCatalogItem[] } | null>(null);
  const offers = upsellOffers(productsQ.data ?? [], cart);
  if (!offers.length) return null;

  const addLine = (offer: UpsellOffer, item: QuotationCatalogItem) => {
    setCart((prev) => {
      if (prev.some((l) => l.productVariantId === item.productVariantId)) return prev;
      return [
        ...prev,
        {
          productVariantId: item.productVariantId,
          productId: item.productId,
          name: item.name,
          variant: item.variant ?? "",
          sku: item.sku ?? "",
          imageUrl: item.imageUrl,
          unitPrice: offer.price ?? Number(item.unitPrice),
          quantity: 1,
          stock: item.stockAvailable ?? 0,
        },
      ];
    });
    setVariants(null);
  };

  const pick = async (offer: UpsellOffer) => {
    if (!inventoryId) {
      setError({ productId: offer.productId, text: "Elige un almacén primero." });
      return;
    }
    setBusy(offer.productId);
    setError(null);
    try {
      // El catálogo del chat busca por texto; se filtra por el producto exacto.
      const items = await getCrmSalesCatalog({ storeId, inventoryId, search: offer.name, page: 1, limit: 30 });
      const mine = (Array.isArray(items) ? items : []).filter(
        (i) => i.productId?.toLowerCase() === offer.productId.toLowerCase() && (i.stockAvailable ?? 0) > 0,
      );
      if (!mine.length) setError({ productId: offer.productId, text: "Sin stock en este almacén." });
      else if (mine.length === 1) addLine(offer, mine[0]);
      else setVariants({ offer, items: mine });
    } catch (e) {
      setError({ productId: offer.productId, text: errorMessage(e, "No se pudo cargar el producto.") });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-label="Ofrece además (upsell)" className="space-y-1.5 rounded-md border p-2" data-testid="upsell-box">
      <p className="flex items-center gap-1 text-sm font-semibold">
        <Plus className="h-4 w-4 text-primary" aria-hidden />
        Ofrece además (upsell)
      </p>
      <ul className="space-y-1.5">
        {offers.map((o) => (
          <li key={o.productId} className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 text-sm">
                <p className="break-words font-medium">{o.name}</p>
                <p className="text-xs text-muted-foreground">
                  {o.storePrice !== null && o.price !== null && o.storePrice !== o.price && (
                    <span className="mr-1 line-through">{money(o.storePrice)}</span>
                  )}
                  {o.price !== null && <span className="font-semibold text-foreground">{money(o.price)}</span>} llevándolo
                  con {o.withName}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy !== null}
                aria-label={`Agregar ${o.name}`}
                onClick={() => pick(o)}
              >
                {busy === o.productId ? <Loader2 className="animate-spin" /> : <Plus />}
                Agregar
              </Button>
            </div>
            {variants?.offer.productId === o.productId && (
              <div className="flex flex-wrap gap-1" role="group" aria-label={`Variantes de ${o.name}`}>
                {variants.items.map((v) => (
                  <Button key={v.productVariantId} type="button" size="sm" variant="secondary" onClick={() => addLine(o, v)}>
                    {v.variant || v.sku || "Variante"} · {v.stockAvailable} disp.
                  </Button>
                ))}
              </div>
            )}
            {error?.productId === o.productId && (
              <p role="alert" className="text-xs text-destructive">
                {error.text}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
