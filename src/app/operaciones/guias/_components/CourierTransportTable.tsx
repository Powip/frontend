"use client";

import { OperationsDataError } from "../../_shared/OperationsDataError";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, Lock, Pencil, Plus, Save, Settings2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/contexts/AuthContext";
import { useOperationsRole, OPS_PERMISSIONS } from "@/contexts/OperationsRoleContext";
import { DELIVERY_ZONES, TRANSPORT_COURIERS } from "@/constants/operationsDomain";
import { Courier, createCourier, fetchCouriers, updateCourier } from "@/services/courierService";
import {
  createCourierRate,
  getCourierRates,
  liquidationErrorMessage,
  saveCourierSettings,
  updateCourierRate,
  type RatesResponse,
} from "@/services/courierLiquidationsService";
import { defaultValidFrom, RatesDialog } from "@/components/liquidaciones-courier/RatesDialog";

/* -----------------------------------------------------------------------
   Couriers de transporte — tabla editable de los couriers reales de la
   empresa (fetchCouriers/createCourier/updateCourier de courierService).

   FEAT-36 v3: la tarifa base (entrega general), la comisión COD y el plazo de
   rendición se guardan en ms-courier (`/courier-liquidations/.../rates` y
   `/settings`), los mismos que usa Liquidaciones para calcular costos. Las
   tarifas por zona, distrito, fallo y retorno se editan en Liquidaciones →
   «⚙ Tarifas» o con el botón «Tarifas por zona» de esta tabla (mismo diálogo).
------------------------------------------------------------------------ */

interface Tariff {
  tarifaBase: string;
  plazo: string;
  comisionCod: string;
}
interface Draft {
  name: string;
  phone: string;
  email: string;
  isActive: boolean;
  tariff: Tariff;
}

const EMPTY_TARIFF: Tariff = { tarifaBase: "", plazo: "", comisionCod: "" };
const ZONE_MAP = new Map(DELIVERY_ZONES.map((z) => [z.value, z]));
const MONEY = /^\d{1,8}(\.\d{1,2})?$/;
const PCT = /^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/;

function todayLima() {
  return new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
}
/** Tarifa general vigente (sin zona ni distrito) del courier. */
function generalRate(rates: RatesResponse | null, courierId: string) {
  const today = todayLima();
  return (rates?.rates ?? [])
    .filter((r) => r.courierId === courierId && r.isActive && !r.zone && !r.district && r.validFrom <= today)
    .sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0];
}
function tariffOf(rates: RatesResponse | null, courierId: string): Tariff {
  const rate = generalRate(rates, courierId);
  const settings = rates?.couriers.find((c) => c.id === courierId)?.settings;
  return {
    tarifaBase: rate ? String(rate.deliveryFee) : "",
    comisionCod: rate ? String(rate.codCommissionPct) : "",
    plazo: settings ? String(settings.paymentTermDays) : "",
  };
}

