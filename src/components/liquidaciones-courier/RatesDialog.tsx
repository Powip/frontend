"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Lock, Pencil, Save, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { DELIVERY_ZONES, ZONE_LABELS } from "@/constants/operationsDomain";
import {
  createCourierRate,
  deleteCourierRate,
  getCourierRates,
  liquidationErrorMessage,
  saveCourierSettings,
  updateCourierRate,
  type CourierRate,
  type RatesResponse,
} from "@/services/courierLiquidationsService";
import { addDays, dayLabel, limaToday, soles } from "./liquidationFormat";

const MONEY = /^\d{1,8}(\.\d{1,2})?$/;
const PCT = /^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/;
const ALL_ZONES = "__general__";
interface Draft {
  zone: string;
  district: string;
  deliveryFee: string;
  failedFee: string;
  returnFee: string;
  codCommissionPct: string;
  validFrom: string;
}
/** La vista muestra las guías abiertas de los últimos 60 días: la primera tarifa de un courier las cubre. */
export const FIRST_RATE_DAYS = 60;
/** «Rige desde» por defecto: hoy, o hace 60 días si el courier todavía no tiene ninguna tarifa (sin esto, lo ya entregado queda sin costo). */
export const defaultValidFrom = (hasRates: boolean, today = limaToday()) => (hasRates ? today : addDays(today, -FIRST_RATE_DAYS));
const emptyDraft = (hasRates: boolean): Draft => ({
  zone: ALL_ZONES,
  district: "",
  deliveryFee: "",
  failedFee: "",
  returnFee: "",
  codCommissionPct: "0",
  validFrom: defaultValidFrom(hasRates),
});

export const ratesQueryKey = (companyId: string) => ["courier-liquidations", companyId, "rates"];

