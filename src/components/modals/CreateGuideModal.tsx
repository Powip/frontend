"use client";

import { useInvalidateBusinessData } from "@/hooks/useInvalidateBusinessData";

import { Fragment, useState, useMemo, useEffect, useRef } from "react";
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
import { PackagePlus, Loader2, AlertTriangle, X } from "lucide-react";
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
import { isShalomCourier } from "@/utils/courierNormalizer";
import {
  costInputValue,
  costSourceText,
  courierChangeNotice,
  courierOfferable,
  editedCarrierCosts,
  effectiveCostCents,
  estimateInput,
  guideCostTotals,
  guideDestination,
  invalidCostOrderIds,
  ordersSaleCourier,
  OTHERS_VALUE,
  OWN_MOTO_VALUE,
  parseSoles,
  preloadCourier,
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
  /** FEAT-39 T6 (6.7): courier que registró la venta (respaldo si ms-courier no manda `saleCourier`). */
  courierId?: string | null;
  courier?: string | null;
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

/**
 * FEAT-39 T6 (6.7): cuánto se espera al estimado (con el courier de la venta, C2) antes de precargar sin él. Si
 * ms-courier no responde, la guía se arma igual con las props o los pedidos.
 */
const PRELOAD_WAIT_MS = 8000;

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
  const hasSelectedCourier = selectedCourierId === OWN_MOTO_VALUE ||
    selectedCourierId === OTHERS_VALUE || couriers.some((courier) => courier.id === selectedCourierId);

  // FEAT-39 T2 — estimado con la ficha del courier (misma función que usa ms-courier al crear la guía).
  const orderIds = useMemo(() => selectedOrders.map((o) => o.id), [selectedOrders]);
  const cardCourierId = couriers.some((courier) => courier.id === selectedCourierId) ? selectedCourierId : undefined;
  const tripParsed = parseSoles(tripText);
  const tripForEstimate = useDebounced(typeof tripParsed === "number" ? tripParsed : null, 400);
  const estimateEnabled = open && Boolean(companyId) && orderIds.length > 0 && orderIds.length <= 500;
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
    enabled: estimateEnabled,
    staleTime: 30_000,
    retry: false,
    placeholderData: keepPreviousData,
  });
  const estimate = estimateQuery.data;
  // El estimado de ESTOS pedidos: el de `keepPreviousData` puede ser de otra selección (el modal queda montado en
  // NuevaGuiaDialog) y no sirve para precargar ni para avisar.
  const freshEstimate = estimateQuery.isPlaceholderData ? undefined : estimate;
  const coverage = useMemo(() => new Map((estimate?.couriers ?? []).map((c) => [c.courierId, c])), [estimate]);
  const operators = useMemo(() => estimate?.operators ?? [], [estimate]);
  const operatorIds = useMemo(() => new Set(operators.map((o) => o.courierId)), [operators]);
  // FEAT-39 T6 (C2): lo que registró la venta por pedido (courier, agencia, cobro). Sin T6 en ms-courier: undefined.
  const saleOrders = estimate?.orders;
  const saleOrderById = new Map((saleOrders ?? []).map((o) => [o.orderId, o]));
  const selectedCoverage = cardCourierId ? coverage.get(cardCourierId) : undefined;
  const selectedEstimate = estimate?.selected && estimate.selected.courierId === cardCourierId ? estimate.selected : null;
  const estimateByOrder = new Map((selectedEstimate?.orders ?? []).map((o) => [o.orderId, o]));
  const tripMode = Boolean(selectedCoverage && (selectedCoverage.model === "VARIABLE" || selectedCoverage.perUnit === "TRIP"));
  const tripMissing = Boolean(selectedCoverage?.needsTripAmount) && tripParsed === null;
  const tripInvalid = tripMode && tripParsed === "invalid";
  const invalidCosts = invalidCostOrderIds(carrierCosts, orderIds);
  const totals = guideCostTotals(carrierCosts, selectedEstimate, orderIds, saleOrders);
  const fichaChargeType = selectedCoverage?.defaultChargeType ?? null;
  // FEAT-39 T5 R9 — tipo con el que se va a liquidar la guía (misma tabla de casos que ms-courier).
  const guideCourierName =
    selectedCourierId === OWN_MOTO_VALUE
      ? "Motorizado Propio"
      : selectedCourierId === OTHERS_VALUE
        ? "Otros"
        : (couriers.find((c) => c.id === selectedCourierId)?.name ?? null);
  // FEAT-39 T6 (6.8): Shalom entrega en agencia; un pedido sin agencia la elige en Shalom Pro.
  const courierUsesAgency = selectedCoverage?.integration === "SHALOM" || isShalomCourier(guideCourierName);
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

  // FEAT-39 T6 (6.7): estado de la precarga en esta apertura. `degraded` = se precargó sin el estimado (no se sabía la
  // clase del courier); `touched` = el usuario eligió un courier (desde ahí no se le cambia nada).
  const preload = useRef({ done: false, degraded: false, touched: false });

  const applyCourier = (value: string) => {
    setSelectedCourierId(value);
    setDeliveryType(value === OWN_MOTO_VALUE ? "MOTO" : "COURIER");
  };
  const selectCourier = (value: string) => {
    preload.current.touched = true;
    applyCourier(value);
  };

  // Al cerrar (con «Cancelar» o desde el padre, que en NuevaGuiaDialog deja el modal montado) se reinicia la precarga y
  // el formulario: la próxima apertura puede ser con otros pedidos.
  const [estimateWaitOver, setEstimateWaitOver] = useState(false);
  useEffect(() => {
    preload.current = { done: false, degraded: false, touched: false };
    setEstimateWaitOver(false);
    if (!open) {
      setSelectedCourierId("");
      setDeliveryType("COURIER");
      setChargeType("CONTRA_ENTREGA");
      setNotes("");
      setCarrierCosts({});
      setTripText("");
      setOperatorId("");
      return;
    }
    const timer = setTimeout(() => setEstimateWaitOver(true), PRELOAD_WAIT_MS);
    return () => clearTimeout(timer);
  }, [open]);

  // Precarga una vez por apertura, cuando cargaron los couriers y el estimado de estos pedidos (que trae el courier de
  // la venta y la clase de cada courier), o si falló o tardó demasiado.
  const estimateSettled = !estimateEnabled || freshEstimate !== undefined || estimateQuery.isError || estimateWaitOver;
  useEffect(() => {
    const state = preload.current;
    if (!open || state.done || state.touched || selectedCourierId || couriersLoading || couriersError || !estimateSettled) return;
    state.done = true;
    state.degraded = !freshEstimate;
    const result = preloadCourier({
      couriers,
      coverage: freshEstimate ? coverage : null,
      operatorIds,
      saleCourier: freshEstimate?.saleCourier,
      saleCouriersMixed: freshEstimate?.saleCouriersMixed,
      defaultCourierId,
      defaultCourierName,
      orders: selectedOrders,
    });
    if (result.value) applyCourier(result.value);
  }, [open, selectedCourierId, couriersLoading, couriersError, estimateSettled, couriers, freshEstimate, coverage, operatorIds, defaultCourierId, defaultCourierName, selectedOrders]);

  // Se precargó sin el estimado y ahora llegó: si nadie tocó el courier, se corrige con los datos reales (sin courier si
  // el elegido no se puede ofrecer —marketplace, operador, inactivo— o si los pedidos son de couriers distintos).
  useEffect(() => {
    const state = preload.current;
    if (!open || !state.done || !state.degraded || state.touched || !freshEstimate) return;
    state.degraded = false;
    const result = preloadCourier({
      couriers,
      coverage,
      operatorIds,
      saleCourier: freshEstimate.saleCourier,
      saleCouriersMixed: freshEstimate.saleCouriersMixed,
      defaultCourierId,
      defaultCourierName,
      orders: selectedOrders,
    });
    const keep = selectedCourierId && !result.mixed && courierOfferable(selectedCourierId, { couriers, coverage, operatorIds });
    if (!keep && selectedCourierId !== (result.value ?? "")) applyCourier(result.value ?? "");
  }, [open, freshEstimate, selectedCourierId, couriers, coverage, operatorIds, defaultCourierId, defaultCourierName, selectedOrders]);

  // Aviso de couriers distintos: con el estimado de estos pedidos o, mientras no está, con los datos de los pedidos (se
  // va al quitar el pedido distinto).
  const localMixed = useMemo(() => ordersSaleCourier(selectedOrders).kind === "mixed", [selectedOrders]);
  const mixedSaleCouriers = freshEstimate?.saleCouriersMixed ?? localMixed;

  const totalAmount = useMemo(() => {
    return selectedOrders.reduce((acc, o) => acc + o.pendingPayment, 0);
  }, [selectedOrders]);
  // FEAT-39 T6 (6.8): lo que cobra el courier al cliente; 0 si la guía no es contra entrega.
  const codCents = chargeType === "CONTRA_ENTREGA" ? Math.round(totalAmount * 100) : 0;

  const handleSubmit = async () => {
    if (isLoading || origin.error || !origin.storeId || couriersLoading || !hasSelectedCourier || costBlocked) return;
    let courierId: string | undefined = undefined;
    let courierName: string | undefined = undefined;

    if (selectedCourierId === OWN_MOTO_VALUE) {
      courierName = "Motorizado Propio";
    } else if (selectedCourierId === OTHERS_VALUE) {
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

  // Margen de la guía solo con courier elegido y algún costo conocido (si no, «—»).
  const marginShown = hasSelectedCourier ? totals.marginCents : null;

  const handleClose = () => {
    setChargeType("CONTRA_ENTREGA");
    setNotes("");
    setSelectedCourierId("");
    setCarrierCosts({});
    setTripText("");
    setOperatorId("");
    onClose();
  };

  // FEAT-39 T6 (6.8): no se ofrecen operadores de almacén (van en su selector) ni marketplace, salvo el ya elegido. Si
  // el estimado falla no se sabe la clase y se muestran todos.
  const offeredCouriers = couriers.filter(
    (courier) =>
      courier.id === selectedCourierId ||
      (!operatorIds.has(courier.id) && coverage.get(courier.id)?.courierClass !== "MARKETPLACE"),
  );

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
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

        <div className="space-y-4 py-2">
          <div className="grid gap-4 sm:grid-cols-2">
            {/* Selector de Courier */}
            <div className="space-y-2">
              <Label>Courier / Método de Envío</Label>
              <Select
                disabled={couriersLoading || isLoading}
                value={selectedCourierId}
                onValueChange={selectCourier}
              >
                <SelectTrigger aria-label="Courier">
                  <SelectValue placeholder={couriersLoading ? "Cargando couriers…" : "Seleccionar courier"} />
                </SelectTrigger>
                <SelectContent>
                  {offeredCouriers.map((courier) => {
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
                  <SelectItem value={OWN_MOTO_VALUE}>
                    Motorizado Propio
                  </SelectItem>
                  <SelectItem value={OTHERS_VALUE}>Otros</SelectItem>
                </SelectContent>
              </Select>
              {mixedSaleCouriers && !hasSelectedCourier && (
                <p className="text-xs text-amber-700 dark:text-amber-300">Los pedidos tienen couriers distintos en la venta: elige uno</p>
              )}
              {couriersError && (
                <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
                  <span>No se pudieron cargar los couriers.</span>
                  <Button type="button" variant="outline" size="sm" onClick={() => void retryCouriers()}>
                    Reintentar
                  </Button>
                </div>
              )}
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
            <div className="space-y-1 sm:max-w-md">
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

          {/* FEAT-39 T6 (6.8): tabla por pedido (mockup `pedidos`). La agencia es la de la venta, de solo lectura (V6). */}
          <div className="rounded-lg border">
            <h4 className="border-b bg-muted/30 px-3 py-2 text-sm font-medium">
              Pedidos a incluir ({selectedOrders.length})
            </h4>
            <div className="max-h-[45vh] overflow-auto">
              <table aria-label="Pedidos de la guía" className="w-full text-sm">
                <thead className="sticky top-0 z-10 bg-muted/60 text-xs text-muted-foreground">
                  <tr className="text-left">
                    <th className="px-3 py-2 font-medium">Pedido</th>
                    <th className="px-3 py-2 font-medium">Destino</th>
                    <th className="px-3 py-2 text-right font-medium">Envío cobrado al cliente</th>
                    <th className="px-3 py-2 font-medium">Costo de envío (logística)</th>
                    <th className="px-3 py-2 text-right font-medium">Margen</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedOrders.map((order) => {
                    const row = estimateByOrder.get(order.id);
                    const sale = saleOrderById.get(order.id);
                    const charged = row?.chargedCents ?? sale?.chargedCents ?? null;
                    const cost = effectiveCostCents(carrierCosts, row, order.id);
                    const margin = charged !== null && cost !== null ? charged - cost - (row?.operatorCents ?? 0) : null;
                    const destination = guideDestination(sale, order.district, courierUsesAgency);
                    const edited = Boolean(carrierCosts[order.id]?.trim());
                    const warnings = [
                      row?.status === "NO_ATIENDE" && !edited
                        ? `${guideCourierName ?? "El courier"} no atiende este destino: escribe el costo acordado o cambia de courier.`
                        : null,
                      hasSelectedCourier
                        ? courierChangeNotice({
                            saleCourierId: sale?.saleCourierId ?? order.courierId ?? null,
                            saleCourierName: sale?.saleCourierName ?? order.courier ?? null,
                            chosenValue: selectedCourierId,
                            chosenName: guideCourierName,
                            chargedCents: charged,
                          })
                        : null,
                    ].filter((text): text is string => Boolean(text));
                    return (
                      <Fragment key={order.id}>
                        <tr className="border-t align-top">
                          <td className="px-3 py-2">
                            <div>
                              <span className="font-medium">{order.orderNumber}</span>
                              <span className="ml-2 text-muted-foreground">{order.clientName}</span>
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {order.district}
                              {" · "}
                              {order.pendingPayment > 0 ? (
                                <span className="font-medium text-red-600">Cobrar {soles(Math.round(order.pendingPayment * 100))}</span>
                              ) : (
                                <span className="text-green-700 dark:text-green-400">Pagado</span>
                              )}
                            </div>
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
                            {onRemoveOrder && selectedOrders.length > 1 && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="mt-1 h-7 px-2 text-xs text-muted-foreground hover:text-red-600"
                                aria-label={`Quitar pedido ${order.orderNumber} de la guía`}
                                title="Quitar de la guía (no borra el pedido)"
                                disabled={isLoading}
                                onClick={() => onRemoveOrder(order.id)}
                              >
                                <X className="h-3.5 w-3.5 mr-1" />
                                Quitar
                              </Button>
                            )}
                          </td>
                          <td className="px-3 py-2 text-xs">
                            {destination.kind === "agency" ? (
                              <>
                                <span className="font-medium text-foreground">{destination.label}</span>
                                <span className="ml-1.5 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] text-primary">de la venta</span>
                              </>
                            ) : destination.kind === "missing-agency" ? (
                              <span className="text-amber-700 dark:text-amber-300">Sin agencia: se elige en Shalom Pro</span>
                            ) : (
                              <span className="text-muted-foreground">{destination.label}</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">{charged === null ? "—" : soles(charged)}</td>
                          <td className="px-3 py-2">
                            <Input
                              id={`guide-cost-${order.id}`}
                              aria-label={`Costo de envío (logística) de ${order.orderNumber}`}
                              inputMode="decimal"
                              placeholder={estimateInput(row) || "0.00"}
                              className="h-8 w-28 text-right text-xs"
                              aria-invalid={invalidCosts.includes(order.id)}
                              value={costInputValue(carrierCosts, row, order.id)}
                              onChange={(e) =>
                                setCarrierCosts((prev) => ({
                                  ...prev,
                                  [order.id]: e.target.value,
                                }))
                              }
                            />
                            <span className="mt-0.5 block max-w-[14rem] text-[10px] leading-tight text-muted-foreground">
                              {invalidCosts.includes(order.id) ? (
                                <span className="text-destructive">Monto no válido</span>
                              ) : (
                                costSourceText(carrierCosts, row, order.id)
                              )}
                              {row?.operatorCents ? ` · operador ${soles(row.operatorCents)}` : ""}
                            </span>
                          </td>
                          <td className={`px-3 py-2 text-right tabular-nums ${margin !== null && margin < 0 ? "text-red-600" : ""}`}>
                            {margin === null ? "—" : soles(margin)}
                          </td>
                        </tr>
                        {warnings.length > 0 && (
                          <tr>
                            <td colSpan={5} className="px-3 pb-2">
                              <div className="flex items-start gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                <span>
                                  {warnings.map((text) => (
                                    <span key={text} className="block">
                                      {text}
                                    </span>
                                  ))}
                                </span>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* FEAT-39 T6 (6.8): totales del mockup: por cobrar (COD), cobrado al cliente, costo estimado y margen. Sin
              courier elegido, el costo y el margen todavía no se saben. */}
          <dl aria-label="Costo de la guía" className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3 text-center text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-muted-foreground">Por cobrar (COD)</dt>
              <dd className="font-semibold tabular-nums text-red-600">{soles(codCents)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Cobrado al cliente (envío)</dt>
              <dd className="font-semibold tabular-nums">{soles(totals.chargedCents)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Costo de envío estimado</dt>
              <dd className="font-semibold tabular-nums">
                {hasSelectedCourier && totals.costCents !== null ? soles(totals.costCents) : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Margen de envío</dt>
              <dd className={`font-semibold tabular-nums ${marginShown === null ? "" : marginShown < 0 ? "text-red-600" : "text-green-700 dark:text-green-400"}`}>
                {marginShown === null ? "—" : soles(marginShown)}
              </dd>
              {marginShown !== null && totals.missing > 0 && (
                <dd className="text-[11px] text-amber-700 dark:text-amber-300">parcial · faltan {totals.missing}</dd>
              )}
            </div>
            {totals.operatorCents > 0 && (
              <div className="col-span-full text-xs text-muted-foreground">
                Incluye operador de almacén: {soles(totals.operatorCents)}
              </div>
            )}
            {hasSelectedCourier && totals.missing > 0 && (
              <div className="col-span-full text-xs text-amber-700">
                {totals.missing === 1 ? "1 pedido sin costo" : `${totals.missing} pedidos sin costo`}: escríbelo o queda sin costo.
              </div>
            )}
          </dl>
          {estimateQuery.isError && cardCourierId && (
            <p className="text-xs text-muted-foreground">
              No se pudo calcular el costo con la ficha del courier: escríbelo a mano si lo sabes.
            </p>
          )}

          {/* Notas */}
          <div className="space-y-2">
            <Label htmlFor="notes">Notas adicionales</Label>
            <Textarea
              id="notes"
              placeholder="Instrucciones especiales, referencias, etc."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
            />
          </div>
          <p className="text-xs capitalize text-muted-foreground">Fecha de creación: {todayFormatted}</p>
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
