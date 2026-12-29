"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { DELIVERY_CODE_SETTINGS_KEY } from "@/components/delivery-codes/DeliveryCodeSettingsCard";
import { getDeliveryCodeSettings } from "@/services/deliveryCodesService";
import {
  createDeliveryLink,
  DEFAULT_DELIVERY_LINK_CONFIG,
  DELIVERY_LINK_READY_ORDER_STATUSES,
  deliveryLinkError,
  type DeliveryLinkConfig,
  type DeliveryLinkSummary,
  type DeliveryLinkValidity,
} from "@/services/deliveryLinksService";
import { admiteLinkRepartidor } from "@/utils/courierNormalizer";

export interface DeliveryLinkGuideOption {
  id: string;
  guideNumber: string;
  courierName?: string | null;
  courierPhone?: string | null;
}

export interface DeliveryLinkOrderOption {
  id: string;
  orderNumber: string;
  customerName?: string | null;
  status: string;
}

const NO_ORDERS: DeliveryLinkOrderOption[] = [];
const NO_GUIDES: DeliveryLinkGuideOption[] = [];
const NO_ORDERS_BY_GUIDE: Record<string, DeliveryLinkOrderOption[]> = {};

export const DELIVERY_LINK_COURIERS = ["Motorizado propio", "Shalom", "Olva Courier", "Aliclik", "EVA", "MERCourier", "InDriver", "Otro"];

const CONFIG_OPTIONS: Array<{ key: keyof DeliveryLinkConfig; label: string; hint: string }> = [
  { key: "showCollectAmount", label: "Mostrar monto a cobrar", hint: "El repartidor ve cuánto cobrar en cada pedido contra entrega." },
  { key: "showDni", label: "Mostrar DNI del cliente", hint: "Solo los 3 últimos dígitos." },
];

/** Qué pide el repartidor al entregar. `null` = igual que el ajuste de la tienda; true/false = elegido para esta guía. */
type DeliveryAsk = boolean | null;

interface NuevoLinkDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Guía fija (desde Detalles de Guía). Sin ella, se elige de `guides`. */
  guide?: DeliveryLinkGuideOption | null;
  guides?: DeliveryLinkGuideOption[];
  /** Pedidos por guía. Si una guía no los trae, el link lleva todos sus pedidos listos. */
  ordersByGuide?: Record<string, DeliveryLinkOrderOption[]>;
  /** FEAT-43 C1 (v2.3): solo guías y couriers de motorizado propio o courier manual. */
  soloManual?: boolean;
  onCreated: (link: DeliveryLinkSummary, url: string) => void;
}

function initialCourier(name?: string | null) {
  if (!name) return "";
  const match = DELIVERY_LINK_COURIERS.find((courier) => courier.toLowerCase() === name.trim().toLowerCase());
  return match ?? name.trim();
}

