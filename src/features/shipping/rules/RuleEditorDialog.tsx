"use client";

import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ShalomAgencyField } from "@/components/shalom/ShalomAgencyField";
import DistrictPickerDialog from "../DistrictPickerDialog";
import DistrictPicker from "../DistrictPicker";
import { MoneyField, Section, selectClass } from "../couriers/fields";
import type { RuleCard, RuleTariffKind, ShippingRulesList } from "../types";
import RuleSimulator from "./RuleSimulator";
import {
  MODE_OPTIONS,
  usesFreeFrom,
  districtsLabel,
  draftError,
  draftFromRule,
  draftToInput,
  emptyException,
  type ExceptionDraft,
  type RuleDraft,
} from "./ruleDraft";

const TARIFF_CHIP: Record<RuleTariffKind, { text: string; className: string }> = {
  API: { text: "API", className: "border-sky-200 bg-sky-50 text-sky-800" },
  MANUAL: { text: "Manual", className: "border-slate-200 bg-slate-50 text-slate-700" },
  SIN_TARIFA: { text: "Sin tarifa", className: "border-amber-200 bg-amber-50 text-amber-800" },
};

export interface EditorTarget {
  storeName: string;
  card: RuleCard;
  /** Regla de «Toda la tienda»: un canal sin regla propia empieza con ella. */
  storeCard: RuleCard;
}

/**
 * FEAT-39 T3 (spec §6.3) — editor de la regla de una tarjeta: modo y montos, couriers que se ofrecen, «gratis desde»,
 * excepciones por distritos o por agencia, «Copiar de» otra tarjeta y el simulador con lo que está en pantalla.
 * Cabecera y botones fijos; en pantallas anchas, la regla a la izquierda y «Probar una venta» fijo a la derecha. Los
 * distritos de una excepción se eligen en su propia ventana.
 */
