"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History, Info, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { HeaderConfig } from "@/components/header/HeaderConfig";
import { warehouseErrorMessage } from "@/components/forms/warehouseUi";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { attributeTexts, matchesSearch } from "@/lib/productSearch";
import { COST_MAX_LINES, costDifference, costText, netQuantity, parseCostInput, pendingCostChanges, roundCost, type CostChange } from "@/lib/purchaseCosts";
import { newOperationId, purchaseAccess } from "@/lib/purchaseOrders";
import { formatVariantLabel } from "@/lib/variantAttributes";
import {
  correctPurchaseCosts,
  listProductVariants,
  listPurchaseCostHistory,
  listPurchaseCosts,
  PURCHASE_COST_MAX_VARIANTS,
  searchProductIdsByVariant,
  type PurchaseCostCorrection,
  type PurchaseCostLine,
  type PurchaseCostPage,
} from "@/services/purchasesService";
import { Money, PurchasesNav } from "./PurchaseBits";

// Compras › Actualizar costos (como «Actualizar costos» de Bsale): corrige el COSTO DE ENTRADA (sin IGV) de lo ya
// recibido, por producto o variante, con filtro, rango de fechas y edición masiva. Solo cambia el costo de entrada y,
// con él, el costo promedio: no toca el total de la compra, lo pagado ni el kardex. Solo Administrador escribe.

const PAGE_SIZE = 50;
const SEARCH_PRODUCTS_CAP = 25;

interface Applied {
  text: string;
  from: string;
  to: string;
  page: number;
}

type ListResult = PurchaseCostPage & { truncated: boolean };

const EMPTY: ListResult = { items: [], total: 0, page: 1, limit: PAGE_SIZE, truncated: false };

const dateText = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("es-PE", { timeZone: "America/Lima", day: "2-digit", month: "2-digit", year: "numeric" }) : "—";

const attributesText = (attributes: Record<string, string> | null) => formatVariantLabel(attributes ?? {});

async function loadLines(applied: Applied, signal?: AbortSignal): Promise<ListResult> {
  const text = applied.text.trim();
  let variantIds: string[] | undefined;
  let truncated = false;
  if (text) {
    const productIds = await searchProductIdsByVariant(text, signal);
    if (productIds.length === 0) return EMPTY;
    const groups = await Promise.all(productIds.slice(0, SEARCH_PRODUCTS_CAP).map((productId) => listProductVariants(productId)));
    const ids = groups.flat().map((variant) => variant.id);
    truncated = productIds.length > SEARCH_PRODUCTS_CAP || ids.length > PURCHASE_COST_MAX_VARIANTS;
    variantIds = ids.slice(0, PURCHASE_COST_MAX_VARIANTS);
    if (variantIds.length === 0) return EMPTY;
  }
  const page = await listPurchaseCosts(
    { variantIds, from: applied.from || undefined, to: applied.to || undefined, page: text ? 1 : applied.page, limit: text ? 200 : PAGE_SIZE },
    signal,
  );
  const items = text
    ? page.items.filter((line) => matchesSearch(text, [line.productName, line.sku, line.purchaseNumber, line.supplierName, ...attributeTexts(line.attributes)]))
    : page.items;
  return { ...page, items, truncated: truncated || (text !== "" && page.total > page.items.length) };
}

