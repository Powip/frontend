"use client";

import { useInvalidateBusinessData } from "@/hooks/useInvalidateBusinessData";

import { useState, useMemo, useEffect } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { PackagePlus, Loader2, AlertTriangle, Truck, X } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { resolveGuideOrigin } from "./guideOrigin";
import { useAuth } from "@/contexts/AuthContext";
import { useCompanyCouriers } from "@/hooks/useCompanyCouriers";
import { GuideOrderWarehouseSwitch } from "@/components/orders/GuideOrderWarehouseSwitch";
import { STOCK_WAREHOUSE_PERMISSION } from "@/lib/orderStock";
import { estimateGuide } from "@/features/shipping/shippingService";
import { CHARGE_TYPE_INFO } from "@/components/liquidaciones-courier/liquidationFormat";
import { chargeTypeFromProfile, effectiveChargeType } from "@/components/liquidaciones-courier/effectiveChargeType";
import {
  costInputValue,
  costSourceText,
  editedCarrierCosts,
  effectiveCostCents,
  estimateInput,
  guideCostTotals,
  invalidCostOrderIds,
  parseSoles,
  soles,
} from "./guideCostForm";

interface SelectedOrder {
  id: string;
  storeId?: string;
  inventoryId?: string | null;
  stockStoreId?: string | null;
  orderNumber: string;
  clientName: string;
  address: string;
  district: string;
  total: number;
  pendingPayment: number;
  zone?: string;
  /** FEAT-24 H12-D3: con estos datos se ofrece cambiar el almacén antes del despacho. */
  status?: string | null;
  stockState?: string | null;
  externalSource?: string | null;
}

interface CreateGuideModalProps {
  open: boolean;
  onClose: () => void;
  selectedOrders: SelectedOrder[];
  storeId: string;
  onConfirm: (guidesData: CreateGuideData[]) => Promise<void | boolean>;
  isLoading?: boolean;
  defaultCourierId?: string | null;
  defaultCourierName?: string | null;
  /** Quita un pedido de la guía en armado (no borra el pedido). Sin esta prop no se muestra el botón. */
  onRemoveOrder?: (orderId: string) => void;
}

export interface CreateGuideData {
  storeId: string;
  orderIds: string[];
  deliveryZones: string[]; // Array de zonas cubiertas
  deliveryType: "MOTO" | "COURIER";
  scheduledDate?: string;
  chargeType?: "PREPAGADO" | "CONTRA_ENTREGA" | "CORTESIA";
  amountToCollect?: number;
  notes?: string;
  courierId?: string;
  courierName?: string;
  /** FEAT-39 T2: solo los costos escritos a mano (soles); los demás los estima ms-courier con la ficha del courier. */
  orderCarrierCosts?: Record<string, number>;
  /** FEAT-39 T2: monto total del viaje en soles (obligatorio si la tarifa del courier es variable). */
  tripAmount?: number;
  /** FEAT-39 T2: operador de almacén (EVA); su tarifa va aparte del costo del courier. */
  operatorCourierId?: string;
}

/** Espera a que se deje de escribir antes de volver a pedir el estimado. */
function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

const CHARGE_TYPE_OPTIONS = [
  { value: "PREPAGADO", label: "Prepagado (ya pagó)" },
  { value: "CONTRA_ENTREGA", label: "Contra entrega" },
  { value: "CORTESIA", label: "Cortesía" },
];

const ZONE_COLORS: Record<string, string> = {
  LIMA_NORTE: "bg-blue-100 text-blue-800",
  CALLAO: "bg-yellow-100 text-yellow-800",
  LIMA_CENTRO: "bg-green-100 text-green-800",
  LIMA_SUR: "bg-primary/10 text-primary",
  LIMA_ESTE: "bg-orange-100 text-orange-800",
  ZONAS_ALEDANAS: "bg-gray-100 text-gray-800",
  PROVINCIAS: "bg-red-100 text-red-800",
};

