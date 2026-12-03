"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Truck } from "lucide-react";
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
 * «Toda la tienda» y una por canal. Por ahora es solo configuración: Registrar venta y Live la usan en T3b/T3c.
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
          Por ahora es solo configuración: Registrar venta y Live todavía cobran como hoy.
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
          <ul className="flex flex-wrap gap-2">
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

      {data?.stores.map((store) => (
        <section key={store.storeId} aria-label={store.storeName} className="space-y-2">
          <h3 className="text-sm font-semibold">{store.storeName}</h3>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {store.cards.map((card) => {
              const shown = card.usesStoreRule ? store.cards[0].rule : card.rule;
              const name = `${store.storeName} · ${card.label}`;
              return (
                <article
                  key={card.channelId ?? "store"}
                  aria-label={name}
                  className={`flex flex-col gap-2 rounded-lg border p-3 ${card.channelId === null ? "bg-muted/40" : "bg-card"}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium">{card.label}</p>
                    {card.channelType && <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">{card.channelType}</span>}
                  </div>
                  {card.usesStoreRule && <p className="text-xs text-muted-foreground">Usa la regla de «Toda la tienda»</p>}
                  <p className="text-sm">{ruleSummary(shown)}</p>
                  {shown && shown.courierIds.length > 0 && (
                    <p className="text-xs text-muted-foreground">Couriers: {courierNames(shown.courierIds)}</p>
                  )}
                  {canManage && (
                    <div className="mt-auto flex flex-wrap gap-2 pt-1">
                      <Button size="sm" variant="outline" aria-label={`Configurar ${name}`} onClick={() => openEditor(card.storeId, card.channelId)}>
                        {card.rule ? "Editar" : card.channelId ? "Regla propia" : "Configurar"}
                      </Button>
                      {card.rule && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-red-600"
                          disabled={saving}
                          aria-label={`Quitar regla de ${name}`}
                          onClick={() => setConfirmRemove({ storeName: store.storeName, card })}
                        >
                          Quitar regla
                        </Button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      ))}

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
