"use client";

import { OperationsDataError } from "@/app/operaciones/_shared/OperationsDataError";
import { useBusinessOrders } from "@/hooks/useBusinessOrders";
import { useBusinessGuides } from "@/hooks/useBusinessGuides";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeftRight, Eye, Loader2, RefreshCw, Search, Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { useBusinessScope } from "@/contexts/BusinessScopeContext";
import { useOperationsRole, OPS_PERMISSIONS } from "@/contexts/OperationsRoleContext";
import {
  GUIDE_STATUS_LABEL,
  GUIDE_STATUS_BADGE_CLASS,
  GuideStatus,
} from "@/constants/operationsDomain";
import GuideDetailsModal, { ShippingGuide } from "@/components/modals/GuideDetailsModal";
import SendGuidesToOlvaModal from "@/components/olva/send-to-olva/SendGuidesToOlvaModal";
import {
  getOlvaBulkEligibleOrderIds,
  toOlvaBulkGuideByOrder,
} from "@/components/olva/send-to-olva/utils/olva-bulk-eligibility";
import { OLVA_BULK_SHIPMENTS_MAX_SIZE } from "@/features/olva/olva-shipment/constants/olva-shipment.constants";
import { useInvalidateBusinessData } from "@/hooks/useInvalidateBusinessData";
import { listCourierCards } from "@/features/shipping/shippingService";
import type { CourierCard } from "@/features/shipping/types";
import { listChargeType } from "@/components/liquidaciones-courier/effectiveChargeType";
import { CHARGE_TYPE_INFO } from "@/components/liquidaciones-courier/liquidationFormat";
import CambiarEstadoModal from "@/components/operaciones/estado-manual/CambiarEstadoModal";
import { MAX_PEDIDOS_ESTADO, puedeCambiarEstado } from "@/components/operaciones/estado-manual/estadoManual";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { guideShippingCost, type GuideShippingCost } from "./guideShippingCost";
import { guideAmountToCollect } from "@/utils/guideOrderBalance";
import { guideProviderPending } from "./guideProviderPending";

/** FEAT-39 T2/T6 — de dónde sale el costo de envío de la guía (columna «Costo envío», etiquetas del mockup). */
function guideCostLabel(cost: GuideShippingCost): string {
  if (cost.kind === "real") return "real (liquidado)";
  if (cost.kind === "cotizado") return "cotizado";
  if (cost.kind === "parcial") return `parcial · faltan ${cost.missing}`;
  return "estimado por tarifa";
}

/** Guías que se liquidan en Liquidaciones COD (FEAT-39 T6, «Liquidar →»). */
const LIQUIDABLE_STATUSES = new Set(["ENTREGADA", "PARCIAL"]);

