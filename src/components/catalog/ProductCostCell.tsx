"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { warehouseErrorMessage } from "@/components/forms/warehouseUi";
import { formatMoney } from "@/lib/money";
import {
  costChanges,
  costDraft,
  costVariantLabel,
  costVariants,
  isCostEditable,
  isPack,
  productCostSummary,
  type CostChange,
} from "@/lib/catalog/productCost";
import { updateVariantPriceBase, type BusinessProduct } from "@/services/businessProductsService";

type Step = "closed" | "edit" | "review" | "confirm";

interface Props {
  product: BusinessProduct;
  /** Cada variante guardada (la lista se actualiza sin volver a pedir el catálogo). */
  onSaved: (productId: string, variantId: string, priceBase: number) => void;
}

/**
 * Precio costo en el listado de /productos (solo Administrador). Un clic (o Enter) abre el editor con el costo de
 * cada variante, tenga costo o no; guardar pide doble confirmación (paso 1: qué cambia, de cuánto a cuánto; paso 2:
 * «Confirmar y guardar») y manda `PATCH /product-variant/:id` con `{ priceBase }` solo de las variantes que cambiaron.
 * Un pack no guarda costo (se calcula con el de sus componentes): el clic explica dónde se cambia.
 */
export default function ProductCostCell({ product, onSaved }: Props) {
  const variants = costVariants(product.variants);
  const summary = productCostSummary(product);
  const editable = isCostEditable(product);
  const [step, setStep] = useState<Step>("closed");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<CostChange[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { changes, invalid } = costChanges(variants, drafts);

  const text =
    summary.kind === "none" ? "—"
      : summary.kind === "range" ? `${formatMoney(summary.min)} – ${formatMoney(summary.max)}`
        : summary.value > 0 ? formatMoney(summary.value) : "Sin costo";
  const missing = summary.kind === "single" && summary.value === 0;
  // Resalta al pasar el mouse: es un campo que se edita con un clic.
  const fieldClass = "group -mx-2 inline-flex cursor-pointer select-none items-center gap-1.5 rounded-md border border-transparent px-2 py-1 tabular-nums transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:border-primary/60 data-[state=open]:bg-primary/10";
  const pencilClass = "h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-40 transition-opacity group-hover:text-primary group-hover:opacity-100";

  if (isPack(product)) {
    return (
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" aria-label={`Precio costo de ${product.name}: calculado con sus componentes`} className={`${fieldClass} text-muted-foreground`}>
            Calculado
            <Pencil aria-hidden className={pencilClass} />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-72 space-y-2 text-sm">
          <p className="font-medium">El costo de un pack se calcula solo</p>
          <p className="text-muted-foreground">Es la suma del costo de sus componentes: para cambiarlo, cambia el costo de cada producto del pack.</p>
          <Link href="/packs-promos?tab=packs" className="inline-block text-sm font-medium text-primary hover:underline">Ver packs</Link>
        </PopoverContent>
      </Popover>
    );
  }

  if (!editable) {
    return <span className="text-muted-foreground" title="Este producto no tiene variantes para cargarle costo.">—</span>;
  }

  const openEditor = () => {
    setDrafts(Object.fromEntries(variants.map((variant) => [variant.id, costDraft(variant)])));
    setError(null);
    setStep("edit");
  };
  const close = () => {
    if (saving) return;
    setStep("closed");
    setPending([]);
    setError(null);
  };
  const review = (event: FormEvent) => {
    event.preventDefault();
    if (changes.length === 0 || invalid.length > 0) return;
    setPending(changes);
    setStep("review");
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    const failed: CostChange[] = [];
    let firstError: string | null = null;
    for (const change of pending) {
      try {
        const saved = await updateVariantPriceBase(change.variantId, change.next);
        onSaved(product.id, change.variantId, saved);
      } catch (failure) {
        failed.push(change);
        firstError ??= warehouseErrorMessage(failure, "No se pudo guardar el precio costo. Inténtalo de nuevo.");
      }
    }
    setSaving(false);
    if (failed.length === 0) {
      toast.success(pending.length === 1 ? "Precio costo guardado" : `Precio costo guardado en ${pending.length} variantes`);
      setStep("closed");
      setPending([]);
      return;
    }
    const savedCount = pending.length - failed.length;
    setPending(failed);
    setError(
      `${savedCount > 0 ? `Se guardaron ${savedCount}; ` : ""}no se pudo guardar ${failed.map((change) => change.label).join(", ")}: ${firstError}`,
    );
  };

  return (
    <>
      <Popover open={step === "edit"} onOpenChange={(open) => { if (open) openEditor(); else if (step === "edit") close(); }}>
        <PopoverTrigger asChild>
          <button
            type="button"
            title="Clic para editar el precio costo"
            aria-label={`Precio costo de ${product.name}: ${text}. Clic para editar`}
            className={`${fieldClass} ${missing ? "text-amber-700 dark:text-amber-400" : ""}`}
          >
            {text}
            <Pencil aria-hidden className={pencilClass} />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80">
          <form onSubmit={review} className="space-y-3" aria-label={`Editar precio costo de ${product.name}`}>
            <div>
              <p className="text-sm font-medium">Precio costo</p>
              <p className="truncate text-xs text-muted-foreground" title={product.name}>{product.name}</p>
            </div>
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {variants.map((variant, index) => {
                const id = `cost-${product.id}-${variant.id}`;
                const label = costVariantLabel(variant, index, variants.length);
                const wrong = invalid.includes(variant.id);
                return (
                  <div key={variant.id} className="flex items-center justify-between gap-2">
                    <Label htmlFor={id} className="min-w-0 flex-1 truncate text-xs font-normal" title={label}>{label}</Label>
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-muted-foreground">S/</span>
                      <Input
                        id={id}
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="0.00"
                        className="h-8 w-28 text-right tabular-nums"
                        value={drafts[variant.id] ?? ""}
                        aria-invalid={wrong || undefined}
                        onChange={(event) => setDrafts((current) => ({ ...current, [variant.id]: event.target.value }))}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            {invalid.length > 0 ? <p className="text-xs text-destructive">Escribe un número mayor a 0, con hasta 2 decimales.</p> : null}
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={close}>Cancelar</Button>
              <Button type="submit" size="sm" disabled={changes.length === 0 || invalid.length > 0}>Guardar</Button>
            </div>
          </form>
        </PopoverContent>
      </Popover>

      <AlertDialog open={step === "review" || step === "confirm"} onOpenChange={(open) => { if (!open) close(); }}>
        <AlertDialogContent>
          {step === "review" ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>¿Cambiar el precio costo?</AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-2 text-sm">
                    <p>Vas a cambiar el precio costo de <strong>{product.name}</strong>:</p>
                    <ul className="space-y-1">
                      {pending.map((change) => (
                        <li key={change.variantId} className="flex flex-wrap items-baseline justify-between gap-2 rounded-md bg-muted/50 px-3 py-1.5">
                          <span className="text-foreground">{change.label}</span>
                          <span className="tabular-nums">
                            {change.previous > 0 ? formatMoney(change.previous) : "Sin costo"} → <strong className="text-foreground">{formatMoney(change.next)}</strong>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <Button onClick={() => setStep("confirm")}>Sí, cambiar</Button>
              </AlertDialogFooter>
            </>
          ) : (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>¿Seguro que quieres guardar?</AlertDialogTitle>
                <AlertDialogDescription>
                  Confirma el precio costo nuevo de {pending.length === 1 ? "1 variante" : `${pending.length} variantes`} de {product.name}. Se guarda al instante y reemplaza el costo actual.
                </AlertDialogDescription>
              </AlertDialogHeader>
              {error ? (
                <div role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
                  {error}
                </div>
              ) : null}
              <AlertDialogFooter>
                <Button variant="outline" disabled={saving} onClick={() => { setStep("review"); setError(null); }}>Volver</Button>
                <AlertDialogCancel disabled={saving}>Cancelar</AlertDialogCancel>
                <AlertDialogAction
                  disabled={saving}
                  onClick={(event) => {
                    // Radix cierra el diálogo al hacer clic: queda abierto hasta que responde el servidor.
                    event.preventDefault();
                    void save();
                  }}
                >
                  {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Guardando...</> : error ? "Reintentar" : "Confirmar y guardar"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