export default function RuleEditorDialog({
  companyId,
  target,
  data,
  saving,
  error,
  onCancel,
  onSave,
}: {
  companyId: string;
  target: EditorTarget;
  data: ShippingRulesList;
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (draft: RuleDraft) => void;
}) {
  const { card, storeCard } = target;
  const offered = data.couriers.map((c) => c.courierId);
  const [draft, setDraft] = useState<RuleDraft>(() => draftFromRule(card.rule ?? (card.channelId ? storeCard.rule : null), offered));
  const [openDistricts, setOpenDistricts] = useState<string | null>(null);
  const set = (patch: Partial<RuleDraft>) => setDraft((current) => ({ ...current, ...patch }));
  const setException = (uid: string, patch: Partial<ExceptionDraft>) =>
    set({ exceptions: draft.exceptions.map((e) => (e.uid === uid ? { ...e, ...patch } : e)) });

  const pickingFor = draft.exceptions.find((e) => e.uid === openDistricts && e.kind === "DISTRICTS") ?? null;
  const problem = draftError(draft, data.zones);
  const input = useMemo(() => (problem ? null : draftToInput(draft)), [draft, problem]);
  const copySources = data.stores.flatMap((store) =>
    store.cards
      .filter((c) => c.rule && !(c.storeId === card.storeId && c.channelId === card.channelId))
      .map((c) => ({ value: `${c.storeId}|${c.channelId ?? ""}`, label: `${store.storeName} · ${c.label}`, rule: c.rule! })),
  );
  const guiasV23 = useGuiasV23();
  const modeOptions = MODE_OPTIONS.filter((o) => o.value !== "CUSTOMER" || guiasV23 || draft.mode === "CUSTOMER");
  const mode = MODE_OPTIONS.find((o) => o.value === draft.mode)!;
  const courierName = (id: string) => data.couriers.find((c) => c.courierId === id)?.name ?? "Courier";
  const shalom = data.couriers.filter((c) => c.integration === "SHALOM");

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="flex max-h-[92vh] flex-col gap-0 p-0 sm:max-w-6xl">
        <DialogHeader className="border-b px-6 py-4 pr-12">
          <DialogTitle>
            Envío · {target.storeName} · {card.label}
          </DialogTitle>
          <DialogDescription>
            {card.channelId === null
              ? "La usan los canales de esta tienda que no tienen regla propia."
              : card.rule
                ? "Solo para este canal."
                : "Hoy este canal usa la regla de «Toda la tienda». Al guardar, tendrá la suya."}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)]">
            <div className="min-w-0 space-y-6">
              {copySources.length > 0 && (
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-64 flex-1 space-y-1.5">
                    <Label htmlFor="rule-copy-from">Copiar de otra tarjeta</Label>
                    <select
                      id="rule-copy-from"
                      className={selectClass}
                      value=""
                      onChange={(e) => {
                        const source = copySources.find((s) => s.value === e.target.value);
                        if (source) setDraft(draftFromRule(source.rule, offered));
                      }}
                    >
                      <option value="">Elegir…</option>
                      {copySources.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="pb-2 text-xs text-muted-foreground">Reemplaza lo que hay en pantalla; se guarda al tocar «Guardar».</p>
                </div>
              )}

              <Section title="Cómo cobras el envío">
                <div role="radiogroup" aria-label="Cómo cobras el envío" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {modeOptions.map((option) => (
                    <label
                      key={option.value || "none"}
                      className={`cursor-pointer rounded-md border p-2 text-sm ${draft.mode === option.value ? "border-primary bg-primary/5" : ""}`}
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <input
                          type="radio"
                          name="rule-mode"
                          value={option.value}
                          checked={draft.mode === option.value}
                          onChange={() => set({ mode: option.value })}
                        />
                        {option.label}
                      </span>
                    </label>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">{mode.hint}</p>

                {draft.mode === "FIXED" && (
                  <div className="max-w-48">
                    <MoneyField id="rule-fixed" label="Tarifa fija (S/)" value={draft.fixed} onChange={(fixed) => set({ fixed })} />
                  </div>
                )}
                {draft.mode === "LIMA_PROV" && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <MoneyField id="rule-lima" label="Lima (S/)" value={draft.lima} onChange={(lima) => set({ lima })} hint="Vacío = por coordinar; 0 = gratis" />
                    <MoneyField id="rule-callao" label="Callao (S/)" value={draft.callao} onChange={(callao) => set({ callao })} hint="Vacío = igual que Lima" />
                    <MoneyField id="rule-provincia" label="Provincia (S/)" value={draft.provincia} onChange={(provincia) => set({ provincia })} hint="Vacío = por coordinar" />
                  </div>
                )}
                {draft.mode === "ZONES" &&
                  (data.zones.length ? (
                    <div className="grid gap-3 sm:grid-cols-3">
                      {data.zones.map((zone) => (
                        <MoneyField
                          key={zone.zoneId}
                          id={`rule-zone-${zone.zoneId}`}
                          label={`${zone.name} (S/)`}
                          value={draft.zones[zone.zoneId] ?? ""}
                          onChange={(amount) => set({ zones: { ...draft.zones, [zone.zoneId]: amount } })}
                          hint="Vacío = por coordinar"
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
                      Todavía no hay zonas de envío: créalas en Configuración › Tiendas › Zonas de envío.
                    </p>
                  ))}
                {draft.mode === "COURIER_PLUS" && (
                  <div className="max-w-48">
                    <MoneyField id="rule-extra" label="Monto que se suma (S/)" value={draft.extra} onChange={(extra) => set({ extra })} />
                  </div>
                )}
                {draft.mode === "MARKETPLACE" && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="rule-mk-mode">Cómo llega al marketplace</Label>
                      <select
                        id="rule-mk-mode"
                        className={selectClass}
                        value={draft.marketplaceMode}
                        onChange={(e) => set({ marketplaceMode: e.target.value as RuleDraft["marketplaceMode"] })}
                      >
                        <option value="">Elegir…</option>
                        <option value="DROP_OFF">Lo llevo a un punto</option>
                        <option value="PICKUP">Lo recogen en mi almacén</option>
                      </select>
                    </div>
                    {draft.marketplaceMode === "DROP_OFF" && (
                      <>
                        <div className="space-y-1.5">
                          <Label htmlFor="rule-mk-courier">Courier que lo lleva</Label>
                          <select
                            id="rule-mk-courier"
                            className={selectClass}
                            value={draft.marketplaceCourierId}
                            onChange={(e) => set({ marketplaceCourierId: e.target.value })}
                          >
                            <option value="">Sin elegir</option>
                            {data.couriers.map((c) => (
                              <option key={c.courierId} value={c.courierId}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="rule-mk-point">Punto de entrega</Label>
                          <Input
                            id="rule-mk-point"
                            maxLength={200}
                            value={draft.marketplacePoint}
                            onChange={(e) => set({ marketplacePoint: e.target.value })}
                          />
                        </div>
                        <div className="sm:col-span-3 sm:max-w-md">
                          <DistrictPicker
                            id="rule-mk-point-district"
                            label="Distrito del punto (para estimar el costo del despacho)"
                            value={draft.marketplacePointKey || null}
                            onChange={(d) => set({ marketplacePointKey: d?.key ?? "" })}
                          />
                        </div>
                      </>
                    )}
                  </div>
                )}
              </Section>

              {usesFreeFrom(draft.mode) && (
                <div className="max-w-48">
                  <MoneyField
                    id="rule-free-from"
                    label="Envío gratis desde (S/)"
                    value={draft.freeFrom}
                    onChange={(freeFrom) => set({ freeFrom })}
                    hint="Compras desde este monto no pagan envío. Vacío = nunca."
                  />
                </div>
              )}

              <Section title="Couriers que se ofrecen" hint="Si no eliges ninguno, en la venta se ofrecen todos los de la empresa.">
                {data.couriers.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No hay couriers activos.</p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {data.couriers.map((c) => {
                      const rejects = draft.mode === "CUSTOMER" && c.aceptaClientePaga === false;
                      const chip = rejects ? { ...TARIFF_CHIP.SIN_TARIFA, text: "No acepta" } : TARIFF_CHIP[c.tariffKind];
                      return (
                        <label key={c.courierId} className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm">
                          <input
                            type="checkbox"
                            checked={draft.courierIds.includes(c.courierId)}
                            disabled={rejects && !draft.courierIds.includes(c.courierId)}
                            onChange={(e) =>
                              set({
                                courierIds: e.target.checked
                                  ? [...draft.courierIds, c.courierId]
                                  : draft.courierIds.filter((id) => id !== c.courierId),
                              })
                            }
                          />
                          <span className="flex-1">{c.name}</span>
                          <span className={`rounded-full border px-2 py-0.5 text-xs ${chip.className}`}>{chip.text}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </Section>

              <Section
                title="Excepciones"
                hint="Ganan a la regla: primero las de agencia, después las de distritos (la de un courier gana a la de todos)."
              >
                {draft.exceptions.map((e, index) => (
                  <div key={e.uid} aria-label={`Excepción ${index + 1}`} role="group" className="space-y-2 rounded-md border p-3">
                    <div className="flex flex-wrap items-end gap-3">
                      <p className="text-sm font-medium">
                        {index + 1}. {e.kind === "DISTRICTS" ? "Distritos" : "Agencia"}
                      </p>
                      <div className="min-w-40 flex-1 space-y-1.5">
                        <Label htmlFor={`exc-courier-${e.uid}`}>Courier</Label>
                        <select
                          id={`exc-courier-${e.uid}`}
                          className={selectClass}
                          value={e.courierId}
                          onChange={(ev) => setException(e.uid, { courierId: ev.target.value })}
                        >
                          <option value="">Todos</option>
                          {data.couriers.map((c) => (
                            <option key={c.courierId} value={c.courierId}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="min-w-40 space-y-1.5">
                        <Label htmlFor={`exc-action-${e.uid}`}>Qué pasa</Label>
                        <select
                          id={`exc-action-${e.uid}`}
                          className={selectClass}
                          value={e.action}
                          onChange={(ev) => setException(e.uid, { action: ev.target.value as ExceptionDraft["action"] })}
                        >
                          <option value="CHARGE">Cobrar un monto</option>
                          <option value="NO_SHIPPING">No envío</option>
                        </select>
                      </div>
                      {e.action === "CHARGE" && (
                        <div className="w-32">
                          <MoneyField id={`exc-amount-${e.uid}`} label="Monto (S/)" value={e.amount} onChange={(amount) => setException(e.uid, { amount })} />
                        </div>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Quitar excepción ${index + 1}`}
                        className="text-red-600"
                        onClick={() => set({ exceptions: draft.exceptions.filter((x) => x.uid !== e.uid) })}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    </div>
                    {e.kind === "DISTRICTS" ? (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className={e.districtKeys.length ? "" : "text-muted-foreground"}>
                            {e.districtKeys.length ? districtsLabel(e.districtKeys) : "Ningún distrito elegido"}
                          </span>
                          <Button type="button" variant="outline" size="sm" onClick={() => setOpenDistricts(e.uid)}>
                            {e.districtKeys.length ? "Cambiar distritos" : "Elegir distritos"}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {e.agencyName && <p className="text-sm">Elegida: {e.agencyName}</p>}
                        <ShalomAgencyField
                          label="Agencia Shalom"
                          selectedAgency=""
                          onSelect={(a) => setException(e.uid, { agencyKey: a.id_agencia, agencyName: a.nombre_agencia })}
                        />
                      </div>
                    )}
                  </div>
                ))}
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => set({ exceptions: [...draft.exceptions, emptyException("DISTRICTS")] })}>
                    <Plus className="size-4" aria-hidden />
                    Excepción por distritos
                  </Button>
                  {shalom.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => set({ exceptions: [...draft.exceptions, { ...emptyException("AGENCY"), courierId: shalom[0].courierId }] })}
                    >
                      <Plus className="size-4" aria-hidden />
                      Excepción por agencia
                    </Button>
                  )}
                </div>
                {draft.exceptions.some((e) => e.courierId) && (
                  <p className="text-xs text-muted-foreground">
                    Couriers con excepción propia: {[...new Set(draft.exceptions.filter((e) => e.courierId).map((e) => courierName(e.courierId)))].join(", ")}.
                  </p>
                )}
              </Section>

            </div>

            <aside className="lg:sticky lg:top-0 lg:self-start">
              <RuleSimulator companyId={companyId} storeId={card.storeId} channelId={card.channelId} draft={input} couriers={data.couriers} />
            </aside>
          </div>
        </div>

        <DialogFooter className="items-center border-t px-6 py-3">
          {(problem || error) && (
            <div className="text-sm sm:mr-auto">
              {problem && <p className="text-amber-700">{problem}</p>}
              {error && (
                <p role="alert" className="text-red-700">
                  {error}
                </p>
              )}
            </div>
          )}
          <Button variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button onClick={() => onSave(draft)} disabled={saving || !!problem}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
      {pickingFor && (
        <DistrictPickerDialog
          title={`Distritos de la excepción ${draft.exceptions.indexOf(pickingFor) + 1}`}
          description="Se aplican a la excepción al marcarlos; la regla se guarda con «Guardar»."
          value={pickingFor.districtKeys}
          onChange={(districtKeys) => setException(pickingFor.uid, { districtKeys })}
          onClose={() => setOpenDistricts(null)}
        />
      )}
    </Dialog>
  );
}