export default function CourierTransportTable() {
  const { auth } = useAuth();
  const companyId = auth?.company?.id;
  const { can } = useOperationsRole();
  const canEdit = can(OPS_PERMISSIONS.MANAGE_TARIFARIO);

  const [couriers, setCouriers] = useState<Courier[]>([]);
  const [rates, setRates] = useState<RatesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ratesOpen, setRatesOpen] = useState(false);

  const load = async () => {
    if (!companyId) return;
    setLoading(true);
    setLoadError(false);
    try {
      const [data, tariffs] = await Promise.all([fetchCouriers(companyId), getCourierRates(companyId).catch(() => null)]);
      setCouriers(data);
      setRates(tariffs);
    } catch {
      setLoadError(true);
      toast.error("No se pudieron cargar los couriers de transporte");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId]);

  const canEditTariffs = canEdit && !!rates?.capabilities.canManageRates;

  const startEdit = (courier: Courier) => {
    setEditingId(courier.id);
    setDraft({
      name: courier.name,
      phone: courier.phone || "",
      email: courier.email || "",
      isActive: courier.isActive,
      tariff: tariffOf(rates, courier.id),
    });
  };

  const startCreate = () => {
    setCreating(true);
    setEditingId("__new__");
    setDraft({ name: "", phone: "", email: "", isActive: true, tariff: EMPTY_TARIFF });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setCreating(false);
    setDraft(null);
  };

  /** Guarda tarifa base, comisión y plazo si cambiaron. Devuelve las tarifas nuevas (o las de antes). */
  const saveTariff = async (courierId: string, next: Tariff, isNew: boolean): Promise<RatesResponse | null> => {
    if (!companyId || !canEditTariffs) return rates;
    const before = tariffOf(rates, courierId);
    let current = rates;
    const base = next.tarifaBase.trim();
    const pct = next.comisionCod.trim() || "0";
    // Vaciar el campo no borra ni pone en 0 la tarifa: para desactivarla está «Tarifas por zona».
    if (base && (base !== before.tarifaBase || pct !== (before.comisionCod || "0"))) {
      const rate = generalRate(rates, courierId);
      // Cambiarla en el lugar recalcularía las entregas anteriores (también las ya liquidadas): rige desde hoy.
      if (rate && rate.validFrom === todayLima()) current = await updateCourierRate(companyId, rate.id, { deliveryFee: base, codCommissionPct: pct });
      else
        current = await createCourierRate(companyId, {
          courierId,
          deliveryFee: base,
          failedFee: rate ? String(rate.failedFee) : "0",
          returnFee: rate ? String(rate.returnFee) : "0",
          codCommissionPct: pct,
          validFrom: rate ? todayLima() : defaultValidFrom(isNew || (rates?.rates ?? []).some((r) => r.courierId === courierId)),
        });
    }
    const plazo = next.plazo.trim();
    if (plazo && plazo !== before.plazo) {
      const settings = current?.couriers.find((c) => c.id === courierId)?.settings;
      current = await saveCourierSettings(companyId, {
        courierId,
        collectDifference: settings?.collectDifference ?? true,
        paymentTermDays: Number(plazo),
      });
    }
    return current;
  };

  const saveDraft = async () => {
    if (!draft || !companyId) return;
    if (!draft.name.trim()) {
      toast.error("El nombre del courier es obligatorio");
      return;
    }
    const t = draft.tariff;
    if ((t.tarifaBase.trim() && !MONEY.test(t.tarifaBase.trim())) || (t.comisionCod.trim() && !PCT.test(t.comisionCod.trim()))) {
      toast.error("Tarifa base: hasta 2 decimales. Comisión COD: de 0 a 100 %.");
      return;
    }
    if (t.plazo.trim() && !(Number.isInteger(Number(t.plazo)) && Number(t.plazo) >= 0 && Number(t.plazo) <= 90)) {
      toast.error("El plazo de rendición va de 0 a 90 días.");
      return;
    }
    setSaving(true);
    try {
      let courierId = editingId;
      if (creating) {
        const created = await createCourier({
          name: draft.name,
          phone: draft.phone || undefined,
          email: draft.email || undefined,
          companyId,
          isActive: draft.isActive,
        });
        setCouriers((prev) => [...prev, created]);
        courierId = created.id;
        // Si la tarifa falla, «Guardar» reintenta sobre este courier en vez de crear otro.
        setCreating(false);
        setEditingId(created.id);
      } else if (editingId) {
        const updated = await updateCourier(editingId, {
          name: draft.name,
          phone: draft.phone || undefined,
          email: draft.email || undefined,
          isActive: draft.isActive,
        });
        setCouriers((prev) => prev.map((c) => (c.id === editingId ? updated : c)));
      }
      if (courierId && courierId !== "__new__") {
        try {
          setRates(await saveTariff(courierId, t, creating));
        } catch (error) {
          toast.error(liquidationErrorMessage(error, "Se guardó el courier, pero no la tarifa."));
          return;
        }
      }
      toast.success(creating ? "Courier creado" : "Courier actualizado");
      cancelEdit();
    } catch (error: unknown) {
      const axiosError = error as { response?: { data?: { message?: string } } };
      toast.error(axiosError?.response?.data?.message || "Error guardando el courier");
    } finally {
      setSaving(false);
    }
  };

  const toggleActiveQuick = async (courier: Courier) => {
    if (!canEdit) return;
    try {
      const updated = await updateCourier(courier.id, { isActive: !courier.isActive });
      setCouriers((prev) => prev.map((c) => (c.id === courier.id ? updated : c)));
    } catch {
      toast.error("No se pudo actualizar el estado del courier");
    }
  };

  // Shalom se cotiza por envío vía su propia API (quoteShalom), no con una
  // tarifa base fija — se excluye de esta tabla igual que EVA/Aliclik (ver
  // TRANSPORT_COURIERS en operationsDomain.ts). Sus tarifas de liquidación
  // (entrega, fallo, retorno) se cargan en «Tarifas por zona» (aquí o en Liquidaciones).
  const rows = useMemo(() => couriers.filter((c) => !c.name.toLowerCase().includes("shalom")), [couriers]);
  const zonesOf = (courierId: string) =>
    [...new Set((rates?.rates ?? []).filter((r) => r.courierId === courierId && r.isActive && r.zone).map((r) => r.zone!))];

  if (loadError) return <OperationsDataError retry={load} message="No se pudieron cargar los couriers de transporte." />;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-bold">Couriers de transporte</h3>
          <p className="text-xs text-muted-foreground">
            Motorizados y agencias que efectivamente entregan (Shalom, Olva, Marvisur, Flores, motorizado propio…). La tarifa base, la
            comisión COD y el plazo de rendición son los que usa Liquidaciones.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {rates && (
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setRatesOpen(true)}>
              <Settings2 className="h-4 w-4" /> Tarifas por zona
            </Button>
          )}
          {canEdit ? (
            <Button size="sm" className="gap-1.5" onClick={startCreate} disabled={editingId !== null}>
              <Plus className="h-4 w-4" /> Nuevo courier
            </Button>
          ) : (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Lock className="h-3.5 w-3.5" /> Solo lectura
            </span>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-10 text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando couriers…
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2">Nombre</th>
                  <th className="px-3 py-2">Zonas con tarifa</th>
                  <th className="px-3 py-2">Tarifa base</th>
                  <th className="px-3 py-2">Plazo de rendición</th>
                  <th className="px-3 py-2">Comisión COD</th>
                  <th className="px-3 py-2">Estado</th>
                  <th className="px-3 py-2 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {creating && draft && (
                  <EditRow draft={draft} setDraft={setDraft} onSave={saveDraft} onCancel={cancelEdit} saving={saving} tariffsEditable={canEditTariffs} zones={[]} />
                )}
                {rows.length === 0 && !creating ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-muted-foreground">
                      No hay couriers de transporte registrados. {canEdit && 'Usa "Nuevo courier" para agregar uno.'}
                    </td>
                  </tr>
                ) : (
                  rows.map((courier) => {
                    const tariff = tariffOf(rates, courier.id);
                    const zones = zonesOf(courier.id);
                    return editingId === courier.id && draft ? (
                      <EditRow
                        key={courier.id}
                        draft={draft}
                        setDraft={setDraft}
                        onSave={saveDraft}
                        onCancel={cancelEdit}
                        saving={saving}
                        tariffsEditable={canEditTariffs}
                        zones={zones}
                      />
                    ) : (
                      <tr key={courier.id} className="border-t hover:bg-muted/30">
                        <td className="px-3 py-2">
                          <p className="font-semibold">{courier.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {courier.phone || "-"} {courier.email ? `· ${courier.email}` : ""}
                          </p>
                        </td>
                        <td className="px-3 py-2">
                          <ZoneBadges zones={zones} />
                        </td>
                        <td className="px-3 py-2 tabular-nums">{tariff.tarifaBase ? `S/ ${Number(tariff.tarifaBase).toFixed(2)}` : "-"}</td>
                        <td className="px-3 py-2">{tariff.plazo ? `${tariff.plazo} día${tariff.plazo === "1" ? "" : "s"}` : `${rates?.defaultPaymentTermDays ?? 3} días (por defecto)`}</td>
                        <td className="px-3 py-2 tabular-nums">{tariff.comisionCod ? `${tariff.comisionCod}%` : "-"}</td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <Switch checked={courier.isActive} onCheckedChange={() => toggleActiveQuick(courier)} disabled={!canEdit} />
                            <span className="text-xs text-muted-foreground">{courier.isActive ? "Activo" : "Inactivo"}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Button size="sm" variant="ghost" className="gap-1.5" disabled={!canEdit || editingId !== null} onClick={() => startEdit(courier)}>
                            <Pencil className="h-3.5 w-3.5" /> Editar
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {!loading && !rates && (
        <p className="text-xs text-muted-foreground">No se pudieron leer las tarifas de liquidación: se muestran solo los datos del courier.</p>
      )}
      {companyId && (
        <RatesDialog
          companyId={companyId}
          open={ratesOpen}
          onClose={() => setRatesOpen(false)}
          onChanged={() => {
            void getCourierRates(companyId)
              .then(setRates)
              .catch(() => undefined);
          }}
        />
      )}
    </div>
  );
}

function ZoneBadges({ zones }: { zones: string[] }) {
  if (!zones.length) return <span className="text-xs text-muted-foreground">Tarifa general</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {zones.map((z) => (
        <Badge key={z} variant="outline" className="text-[10px]">
          {ZONE_MAP.get(z)?.emoji} {ZONE_MAP.get(z)?.label ?? z}
        </Badge>
      ))}
    </div>
  );
}

function EditRow({
  draft,
  setDraft,
  onSave,
  onCancel,
  saving,
  tariffsEditable,
  zones,
}: {
  draft: Draft;
  setDraft: (d: Draft) => void;
  onSave: () => void;
  onCancel: () => void;
  saving: boolean;
  tariffsEditable: boolean;
  zones: string[];
}) {
  const setTariff = (patch: Partial<Tariff>) => setDraft({ ...draft, tariff: { ...draft.tariff, ...patch } });
  return (
    <tr className="border-t bg-teal-50/40 dark:bg-teal-500/5">
      <td className="px-3 py-2 align-top">
        <Input
          list="transport-courier-names"
          name="courier-name"
          autoComplete="off"
          placeholder="Nombre del courier"
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          className="h-8 text-xs"
        />
        <datalist id="transport-courier-names">
          {TRANSPORT_COURIERS.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <Input name="courier-phone" autoComplete="off" inputMode="tel" placeholder="Teléfono" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} className="mt-1 h-8 text-xs" />
        <Input name="courier-email" autoComplete="off" inputMode="email" placeholder="Email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} className="mt-1 h-8 text-xs" />
      </td>
      <td className="px-3 py-2 align-top">
        <ZoneBadges zones={zones} />
        <p className="mt-1 max-w-[180px] text-[10px] text-muted-foreground">Por zona, distrito, fallo y retorno: «Tarifas por zona».</p>
      </td>
      <td className="px-3 py-2 align-top">
        <Input
          inputMode="decimal"
          placeholder="0.00"
          aria-label="Tarifa base"
          disabled={!tariffsEditable}
          value={draft.tariff.tarifaBase}
          onChange={(e) => setTariff({ tarifaBase: e.target.value })}
          className="h-8 w-24 text-xs"
        />
      </td>
      <td className="px-3 py-2 align-top">
        <Input
          type="number"
          min={0}
          max={90}
          placeholder="días"
          aria-label="Plazo de rendición"
          disabled={!tariffsEditable}
          value={draft.tariff.plazo}
          onChange={(e) => setTariff({ plazo: e.target.value })}
          className="h-8 w-20 text-xs"
        />
      </td>
      <td className="px-3 py-2 align-top">
        <Input
          inputMode="decimal"
          placeholder="0"
          aria-label="Comisión COD"
          disabled={!tariffsEditable}
          value={draft.tariff.comisionCod}
          onChange={(e) => setTariff({ comisionCod: e.target.value })}
          className="h-8 w-20 text-xs"
        />
      </td>
      <td className="px-3 py-2 align-top">
        <Switch checked={draft.isActive} onCheckedChange={(checked) => setDraft({ ...draft, isActive: checked })} />
      </td>
      <td className="px-3 py-2 text-right align-top">
        <div className="flex justify-end gap-1">
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onSave} disabled={saving} aria-label="Guardar">
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          </Button>
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onCancel} disabled={saving} aria-label="Cancelar">
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </td>
    </tr>
  );
}
