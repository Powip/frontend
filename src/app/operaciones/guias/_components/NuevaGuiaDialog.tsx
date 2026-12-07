"use client";
import { ExternalOrderNumberValue } from "@/components/orders/ExternalOrderNumberColumn";
import { EXTERNAL_ORDER_NUMBER_LABEL, hasExternalOrderNumbers } from "@/lib/externalOrderNumber";
import { isCourierDelivery } from "@/utils/domain/courier-delivery";
import { canShipCommercialOrder } from "@/utils/commercialOrders";

import { OrderOriginLabel } from "@/app/operaciones/_shared/OrderOriginLabel";

import { OperationsDataError } from "@/app/operaciones/_shared/OperationsDataError";
import { useBusinessOrders } from "@/hooks/useBusinessOrders";
import { useInvalidateBusinessData } from "@/hooks/useInvalidateBusinessData";

import { useEffect, useMemo, useState } from "react";
import axios from "@/lib/axiosAuth";
import { toast } from "sonner";
import { Loader2, PackagePlus, FolderInput, Search, Lock } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { advancesAwaitingApproval } from "@/utils/guideOrderBalance";
import { usePendingAdvanceGuard } from "@/components/shared/PendingAdvanceDialog";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { useOperationsRole, OPS_PERMISSIONS } from "@/contexts/OperationsRoleContext";
import { OrderHeader } from "@/interfaces/IOrder";
import { getStatusChainSteps } from "@/utils/domain/orders-status-flow";
import { DELIVERY_ZONES } from "@/constants/operationsDomain";
import { getPendingPayment } from "@/app/centro-envios/components/shipmentUtils";
import CreateGuideModal, { CreateGuideData } from "@/components/modals/CreateGuideModal";
import AddToExistingGuideModal from "@/components/modals/AddToExistingGuideModal";
import GuideDetailsModal from "@/components/modals/GuideDetailsModal";

/* -----------------------------------------------------------------------
   "+ Nueva guía" — antes era una pestaña propia ("Armar Guía"), el mockup
   v6 la sacó de ahí: ahora el único lugar donde se arma una guía es
   Pedidos › Por Despachar, y este botón del header abre el mismo picker
   como diálogo en vez de pestaña, para seguir teniendo una entrada directa
   desde Guías & Courier sin duplicar el flujo de armado.
------------------------------------------------------------------------ */

const ZONE_MAP = new Map(DELIVERY_ZONES.map((z) => [z.value, z]));

function suggestedDispatch(zone?: string | null): string {
  if (zone === "ZONAS_ALEDANAS" || zone === "PROVINCIAS") return "📦 Courier";
  return "🏍️ Moto";
}

