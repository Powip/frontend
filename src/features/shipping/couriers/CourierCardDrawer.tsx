"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { updateCourier } from "@/services/courierService";
import {
  createTariffVersion,
  getCourierCard,
  listShippingZones,
  saveCourierProfile,
  shippingErrorMessage,
} from "../shippingService";
import type { CourierCardDetail, DeliveryMode, ShippingZone } from "../types";
import CourierChargesFields from "./CourierChargesFields";
import CourierHistory from "./CourierHistory";
import CourierSettlementFields from "./CourierSettlementFields";
import CourierTariffEditor from "./CourierTariffEditor";
import { dayLabel } from "./format";
import { profileDraftFrom, profileInputFrom, type ProfileDraft } from "./profileDraft";
import { draftError, draftFrom, draftToInput, validFromRange, type TariffDraft } from "./tariffDraft";

/**
 * FEAT-39 — ficha única del courier: Datos, Tarifa que te cobra, Cargos, Cómo liquida e Historial. Tarifa y Cargos
 * son un mismo borrador y se guardan juntos como una versión nueva; Datos y Cómo liquida guardan el perfil.
 */
export type CourierCardTab = "datos" | "tarifa" | "cargos" | "liquida" | "historial";

const TABS: { value: CourierCardTab; label: string }[] = [
  { value: "datos", label: "Datos" },
  { value: "tarifa", label: "Tarifa que te cobra" },
  { value: "cargos", label: "Cargos" },
  { value: "liquida", label: "Cómo liquida" },
  { value: "historial", label: "Historial" },
];

const DELIVERY: { value: DeliveryMode; label: string }[] = [
  { value: "DOMICILIO", label: "A domicilio" },
  { value: "AGENCIA", label: "Recojo en agencia" },
  { value: "AMBOS", label: "Ambos" },
];

const tariffDraftFrom = (card: CourierCardDetail) =>
  draftFrom(card.history[0] ?? card.tariff, card.profile.integration, validFromRange(card.history).initial);

/** Qué borradores se vuelven a armar desde la ficha guardada: solo el de lo que se guardó (lo demás sigue en edición). */
type Saved = "all" | "tariff" | "profile" | "data";

