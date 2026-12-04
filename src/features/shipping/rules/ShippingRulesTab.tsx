"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Trash2, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { deleteShippingRule, listShippingRules, saveShippingRule, shippingErrorMessage } from "../shippingService";
import type { RuleCard, ShippingRulesList } from "../types";
import RuleEditorDialog, { type EditorTarget } from "./RuleEditorDialog";
import { draftToInput, ruleSummary, type RuleDraft } from "./ruleDraft";

/**
 * FEAT-39 T3 (spec §6.3) — Envíos por canal: cuánto le cobra cada tienda al cliente por el envío, con una tarjeta para
 * «Toda la tienda» y una por canal. Registrar venta llena el envío con esta regla (T3b); Live la usa en las tiendas
 * prendidas (T3c). Una tarjeta por tienda, en columnas, con una fila compacta por canal.
 */
export default function ShippingRulesTab({ companyId }: { companyId: string }) {
  const [data, setData] = useState<ShippingRulesList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<{ storeName: string; card: RuleCard } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listShippingRules(companyId, controller.signal)
      .then(setData)
      .catch((err) => {
        if (!controller.signal.aborted) setError(shippingErrorMessage(err, "No se pudieron cargar los envíos por canal"));
      });
    return () => controller.abort();
  }, [companyId]);

  const openEditor = useCallback(
    (storeId: string, channelId: string | null) => {
      const store = data?.stores.find((s) => s.storeId === storeId);
      const card = store?.cards.find((c) => c.channelId === channelId);
      if (!store || !card) return;
      setEditorError(null);
      setEditor({ storeName: store.storeName, card, storeCard: store.cards[0] });
    },
    [data],
  );

  const save = async (draft: RuleDraft) => {
    if (!editor) return;
    setSaving(true);
    setEditorError(null);
    try {
      setData(await saveShippingRule(companyId, editor.card.storeId, editor.card.channelId, draftToInput(draft)));
      setEditor(null);
    } catch (err) {
      setEditorError(shippingErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (card: RuleCard) => {
    setConfirmRemove(null);
    setSaving(true);
    setError(null);
    try {
      setData(await deleteShippingRule(companyId, card.storeId, card.channelId));
    } catch (err) {
      setError(shippingErrorMessage(err, "No se pudo quitar la regla"));
    } finally {
      setSaving(false);
    }
  };

  if (!data && !error) return <p className="py-6 text-sm text-muted-foreground">Cargando envíos por canal…</p>;

  const canManage = !!data?.capabilities.canManage;
  const courierNames = (ids: string[]) => ids.map((id) => data?.couriers.find((c) => c.courierId === id)?.name ?? "Courier").join(", ");

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-semibold">Envíos por canal</h2>
        <p className="text-sm text-muted-foreground">
          Cuánto le cobras al cliente por el envío en cada tienda y canal. Un canal sin regla propia usa la de «Toda la tienda».
          Registrar venta llena el envío con esta regla y Live la usa en las tiendas donde ya está activa.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </div>
      )}
      {data && !canManage && (
        <p className="text-xs text-muted-foreground">
          Solo puedes ver los envíos: editarlos requiere permiso de tarifario, liquidaciones o finanzas.
        </p>
      )}

      {data && data.withoutRule.length > 0 && (
        <div role="status" aria-label="Canales sin regla" className="space-y-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <p className="flex items-center gap-2 font-medium">
            <AlertTriangle className="size-4" aria-hidden />
            {data.withoutRule.length === 1 ? "1 tarjeta sin regla" : `${data.withoutRule.length} tarjetas sin regla`}: sus ventas quedan
            con el envío «por coordinar».
          </p>
          <ul className="flex max-h-28 flex-wrap gap-2 overflow-y-auto">
            {data.withoutRule.map((w) => (
              <li key={`${w.storeId}|${w.channelId ?? ""}`} className="flex items-center gap-1 rounded-full border border-amber-300 bg-white px-2 py-0.5">
                {w.storeName} · {w.label}
                {canManage && (
                  <button
                    type="button"
                    className="ml-1 font-medium text-amber-900 underline underline-offset-2"
                    aria-label={`Configurar ${w.storeName} · ${w.label}`}
                    onClick={() => openEditor(w.storeId, w.channelId)}
                  >
                    Configurar
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {data && data.stores.length === 0 && (
        <div className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          <Truck className="mx-auto mb-2 size-6" aria-hidden />
          No hay tiendas activas.
        </div>
      )}

      {data && data.stores.length > 0 && (
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.stores.map((store) => (
            <section key={store.storeId} aria-label={store.storeName} className="overflow-hidden rounded-lg border bg-card">
              <header className="flex items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2.5">
                <h3 className="truncate text-sm font-semibold" title={store.storeName}>
                  {store.storeName}
                </h3>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {store.cards.length === 1 ? "1 tarjeta" : `${store.cards.length} tarjetas`}
                </span>
              </header>
              <div className="divide-y">
                {store.cards.map((card) => {
                  const shown = card.usesStoreRule ? store.cards[0].rule : card.rule;
                  const name = `${store.storeName} · ${card.label}`;
                  const summary = ruleSummary(shown);
                  const couriers = shown && shown.courierIds.length > 0 ? courierNames(shown.courierIds) : null;
                  return (
                    <article key={card.channelId ?? "store"} aria-label={name} className="space-y-1 px-4 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
                            {card.label}
                            {card.channelType && (
                              <span className="rounded-full border px-2 py-0.5 text-[11px] font-normal text-muted-foreground">
                                {card.channelType}
                              </span>
                            )}
                          </p>
                          {card.usesStoreRule && <p className="text-xs text-muted-foreground">Usa la regla de «Toda la tienda»</p>}
                        </div>
                        {canManage && (
                          <div className="flex shrink-0 items-center gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8"
                              aria-label={`Configurar ${name}`}
                              onClick={() => openEditor(card.storeId, card.channelId)}
                            >
                              {card.rule ? "Editar" : card.channelId ? "Regla propia" : "Configurar"}
                            </Button>
                            {card.rule && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8 px-2 text-red-600"
                                disabled={saving}
                                aria-label={`Quitar regla de ${name}`}
                                title="Quitar regla"
                                onClick={() => setConfirmRemove({ storeName: store.storeName, card })}
                              >
                                <Trash2 className="size-4" aria-hidden />
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                      <p className="line-clamp-2 text-sm text-foreground/90" title={summary}>
                        {summary}
                      </p>
                      {couriers && (
                        <p className="truncate text-xs text-muted-foreground" title={couriers}>
                          Couriers: {couriers}
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {editor && data && (
        <RuleEditorDialog
          key={`${editor.card.storeId}|${editor.card.channelId ?? ""}`}
          companyId={companyId}
          target={editor}
          data={data}
          saving={saving}
          error={editorError}
          onCancel={() => setEditor(null)}
          onSave={(draft) => void save(draft)}
        />
      )}

      <AlertDialog open={!!confirmRemove} onOpenChange={(open) => !open && setConfirmRemove(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              ¿Quitar la regla de {confirmRemove?.storeName} · {confirmRemove?.card.label}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmRemove?.card.channelId
                ? "Este canal vuelve a usar la regla de «Toda la tienda»."
                : "Los canales sin regla propia quedan con el envío «por coordinar»."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmRemove && void remove(confirmRemove.card)}>Sí, quitar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