function money(n: number): string {
  return `S/ ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function NuevaGuiaDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { can } = useOperationsRole();
  const canDispatch = can(OPS_PERMISSIONS.DISPATCH);
  const invalidateBusinessData = useInvalidateBusinessData();

  const { orders, loading, error, retry, refetch: load } = useBusinessOrders(undefined, undefined, { enabled: open });
  const [search, setSearch] = useState("");
  const [zoneFilter, setZoneFilter] = useState<string>("ALL");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [detailsGuideId, setDetailsGuideId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const { guard: guardAdvance, dialog: advanceDialog } = usePendingAdvanceGuard();

  // Asignar a una guía deja al courier cobrando el total de los pedidos con un adelanto sin aprobar: se avisa antes.
  const guardGuideAssignment = (action: string, confirmLabel: string, run: () => void) =>
    guardAdvance(
      { rows: advancesAwaitingApproval(orders.filter((o) => selectedIds.has(o.id))), action, confirmLabel },
      run,
    );

  // Elegibles para armar guía: preparados o ya confirmados por llamada (o
  // con guía previa sin courier), con entrega a domicilio y sin guía
  // asignada todavía. PAGADO queda afuera a propósito — cobrar el 100% no
  // es lo mismo que empacar, así que un pedido PAGADO todavía no está listo
  // para armar guía hasta que almacén lo marque PREPARADO explícitamente
  // (mismo criterio que GUIDE_ELIGIBLE_STATUSES en PorDespacharTab.tsx).
  // handleCreateGuide/handleAddToExisting encadenan los pasos intermedios
  // hasta LLAMADO automáticamente para los que sí son elegibles.
  const eligible = useMemo(() => {
    return orders.filter(canShipCommercialOrder).filter(
      (o) =>
        isCourierDelivery(o) &&
        !o.guideNumber &&
        (o.status === "PREPARADO" ||
          o.status === "LLAMADO" ||
          o.status === "ASIGNADO_A_GUIA"),
    );
  }, [orders]);

  // FEAT-31: «N° Externo» solo se dibuja si algún pedido elegible lo trae (no depende de la búsqueda).
  const showExternalCol = hasExternalOrderNumbers(eligible);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return eligible.filter((o) => {
      if (zoneFilter !== "ALL" && o.customer?.zone !== zoneFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber?.toLowerCase().includes(q) ||
        o.externalOrderNumber?.toLowerCase().includes(q) ||
        o.customer?.fullName?.toLowerCase().includes(q) ||
        o.customer?.district?.toLowerCase().includes(q)
      );
    });
  }, [eligible, search, zoneFilter]);

  const selectedOrders = useMemo(
    () =>
      orders
        .filter((o) => selectedIds.has(o.id))
        .map((o) => ({
          id: o.id,
          storeId: o.storeId,
          storeName: o.storeName,
          stockStoreName: o.stockStoreName,
          inventoryId: o.inventoryId,
          stockStoreId: o.stockStoreId,
          orderNumber: o.orderNumber,
          clientName: o.customer?.fullName ?? "-",
          address: o.customer?.address ?? "-",
          district: o.customer?.district ?? "-",
          total: Number(o.grandTotal || 0),
          pendingPayment: getPendingPayment(o),
          zone: o.customer?.zone,
          status: o.status,
          stockState: o.stockState,
          externalSource: o.externalSource,
          courierId: o.courierId,
          courier: o.courier,
        })),
    [orders, selectedIds],
  );

  const totalPending = selectedOrders.reduce((acc, o) => acc + o.pendingPayment, 0);

  const toggleAll = (checked: boolean) => {
    setSelectedIds(checked ? new Set(filtered.map((o) => o.id)) : new Set());
  };

  const toggleOne = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleCreateGuide = async (guidesData: CreateGuideData[]) => {
    setSubmitting(true);
    const createdGuides: string[] = [];
    const createdOrderIds = new Set<string>();
    let updatingGuide: string | null = null;
    try {
      let lastGuideId: string | null = null;
      for (const guideData of guidesData) {
        const res = await axios.post(
          `${process.env.NEXT_PUBLIC_API_COURIER}/shipping-guides`,
          guideData,
        );
        const guideNumber = res.data.guideNumber;
        lastGuideId = res.data.id;
        createdGuides.push(guideNumber);
        // El POST persiste todos los pedidos de la guía antes de los PATCH.
        // Retirarlos de la selección ante un fallo evita crearla dos veces.
        guideData.orderIds.forEach((id) => createdOrderIds.add(id));
        updatingGuide = guideNumber;
        for (const orderId of guideData.orderIds) {
          // ORDER_STATUS_FLOW solo permite ASIGNADO_A_GUIA desde LLAMADO — si
          // el pedido viene de PREPARADO se encadenan los pasos intermedios
          // hasta LLAMADO acá, transparente para quien arma la guía (PAGADO
          // ya no es elegible, ver `eligible` arriba). getStatusChainSteps no
          // retrocede ni repite estado: LLAMADO y ASIGNADO_A_GUIA devuelven
          // `[]` y no generan PATCH.
          const currentStatus = orders.find((o) => o.id === orderId)?.status;
          if (currentStatus) {
            for (const step of getStatusChainSteps(currentStatus, "LLAMADO")) {
              await axios.patch(
                `${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/${orderId}`,
                { status: step },
              );
            }
          }
          // La guía queda CREADA hasta que se apruebe explícitamente con el
          // botón "Aprobar Guía" (GuideDetailsModal, que se abre automático
          // después de este paso) — recién ahí el pedido pasa a EN_ENVIO.
          await axios.patch(`${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/${orderId}`, {
            guideNumber,
            status: "ASIGNADO_A_GUIA",
            courier: guideData.courierName,
            courierId: guideData.courierId || null,
            // FEAT-39 T2: el costo de envío lo guarda ms-courier al crear la guía (ficha + lo editado en el modal).
          });
        }
        updatingGuide = null;
      }
      toast.success(
        createdGuides.length === 1
          ? `Guía ${createdGuides[0]} creada con ${createdOrderIds.size} pedido(s)`
          : `${createdGuides.length} guías creadas con ${createdOrderIds.size} pedido(s). Revísalas en Guías & Courier para aprobarlas.`,
      );
      setCreateModalOpen(false);
      setSelectedIds(new Set());
      await load();
      if (lastGuideId) {
        setDetailsGuideId(lastGuideId);
        setDetailsOpen(true);
      }
    } catch (error: unknown) {
      const axiosError = error as { response?: { data?: { message?: string } } };
      const message = axiosError?.response?.data?.message || "Error generando la guía";
      if (createdGuides.length > 0) {
        setSelectedIds((selected) => new Set([...selected].filter((id) => !createdOrderIds.has(id))));
        if (guidesData.every((guide) => guide.orderIds.every((id) => createdOrderIds.has(id)))) {
          setCreateModalOpen(false);
        }
        void invalidateBusinessData();
        toast.error(
          `Guías creadas: ${createdGuides.join(", ")}. ` +
            (updatingGuide
              ? `No se completó la actualización de los pedidos de ${updatingGuide}. Revísala en Guías & Courier. `
              : "No se pudieron crear todas las guías. ") +
            `Los pedidos con guía creada se retiraron de la selección. ${message}`,
        );
      } else {
        toast.error(message);
      }
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddToExisting = async (
    guideId: string,
    guideNumber: string,
    guideStatus: string,
    courierName?: string | null,
  ) => {
    setSubmitting(true);
    try {
      const orderIds = selectedOrders.map((o) => o.id);
      await axios.post(
        `${process.env.NEXT_PUBLIC_API_COURIER}/shipping-guides/${guideId}/orders`,
        { orderIds },
      );
      // Agregarlo a una guía aprobada reserva el envío; el despacho físico
      // se confirma por separado, incluso si otros pedidos ya están en ruta.
      const guideAlreadyApproved = ["APROBADA", "EN_RUTA"].includes(guideStatus ?? "");
      for (const orderId of orderIds) {
        // Puente genérico desde PREPARADO hasta LLAMADO. getStatusChainSteps
        // no retrocede ni repite estado, así que un pedido ya en
        // LLAMADO/ASIGNADO_A_GUIA no genera PATCH.
        const currentStatus = orders.find((o) => o.id === orderId)?.status;
        if (currentStatus) {
          for (const step of getStatusChainSteps(currentStatus, "LLAMADO")) {
            await axios.patch(
              `${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/${orderId}`,
              { status: step },
            );
          }
        }
        // PATCH final: adjunta la guía y avanza el último salto (válido de un
        // paso desde LLAMADO/ASIGNADO_A_GUIA). Si la guía ya está aprobada,
        // el pedido queda EN_ENVIO con el courier en el MISMO PATCH
        // (invariante "courier antes de EN_ENVIO").
        await axios.patch(`${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/${orderId}`, {
          guideNumber,
          status: guideAlreadyApproved ? "EN_ENVIO" : "ASIGNADO_A_GUIA",
          ...(guideAlreadyApproved ? { courier: courierName ?? undefined } : {}),
        });
      }
      toast.success(
        guideAlreadyApproved
          ? `Pedidos agregados a la guía ${guideNumber} y listos para despacho`
          : `Pedidos agregados a la guía ${guideNumber}`,
      );
      setAddModalOpen(false);
      setSelectedIds(new Set());
      await load();
      setDetailsGuideId(guideId);
      setDetailsOpen(true);
    } catch (error: unknown) {
      const axiosError = error as { response?: { data?: { message?: string } } };
      toast.error(axiosError?.response?.data?.message || "Error agregando pedidos a la guía");
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[85vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PackagePlus className="h-5 w-5 text-teal-600" />
              Nueva guía de envío
            </DialogTitle>
          </DialogHeader>

          {error ? <OperationsDataError retry={retry} /> : loading ? (
            <div className="flex items-center justify-center py-16 text-muted-foreground">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando pedidos listos para armar guía…
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Buscar por orden, N° externo, cliente o distrito…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-8"
                  />
                </div>
                <Select value={zoneFilter} onValueChange={setZoneFilter}>
                  <SelectTrigger className="w-[200px]">
                    <SelectValue placeholder="Zona" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Todas las zonas</SelectItem>
                    {DELIVERY_ZONES.map((z) => (
                      <SelectItem key={z.value} value={z.value}>
                        {z.emoji} {z.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {!canDispatch && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Lock className="h-3.5 w-3.5" /> Sin permiso para despachar
                </span>
              )}

              {selectedIds.size > 0 && (
                <div className="rounded-lg border bg-muted/30 px-3 py-2 text-sm">
                  <b>{selectedIds.size}</b> pedido(s) seleccionados · Por cobrar:{" "}
                  <b className="text-red-600">{money(totalPending)}</b>
                </div>
              )}

              <div className="max-h-[42vh] overflow-y-auto rounded-xl border">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-muted/60">
                    <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <th className="px-3 py-2">
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-gray-300"
                          checked={filtered.length > 0 && filtered.every((o) => selectedIds.has(o.id))}
                          onChange={(e) => toggleAll(e.target.checked)}
                        />
                      </th>
                      <th className="px-3 py-2">Pedido</th>
                      {showExternalCol && <th className="px-3 py-2">{EXTERNAL_ORDER_NUMBER_LABEL}</th>}
                      <th className="px-3 py-2">Cliente</th>
                      <th className="px-3 py-2">Zona</th>
                      <th className="px-3 py-2">Distrito</th>
                      <th className="px-3 py-2">Despacho sugerido</th>
                      <th className="px-3 py-2 text-right">Por cobrar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={7 + (showExternalCol ? 1 : 0)} className="py-10 text-center text-muted-foreground">
                          No hay pedidos confirmados esperando guía.
                        </td>
                      </tr>
                    ) : (
                      filtered.map((o) => (
                        <tr
                          key={o.id}
                          className="cursor-pointer border-t hover:bg-muted/30"
                          onClick={() => toggleOne(o.id, !selectedIds.has(o.id))}
                        >
                          <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              className="h-4 w-4 rounded border-gray-300"
                              checked={selectedIds.has(o.id)}
                              onChange={(e) => toggleOne(o.id, e.target.checked)}
                            />
                          </td>
                          <td className="px-3 py-2 font-semibold"><span>{o.orderNumber}</span><OrderOriginLabel {...o} /></td>
                          {showExternalCol && <td className="px-3 py-2"><ExternalOrderNumberValue value={o.externalOrderNumber} /></td>}
                          <td className="px-3 py-2">{o.customer?.fullName}</td>
                          <td className="px-3 py-2">
                            {o.customer?.zone ? (
                              <Badge variant="outline" className="text-[10px]">
                                {ZONE_MAP.get(o.customer.zone)?.emoji} {ZONE_MAP.get(o.customer.zone)?.label}
                              </Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">Sin zona</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-muted-foreground">{o.customer?.district || "-"}</td>
                          <td className="px-3 py-2 text-xs">{suggestedDispatch(o.customer?.zone)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{money(getPendingPayment(o))}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  disabled={selectedIds.size === 0 || !canDispatch}
                  onClick={() => void guardGuideAssignment("Si los agregas a la guía ahora", "Agregar igual", () => setAddModalOpen(true))}
                  className="gap-1.5"
                >
                  <FolderInput className="h-4 w-4" />
                  Agregar a guía existente
                </Button>
                <Button
                  disabled={selectedIds.size === 0 || !canDispatch}
                  onClick={() => void guardGuideAssignment("Si generas la guía ahora", "Generar guía igual", () => setCreateModalOpen(true))}
                  className="gap-1.5 bg-teal-600 hover:bg-teal-700"
                >
                  <PackagePlus className="h-4 w-4" />
                  Generar guía ({selectedIds.size})
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {advanceDialog}

      <CreateGuideModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        selectedOrders={selectedOrders}
        storeId={selectedOrders[0]?.storeId || ""}
        onConfirm={handleCreateGuide}
        isLoading={submitting}
      />

      <AddToExistingGuideModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        selectedOrders={selectedOrders}
        storeId={selectedOrders[0]?.storeId || ""}
        onConfirm={handleAddToExisting}
        isLoading={submitting}
      />

      <GuideDetailsModal
        open={detailsOpen}
        onClose={() => {
          setDetailsOpen(false);
          onOpenChange(false);
        }}
        guideId={detailsGuideId || undefined}
        onGuideUpdated={load}
      />
    </>
  );
}