/** FEAT-36 v3 (D18) — tarifas por courier (general → zona → distrito) y configuración de rendición. */
export function RatesDialog({ companyId, open, onClose, onChanged }: { companyId: string; open: boolean; onClose: () => void; onChanged: () => void }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ratesQueryKey(companyId), queryFn: ({ signal }) => getCourierRates(companyId, signal), enabled: open });
  const data = query.data;
  const canEdit = !!data?.capabilities.canManageRates;
  const [courierId, setCourierId] = useState<string>("");
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(true));
  const [editing, setEditing] = useState<{ id: string; values: Draft } | null>(null);
  const [saving, setSaving] = useState(false);
  const [term, setTerm] = useState<string>("");
  const [collect, setCollect] = useState(true);

  const activeCourier = data?.couriers.find((c) => c.id === courierId) ?? data?.couriers.find((c) => c.isActive) ?? data?.couriers[0];
  const [settingsFor, setSettingsFor] = useState<string | null>(null);
  if (activeCourier && settingsFor !== activeCourier.id) {
    setSettingsFor(activeCourier.id);
    setTerm(String(activeCourier.settings?.paymentTermDays ?? data?.defaultPaymentTermDays ?? 3));
    setCollect(activeCourier.settings?.collectDifference ?? true);
    setDraft(emptyDraft((data?.rates ?? []).some((r) => r.courierId === activeCourier.id)));
    setEditing(null);
  }
  const rates = (data?.rates ?? []).filter((r) => r.courierId === activeCourier?.id);

  const save = async (action: () => Promise<RatesResponse>, success: string) => {
    setSaving(true);
    try {
      const next = await action();
      queryClient.setQueryData(ratesQueryKey(companyId), next);
      onChanged();
      toast.success(success);
      return true;
    } catch (error) {
      toast.error(liquidationErrorMessage(error, "No se pudo guardar."));
      return false;
    } finally {
      setSaving(false);
    }
  };
  const validate = (d: Draft) => {
    if (![d.deliveryFee, d.failedFee, d.returnFee].every((v) => MONEY.test(v.trim()))) return "Los montos tienen que ser números con hasta 2 decimales.";
    if (!PCT.test(d.codCommissionPct.trim())) return "La comisión COD va de 0 a 100 %.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.validFrom)) return "Elige la fecha desde la que rige.";
    return null;
  };
  const addRate = async () => {
    if (!activeCourier) return;
    const error = validate(draft);
    if (error) return void toast.error(error);
    const ok = await save(
      () =>
        createCourierRate(companyId, {
          courierId: activeCourier.id,
          zone: draft.zone === ALL_ZONES ? null : draft.zone,
          district: draft.district.trim() || null,
          deliveryFee: draft.deliveryFee.trim(),
          failedFee: draft.failedFee.trim(),
          returnFee: draft.returnFee.trim(),
          codCommissionPct: draft.codCommissionPct.trim(),
          validFrom: draft.validFrom,
        }),
      "Tarifa agregada",
    );
    if (ok) setDraft(emptyDraft(true));
  };
  const saveEdit = async () => {
    if (!editing) return;
    const error = validate(editing.values);
    if (error) return void toast.error(error);
    const v = editing.values;
    const ok = await save(
      () =>
        updateCourierRate(companyId, editing.id, {
          deliveryFee: v.deliveryFee.trim(),
          failedFee: v.failedFee.trim(),
          returnFee: v.returnFee.trim(),
          codCommissionPct: v.codCommissionPct.trim(),
          validFrom: v.validFrom,
        }),
      "Tarifa actualizada",
    );
    if (ok) setEditing(null);
  };
  const saveSettings = () => {
    if (!activeCourier) return;
    const days = Number(term);
    if (!Number.isInteger(days) || days < 0 || days > 90) return void toast.error("El plazo de rendición va de 0 a 90 días.");
    void save(() => saveCourierSettings(companyId, { courierId: activeCourier.id, collectDifference: collect, paymentTermDays: days }), "Configuración guardada");
  };
  const scope = (r: CourierRate) => (r.district ? `${r.district}${r.zone ? ` (${ZONE_LABELS[r.zone] ?? r.zone})` : ""}` : r.zone ? ZONE_LABELS[r.zone] ?? r.zone : "General (todas las zonas)");
  const startEdit = (r: CourierRate) =>
    setEditing({
      id: r.id,
      values: {
        zone: r.zone ?? ALL_ZONES,
        district: r.district ?? "",
        deliveryFee: String(r.deliveryFee),
        failedFee: String(r.failedFee),
        returnFee: String(r.returnFee),
        codCommissionPct: String(r.codCommissionPct),
        validFrom: r.validFrom,
      },
    });

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (value) return;
        // Al reabrir se vuelve a leer la configuración guardada (no lo que quedó escrito sin guardar).
        setSettingsFor(null);
        onClose();
      }}
    >
      <DialogContent className="flex max-h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
        <DialogHeader className="border-b p-5">
          <DialogTitle>⚙ Tarifas y configuración de couriers</DialogTitle>
          <DialogDescription>
            El costo de cada entrega sale del costo de envío del pedido o, si no tiene, de la tarifa más específica: distrito → zona → general.
          </DialogDescription>
        </DialogHeader>
        <div className="relative min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          {query.isLoading && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Cargando tarifas…
            </p>
          )}
          {query.isError && <p className="text-sm text-red-600">{liquidationErrorMessage(query.error, "No se pudieron cargar las tarifas.")}</p>}
          {data && !data.couriers.length && (
            <p className="text-sm text-muted-foreground">No hay couriers registrados. Créalos en Guías → Couriers & Tarifas.</p>
          )}
          {data && activeCourier && (
            <>
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[220px] space-y-1">
                  <Label>Courier</Label>
                  <Select value={activeCourier.id} onValueChange={setCourierId}>
                    <SelectTrigger aria-label="Courier">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {data.couriers.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                          {!c.isActive && " (inactivo)"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {!canEdit && (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Lock className="h-3.5 w-3.5" /> Solo lectura
                  </span>
                )}
              </div>

              <section className="grid gap-3 rounded-lg border p-4 sm:grid-cols-[1fr_180px_auto] sm:items-end">
                <label className="flex items-center gap-2 text-sm">
                  <Switch checked={collect} disabled={!canEdit} onCheckedChange={setCollect} aria-label="Cobra solo la diferencia" />
                  Cobra solo la diferencia al cliente (descuenta los adelantos)
                </label>
                <div className="space-y-1">
                  <Label htmlFor="rates-term">Plazo de rendición (días)</Label>
                  <Input id="rates-term" type="number" min={0} max={90} disabled={!canEdit} value={term} onChange={(e) => setTerm(e.target.value)} />
                </div>
                <Button disabled={!canEdit || saving} onClick={saveSettings}>
                  <Save className="mr-1 h-4 w-4" /> Guardar
                </Button>
              </section>

              <section className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Alcance</th>
                      <th className="px-3 py-2">Entrega</th>
                      <th className="px-3 py-2">Fallo</th>
                      <th className="px-3 py-2">Retorno</th>
                      <th className="px-3 py-2">% COD</th>
                      <th className="px-3 py-2">Desde</th>
                      <th className="px-3 py-2 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rates.map((r) =>
                      editing?.id === r.id ? (
                        <tr key={r.id} className="border-t bg-teal-50/40 dark:bg-teal-500/5">
                          <td className="px-3 py-2">{scope(r)}</td>
                          {(["deliveryFee", "failedFee", "returnFee", "codCommissionPct"] as const).map((field) => (
                            <td key={field} className="px-3 py-2">
                              <Input
                                aria-label={field}
                                className="h-8 w-20 text-xs"
                                inputMode="decimal"
                                value={editing.values[field]}
                                onChange={(e) => setEditing({ ...editing, values: { ...editing.values, [field]: e.target.value } })}
                              />
                            </td>
                          ))}
                          <td className="px-3 py-2">
                            <Input
                              type="date"
                              aria-label="Desde"
                              className="h-8 text-xs"
                              value={editing.values.validFrom}
                              onChange={(e) => setEditing({ ...editing, values: { ...editing.values, validFrom: e.target.value } })}
                            />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <Button size="icon" variant="ghost" className="h-7 w-7" disabled={saving} onClick={saveEdit} aria-label="Guardar tarifa">
                              <Save className="h-3.5 w-3.5" />
                            </Button>
                            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditing(null)} aria-label="Cancelar">
                              <X className="h-3.5 w-3.5" />
                            </Button>
                          </td>
                        </tr>
                      ) : (
                        <tr key={r.id} className={`border-t ${r.isActive ? "" : "opacity-50"}`}>
                          <td className="px-3 py-2">
                            {scope(r)}
                            {!r.isActive && <span className="ml-1 text-xs">(desactivada)</span>}
                          </td>
                          <td className="px-3 py-2 tabular-nums">{soles(r.deliveryFee)}</td>
                          <td className="px-3 py-2 tabular-nums">{soles(r.failedFee)}</td>
                          <td className="px-3 py-2 tabular-nums">{soles(r.returnFee)}</td>
                          <td className="px-3 py-2 tabular-nums">{r.codCommissionPct}%</td>
                          <td className="px-3 py-2">{dayLabel(r.validFrom)}</td>
                          <td className="px-3 py-2 text-right">
                            {canEdit && r.isActive && (
                              <>
                                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => startEdit(r)} aria-label="Editar tarifa">
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs text-red-600"
                                  disabled={saving}
                                  onClick={() => void save(() => deleteCourierRate(companyId, r.id), "Tarifa desactivada")}
                                >
                                  Desactivar
                                </Button>
                              </>
                            )}
                          </td>
                        </tr>
                      ),
                    )}
                    {!rates.length && (
                      <tr>
                        <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                          Sin tarifas para este courier.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </section>

              {canEdit && (
                <section className="space-y-2 rounded-lg border p-4">
                  <p className="text-sm font-semibold">Nueva tarifa</p>
                  <div className="grid gap-2 sm:grid-cols-4">
                    <div className="space-y-1">
                      <Label>Zona</Label>
                      <Select value={draft.zone} onValueChange={(zone) => setDraft({ ...draft, zone })}>
                        <SelectTrigger aria-label="Zona">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={ALL_ZONES}>General (todas)</SelectItem>
                          {DELIVERY_ZONES.map((z) => (
                            <SelectItem key={z.value} value={z.value}>
                              {z.emoji} {z.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="rate-district">Distrito (opcional)</Label>
                      <Input id="rate-district" maxLength={100} value={draft.district} onChange={(e) => setDraft({ ...draft, district: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="rate-from">Rige desde</Label>
                      <Input id="rate-from" type="date" value={draft.validFrom} onChange={(e) => setDraft({ ...draft, validFrom: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="rate-pct">% comisión COD</Label>
                      <Input id="rate-pct" inputMode="decimal" value={draft.codCommissionPct} onChange={(e) => setDraft({ ...draft, codCommissionPct: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="rate-delivery">Entrega (S/)</Label>
                      <Input id="rate-delivery" inputMode="decimal" value={draft.deliveryFee} onChange={(e) => setDraft({ ...draft, deliveryFee: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="rate-failed">Intento fallido (S/)</Label>
                      <Input id="rate-failed" inputMode="decimal" value={draft.failedFee} onChange={(e) => setDraft({ ...draft, failedFee: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="rate-return">Retorno (S/)</Label>
                      <Input id="rate-return" inputMode="decimal" value={draft.returnFee} onChange={(e) => setDraft({ ...draft, returnFee: e.target.value })} />
                    </div>
                    <div className="flex items-end">
                      <Button className="w-full bg-[#027778] text-white hover:bg-[#026263]" disabled={saving} onClick={addRate}>
                        Agregar tarifa
                      </Button>
                    </div>
                  </div>
                  {!rates.length && (
                    <p className="text-xs font-medium text-[#92400e] dark:text-amber-300">
                      Es la primera tarifa de este courier: rige desde hace {FIRST_RATE_DAYS} días para que las guías abiertas tengan costo. Cambia la fecha si no corresponde.
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Editar una tarifa recalcula también las guías ya entregadas desde su fecha, incluso las liquidadas. Para cambiarla desde hoy, agrega una nueva con «Rige desde»: las entregas anteriores siguen con la vieja.
                  </p>
                </section>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
