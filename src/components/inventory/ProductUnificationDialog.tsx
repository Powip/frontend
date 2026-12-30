"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeft, ArrowRight, Loader2, Search } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { getReconciliationTaskErrorMessage } from "@/services/reconciliationTask.service";
import {
  createProductUnification,
  previewProductUnification,
  searchUnificationProducts,
  type ProductSearchResult,
  type ProductUnificationPreview,
  type UnificationVariantSnapshot,
} from "@/services/unification.service";
import { ProductThumb } from "@/components/catalog/CatalogBadges";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { MissingAttributesConfirm } from "./MissingAttributesConfirm";
import { archivedText, attributeSignature, onlyOneHasAttributes, variantDisplayLabel } from "./unificationRules";

// «Unir producto completo»: dos productos repetidos de una sola vez. El servidor empareja las variantes por talla, color y
// demás opciones; aquí se corrige lo que falte y se confirma. Se unen todas las parejas elegidas o ninguna.

const skuOf = (variant: UnificationVariantSnapshot) => variant.company_sku || variant.sku || "Sin SKU";
const variantsText = (n: number) => `${n} ${n === 1 ? "variante" : "variantes"}`;

function ProductPicker({ title, picked, onPick }: { title: string; picked: ProductSearchResult | null; onPick: (product: ProductSearchResult | null) => void }) {
  const { auth } = useAuth();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const search = useQuery({
    queryKey: ["unification-product-search", auth?.company?.id, query],
    queryFn: () => searchUnificationProducts(query),
    enabled: query.length >= 2 && !picked,
    staleTime: 30_000,
  });

  if (picked) {
    return (
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">{title}</p>
        <div className="flex items-center gap-3 rounded-md border p-3">
          <ProductThumb src={picked.image_url} name={picked.name} size={48} />
          <div className="min-w-0 text-sm">
            <p className="font-medium">{picked.name}</p>
            <p className="text-xs text-muted-foreground">{variantsText(picked.variants)}</p>
          </div>
        </div>
        <Button type="button" variant="ghost" size="sm" aria-label={`Cambiar ${title}`} onClick={() => onPick(null)}>Cambiar</Button>
      </div>
    );
  }
  const results = search.data ?? [];
  const message = query.length < 2
    ? "Escribe al menos 2 caracteres para buscar."
    : search.isError
      ? getReconciliationTaskErrorMessage(search.error, "No se pudieron buscar productos")
      : search.isFetching
        ? "Buscando…"
        : results.length === 0 ? "No se encontraron productos." : null;
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-primary">{title}</p>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input aria-label={`Buscar ${title}`} placeholder="Buscar por nombre o SKU…" className="pl-9" maxLength={100} value={text} onChange={(event) => setText(event.target.value)} />
      </div>
      <div className="max-h-60 overflow-auto rounded-md border">
        {message ? <p className="px-3 py-6 text-center text-xs italic text-muted-foreground">{message}</p> : results.map((product) => (
          <button
            key={product.product_id}
            type="button"
            className="flex w-full flex-col items-start gap-0.5 border-b px-3 py-2 text-left last:border-b-0 hover:bg-primary/5"
            onClick={() => onPick(product)}
          >
            <span className="text-sm font-medium">{product.name}</span>
            <span className="text-[11px] text-muted-foreground">
              {product.company_sku ? `SKU: ${product.company_sku} · ` : ""}{variantsText(product.variants)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Variantes madre que se ofrecen para una fila: libres y con las mismas opciones, o una de las dos sin ninguna. */
function choicesFor(preview: ProductUnificationPreview, origin: UnificationVariantSnapshot, chosen: Record<string, string>) {
  const taken = new Set(Object.entries(chosen).filter(([id]) => id !== origin.variant_id).map(([, target]) => target));
  return preview.target_variants.filter((target) =>
    !taken.has(target.variant_id) &&
    (attributeSignature(target.attribute_values) === attributeSignature(origin.attribute_values) ||
      onlyOneHasAttributes(origin.attribute_values, target.attribute_values)));
}

export interface ProductUnificationDialogProps {
  open: boolean;
  onClose: () => void;
  onUnified: () => void | Promise<void>;
}

export function ProductUnificationDialog({ open, onClose, onUnified }: ProductUnificationDialogProps) {
  const { auth } = useAuth();
  const [target, setTarget] = useState<ProductSearchResult | null>(null);
  const [origin, setOrigin] = useState<ProductSearchResult | null>(null);
  const [reviewing, setReviewing] = useState(false);
  /** Lo que la persona cambió sobre la propuesta: variante que se une → madre ("" = no unir). */
  const [changes, setChanges] = useState<Record<string, string>>({});
  const [stockMode, setStockMode] = useState<"winner" | "sum" | null>(null);
  const [missingConfirmed, setMissingConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const sameProduct = Boolean(origin && target && origin.product_id === target.product_id);
  const previewQuery = useQuery({
    queryKey: ["unification-product-preview", auth?.company?.id, origin?.product_id, target?.product_id],
    queryFn: () => previewProductUnification(origin!.product_id, target!.product_id),
    enabled: reviewing && Boolean(origin && target),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const preview = previewQuery.data;

  const chosen: Record<string, string> = {};
  for (const pair of preview?.pairs ?? []) {
    const id = changes[pair.origin.variant_id] ?? pair.target_variant_id ?? "";
    if (id) chosen[pair.origin.variant_id] = id;
  }
  const targetById = new Map((preview?.target_variants ?? []).map((variant) => [variant.variant_id, variant]));
  const selected = (preview?.pairs ?? []).filter((pair) => chosen[pair.origin.variant_id]);
  const needsMissingConfirm = selected.some((pair) =>
    onlyOneHasAttributes(pair.origin.attribute_values, targetById.get(chosen[pair.origin.variant_id])?.attribute_values));
  const blocked = selected.some((pair) => pair.blockers.length > 0);
  const remaining = (preview?.pairs.length ?? 0) - selected.length;
  const canApply = selected.length > 0 && stockMode !== null && !blocked && (!needsMissingConfirm || missingConfirmed) && !submitting;

  const back = () => {
    setReviewing(false);
    setChanges({});
    setStockMode(null);
    setMissingConfirmed(false);
    setServerError(null);
  };
  const close = () => {
    if (!submitting) onClose();
  };

  const submit = async () => {
    if (!preview || !canApply || !stockMode) return;
    setSubmitting(true);
    setServerError(null);
    try {
      const result = await createProductUnification({
        originProductId: preview.origin.product_id,
        targetProductId: preview.target.product_id,
        stockMode,
        pairs: selected.map((pair) => ({ originVariantId: pair.origin.variant_id, targetVariantId: chosen[pair.origin.variant_id] })),
        ...(needsMissingConfirm ? { allowMissingAttributes: true } : {}),
      });
      toast.success(
        `${variantsText(result.unified)} de «${preview.origin.name}» se ${result.unified === 1 ? "unió" : "unieron"} a «${preview.target.name}».${archivedText(result.archived_products)}`,
      );
      await onUnified();
      onClose();
    } catch (error) {
      const message = getReconciliationTaskErrorMessage(error, "No se pudo unir el producto. Intenta de nuevo.");
      setServerError(message);
      toast.error(message);
      // Algo cambió desde la vista previa: se vuelve a leer para mostrar los motivos en su fila.
      void previewQuery.refetch();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) close(); }}>
      <DialogContent className="flex max-h-[90vh] w-[95vw] max-w-4xl flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
        <DialogHeader className="border-b px-6 py-4 text-left">
          <DialogTitle>Unir producto completo</DialogTitle>
          <DialogDescription>
            Para un producto cargado dos veces: une todas sus variantes de una sola vez, emparejadas por talla, color y demás opciones.
          </DialogDescription>
          <p className="pt-1 text-xs font-medium text-muted-foreground">
            {reviewing ? "Paso 2 de 2 · Revisa las parejas y confirma" : "Paso 1 de 2 · Elige los dos productos"}
          </p>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
          {!reviewing ? (
            <>
              <div className="grid gap-4 md:grid-cols-2">
                <ProductPicker title="producto madre (se queda)" picked={target} onPick={setTarget} />
                <ProductPicker title="producto que se une" picked={origin} onPick={setOrigin} />
              </div>
              {sameProduct ? <p role="alert" className="text-xs font-medium text-destructive">Elegiste el mismo producto en los dos lados.</p> : null}
            </>
          ) : previewQuery.isError ? (
            <p role="alert" className="rounded-md border border-destructive/40 px-3 py-2 text-sm text-destructive">
              {getReconciliationTaskErrorMessage(previewQuery.error, "No se pudo preparar la vista previa. Intenta de nuevo.")}
            </p>
          ) : !preview ? (
            <p className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Buscando las parejas…</p>
          ) : (
            <>
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Se une · {preview.origin.name}</th>
                      <th className="px-3 py-2 font-medium">Se queda · {preview.target.name}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.pairs.map((pair) => (
                      <tr key={pair.origin.variant_id} className="border-t align-top">
                        <td className="px-3 py-2">
                          <p>{variantDisplayLabel(pair.origin.attribute_values)}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">{skuOf(pair.origin)}</p>
                          {pair.blockers.map((reason) => (
                            <p key={reason} className="mt-1 flex items-start gap-1 text-xs text-destructive">
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> No se puede unir ahora: {reason}.
                            </p>
                          ))}
                        </td>
                        <td className="px-3 py-2">
                          <select
                            aria-label={`Pareja de ${skuOf(pair.origin)}`}
                            className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                            value={chosen[pair.origin.variant_id] ?? ""}
                            onChange={(event) => {
                              setChanges((prev) => ({ ...prev, [pair.origin.variant_id]: event.target.value }));
                              setMissingConfirmed(false);
                            }}
                          >
                            <option value="">No unir</option>
                            {choicesFor(preview, pair.origin, chosen).map((variant) => (
                              <option key={variant.variant_id} value={variant.variant_id}>
                                {variantDisplayLabel(variant.attribute_values)} · {skuOf(variant)}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-semibold">¿Con qué stock quedan las que se quedan?</legend>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input type="radio" name="product-unification-stock" className="h-4 w-4 accent-primary" checked={stockMode === "winner"} onChange={() => setStockMode("winner")} />
                  Quedarse con el stock de la madre
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input type="radio" name="product-unification-stock" className="h-4 w-4 accent-primary" checked={stockMode === "sum"} onChange={() => setStockMode("sum")} />
                  Sumar ambos
                </label>
              </fieldset>

              {needsMissingConfirm ? <MissingAttributesConfirm checked={missingConfirmed} onChange={setMissingConfirmed} /> : null}
              <div className="space-y-1 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-muted-foreground">
                <p className="text-sm font-semibold text-destructive">Esta unión no se puede deshacer.</p>
                <p>Los pedidos abiertos, pagados o no, y sus reservas pasan a la variante que se queda.</p>
                <p>
                  {remaining > 0
                    ? `${variantsText(remaining)} se ${remaining === 1 ? "queda" : "quedan"} en «${preview.origin.name}».`
                    : `«${preview.origin.name}» se queda sin variantes y se archiva solo.`}
                </p>
              </div>
              {serverError ? <p role="alert" className="rounded-md border border-destructive/40 px-3 py-2 text-sm font-medium text-destructive">{serverError}</p> : null}
            </>
          )}
        </div>

        <DialogFooter className="border-t bg-muted/30 px-6 py-3">
          {reviewing ? (
            <>
              <Button type="button" variant="outline" disabled={submitting} onClick={back}><ArrowLeft className="mr-1 h-4 w-4" /> Volver</Button>
              <Button type="button" variant="destructive" disabled={!canApply} onClick={() => void submit()}>
                {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Unir {variantsText(selected.length)}
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={close}>Cancelar</Button>
              <Button type="button" disabled={!origin || !target || sameProduct} onClick={() => setReviewing(true)}>
                Continuar <ArrowRight className="ml-1 h-4 w-4" />
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