export default function CourierCardDrawer({
  companyId,
  courierId,
  initialTab = "tarifa",
  open,
  onOpenChange,
  onChanged,
  onGoToZones,
}: {
  companyId: string;
  courierId: string | null;
  initialTab?: CourierCardTab;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Algo se guardó: la lista se refresca. */
  onChanged: () => void;
  onGoToZones?: () => void;
}) {
  const [tab, setTab] = useState<CourierCardTab>(initialTab);
  const [card, setCard] = useState<CourierCardDetail | null>(null);
  const [zones, setZones] = useState<ShippingZone[]>([]);
  const [tariff, setTariff] = useState<TariffDraft | null>(null);
  const [profile, setProfile] = useState<ProfileDraft | null>(null);
  const [contact, setContact] = useState({ name: "", phone: "", email: "" });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const applyCard = useCallback((next: CourierCardDetail, saved: Saved = "all") => {
    setCard(next);
    if (saved === "all" || saved === "tariff") setTariff(tariffDraftFrom(next));
    if (saved !== "tariff") setProfile(profileDraftFrom(next));
    if (saved === "all" || saved === "data") setContact({ name: next.name, phone: next.phone ?? "", email: next.email ?? "" });
  }, []);

  useEffect(() => setTab(initialTab), [initialTab, courierId]);

  useEffect(() => {
    if (!open || !courierId) return;
    const controller = new AbortController();
    setCard(null);
    setError(null);
    Promise.all([getCourierCard(companyId, courierId, controller.signal), listShippingZones(companyId, controller.signal)])
      .then(([next, zoneList]) => {
        applyCard(next);
        setZones(zoneList.zones);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(shippingErrorMessage(err, "No se pudo cargar la ficha del courier"));
      });
    return () => controller.abort();
  }, [open, companyId, courierId, applyCard]);

  // «Actualizar ahora» trae la ficha nueva (estado de la sincronización) sin pisar lo que se está editando.
  const refreshCard = useCallback((next: CourierCardDetail) => setCard(next), []);

  const canManage = !!card?.capabilities.canManage;
  const isApi = !!card?.profile.integration;

  const run = async (saved: Saved, action: () => Promise<CourierCardDetail>) => {
    setSaving(true);
    setError(null);
    try {
      applyCard(await action(), saved);
      onChanged();
    } catch (err) {
      setError(shippingErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const saveTariff = () => {
    if (!tariff || !courierId) return;
    const invalid = draftError(tariff, zones);
    if (invalid) return setError(invalid);
    return run("tariff", () => createTariffVersion(companyId, courierId, draftToInput(tariff)));
  };
  const profileInput = () => {
    if (!profile) return null;
    const result = profileInputFrom(profile);
    if ("error" in result) {
      setError(result.error);
      return null;
    }
    return result.input;
  };
  const saveProfile = () => {
    const input = courierId && profileInput();
    if (!input || !courierId) return;
    return run("profile", () => saveCourierProfile(companyId, courierId, input));
  };
  const saveData = () => {
    if (!profile || !courierId) return;
    if (!contact.name.trim()) return setError("El nombre es obligatorio");
    const input = profileInput();
    if (!input) return;
    return run("data", async () => {
      await updateCourier(courierId, {
        ...(isApi ? {} : { name: contact.name.trim() }),
        phone: contact.phone.trim(),
        email: contact.email.trim(),
      });
      return saveCourierProfile(companyId, courierId, input);
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-3xl">
        <SheetHeader className="border-b px-6 py-4">
          <SheetTitle>{card?.name ?? "Courier"}</SheetTitle>
          <SheetDescription>
            {card
              ? `${isApi ? "Integrado por API · tarifas automáticas" : "Courier manual · tarifas que registras tú"} · ID ${card.id.slice(0, 8)}`
              : "Cargando…"}
          </SheetDescription>
        </SheetHeader>

        <Tabs value={tab} onValueChange={(value) => setTab(value as CourierCardTab)} className="flex min-h-0 flex-1 flex-col">
          <TabsList className="mx-6 mt-3 h-auto flex-wrap justify-start">
            {TABS.map((item) => (
              <TabsTrigger key={item.value} value={item.value}>
                {item.label}
              </TabsTrigger>
            ))}
          </TabsList>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
            {error && (
              <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
                {error}
              </div>
            )}
            {card && tariff && profile && (
              <>
                <TabsContent value="datos" className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    {(
                      [
                        ["name", "Nombre / Razón social"],
                        ["phone", "Teléfono"],
                        ["email", "Email"],
                      ] as const
                    ).map(([key, label]) => (
                      <div key={key} className="space-y-1.5">
                        <Label htmlFor={`courier-data-${key}`}>{label}</Label>
                        <Input
                          id={`courier-data-${key}`}
                          autoComplete="off"
                          value={contact[key]}
                          disabled={!canManage || (key === "name" && isApi)}
                          onChange={(event) => setContact({ ...contact, [key]: event.target.value })}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="space-y-2">
                    <span className="text-sm font-medium">¿Cómo entrega?</span>
                    <RadioGroup
                      value={profile.deliveryMode}
                      onValueChange={(value) => setProfile({ ...profile, deliveryMode: value as DeliveryMode })}
                      disabled={!canManage || isApi}
                      className="flex flex-wrap gap-4"
                    >
                      {DELIVERY.map((item) => (
                        <label key={item.value} htmlFor={`courier-delivery-${item.value}`} className="flex items-center gap-2 text-sm">
                          <RadioGroupItem id={`courier-delivery-${item.value}`} value={item.value} />
                          {item.label}
                        </label>
                      ))}
                    </RadioGroup>
                    {isApi && <p className="text-xs text-muted-foreground">Viene de la integración con la API.</p>}
                  </div>
                </TabsContent>
                <TabsContent value="tarifa">
                  <CourierTariffEditor
                    companyId={companyId}
                    card={card}
                    draft={tariff}
                    onDraft={setTariff}
                    zones={zones}
                    canManage={canManage}
                    onCardChange={refreshCard}
                    onGoToZones={onGoToZones}
                  />
                </TabsContent>
                <TabsContent value="cargos">
                  <CourierChargesFields draft={tariff} onDraft={setTariff} disabled={!canManage} />
                </TabsContent>
                <TabsContent value="liquida">
                  <CourierSettlementFields draft={profile} onDraft={setProfile} integration={card.profile.integration} disabled={!canManage} />
                </TabsContent>
                <TabsContent value="historial">
                  <CourierHistory history={card.history} />
                </TabsContent>
              </>
            )}
            {!card && !error && <p className="text-sm text-muted-foreground">Cargando ficha…</p>}
          </div>
        </Tabs>

        {card && canManage && tab !== "historial" && (
          <SheetFooter className="border-t px-6 py-3">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Cerrar
            </Button>
            {(tab === "tarifa" || tab === "cargos") && tariff && (
              <Button onClick={() => void saveTariff()} disabled={saving}>
                Guardar tarifa (rige desde {dayLabel(tariff.validFrom)})
              </Button>
            )}
            {tab === "liquida" && (
              <Button onClick={() => void saveProfile()} disabled={saving}>
                Guardar
              </Button>
            )}
            {tab === "datos" && (
              <Button onClick={() => void saveData()} disabled={saving}>
                Guardar datos
              </Button>
            )}
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
}
