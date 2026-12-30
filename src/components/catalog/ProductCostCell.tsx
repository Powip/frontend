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
import { Skeleton } from "@/components/ui/skeleton";
import { warehouseErrorMessage } from "@/components/forms/warehouseUi";
import { formatMoney, newOperationId } from "@/lib/purchaseOrders";
import {
  costChanges,
  costDraft,
  costVariantLabel,
  costVariants,
  isCostEditable,
  isPack,
  productCostSummary,
  type AverageCosts,
  type CostChange,
} from "@/lib/catalog/productCost";
import type { BusinessProduct } from "@/services/businessProductsService";
import { setVariantCosts, type VariantCostInput } from "@/services/purchasesService";

type Step = "closed" | "edit" | "review" | "confirm";

interface Props {
  product: BusinessProduct;
  /** Costo promedio por variante. Sin él, está cargando; `"error"` si no se pudo leer Inventario. */
  averageCosts: AverageCosts | "error" | undefined;
  /** Los costos ya guardados (la lista se actualiza sin volver a pedirlos). */
  onSaved: (items: VariantCostInput[]) => void;
}

/** Hasta 4 decimales, como en la ficha: el mismo costo se lee igual en las dos pantallas. */
const money = (value: number) => formatMoney(value, 4);

/**
 * Precio costo en el listado de /productos (solo Administrador): el costo promedio de Inventario, sin IGV. Si falta,
 * muestra el costo escrito al crear el producto y avisa que no está registrado. Un clic (o Enter) abre el editor con
 * el costo de cada variante, tenga costo o no; guardar pide doble confirmación (paso 1: qué cambia, de cuánto a
 * cuánto; paso 2: «Confirmar y guardar») y registra en Inventario solo las variantes que cambiaron.
 * Un pack no guarda costo (se calcula con el de sus componentes): el clic explica dónde se cambia.
 */
export default function ProductCostCell({ product, averageCosts, onSaved }: Props) {
  const variants = costVariants(product.variants);
  const [step, setStep] = useState<Step>("closed");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<CostChange[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Un operationId por cambio confirmado: reintentar no lo registra dos veces. */
  const [operationId, setOperationId] = useState("");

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

  if (!isCostEditable(product)) {
    return <span className="text-muted-foreground" title="Este producto no tiene variantes para cargarle costo.">—</span>;
  }

  if (averageCosts === undefined) return <Skeleton role="img" aria-label="Cargando costo" className="ml-auto h-4 w-16" />;

  const summary = productCostSummary(product, averageCosts);
  const hasCost = summary.kind === "single" || summary.kind === "range";
  const text =
    summary.kind === "range" ? `${money(summary.min)} – ${money(summary.max)}`
      : summary.kind === "single" ? money(summary.value) : "Sin costo";

  if (averageCosts === "error") {
    return <span className="tabular-nums text-muted-foreground" title="No se pudo leer el costo de Inventario. Recarga la página para editarlo.">{text}</span>;
  }

  // Si falta en todo el producto alcanza la frase; si es en algunas variantes, dice en cuántas.
  const notes = hasCost ? [
    summary.unregistered === variants.length ? "Sin registrar en Inventario"
      : summary.unregistered > 0 ? `${summary.unregistered} sin registrar en Inventario` : "",
    summary.missing > 0 ? `${summary.missing} sin costo` : "",
  ].filter(Boolean) : [];
  const { changes, invalid } = costChanges(variants, drafts, averageCosts);

  const openEditor = () => {
    setDrafts(Object.fromEntries(variants.map((variant) => [variant.id, costDraft(variant, averageCosts)])));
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
    setOperationId(newOperationId());
    setStep("review");
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const result = await setVariantCosts({
        items: pending.map((change) => ({ variantId: change.variantId, averageCost: change.next })),
        reason: "Carga manual desde la lista de productos",
        operationId,
      });
      onSaved(result.items);
      toast.success(pending.length === 1 ? "Precio costo guardado" : `Precio costo guardado en ${pending.length} variantes`);
      setStep("closed");
      setPending([]);
    } catch (failure) {
      setError(warehouseErrorMessage(failure, "No se pudo guardar el precio costo. Inténtalo de nuevo."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Popover open={step === "edit"} onOpenChange={(open) => { if (open) openEditor(); else if (step === "edit") close(); }}>
        <PopoverTrigger asChild>
          <button
            type="button"
            title="Clic para editar el precio costo"
            aria-label={`Precio costo de ${product.name}: ${text}. Clic para editar`}
            className={`${fieldClass} ${!hasCost ? "text-amber-700 dark:text-amber-400" : ""}`}
          >
            {text}
            <Pencil aria-hidden className={pencilClass} />
          </button>
        </PopoverTrigger>
        {notes.map((note) => <p key={note} className="text-xs text-amber-700 dark:text-amber-400">{note}</p>)}
        <PopoverContent align="end" className="w-80">
          <form onSubmit={review} className="space-y-3" aria-label={`Editar precio costo de ${product.name}`}>
            <div>
              <p className="text-sm font-medium">Precio costo sin IGV</p>
              <p className="truncate text-xs text-muted-foreground" title={product.name}>{product.name}</p>
            </div>
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {variants.map((variant, index) => {
                const id = `cost-${product.id}-${variant.id}`;
                const label = variants.length === 1 ? "Costo sin IGV" : costVariantLabel(variant, index, variants.length);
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
            {invalid.length > 0 ? <p className="text-xs text-destructive">Escribe un número mayor a 0, con hasta 4 decimales.</p> : null}
            {hasCost && summary.unregistered > 0 ? (
              <p className="text-xs text-muted-foreground">
                El costo escrito al crear puede incluir IGV. Escríbelo aquí sin IGV, o{" "}
                <Link href={`/productos/${encodeURIComponent(product.id)}`} className="font-medium text-primary hover:underline">regístralo desde la ficha</Link>.
              </p>
            ) : null}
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
                    <p>Vas a cambiar el precio costo (sin IGV) de <strong>{product.name}</strong>:</p>
                    <ul className="space-y-1">
                      {pending.map((change) => (
                        <li key={change.variantId} className="flex flex-wrap items-baseline justify-between gap-2 rounded-md bg-muted/50 px-3 py-1.5">
                          <span className="text-foreground">{change.label}</span>
                          <span className="tabular-nums">
                            {change.previous !== null ? money(change.previous) : "Sin costo"} → <strong className="text-foreground">{money(change.next)}</strong>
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