const ZONE_LABELS: Record<string, string> = {
  LIMA_NORTE: "🟦 Lima Norte",
  CALLAO: "🟨 Callao",
  LIMA_CENTRO: "🟩 Lima Centro",
  LIMA_SUR: "🟪 Lima Sur",
  LIMA_ESTE: "🟧 Lima Este",
  ZONAS_ALEDANAS: "⛰️ Zonas Aledañas",
  PROVINCIAS: "🧭 Provincias",
};

// Determinar tipo de despacho según zona
const getDeliveryType = (zone: string): "MOTO" | "COURIER" => {
  if (zone === "ZONAS_ALEDANAS" || zone === "PROVINCIAS") {
    return "COURIER";
  }
  return "MOTO";
};

export default function CreateGuideModal({
  open,
  onClose,
  selectedOrders,
  storeId: _legacyStoreId,
  onConfirm,
  isLoading = false,
  defaultCourierId,
  defaultCourierName,
  onRemoveOrder,
}: CreateGuideModalProps) {
  const invalidateBusinessData = useInvalidateBusinessData();
  const { auth, hasPermission } = useAuth();
  const stores = auth?.company?.stores;
  // FEAT-24 H12-D3: cambiar el almacén del pedido desde la guía (permiso de Operaciones, antes del despacho).
  const companyId = auth?.company?.id ?? "";
  const canSwitchWarehouse = Boolean(companyId) && hasPermission(STOCK_WAREHOUSE_PERMISSION);
  const [warehouseOverrides, setWarehouseOverrides] = useState<Record<string, string>>({});
  const origin = useMemo(
    () => resolveGuideOrigin(selectedOrders, stores?.map((store) => store.id) ?? []),
    [selectedOrders, stores],
  );
  const { couriers, loading: couriersLoading, error: couriersError, retry: retryCouriers } = useCompanyCouriers(open);
  const [selectedCourierId, setSelectedCourierId] = useState<string>("");
  const [deliveryType, setDeliveryType] = useState<"MOTO" | "COURIER">(
    "COURIER",
  );

  const [chargeType, setChargeType] = useState<
    "PREPAGADO" | "CONTRA_ENTREGA" | "CORTESIA"
  >("CONTRA_ENTREGA");
  const [notes, setNotes] = useState("");
  // FEAT-39 T2: solo lo escrito a mano (string del input); lo demás es el estimado de la ficha.
  const [carrierCosts, setCarrierCosts] = useState<Record<string, string>>({});
  const [tripText, setTripText] = useState("");
  const [operatorId, setOperatorId] = useState("");
  const hasSelectedCourier = selectedCourierId === "MOTORIZADO_PROPIO" ||
    selectedCourierId === "OTROS" || couriers.some((courier) => courier.id === selectedCourierId);

  // FEAT-39 T2 — estimado con la ficha del courier (misma función que usa ms-courier al crear la guía).
  const orderIds = useMemo(() => selectedOrders.map((o) => o.id), [selectedOrders]);
  const cardCourierId = couriers.some((courier) => courier.id === selectedCourierId) ? selectedCourierId : undefined;
  const tripParsed = parseSoles(tripText);
  const tripForEstimate = useDebounced(typeof tripParsed === "number" ? tripParsed : null, 400);
  const estimateQuery = useQuery({
    queryKey: ["guide-estimate", companyId, orderIds, cardCourierId ?? null, tripForEstimate, operatorId || null],
    queryFn: ({ signal }) =>
      estimateGuide(
        companyId,
        {
          orderIds,
          courierId: cardCourierId,
          tripAmount: tripForEstimate ?? undefined,
          operatorCourierId: operatorId || undefined,
        },
        signal,
      ),
    enabled: open && Boolean(companyId) && orderIds.length > 0 && orderIds.length <= 500,
    staleTime: 30_000,
    retry: false,
    placeholderData: keepPreviousData,
  });
  const estimate = estimateQuery.data;
  const coverage = useMemo(() => new Map((estimate?.couriers ?? []).map((c) => [c.courierId, c])), [estimate]);
  const operators = estimate?.operators ?? [];
  const operatorIds = new Set(operators.map((o) => o.courierId));
  const selectedCoverage = cardCourierId ? coverage.get(cardCourierId) : undefined;
  const selectedEstimate = estimate?.selected && estimate.selected.courierId === cardCourierId ? estimate.selected : null;
  const estimateByOrder = new Map((selectedEstimate?.orders ?? []).map((o) => [o.orderId, o]));
  const tripMode = Boolean(selectedCoverage && (selectedCoverage.model === "VARIABLE" || selectedCoverage.perUnit === "TRIP"));
  const tripMissing = Boolean(selectedCoverage?.needsTripAmount) && tripParsed === null;
  const tripInvalid = tripMode && tripParsed === "invalid";
  const invalidCosts = invalidCostOrderIds(carrierCosts, orderIds);
  const totals = guideCostTotals(carrierCosts, selectedEstimate, orderIds);
  const fichaChargeType = selectedCoverage?.defaultChargeType ?? null;
  // FEAT-39 T5 R9 — tipo con el que se va a liquidar la guía (misma tabla de casos que ms-courier).
  const guideCourierName =
    selectedCourierId === "MOTORIZADO_PROPIO"
      ? "Motorizado Propio"
      : selectedCourierId === "OTROS"
        ? "Otros"
        : (couriers.find((c) => c.id === selectedCourierId)?.name ?? null);
  const liquidationType = effectiveChargeType(chargeType, fichaChargeType, guideCourierName);
  const liquidationFromProfile = chargeTypeFromProfile(chargeType, fichaChargeType);
  const costBlocked = tripMissing || tripInvalid || invalidCosts.length > 0;

  // Fecha de hoy formateada
  const todayFormatted = new Date().toLocaleDateString("es-PE", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  // Pre-seleccionar courier del pedido una vez que los couriers carguen
  useEffect(() => {
    if (!open || selectedCourierId) return;

    const defaultName = defaultCourierName?.trim().toLowerCase();
    if (defaultName === "otros") {
      setSelectedCourierId("OTROS");
      return;
    }
    if (couriers.length === 0) return;

    if (defaultCourierId) {
      const match = couriers.find((c) => c.id === defaultCourierId);
      if (match) {
        setSelectedCourierId(match.id);
        return;
      }
    }

    if (defaultName) {
      const matches = couriers.filter((c) => c.name.trim().toLowerCase() === defaultName);
      if (matches.length === 1) setSelectedCourierId(matches[0].id);
    }
  }, [open, couriers, defaultCourierId, defaultCourierName, selectedCourierId]);

  const totalAmount = useMemo(() => {
    return selectedOrders.reduce((acc, o) => acc + o.pendingPayment, 0);
  }, [selectedOrders]);

  const handleSubmit = async () => {
    if (isLoading || origin.error || !origin.storeId || couriersLoading || !hasSelectedCourier || costBlocked) return;
    let courierId: string | undefined = undefined;
    let courierName: string | undefined = undefined;

    if (selectedCourierId === "MOTORIZADO_PROPIO") {
      courierName = "Motorizado Propio";
    } else if (selectedCourierId === "OTROS") {
      courierName = "Otros";
    } else {
      const selected = couriers.find((c) => c.id === selectedCourierId);
      if (selected) {
        courierId = selected.id;
        courierName = selected.name;
      }
    }

    const guideData: CreateGuideData = {
      storeId: origin.storeId,
      orderIds: selectedOrders.map((o) => o.id),
      deliveryZones: Array.from(
        new Set(selectedOrders.map((o) => o.zone || "SIN_ZONA")),
      ),
      deliveryType,
      chargeType,
      amountToCollect:
        chargeType === "CONTRA_ENTREGA" ? totalAmount : undefined,
      notes: notes || undefined,
      courierId,
      courierName,
      orderCarrierCosts: editedCarrierCosts(carrierCosts, orderIds),
      ...(tripMode && typeof tripParsed === "number" ? { tripAmount: tripParsed } : {}),
      ...(courierId && operatorId ? { operatorCourierId: operatorId } : {}),
    };

    const confirmed = await onConfirm([guideData]);
    if (confirmed !== false) await invalidateBusinessData();
  };

  const handleClose = () => {
    setChargeType("CONTRA_ENTREGA");
    setNotes("");
    setSelectedCourierId("");
    setCarrierCosts({});
    setTripText("");
    setOperatorId("");
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        {origin.error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">{origin.error}</p>}
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PackagePlus className="h-5 w-5" />
            Generar Guía de Envío
          </DialogTitle>
          <DialogDescription>
            {`Se creará una guía para ${selectedOrders.length} pedido(s)`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-4">
            {/* Selector de Courier */}
            <div className="space-y-2">
              <Label>Courier / Método de Envío</Label>
              <Select
                disabled={couriersLoading || isLoading}
                value={selectedCourierId}
                onValueChange={(v) => {
                  setSelectedCourierId(v);
                  if (v === "MOTORIZADO_PROPIO") {
                    setDeliveryType("MOTO");
                  } else {
                    setDeliveryType("COURIER");
                  }
                }}
              >
                <SelectTrigger aria-label="Courier">
                  <SelectValue placeholder={couriersLoading ? "Cargando couriers…" : "Seleccionar courier"} />
                </SelectTrigger>
                <SelectContent>
                  {/* FEAT-39 T2: los operadores de almacén van en su propio selector, no como courier. */}
                  {couriers
                    .filter((courier) => !operatorIds.has(courier.id) || courier.id === selectedCourierId)
                    .map((courier) => {
                      const info = coverage.get(courier.id);
                      return (
                        <SelectItem key={courier.id} value={courier.id}>
                          {courier.name}
                          {info && (
                            <span className="ml-2 text-xs text-muted-foreground">
                              {!info.hasTariff
                                ? "· sin tarifa"
                                : info.needsTripAmount
                                  ? "· monto por viaje"
                                  : `· atiende ${info.served} de ${info.total}`}
                            </span>
                          )}
                        </SelectItem>
                      );
                    })}
                  <SelectItem value="MOTORIZADO_PROPIO">
                    Motorizado Propio
                  </SelectItem>
                  <SelectItem value="OTROS">Otros</SelectItem>
                </SelectContent>
              </Select>
              {couriersError && (
                <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
                  <span>No se pudieron cargar los couriers.</span>
                  <Button type="button" variant="outline" size="sm" onClick={() => void retryCouriers()}>
                    Reintentar
                  </Button>
                </div>
              )}
            </div>

            {/* FEAT-39 T2: monto del viaje (tarifa por viaje o variable) y operador de almacén. */}
            {tripMode && (
              <div className="space-y-1">
                <Label htmlFor="guide-trip-amount">
                  Monto total del viaje (S/){selectedCoverage?.needsTripAmount ? " *" : ""}
                </Label>
                <Input
                  id="guide-trip-amount"
                  inputMode="decimal"
                  placeholder={selectedEstimate?.tripCents != null ? (selectedEstimate.tripCents / 100).toFixed(2) : "0.00"}
                  value={tripText}
                  onChange={(e) => setTripText(e.target.value)}
                  aria-invalid={tripMissing || tripInvalid}
                />
                <p className={`text-xs ${tripMissing || tripInvalid ? "text-destructive" : "text-muted-foreground"}`}>
                  {tripInvalid
                    ? "Escribe un monto en soles con hasta 2 decimales."
                    : selectedCoverage?.needsTripAmount
                      ? "Este courier cobra por viaje: escribe el monto total; se reparte entre los pedidos."
                      : "Vacío = el monto de la ficha. Se reparte entre los pedidos."}
                </p>
              </div>
            )}
            {cardCourierId && operators.length > 0 && (
              <div className="space-y-1">
                <Label>Operador de almacén (opcional)</Label>
                <Select value={operatorId || "NINGUNO"} onValueChange={(v) => setOperatorId(v === "NINGUNO" ? "" : v)} disabled={isLoading}>
                  <SelectTrigger aria-label="Operador de almacén">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NINGUNO">Ninguno</SelectItem>
                    {operators.map((operator) => (
                      <SelectItem key={operator.courierId} value={operator.courierId}>
                        {operator.name}
                        {!operator.hasTariff && <span className="ml-2 text-xs text-muted-foreground">· sin tarifa</span>}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {/* Resumen de pedidos (Lista simple) */}
          <div className="border rounded-lg p-3 bg-muted/30">
            <h4 className="font-medium mb-2">
              Pedidos a incluir ({selectedOrders.length}):
            </h4>
            <div className="space-y-2 max-h-60 overflow-y-auto pr-2">
              {selectedOrders.map((order) => (
                <div
                  key={order.id}
                  className="flex justify-between items-center text-sm border-b pb-2 last:border-0"
                >
                  <div>
                    <span className="font-medium">{order.orderNumber}</span>
                    <span className="text-muted-foreground ml-2">
                      {order.clientName}
                    </span>
                    <Badge variant="outline" className="ml-2 text-xs">
                      {ZONE_LABELS[order.zone || ""] ||
                        order.zone ||
                        "Sin Zona"}
                    </Badge>
                    {canSwitchWarehouse && order.status ? (
                      <GuideOrderWarehouseSwitch
                        key={`${order.id}:${warehouseOverrides[order.id] ?? order.inventoryId ?? ""}`}
                        companyId={companyId}
                        order={{ ...order, inventoryId: warehouseOverrides[order.id] ?? order.inventoryId }}
                        onChanged={(inventoryId) => {
                          setWarehouseOverrides((prev) => ({ ...prev, [order.id]: inventoryId }));
                          void invalidateBusinessData();
                        }}
                      />
                    ) : null}
                  </div>
                  <div className="text-right">
                    {onRemoveOrder && selectedOrders.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs text-muted-foreground hover:text-red-600"
                        aria-label={`Quitar pedido ${order.orderNumber} de la guía`}
                        title="Quitar de la guía (no borra el pedido)"
                        disabled={isLoading}
                        onClick={() => onRemoveOrder(order.id)}
                      >
                        <X className="h-3.5 w-3.5 mr-1" />
                        Quitar
                      </Button>
                    )}
                    <span className="text-muted-foreground text-xs block">
                      {order.district}
                    </span>
                    {order.pendingPayment > 0 && (
                      <span className="text-red-600 font-medium">
                        Pendiente: S/{order.pendingPayment.toFixed(2)}
                      </span>
                    )}
                    <div className="mt-1">
                      <Label htmlFor={`guide-cost-${order.id}`} className="text-[10px] uppercase text-muted-foreground">
                        Costo de envío (courier)
                      </Label>
                      <Input
                        id={`guide-cost-${order.id}`}
                        inputMode="decimal"
                        placeholder={estimateInput(estimateByOrder.get(order.id)) || "0.00"}
                        className="h-8 text-right text-xs"
                        aria-invalid={invalidCosts.includes(order.id)}
                        value={costInputValue(carrierCosts, estimateByOrder.get(order.id), order.id)}
                        onChange={(e) =>
                          setCarrierCosts((prev) => ({
                            ...prev,
                            [order.id]: e.target.value,
                          }))
                        }
                      />
                      {(() => {
                        const row = estimateByOrder.get(order.id);
                        const cost = effectiveCostCents(carrierCosts, row, order.id);
                        return (
                          <span className="mt-0.5 block max-w-[14rem] text-[10px] leading-tight text-muted-foreground">
                            {invalidCosts.includes(order.id) ? (
                              <span className="text-destructive">Monto no válido</span>
                            ) : (
                              costSourceText(carrierCosts, row, order.id)
                            )}
                            {row && cost !== null && (
                              <span className="block">
                                Cobrado {soles(row.chargedCents)} · Margen {soles(row.chargedCents - cost - (row.operatorCents ?? 0))}
                                {row.operatorCents ? ` (operador ${soles(row.operatorCents)})` : ""}
                              </span>
                            )}
                          </span>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {totalAmount > 0 && (
              <div className="mt-3 pt-2 border-t flex justify-between font-semibold">
                <span>Total a cobrar:</span>
                <span className="text-red-600">S/{totalAmount.toFixed(2)}</span>
              </div>
            )}
            {/* FEAT-39 T2: lo cobrado por envío, lo que cuesta y el margen. */}
            {selectedEstimate && (
              <dl aria-label="Costo de la guía" className="mt-2 grid grid-cols-2 gap-x-4 gap-y-0.5 border-t pt-2 text-xs sm:grid-cols-4">
                <div>
                  <dt className="text-muted-foreground">Envío cobrado</dt>
                  <dd className="font-medium tabular-nums">{soles(totals.chargedCents)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Costo courier</dt>
                  <dd className="font-medium tabular-nums">{soles(totals.costCents)}</dd>
                </div>
                {totals.operatorCents > 0 && (
                  <div>
                    <dt className="text-muted-foreground">Operador</dt>
                    <dd className="font-medium tabular-nums">{soles(totals.operatorCents)}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-muted-foreground">Margen</dt>
                  <dd className={`font-medium tabular-nums ${totals.marginCents < 0 ? "text-red-600" : ""}`}>{soles(totals.marginCents)}</dd>
                </div>
                {totals.missing > 0 && (
                  <p className="col-span-full text-amber-700">
                    {totals.missing === 1 ? "1 pedido sin costo" : `${totals.missing} pedidos sin costo`}: escríbelo o queda sin costo.
                  </p>
                )}
              </dl>
            )}
            {estimateQuery.isError && cardCourierId && (
              <p className="mt-2 text-xs text-muted-foreground">
                No se pudo calcular el costo con la ficha del courier: escríbelo a mano si lo sabes.
              </p>
            )}
          </div>

          {/* Fecha de hoy (solo display) */}
          <div className="space-y-2">
            <Label>Fecha de creación</Label>
            <Input value={todayFormatted} disabled className="capitalize" />
          </div>

          {/* Tipo de cobro */}
          <div className="space-y-2">
            <Label htmlFor="chargeType">Tipo de cobro</Label>
            <select
              id="chargeType"
              className="w-full border rounded-md px-3 py-2 bg-background text-foreground"
              value={chargeType}
              onChange={(e) =>
                setChargeType(e.target.value as typeof chargeType)
              }
            >
              {CHARGE_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {hasSelectedCourier && (
              <p className="text-xs text-muted-foreground">
                Liquidación: <span className="font-medium text-foreground">{CHARGE_TYPE_INFO[liquidationType].label}</span>
                {liquidationFromProfile ? " (de la ficha)" : ""}. Se puede cambiar en Liquidaciones.
              </p>
            )}
          </div>

          {/* Notas */}
          <div className="space-y-2">
            <Label htmlFor="notes">Notas adicionales</Label>
            <Textarea
              id="notes"
              placeholder="Instrucciones especiales, referencias, etc."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose} disabled={isLoading}>
            Cancelar
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={
              isLoading || couriersLoading || !!origin.error || selectedOrders.length === 0 || !hasSelectedCourier || costBlocked
            }
            className="bg-teal-600 hover:bg-teal-700"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Generando...
              </>
            ) : (
              <>
                <PackagePlus className="h-4 w-4 mr-2" />
                Generar Guía
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