export function NuevoLinkDialog({ open, onOpenChange, guide, guides: allGuides = NO_GUIDES, ordersByGuide = NO_ORDERS_BY_GUIDE, soloManual = false, onCreated }: NuevoLinkDialogProps) {
  const [guideId, setGuideId] = useState("");
  const [driverName, setDriverName] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [courierName, setCourierName] = useState("");
  const [validity, setValidity] = useState<DeliveryLinkValidity>("TODAY");
  const [config, setConfig] = useState<DeliveryLinkConfig>(DEFAULT_DELIVERY_LINK_CONFIG);
  const [askCode, setAskCode] = useState<DeliveryAsk>(null);
  const [askPhoto, setAskPhoto] = useState<DeliveryAsk>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  // Valor de partida: el ajuste de la tienda (Entregas por validar > Códigos de entrega). Si no se puede leer, se pide todo como hoy.
  const storeSettings = useQuery({
    queryKey: DELIVERY_CODE_SETTINGS_KEY,
    queryFn: getDeliveryCodeSettings,
    enabled: open,
    retry: false,
  });
  const storeCode = storeSettings.data?.requireDeliveryCode ?? true;
  const storePhoto = storeSettings.data?.requireDeliveryPhoto ?? true;

  const guides = useMemo(
    () => (soloManual ? allGuides.filter((option) => admiteLinkRepartidor(option.courierName)) : allGuides),
    [allGuides, soloManual],
  );
  const couriers = soloManual ? DELIVERY_LINK_COURIERS.filter(admiteLinkRepartidor) : DELIVERY_LINK_COURIERS;
  const currentGuide = guide ?? guides.find((option) => option.id === guideId) ?? null;
  const orders = useMemo(() => (currentGuide ? ordersByGuide[currentGuide.id] ?? NO_ORDERS : NO_ORDERS), [currentGuide, ordersByGuide]);
  const readyOrders = useMemo(() => orders.filter((order) => DELIVERY_LINK_READY_ORDER_STATUSES.includes(order.status)), [orders]);

  useEffect(() => {
    if (!open) return;
    setGuideId(guide?.id ?? "");
    setDriverName("");
    setDriverPhone(guide?.courierPhone ?? "");
    setCourierName(initialCourier(guide?.courierName));
    setValidity("TODAY");
    setConfig(DEFAULT_DELIVERY_LINK_CONFIG);
    setAskCode(null);
    setAskPhoto(null);
    setSaving(false);
  }, [open, guide]);

  // Al cambiar de guía: todos sus pedidos listos quedan marcados.
  useEffect(() => {
    setSelected(new Set(readyOrders.map((order) => order.id)));
  }, [readyOrders]);

  const pickGuide = (id: string) => {
    setGuideId(id);
    const next = guides.find((option) => option.id === id);
    if (next?.courierName) setCourierName(initialCourier(next.courierName));
  };

  const toggleOrder = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const hasOrderList = orders.length > 0;
  const missing = !currentGuide
    ? "Elige la guía."
    : !driverName.trim()
      ? "Escribe el nombre del repartidor."
      : !courierName.trim()
        ? "Elige el courier."
        : hasOrderList && selected.size === 0
          ? "Marca al menos un pedido."
          : null;

  const submit = async () => {
    if (missing || !currentGuide) return;
    setSaving(true);
    try {
      const result = await createDeliveryLink({
        guideId: currentGuide.id,
        orderIds: hasOrderList ? [...selected] : undefined,
        driverName: driverName.trim(),
        driverPhone: driverPhone.trim() || undefined,
        courierName: courierName.trim(),
        validity,
        // Solo viaja lo que se cambió para esta guía; sin valor vale el ajuste de la tienda.
        config: {
          ...config,
          ...(askCode === null ? {} : { requireCode: askCode }),
          ...(askPhoto === null ? {} : { requirePhoto: askPhoto }),
        },
      });
      try {
        await navigator.clipboard.writeText(result.url);
        toast.success("Link generado y copiado");
      } catch {
        toast.success("Link generado");
      }
      onCreated(result.link, result.url);
      onOpenChange(false);
    } catch (error) {
      toast.error(deliveryLinkError(error, "No se pudo generar el link. Revisa los datos e inténtalo otra vez."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading">Generar nuevo link para repartidor</DialogTitle>
          <DialogDescription>
            El repartidor verá cliente, DNI, dirección, comentario y monto de los pedidos marcados. El link vence solo.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {guide ? (
            <div className="rounded-lg bg-muted/50 px-3 py-2 text-sm">
              Guía <span className="font-semibold">{guide.guideNumber}</span>
            </div>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="rep-guide">Guía</Label>
              <select
                id="rep-guide"
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                value={guideId}
                onChange={(event) => pickGuide(event.target.value)}
              >
                <option value="">Seleccionar guía…</option>
                {guides.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.guideNumber}
                    {option.courierName ? ` · ${option.courierName}` : ""}
                  </option>
                ))}
              </select>
              {guides.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  {soloManual
                    ? "No hay guías de motorizado o courier manual aprobadas, asignadas ni en ruta."
                    : "No hay guías aprobadas, asignadas ni en ruta."}
                </p>
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="rep-driver">Nombre del repartidor</Label>
              <Input
                id="rep-driver"
                value={driverName}
                maxLength={100}
                placeholder="Ej: Repartidor 1 · Shalom"
                onChange={(event) => setDriverName(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="rep-phone">Celular (opcional)</Label>
              <Input
                id="rep-phone"
                inputMode="tel"
                value={driverPhone}
                maxLength={16}
                placeholder="987654321"
                onChange={(event) => setDriverPhone(event.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="rep-courier">Courier</Label>
              <select
                id="rep-courier"
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                value={courierName}
                onChange={(event) => setCourierName(event.target.value)}
              >
                <option value="">Seleccionar courier…</option>
                {[...new Set([...couriers, ...(courierName ? [courierName] : [])])].map((courier) => (
                  <option key={courier} value={courier}>
                    {courier}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="rep-validity">Validez del link</Label>
              <select
                id="rep-validity"
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                value={validity}
                onChange={(event) => setValidity(event.target.value as DeliveryLinkValidity)}
              >
                <option value="TODAY">Solo hoy</option>
                <option value="48H">48 horas</option>
              </select>
            </div>
          </div>

          {currentGuide && (
            <div className="space-y-2">
              <Label>Pedidos a asignar</Label>
              {hasOrderList ? (
                <div className="space-y-2">
                  {orders.map((order) => {
                    const ready = DELIVERY_LINK_READY_ORDER_STATUSES.includes(order.status);
                    const checked = selected.has(order.id);
                    return (
                      <label
                        key={order.id}
                        className={`flex items-center gap-3 rounded-lg border px-3 py-2 text-sm ${
                          ready ? "cursor-pointer" : "cursor-not-allowed opacity-60"
                        } ${checked ? "border-primary bg-primary/5" : ""}`}
                      >
                        <input
                          type="checkbox"
                          className="size-4 accent-primary"
                          checked={checked}
                          disabled={!ready}
                          onChange={() => toggleOrder(order.id)}
                          aria-label={`Pedido ${order.orderNumber}`}
                        />
                        <span className="flex-1">
                          <span className="font-semibold">{order.orderNumber}</span>
                          {order.customerName ? <span className="text-muted-foreground"> · {order.customerName}</span> : null}
                        </span>
                        {!ready && <Badge variant="outline">{order.status}</Badge>}
                      </label>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Irán todos los pedidos de la guía listos para entregar.</p>
              )}
            </div>
          )}

          <div className="space-y-3 rounded-lg border p-3">
            <p className="text-sm font-medium">Qué ve el repartidor</p>
            {CONFIG_OPTIONS.map((option) => (
              <div key={option.key} className="flex items-start justify-between gap-4">
                <div>
                  <Label htmlFor={`rep-${option.key}`} className="text-sm">
                    {option.label}
                  </Label>
                  <p className="text-xs text-muted-foreground">{option.hint}</p>
                </div>
                <Switch
                  id={`rep-${option.key}`}
                  checked={config[option.key]}
                  onCheckedChange={(checked) => setConfig((current) => ({ ...current, [option.key]: checked }))}
                />
              </div>
            ))}
          </div>

          <div className="space-y-3 rounded-lg border p-3" data-testid="delivery-ask-options">
            <div>
              <p className="text-sm font-medium">Qué pide el repartidor al entregar</p>
              <p className="text-xs text-muted-foreground">
                Parte de lo que tiene configurado la tienda; aquí lo puedes cambiar solo para esta guía. El cobro siempre se pide.
              </p>
            </div>
            {(
              [
                {
                  key: "code",
                  label: "Pedir el código del cliente",
                  value: askCode,
                  store: storeCode,
                  set: setAskCode,
                },
                {
                  key: "photo",
                  label: "Pedir la foto de la entrega",
                  value: askPhoto,
                  store: storePhoto,
                  set: setAskPhoto,
                },
              ] as const
            ).map((option) => {
              const checked = option.value ?? option.store;
              return (
                <div key={option.key} className="flex items-start justify-between gap-4">
                  <div>
                    <Label htmlFor={`rep-ask-${option.key}`} className="text-sm">
                      {option.label}
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      {option.value === null
                        ? `Igual que la tienda: ${option.store ? "se pide" : "no se pide"}.`
                        : `Cambiado solo para esta guía: ${option.value ? "se pide" : "no se pide"}.`}
                    </p>
                  </div>
                  <Switch
                    id={`rep-ask-${option.key}`}
                    checked={checked}
                    disabled={storeSettings.isPending}
                    onCheckedChange={(next) => option.set(next === option.store ? null : next)}
                  />
                </div>
              );
            })}
          </div>
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-col">
          {missing && <p className="text-xs text-muted-foreground">{missing}</p>}
          <Button className="w-full" onClick={submit} disabled={Boolean(missing) || saving}>
            {saving ? <Loader2 className="animate-spin" /> : <Link2 />}
            Generar y copiar link
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