const normalizeName = (value: string | null | undefined) =>
  (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/**
 * Ficha del courier de una guía, como la busca ms-courier al liquidar (`resolveCourier`): por id y, si no, por nombre
 * cuando hay un solo courier activo con ese nombre.
 */
function guideCard(guide: Pick<ShippingGuide, "courierId" | "courierName">, cards: readonly CourierCard[]): CourierCard | null {
  if (guide.courierId) {
    const byId = cards.find((c) => c.id === guide.courierId);
    if (byId) return byId;
  }
  const name = normalizeName(guide.courierName);
  if (!name) return null;
  const matches = cards.filter((c) => c.isActive && normalizeName(c.name) === name);
  return matches.length === 1 ? matches[0] : null;
}

/* -----------------------------------------------------------------------
   Guías Activas — tabla de guías de la tienda con filtros por estado
   (los 8 estados reales, no solo 4) y por courier, más alerta de guías
   estancadas en CREADA hace más de 24h. El detalle/gestión de cada guía
   se abre en GuideDetailsModal, reutilizado tal cual.
------------------------------------------------------------------------ */
const ALL_STATUSES = Object.keys(GUIDE_STATUS_LABEL) as GuideStatus[];

// No existe en `GUIDE_AGE_THRESHOLDS` (ese umbral es para envejecimiento de
// agencia, un concepto distinto) — este es específico de esta pantalla.
const STALE_CREADA_HOURS = 24;
const ITEMS_PER_PAGE = 15;

function money(n?: number | string | null): string {
  if (n === undefined || n === null) return "-";
  return `S/ ${Number(n).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function hoursSince(dateStr: string): number {
  return (Date.now() - new Date(dateStr).getTime()) / (1000 * 60 * 60);
}

/** `courierId`: el modal de varias guías lee la ficha de Olva con él (sin él funciona igual, sin precargar). */
type OlvaBulkGuide = { id: string; orderIds: string[]; courierId?: string };

const NO_GUIDES: OlvaBulkGuide[] = [];
const NOTHING_SELECTED: ReadonlySet<string> = new Set();

/**
 * La ventana de registro masivo vive fuera de la tabla: si la lista se recarga o
 * falla mientras está abierta, no se pierden los resultados del envío.
 */
export default function GuiasActivasTab() {
  const { auth } = useAuth();
  const invalidateBusinessData = useInvalidateBusinessData();
  const [selectedIds, setSelectedIds] = useState(NOTHING_SELECTED);
  const [olvaGuides, setOlvaGuides] = useState<OlvaBulkGuide[] | null>(null);
  const [olvaRegistered, setOlvaRegistered] = useState(false);
  // FEAT-43 T1d: igual que la de Olva, la ventana vive fuera de la tabla.
  const [estadoOrderIds, setEstadoOrderIds] = useState<string[] | null>(null);

  const closeOlva = () => {
    setOlvaGuides(null);
    if (!olvaRegistered) return;
    setOlvaRegistered(false);
    setSelectedIds(NOTHING_SELECTED);
    void invalidateBusinessData();
  };

  return (
    <>
      <GuiasActivasContent
        selectedIds={selectedIds}
        onSelectedChange={setSelectedIds}
        onSendToOlva={setOlvaGuides}
        onChangeStatus={setEstadoOrderIds}
      />
      {estadoOrderIds && (
        <CambiarEstadoModal
          orderIds={estadoOrderIds}
          onClose={() => setEstadoOrderIds(null)}
          onChanged={() => {
            setSelectedIds(NOTHING_SELECTED);
            void invalidateBusinessData();
          }}
        />
      )}
      <SendGuidesToOlvaModal
        open={olvaGuides !== null}
        guides={olvaGuides ?? NO_GUIDES}
        companyId={auth?.company?.id}
        onClose={closeOlva}
        onSuccess={() => setOlvaRegistered(true)}
      />
    </>
  );
}

interface GuiasActivasContentProps {
  selectedIds: ReadonlySet<string>;
  onSelectedChange: (ids: ReadonlySet<string>) => void;
  onSendToOlva: (guides: OlvaBulkGuide[]) => void;
  onChangeStatus: (orderIds: string[]) => void;
}

function GuiasActivasContent({ selectedIds, onSelectedChange, onSendToOlva, onChangeStatus }: GuiasActivasContentProps) {
  const { storeIds } = useBusinessScope();
  const storeKey = storeIds.join(",");
  const { can } = useOperationsRole();
  const { auth, hasPermission } = useAuth();
  const canManageGuides = can(OPS_PERMISSIONS.MANAGE_GUIDES);
  // FEAT-43 T1d: marcar guías para cambiar el estado de todos sus pedidos.
  const roleCanChange = puedeCambiarEstado(auth?.user?.role);
  const v23 = useGuiasV23();
  const canChangeStatus = v23 && roleCanChange && canManageGuides;
  // FEAT-39 T6: «Liquidar →» con el mismo acceso que la pantalla de Liquidaciones.
  const canLiquidate = hasPermission("VIEW_FINANCES") || can(OPS_PERMISSIONS.MANAGE_LIQUIDACIONES);
  // FEAT-39 T6 (6.10): fichas de los couriers para la columna «Tipo». Si fallan, el tipo sale sin ficha.
  const companyId = auth?.company?.id;
  const cardsQuery = useQuery({
    queryKey: ["courier-cards", companyId, "guias-activas"],
    queryFn: ({ signal }) => listCourierCards(companyId!, signal),
    enabled: Boolean(companyId),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const cards = cardsQuery.data?.couriers;

  const guideQuery = useBusinessGuides<ShippingGuide>();
  const orderQuery = useBusinessOrders();
  const guides = useMemo(() => [...guideQuery.guides].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()), [guideQuery.guides]);
  const loading = guideQuery.loading || orderQuery.loading;
  const error = guideQuery.error || orderQuery.error;
  const load = () => Promise.all([guideQuery.refetch(), orderQuery.refetch()]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [courierFilter, setCourierFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  // La fecha de venta se resuelve desde los pedidos del mismo alcance.
  // Costo de la guía: real ?? cotizado ?? estimado de sus pedidos (FEAT-26, FEAT-39 T2).
  const ordersById = useMemo(
    () => new Map(orderQuery.orders.map((order) => [order.id, order])),
    [orderQuery.orders],
  );
  const saleDates = useMemo(() => {
    const dates = new Map(orderQuery.orders.map((order) => [order.id, order.created_at]));
    return Object.fromEntries(guides.map((guide) => [guide.id, dates.get(guide.orderIds?.[0]) ?? null]));
  }, [guides, orderQuery.orders]);

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailsGuideId, setDetailsGuideId] = useState<string | null>(null);
  // FEAT-39 T6 (V7): «Registrar en Shalom (N)» abre «Gestionar» ya en Shalom Pro.
  const [detailsAction, setDetailsAction] = useState<"shalom" | undefined>(undefined);

  const courierOptions = useMemo(() => {
    const names = new Set<string>();
    guides.forEach((g) => {
      if (g.courierName) names.add(g.courierName);
    });
    return Array.from(names).sort();
  }, [guides]);

  const staleGuides = useMemo(
    () => guides.filter((g) => g.status === "CREADA" && hoursSince(g.created_at) > STALE_CREADA_HOURS),
    [guides],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return guides.filter((g) => {
      if (statusFilter !== "ALL" && g.status !== statusFilter) return false;
      if (courierFilter !== "ALL" && (g.courierName || "Sin asignar") !== courierFilter) return false;
      if (!q) return true;
      return (
        g.guideNumber?.toLowerCase().includes(q) ||
        (g.courierName || "").toLowerCase().includes(q)
      );
    });
  }, [guides, search, statusFilter, courierFilter]);

  // Los pedidos de cada guía que aún se pueden registrar en Olva (FEAT-35).
  const olvaOrderIds = useMemo(() => {
    const byGuide = new Map<string, string[]>();
    if (!canManageGuides) return byGuide;
    for (const guide of filtered) {
      const ids = getOlvaBulkEligibleOrderIds(guide, ordersById);
      if (ids.length > 0) byGuide.set(guide.id, ids);
    }
    return byGuide;
  }, [filtered, ordersById, canManageGuides]);
  const showOlvaColumn = olvaOrderIds.size > 0;
  const selectedOlvaGuides: OlvaBulkGuide[] = filtered.flatMap((guide) => {
    const orderIds = selectedIds.has(guide.id) ? olvaOrderIds.get(guide.id) : undefined;
    return orderIds ? [{ id: guide.id, orderIds, courierId: guide.courierId ?? undefined }] : [];
  });
  const olvaOrderCount = toOlvaBulkGuideByOrder(selectedOlvaGuides).size;
  const tooManyOlvaOrders = olvaOrderCount > OLVA_BULK_SHIPMENTS_MAX_SIZE;

  const statusGuides = canChangeStatus ? filtered.filter((guide) => guide.status === "APROBADA") : [];
  const markedGuides = statusGuides.filter((guide) => selectedIds.has(guide.id));
  const markedOrderIds = [...new Set(markedGuides.flatMap((guide) => guide.orderIds ?? []))];
  const showSelection = showOlvaColumn || statusGuides.length > 0;

  const clearSelection = useCallback(() => onSelectedChange(NOTHING_SELECTED), [onSelectedChange]);
  const toggleGuide = (id: string, checked: boolean) => {
    const next = new Set(selectedIds);
    if (checked) next.add(id);
    else next.delete(id);
    onSelectedChange(next);
  };

  useEffect(() => {
    setPage(1);
    clearSelection();
  }, [search, statusFilter, courierFilter, storeKey, clearSelection]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const pagedGuides = filtered.slice(
    (page - 1) * ITEMS_PER_PAGE,
    page * ITEMS_PER_PAGE,
  );

  const openDetails = (guideId: string, action?: "shalom") => {
    setDetailsGuideId(guideId);
    setDetailsAction(action);
    setDetailsOpen(true);
  };

  if (error) return <OperationsDataError retry={load} message="No se pudieron cargar las guías." />;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando guías…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {staleGuides.length > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-500/30 dark:bg-amber-500/10">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
          <p className="text-amber-800 dark:text-amber-200">
            <b>{staleGuides.length}</b> guía(s) llevan más de {STALE_CREADA_HOURS}h en estado{" "}
            <b>{GUIDE_STATUS_LABEL.CREADA}</b> sin aprobarse ni asignar courier.{" "}
            <button
              className="font-semibold underline underline-offset-2"
              onClick={() => setStatusFilter("CREADA")}
            >
              Ver solo esas
            </button>
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar por N° guía o courier…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[190px]">
            <SelectValue placeholder="Estado" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">Todos los estados</SelectItem>
            {ALL_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {GUIDE_STATUS_LABEL[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={courierFilter} onValueChange={setCourierFilter}>
          <SelectTrigger className="w-[190px]">
            <SelectValue placeholder="Courier" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">Todos los couriers</SelectItem>
            {courierOptions.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" className="gap-2" onClick={load}>
          <RefreshCw className="h-4 w-4" /> Actualizar
        </Button>
        {olvaOrderCount > 0 && (
          <Button
            size="sm"
            className="gap-2"
            disabled={tooManyOlvaOrders}
            onClick={() => onSendToOlva(selectedOlvaGuides)}
          >
            <Truck className="h-4 w-4" /> Registrar en Olva ({olvaOrderCount})
          </Button>
        )}
        {tooManyOlvaOrders && (
          <p className="text-xs text-destructive">
            Puedes registrar hasta {OLVA_BULK_SHIPMENTS_MAX_SIZE} pedidos por vez: quita alguna guía.
          </p>
        )}
      </div>

      {markedGuides.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/30 p-3 text-sm">
          <div className="min-w-[220px] flex-1">
            <p className="font-semibold">
              {markedGuides.length} {markedGuides.length === 1 ? "guía marcada" : "guías marcadas"}
            </p>
            <p className="text-xs text-muted-foreground">
              {markedOrderIds.length > MAX_PEDIDOS_ESTADO
                ? `Puedes cambiar hasta ${MAX_PEDIDOS_ESTADO} pedidos por vez: quita alguna guía.`
                : "Cambia el estado de todos sus pedidos a la vez."}
            </p>
          </div>
          <Button size="sm" variant="ghost" onClick={clearSelection}>Quitar marcas</Button>
          <Button
            size="sm"
            className="gap-2"
            disabled={markedOrderIds.length === 0 || markedOrderIds.length > MAX_PEDIDOS_ESTADO}
            onClick={() => onChangeStatus(markedOrderIds)}
          >
            <ArrowLeftRight className="h-4 w-4" /> Cambiar estado
          </Button>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                {showSelection && (
                  <th className="w-8 py-2 pl-3">
                    {statusGuides.length > 0 ? (
                      <Checkbox
                        aria-label={`Marcar las ${statusGuides.length} guías en camino`}
                        checked={markedGuides.length === statusGuides.length ? true : markedGuides.length > 0 ? "indeterminate" : false}
                        onCheckedChange={(checked) =>
                          onSelectedChange(checked === true ? new Set(statusGuides.map((guide) => guide.id)) : NOTHING_SELECTED)
                        }
                      />
                    ) : (
                      <span className="sr-only">Elegir</span>
                    )}
                  </th>
                )}
                <th className="px-3 py-2">N° Guía</th>
                <th className="px-3 py-2">Estado</th>
                <th className="px-3 py-2">Courier</th>
                <th className="px-3 py-2">Tipo</th>
                <th className="px-3 py-2 text-center">Pedidos</th>
                <th className="px-3 py-2">Zonas</th>
                <th className="px-3 py-2 text-right">Por cobrar</th>
                <th className="px-3 py-2 text-right">Costo envío</th>
                <th className="px-3 py-2">Fecha de Venta</th>
                <th className="px-3 py-2">Fecha de Envío</th>
                <th className="px-3 py-2 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={showSelection ? 12 : 11} className="py-10 text-center text-muted-foreground">
                    No hay guías para los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                pagedGuides.map((g) => {
                  const isStale = g.status === "CREADA" && hoursSince(g.created_at) > STALE_CREADA_HOURS;
                  // La ficha y, para la regla del nombre, su nombre (como ms-courier); sin ficha, el de la guía.
                  const card = cards ? guideCard(g, cards) : null;
                  const chargeType = listChargeType(
                    g.chargeType,
                    g.created_at,
                    card?.profile.defaultChargeType ?? null,
                    card?.name ?? g.courierName,
                    v23,
                  );
                  const provider = guideProviderPending(g, ordersById);
                  const shalomPending = canManageGuides && provider.provider === "SHALOM" ? provider.pending : 0;
                  return (
                    <tr key={g.id} className={`border-t hover:bg-muted/30 ${isStale ? "bg-amber-50/60 dark:bg-amber-500/5" : ""}`}>
                      {showSelection && (
                        <td className="w-8 py-2 pl-3">
                          {(olvaOrderIds.has(g.id) || (canChangeStatus && g.status === "APROBADA")) && (
                            <Checkbox
                              aria-label={`Elegir la guía ${g.guideNumber}`}
                              checked={selectedIds.has(g.id)}
                              onCheckedChange={(checked) => toggleGuide(g.id, checked === true)}
                            />
                          )}
                        </td>
                      )}
                      <td className="px-3 py-2 font-semibold">
                        {g.guideNumber}
                        {isStale && (
                          <AlertTriangle className="ml-1.5 inline h-3.5 w-3.5 text-amber-600" />
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <Badge className={`border ${GUIDE_STATUS_BADGE_CLASS[g.status]}`}>
                          {GUIDE_STATUS_LABEL[g.status]}
                        </Badge>
                      </td>
                      <td className="px-3 py-2">{g.courierName || "Sin asignar"}</td>
                      <td className="px-3 py-2">
                        <Badge
                          variant="outline"
                          data-testid="guide-charge-type"
                          className="text-[11px]"
                          title={`${CHARGE_TYPE_INFO[chargeType].label}. El tipo exacto se ve en Liquidaciones.`}
                        >
                          {chargeType}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-center tabular-nums">{g.orderIds?.length ?? 0}</td>
                      <td className="px-3 py-2">
                        {(() => {
                          const zones = g.deliveryZones ?? [];
                          const hasProvincia = zones.includes("PROVINCIAS");
                          const hasLima = zones.some((z) => z !== "PROVINCIAS");
                          if (!hasProvincia && !hasLima) {
                            return <span className="text-xs text-muted-foreground">-</span>;
                          }
                          return (
                            <div className="flex flex-wrap gap-1">
                              {hasLima && (
                                <Badge variant="outline" className="text-[11px]">
                                  Lima
                                </Badge>
                              )}
                              {hasProvincia && (
                                <Badge variant="outline" className="text-[11px]">
                                  Provincia
                                </Badge>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-red-600">
                        {money(guideAmountToCollect(g, ordersById))}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {(() => {
                          const cost = guideShippingCost(g, ordersById);
                          if (cost.kind === "sin_tarifa")
                            return (
                              <span data-testid="guide-shipping-cost" className="text-xs font-medium text-amber-700 dark:text-amber-300">
                                — sin tarifa
                              </span>
                            );
                          return (
                            <div data-testid="guide-shipping-cost" className="flex flex-col items-end leading-tight">
                              <span>{money(cost.amount)}</span>
                              <span className="text-[10px] text-muted-foreground">{guideCostLabel(cost)}</span>
                            </div>
                          );
                        })()}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-xs text-muted-foreground">
                        {saleDates[g.id]
                          ? new Date(saleDates[g.id]!).toLocaleDateString("es-PE")
                          : "—"}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-xs text-muted-foreground">
                        {new Date(g.created_at).toLocaleDateString("es-PE")}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {shalomPending > 0 && (
                            <Button
                              size="sm"
                              className="gap-1.5 bg-orange-500 text-white hover:bg-orange-600"
                              onClick={() => openDetails(g.id, "shalom")}
                            >
                              <Truck className="h-3.5 w-3.5" />
                              Registrar en Shalom ({shalomPending})
                            </Button>
                          )}
                          {canLiquidate && LIQUIDABLE_STATUSES.has(g.status) && (
                            <Button asChild size="sm" variant="outline">
                              <Link href={`/operaciones/liquidaciones?guia=${encodeURIComponent(g.guideNumber)}`}>Liquidar →</Link>
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="gap-1.5"
                            onClick={() => openDetails(g.id)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            {canManageGuides ? "Gestionar" : "Ver"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalItems={filtered.length}
          itemsPerPage={ITEMS_PER_PAGE}
          onPageChange={setPage}
          itemName="guías"
        />
      </div>

      <GuideDetailsModal
        open={detailsOpen}
        onClose={() => setDetailsOpen(false)}
        guideId={detailsGuideId || undefined}
        initialAction={detailsAction}
        onGuideUpdated={load}
      />
    </div>
  );
}
