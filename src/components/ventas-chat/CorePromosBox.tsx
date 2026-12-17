"use client";
import { useEffect } from "react";
import { Flag } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { money } from "@/components/quotations/quotationHelpers";
import { useStoreProducts, useStorePromos } from "@/hooks/useCrmStoreProducts";
import type { CartLine } from "./chatQuote";
import {
  PRICE_RULE_FOOTER,
  applyPromo,
  dropBrokenPromos,
  promoMatches,
  type PromoMatch,
} from "./corePromos";

interface Props {
  storeId: string;
  cart: CartLine[];
  setCart: (update: (prev: CartLine[]) => CartLine[]) => void;
}

/**
 * «Promos vigentes (Core)» del pedido (CRM v16, 17.2): las promociones de Core con el canal
 * POWIP CRM que tocan al carrito. «Aplicar» cambia el precio según la regla de la tienda.
 */
export default function CorePromosBox({ storeId, cart, setCart }: Props) {
  const promosQ = useStorePromos(storeId || null);
  const productsQ = useStoreProducts(storeId || null);
  const promos = promosQ.data?.promos;
  const rule = promosQ.data?.priceRule ?? "menor";

  // Si la vendedora baja la cantidad o quita una línea, la promo deja de valer.
  useEffect(() => {
    if (!promos) return;
    setCart((prev) => dropBrokenPromos(promos, prev));
  }, [promos, cart, setCart]);

  const matches = promos ? promoMatches(promos, cart) : [];
  if (!matches.length) return null;

  const apply = (m: PromoMatch) => {
    const r = applyPromo(m, cart, productsQ.data ?? [], rule);
    setCart(() => r.cart);
    toast.success(
      r.used === "promo" && r.unit !== null
        ? `Promo aplicada: ${money(r.unit)} c/u`
        : rule === "pauta"
          ? "Se mantiene el precio de pauta"
          : "Se mantiene el precio de pauta (es menor)",
    );
  };

  return (
    <section
      aria-label="Promos vigentes (Core)"
      className="space-y-1.5 rounded-md border p-2"
      data-testid="core-promos-box"
    >
      <p className="flex items-center gap-1 text-sm font-semibold">
        <Flag className="h-4 w-4 text-primary" aria-hidden />
        Promos vigentes (Core)
      </p>
      <ul className="space-y-1.5">
        {matches.map((m) => (
          <li
            key={m.promo.id}
            className="flex items-center justify-between gap-2"
          >
            <div className="min-w-0 text-sm">
              <p className="break-words font-medium">{m.promo.name}</p>
              <p className="text-xs text-muted-foreground">
                {[m.promo.rule, m.promo.detail].filter(Boolean).join(" · ")}
                {m.promo.combinable ? "" : " · no se combina"}
              </p>
            </div>
            {m.applied ? (
              <Badge variant="success" className="shrink-0">
                Aplicada
              </Badge>
            ) : m.ready ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="shrink-0"
                aria-label={`Aplicar ${m.promo.name}`}
                onClick={() => apply(m)}
              >
                Aplicar
              </Button>
            ) : (
              <span className="shrink-0 text-xs text-muted-foreground">
                {m.promo.minQty ? `Desde ${m.promo.minQty} u.` : ""}
              </span>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        Regla: {PRICE_RULE_FOOTER[rule]}
      </p>
    </section>
  );
}