export default function UpdateCostsView() {
  const { auth } = useAuth();
  const companyId = auth?.company?.id ?? "";
  const access = purchaseAccess(auth?.user);
  const queryClient = useQueryClient();
  const canRead = access.canSeeCosts;
  const canEdit = access.canAdmin;

  const [text, setText] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [applied, setApplied] = useState<Applied>({ text: "", from: "", to: "", page: 1 });
  const [dateError, setDateError] = useState<string | null>(null);

  const [edits, setEdits] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [bulk, setBulk] = useState("");
  const [bulkError, setBulkError] = useState<string | null>(null);
  // Todas las líneas vistas: una búsqueda nueva no pierde los costos ya escritos.
  const seen = useRef(new Map<string, PurchaseCostLine>());

  const list = useQuery({
    queryKey: ["purchase-costs", companyId, applied],
    queryFn: async ({ signal }) => {
      const result = await loadLines(applied, signal);
      for (const line of result.items) seen.current.set(line.purchaseItemId, line);
      return result;
    },
    enabled: Boolean(companyId && auth?.accessToken) && canRead,
    retry: false,
  });
  const history = useQuery({
    queryKey: ["purchase-cost-history", companyId],
    queryFn: ({ signal }) => listPurchaseCostHistory({ limit: 20 }, signal),
    enabled: Boolean(companyId && auth?.accessToken) && canRead,
    retry: false,
  });

  const data = list.data ?? EMPTY;
  const lines = data.items;
  const editable = lines.filter((line) => line.editable);
  const selectedLines = editable.filter((line) => selected[line.purchaseItemId]);
  const allSelected = editable.length > 0 && selectedLines.length === editable.length;
  const pending = pendingCostChanges([...seen.current.values()], edits);
  const hasInvalid = Object.entries(edits).some(([key, raw]) => {
    const line = seen.current.get(key);
    return line?.editable && parseCostInput(raw).kind === "error";
  });

  const search = () => {
    if (from && to && from > to) {
      setDateError("La fecha «desde» no puede ser mayor que «hasta».");
      return;
    }
    setDateError(null);
    setApplied({ text, from, to, page: 1 });
  };
  const clearFilters = () => {
    setText("");
    setFrom("");
    setTo("");
    setDateError(null);
    setApplied({ text: "", from: "", to: "", page: 1 });
  };

  const setEdit = (id: string, value: string) => setEdits((prev) => ({ ...prev, [id]: value }));
  const toggleAll = (checked: boolean) =>
    setSelected((prev) => {
      const next = { ...prev };
      for (const line of editable) next[line.purchaseItemId] = checked;
      return next;
    });

  const applyBulk = () => {
    const parsed = parseCostInput(bulk);
    if (parsed.kind === "empty") {
      setBulkError("Escribe el costo que quieres aplicar.");
      return;
    }
    if (parsed.kind === "error") {
      setBulkError(parsed.message);
      return;
    }
    if (selectedLines.length === 0) {
      setBulkError("Elige al menos una línea o marca «Elegir todas».");
      return;
    }
    setBulkError(null);
    const value = costText(parsed.value);
    setEdits((prev) => {
      const next = { ...prev };
      for (const line of selectedLines) next[line.purchaseItemId] = value;
      return next;
    });
    toast.success(`Costo ${value} puesto en ${selectedLines.length} línea${selectedLines.length === 1 ? "" : "s"}. Revisa y confirma.`);
  };

  // Revisión (dryRun) → confirmación → corrección real.
  const [review, setReview] = useState<{ changes: CostChange[]; result: PurchaseCostCorrection; operationId: string } | null>(null);
  const [reason, setReason] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);

  const reviewMutation = useMutation({
    mutationFn: (changes: CostChange[]) =>
      correctPurchaseCosts({ items: changes.map((change) => ({ purchaseItemId: change.line.purchaseItemId, newCost: change.newCost })), dryRun: true }),
    onSuccess: (result, changes) => {
      setSaveError(null);
      setReview({ changes, result, operationId: newOperationId() });
    },
    onError: (error) => toast.error(warehouseErrorMessage(error, "No se pudo calcular el efecto de los cambios.")),
  });

  const saveMutation = useMutation({
    mutationFn: (input: { changes: CostChange[]; operationId: string; reason: string }) =>
      correctPurchaseCosts({
        items: input.changes.map((change) => ({ purchaseItemId: change.line.purchaseItemId, newCost: change.newCost })),
        reason: input.reason.trim() || undefined,
        operationId: input.operationId,
      }),
    onSuccess: (result, input) => {
      const ids = new Set(input.changes.map((change) => change.line.purchaseItemId));
      setEdits((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => !ids.has(key))));
      setSelected({});
      setReview(null);
      setReason("");
      setSaveError(null);
      seen.current.clear();
      const changed = result.items.filter((item) => !item.unchanged).length;
      toast.success(result.duplicate ? "Esa corrección ya estaba registrada." : `Costos actualizados: ${changed} línea${changed === 1 ? "" : "s"}.`);
      void queryClient.invalidateQueries({ queryKey: ["purchase-costs", companyId] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-cost-history", companyId] });
    },
    onError: (error) => setSaveError(warehouseErrorMessage(error, "No se pudieron actualizar los costos.")),
  });

  const startReview = () => {
    if (pending.length === 0 || hasInvalid) return;
    if (pending.length > COST_MAX_LINES) {
      toast.error(`Corrige hasta ${COST_MAX_LINES} líneas por vez. Ahora tienes ${pending.length}.`);
      return;
    }
    reviewMutation.mutate(pending);
  };

  const totalPages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
  const hiddenPending = pending.filter((change) => !lines.some((line) => line.purchaseItemId === change.line.purchaseItemId)).length;
  const busy = reviewMutation.isPending || saveMutation.isPending;

  return (
    <div className="w-full px-4 pb-6 md:px-6">
      <HeaderConfig title="Compras" description="Órdenes de compra, recepción y costo de lo que compras" />
      <div className="mb-4">
        <PurchasesNav />
      </div>

      <div className="mb-4 flex gap-2 rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p>
          <strong className="text-foreground">Corrige el costo de entrada de lo ya recibido</strong> (sin IGV). Cambia el costo de esa
          compra y recalcula el costo promedio de la variante. No cambia el total de la compra, lo pagado ni los movimientos de stock.
          Con IMEI o serie, el costo nuevo vale para todas las unidades de esa línea.
        </p>
      </div>

      {!canRead ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">Tu rol no ve costos, por eso no puedes abrir esta pantalla.</CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Actualizar costos</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <form
                className="flex flex-wrap items-end gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  search();
                }}
              >
                <div className="relative min-w-64 flex-1 space-y-1">
                  <Label htmlFor="costs-text" className="text-xs text-muted-foreground">
                    Producto o variante
                  </Label>
                  <Search className="absolute bottom-2.5 left-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <Input
                    id="costs-text"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Nombre, SKU o variante (ej. ipad 128 purple)"
                    className="pl-9"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="costs-from" className="text-xs text-muted-foreground">
                    Desde
                  </Label>
                  <Input id="costs-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="costs-to" className="text-xs text-muted-foreground">
                    Hasta
                  </Label>
                  <Input id="costs-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
                </div>
                <Button type="submit" disabled={list.isFetching}>
                  {list.isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
                  Buscar
                </Button>
                <Button type="button" variant="outline" onClick={clearFilters}>
                  Limpiar
                </Button>
              </form>
              {dateError ? (
                <p role="alert" className="text-sm text-destructive">
                  {dateError}
                </p>
              ) : null}

              {canEdit ? (
                <div className="flex flex-wrap items-center gap-3 rounded-md border bg-muted/30 p-3" data-testid="costs-bulk-bar">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <Checkbox
                      id="costs-select-all"
                      checked={allSelected}
                      disabled={editable.length === 0}
                      onCheckedChange={(checked) => toggleAll(checked === true)}
                      aria-label="Elegir todas las líneas"
                    />
                    <Label htmlFor="costs-select-all" className="cursor-pointer">
                      Elegir todas
                    </Label>
                  </div>
                  <span className="text-sm text-muted-foreground" aria-live="polite">
                    {selectedLines.length} de {editable.length} elegidas
                  </span>
                  <div className="ml-auto flex flex-wrap items-center gap-2">
                    <Label htmlFor="costs-bulk" className="whitespace-nowrap text-sm">
                      Aplicar costo (sin IGV)
                    </Label>
                    <Input
                      id="costs-bulk"
                      inputMode="decimal"
                      placeholder="0.00"
                      value={bulk}
                      aria-invalid={bulkError ? true : undefined}
                      onChange={(e) => {
                        setBulk(e.target.value);
                        setBulkError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          applyBulk();
                        }
                      }}
                      className="w-28 text-right"
                    />
                    <Button type="button" size="sm" onClick={applyBulk} disabled={selectedLines.length === 0 || bulk.trim() === ""}>
                      Aplicar a {selectedLines.length} {selectedLines.length === 1 ? "elegida" : "elegidas"}
                    </Button>
                  </div>
                  {bulkError ? (
                    <p role="alert" className="w-full text-sm text-destructive">
                      {bulkError}
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
                  Solo el Administrador puede corregir costos. Tú puedes ver el costo de entrada y el historial.
                </p>
              )}

              {list.error ? (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/50 bg-destructive/5 p-3 text-sm text-destructive">
                  {warehouseErrorMessage(list.error, "No se pudieron cargar las compras.")}
                  <Button type="button" size="sm" variant="outline" onClick={() => void list.refetch()}>
                    Reintentar
                  </Button>
                </div>
              ) : null}
              {data.truncated ? (
                <p className="text-sm text-amber-700" role="status">
                  Hay más resultados de los que se muestran. Escribe una búsqueda más precisa o usa el rango de fechas.
                </p>
              ) : null}

              <div className="overflow-x-auto rounded-md border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      {canEdit ? <th className="w-8 p-2" /> : null}
                      <th className="whitespace-nowrap p-2 text-left">Fecha</th>
                      <th className="whitespace-nowrap p-2 text-left">Compra</th>
                      <th className="whitespace-nowrap p-2 text-left">Proveedor</th>
                      <th className="whitespace-nowrap p-2 text-left">Producto</th>
                      <th className="whitespace-nowrap p-2 text-right">Cantidad</th>
                      <th className="whitespace-nowrap p-2 text-right">Costo actual</th>
                      {canEdit ? <th className="whitespace-nowrap p-2 text-right">Nuevo costo (sin IGV)</th> : null}
                      {canEdit ? <th className="whitespace-nowrap p-2 text-right">Diferencia</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {list.isLoading ? (
                      ["a", "b", "c", "d"].map((key) => (
                        <tr key={key} className="border-t">
                          <td colSpan={9} className="p-2">
                            <Skeleton className="h-5 w-full" />
                          </td>
                        </tr>
                      ))
                    ) : lines.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="p-6 text-center text-muted-foreground">
                          No hay compras recibidas con esos filtros.
                        </td>
                      </tr>
                    ) : (
                      lines.map((line) => {
                        const raw = edits[line.purchaseItemId] ?? "";
                        const parsed = parseCostInput(raw);
                        const change = parsed.kind === "ok" && line.entryCost !== null && roundCost(parsed.value) !== roundCost(line.entryCost);
                        const diff = parsed.kind === "ok" ? costDifference(line, roundCost(parsed.value)) : null;
                        const variant = attributesText(line.attributes);
                        return (
                          <tr key={line.purchaseItemId} className={`border-t align-top ${change ? "bg-primary/5" : ""}`} data-testid="cost-row">
                            {canEdit ? (
                              <td className="p-2">
                                <Checkbox
                                  checked={line.editable && selected[line.purchaseItemId] === true}
                                  disabled={!line.editable}
                                  onCheckedChange={(checked) => setSelected((prev) => ({ ...prev, [line.purchaseItemId]: checked === true }))}
                                  aria-label={`Elegir ${line.productName} de ${line.purchaseNumber}`}
                                />
                              </td>
                            ) : null}
                            <td className="whitespace-nowrap p-2">{dateText(line.receivedAt)}</td>
                            <td className="whitespace-nowrap p-2">
                              <span className="font-medium">{line.purchaseNumber}</span>
                              <span className="ml-1 text-xs text-muted-foreground">{line.origin === "direct" ? "Directa" : "OC"}</span>
                            </td>
                            <td className="p-2">{line.supplierName ?? "—"}</td>
                            <td className="p-2">
                              <div className="font-medium">{line.productName}</div>
                              <div className="text-xs text-muted-foreground">
                                {line.sku}
                                {variant ? ` · ${variant}` : ""}
                              </div>
                              {line.changes > 0 ? (
                                <div className="text-xs text-primary">
                                  Corregida {line.changes} {line.changes === 1 ? "vez" : "veces"}
                                </div>
                              ) : null}
                            </td>
                            <td className="whitespace-nowrap p-2 text-right tabular-nums">
                              {line.receivedQuantity}
                              {line.returnedQuantity > 0 ? (
                                <div className="text-xs text-muted-foreground" title="Cantidad que sigue en el costo: recibida menos devuelta">
                                  quedan {netQuantity(line)}
                                </div>
                              ) : null}
                            </td>
                            <td className="whitespace-nowrap p-2 text-right">
                              <Money value={line.entryCost} decimals={4} />
                            </td>
                            {canEdit ? (
                              <td className="p-2 text-right">
                                {line.editable ? (
                                  <>
                                    <Input
                                      inputMode="decimal"
                                      value={raw}
                                      placeholder={line.entryCost === null ? "" : String(roundCost(line.entryCost))}
                                      aria-label={`Nuevo costo de ${line.productName} en ${line.purchaseNumber}`}
                                      aria-invalid={parsed.kind === "error" ? true : undefined}
                                      disabled={busy}
                                      onChange={(e) => setEdit(line.purchaseItemId, e.target.value)}
                                      className="ml-auto h-8 w-28 text-right"
                                    />
                                    {parsed.kind === "error" ? (
                                      <p role="alert" className="mt-1 max-w-44 text-xs text-destructive">
                                        {parsed.message}
                                      </p>
                                    ) : null}
                                  </>
                                ) : (
                                  <span className="block max-w-56 text-xs text-muted-foreground" title={line.blockedReason ?? undefined}>
                                    {line.blockedReason ?? "No se puede corregir."}
                                  </span>
                                )}
                              </td>
                            ) : null}
                            {canEdit ? (
                              <td className="whitespace-nowrap p-2 text-right tabular-nums" data-testid="cost-diff">
                                {change && diff !== null ? (
                                  <span className={diff > 0 ? "text-amber-700" : "text-emerald-700"}>
                                    {diff > 0 ? "+" : ""}
                                    {diff.toFixed(4).replace(/\.?0+$/, "")}
                                  </span>
                                ) : (
                                  "—"
                                )}
                              </td>
                            ) : null}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {applied.text.trim() === "" && data.total > PAGE_SIZE ? (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">
                    Página {applied.page} de {totalPages} · {data.total} líneas
                  </span>
                  <div className="flex gap-2">
                    <Button type="button" variant="outline" size="sm" disabled={applied.page <= 1 || list.isFetching} onClick={() => setApplied({ ...applied, page: applied.page - 1 })}>
                      Anterior
                    </Button>
                    <Button type="button" variant="outline" size="sm" disabled={applied.page >= totalPages || list.isFetching} onClick={() => setApplied({ ...applied, page: applied.page + 1 })}>
                      Siguiente
                    </Button>
                  </div>
                </div>
              ) : null}

              {canEdit ? (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                  <p className="text-sm text-muted-foreground" aria-live="polite" data-testid="costs-pending">
                    {pending.length === 0
                      ? "Escribe un nuevo costo en las líneas que quieras corregir."
                      : `${pending.length} línea${pending.length === 1 ? "" : "s"} con cambio${hiddenPending > 0 ? ` (${hiddenPending} de otras búsquedas)` : ""}.`}
                    {hasInvalid ? " Hay costos con error: corrígelos para continuar." : ""}
                  </p>
                  <div className="flex gap-2">
                    <Button type="button" variant="outline" disabled={Object.keys(edits).length === 0 || busy} onClick={() => setEdits({})}>
                      Descartar cambios
                    </Button>
                    <Button type="button" disabled={pending.length === 0 || hasInvalid || busy} onClick={startReview}>
                      {reviewMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                      Actualizar costos{pending.length > 0 ? ` (${pending.length})` : ""}
                    </Button>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card className="mt-4">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <History className="h-4 w-4" />
                Historial de correcciones
              </CardTitle>
            </CardHeader>
            <CardContent>
              {history.isLoading ? (
                <Skeleton className="h-5 w-full" />
              ) : (history.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">Todavía no se corrigió ningún costo.</p>
              ) : (
                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full text-sm" data-testid="costs-history">
                    <thead className="bg-muted/50 text-xs text-muted-foreground">
                      <tr>
                        <th className="p-2 text-left">Fecha</th>
                        <th className="p-2 text-left">Compra</th>
                        <th className="p-2 text-left">Producto</th>
                        <th className="p-2 text-right">Costo</th>
                        <th className="p-2 text-right">Promedio</th>
                        <th className="p-2 text-left">Quién</th>
                        <th className="p-2 text-left">Motivo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(history.data ?? []).map((entry) => (
                        <tr key={entry.id} className="border-t">
                          <td className="whitespace-nowrap p-2">{dateText(entry.createdAt)}</td>
                          <td className="whitespace-nowrap p-2">{entry.purchaseNumber ?? "—"}</td>
                          <td className="p-2">
                            {entry.productName ?? "—"}
                            <span className="ml-1 text-xs text-muted-foreground">{entry.sku}</span>
                          </td>
                          <td className="whitespace-nowrap p-2 text-right tabular-nums">
                            <Money value={entry.previousCost} decimals={4} /> → <Money value={entry.newCost} decimals={4} />
                          </td>
                          <td className="whitespace-nowrap p-2 text-right tabular-nums">
                            <Money value={entry.averageBefore} decimals={4} /> → <Money value={entry.averageAfter} decimals={4} />
                          </td>
                          <td className="p-2">{entry.userName ?? entry.userEmail ?? "—"}</td>
                          <td className="p-2">{entry.reason ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <Dialog
        open={review !== null}
        onOpenChange={(open) => {
          if (!open && !saveMutation.isPending) {
            setReview(null);
            setSaveError(null);
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Confirmar cambio de costos</DialogTitle>
            <DialogDescription>
              Se corrige el costo de entrada de {review?.changes.length ?? 0} línea{review?.changes.length === 1 ? "" : "s"}. No cambia el total de la compra, lo
              pagado ni el kardex.
            </DialogDescription>
          </DialogHeader>
          {review ? (
            <div className="space-y-3">
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full text-sm" data-testid="costs-review-lines">
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      <th className="p-2 text-left">Compra</th>
                      <th className="p-2 text-left">Producto</th>
                      <th className="p-2 text-right">Cant.</th>
                      <th className="p-2 text-right">Costo actual</th>
                      <th className="p-2 text-right">Nuevo costo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {review.changes.map((change) => (
                      <tr key={change.line.purchaseItemId} className="border-t">
                        <td className="whitespace-nowrap p-2">{change.line.purchaseNumber}</td>
                        <td className="p-2">
                          {change.line.productName}
                          <span className="ml-1 text-xs text-muted-foreground">{change.line.sku}</span>
                        </td>
                        <td className="p-2 text-right tabular-nums">{netQuantity(change.line)}</td>
                        <td className="p-2 text-right">
                          <Money value={change.line.entryCost} decimals={4} />
                        </td>
                        <td className="p-2 text-right font-medium">
                          <Money value={change.newCost} decimals={4} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full text-sm" data-testid="costs-review-averages">
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      <th className="p-2 text-left">Variante</th>
                      <th className="p-2 text-right">Costo promedio hoy</th>
                      <th className="p-2 text-right">Costo promedio después</th>
                    </tr>
                  </thead>
                  <tbody>
                    {review.result.variants.map((variant) => {
                      const kept = review.result.items.some((item) => item.variantId === variant.variantId && item.averageKept);
                      return (
                        <tr key={variant.variantId} className="border-t">
                          <td className="p-2">{variant.sku}</td>
                          <td className="p-2 text-right">
                            <Money value={variant.averageBefore} decimals={4} />
                          </td>
                          <td className="p-2 text-right font-medium">
                            <Money value={variant.averageAfter} decimals={4} />
                            {kept ? <div className="text-xs font-normal text-amber-700">El promedio se mantiene (no queda stock de esa compra o el cálculo no es válido).</div> : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="space-y-1">
                <Label htmlFor="costs-reason" className="text-sm">
                  Motivo (opcional)
                </Label>
                <Input id="costs-reason" value={reason} maxLength={255} onChange={(e) => setReason(e.target.value)} placeholder="Ej. La factura trajo otro precio" disabled={saveMutation.isPending} />
              </div>
              {saveError ? (
                <p role="alert" className="text-sm text-destructive">
                  {saveError}
                </p>
              ) : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={saveMutation.isPending}
              onClick={() => {
                setReview(null);
                setSaveError(null);
              }}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={saveMutation.isPending || !review}
              onClick={() => review && saveMutation.mutate({ changes: review.changes, operationId: review.operationId, reason })}
            >
              {saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Confirmar y actualizar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
