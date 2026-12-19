"use client";
import { canPrepareDeferredManualOrder, salesPhysicalOperationBlockReason, salesStatusBlockReason } from "@/utils/commercialOrders";

import { useSaleLifecycleRouting } from "@/hooks/useSaleLifecycleRouting";
import SaleUnitLifecycleModal from "@/components/registrar-venta/SaleUnitLifecycleModal";
import { type SaleUnitLifecycleAction } from "@/services/saleUnitLifecycleService";
import { assignmentBlockReason, saleMutationUrl, saleReceiptUrl } from "@/services/saleTrackingService";
import { OperationsDataError } from "@/app/operaciones/_shared/OperationsDataError";
import { useInvalidateBusinessData } from "@/hooks/useInvalidateBusinessData";
import { useOperationsPedidos } from "@/hooks/useOperationsPedidos";
import { useBusinessScope } from "@/contexts/BusinessScopeContext";
import { getOperationsPedidosPage, type OperationsPedidosQuery } from "@/services/operationsPedidosService";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "@/lib/axiosAuth";
import { expiredLotDispatchMessage } from "@/lib/lots";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GlobalScanner } from "../../_shared/GlobalScanner";
import { PowipPulseLoader } from "@/components/shared/PowipPulseLoader";
import { useAuth } from "@/contexts/AuthContext";
import { useOperationsRole } from "@/contexts/OperationsRoleContext";
import { OPS_PERMISSIONS } from "@/config/operationsPermissions";
import { useUserAuditInfo } from "@/hooks/useUserAuditInfo";
import { OrderStatus } from "@/interfaces/IOrder";
import {
  OperationsTabKey,
  getOperationsTabDef,
  resolveOperationsTab,
} from "@/utils/domain/operations-pedidos-tabs";
import { fetchCouriers } from "@/services/courierService";
import { DEFAULT_SALES_CHANNELS } from "@/utils/salesChannels";
import { reassignSeller } from "@/services/atencionClienteService";
import { getStatusChainSteps, getStatusLabel } from "@/utils/domain/orders-status-flow";
import { advanceRowsFromSales } from "@/utils/guideOrderBalance";
import { isDispatchStatus, usePendingAdvanceGuard } from "@/components/shared/PendingAdvanceDialog";
import { exportSalesToExcel } from "@/utils/exportSalesExcel";
import { openPrintWindow, printReceipts, ReceiptData } from "@/utils/bulk-receipt-printer";
import { toLabelOrderContext } from "@/utils/printOrderLabel";
import { useOrderLabelPrint } from "@/components/order-labels/useOrderLabelPrint";
import { useLabelTemplates } from "@/hooks/useOrderLabels";
import { describeReceiptError, summarizeReceiptFailures, type ReceiptFailure } from "@/utils/receipt-error-message";

import { OrderDetailModalProvider } from "@/components/orders/OrderDetailModal";
import PaymentVerificationModal from "@/components/modals/PaymentVerificationModal";
import GuideDetailsModal from "@/components/modals/GuideDetailsModal";
import CreateGuideModal, { CreateGuideData } from "@/components/modals/CreateGuideModal";
import AddToExistingGuideModal from "@/components/modals/AddToExistingGuideModal";
import CancellationModal, { CancellationReason } from "@/components/modals/CancellationModal";
import CourierAssignmentModal from "@/components/modals/CourierAssignmentModal";
import ReassignSellerModal from "@/components/modals/ReassignSellerModal";
import { RescheduleDialog } from "@/components/ventas/RescheduleDialog";
import { CourierReturnDialog } from "@/components/orders/CourierReturnDialog";

import { PreparadosTab } from "./PreparadosTab";
import { TransitTab } from "./TransitTab";
import { ClosedTab } from "./ClosedTab";
import { buildGuideReviewReturnTo, useGuideReviewReturn } from "./guideReviewReturn";
import { AtencionTab } from "./AtencionTab";
import { OperationsTabCards } from "./OperationsTabsHeader";
import { OperationsTabData, TabQueryState, emptyTabState, patchTabState } from "./tabState";
import { ITEMS_PER_PAGE, WHATSAPP_MAX_WINDOWS, PedidosActions, Sale, buildPedidosExportRows, mapOrderToSale, openWhatsApp, formatSalesForClipboard } from "./types";

const API_VENTAS = process.env.NEXT_PUBLIC_API_VENTAS;
const API_COURIER = process.env.NEXT_PUBLIC_API_COURIER;

type RescheduleTarget = { saleIds: string[] } | null;

export function PedidosContent() {
  const { auth } = useAuth();
  const routeSaleLifecycle = useSaleLifecycleRouting();
  const { can } = useOperationsRole();
  const getUserInfo = useUserAuditInfo();
  const invalidateBusinessData = useInvalidateBusinessData();
  const searchParams = useSearchParams();
  const router = useRouter();

  const initialResolved = useMemo(
    () => resolveOperationsTab(searchParams.get("tab"), searchParams.get("qf")),
    [searchParams],
  );
  const initialQf = searchParams.get("qf") ?? undefined;
  const initialQ = searchParams.get("q") ?? undefined;

  const [activeTab, setActiveTab] = useState<OperationsTabKey>(initialResolved.tab);
  // Cada pestaña recuerda sus filtros y su página mientras se navega entre ellas.
  const [tabStates, setTabStates] = useState<Record<OperationsTabKey, TabQueryState>>(() => {
    const base = (tab: OperationsTabKey): TabQueryState => {
      const state = emptyTabState();
      if (tab === initialResolved.tab) {
        if (initialQ) state.filters = { ...state.filters, search: initialQ };
        if (initialResolved.quick) state.quick = initialResolved.quick;
        if (tab === "camino" && initialQf === "listos-escanear") {
          state.filters = { ...state.filters, status: "EN_ENVIO", hasGuide: "yes" };
        }
      }
      return state;
    };
    return {
      preparados: base("preparados"),
      camino: base("camino"),
      despachados: base("despachados"),
      entregados: base("entregados"),
      anulados: base("anulados"),
      historial: base("historial"),
      atencion: base("atencion"),
    };
  });
  const state = tabStates[activeTab];
  const patchActiveTab = useCallback(
    (patch: Partial<TabQueryState>) =>
      setTabStates((prev) => ({ ...prev, [activeTab]: patchTabState(prev[activeTab], patch) })),
    [activeTab],
  );
  const { storeIds, canFetch } = useBusinessScope();

  const tabDef = getOperationsTabDef(activeTab);
  // Necesita atención se muestra completa (sus subvistas y motivos se calculan en el navegador): hasta 100 alertas.
  const pageSize = activeTab === "atencion" ? 100 : ITEMS_PER_PAGE;
  const serverQuery: OperationsPedidosQuery = {
    tab: tabDef.serverTab,
    sub: activeTab === "preparados" ? state.sub : undefined,
    view: state.view === "guia" && (activeTab === "camino" || activeTab === "despachados") ? "guia" : undefined,
    minAgeDays: activeTab === "preparados" || activeTab === "camino" || activeTab === "despachados" ? state.minAgeDays : undefined,
    // «En agencia» vale en En camino y Despachados; los filtros de tracking solo en Despachados.
    quick: activeTab === "despachados" || (activeTab === "camino" && state.quick === "en-agencia") ? state.quick : undefined,
    page: state.page,
    limit: pageSize,
    filters: state.filters,
  };
  const { data: page, isLoading: loading, isFetching, isError: error, refetch: retry, invalidate } = useOperationsPedidos(serverQuery);
  const fetchOrders = invalidate;
  const [apiCouriers, setApiCouriers] = useState<string[]>([]);
  const [isBulkLoading, setIsBulkLoading] = useState(false);
  const printScope = `${auth?.company?.id ?? ""}:${auth?.user?.id ?? ""}`;
  const activePrintScope = useRef(printScope);
  activePrintScope.current = printScope;
  const printEpoch = useRef(0);
  const printWindows = useRef(new Set<Window>());
  const labels = useOrderLabelPrint();
  const { enabled: labelsEnabled, open: openLabels } = labels;
  // FEAT-40 (auditoría #19): la columna «Etiqueta de despacho» de Preparados, solo con la bandera prendida. Mismas
  // plantillas que la bandera (una sola consulta); si la última carga falló, la columna muestra «—».
  const labelTemplates = useLabelTemplates();
  const dispatchLabels = labelsEnabled
    ? { templates: labelTemplates.isSuccess ? labelTemplates.data : null }
    : null;
  useEffect(() => {
    setIsBulkLoading(false);
    return () => {
      printEpoch.current += 1;
      for (const win of printWindows.current) win.close();
      printWindows.current.clear();
    };
  }, [printScope]);
  const [scannerOpen, setScannerOpen] = useState(false);

  // ---- Modales ----
  const [paymentSale, setPaymentSale] = useState<Sale | null>(null);
  const [guideSale, setGuideSale] = useState<Pick<Sale, "id" | "courier"> | null>(null);
  const [createGuideOrders, setCreateGuideOrders] = useState<Sale[] | null>(null);
  const [isCreatingGuide, setIsCreatingGuide] = useState(false);
  const [addToGuideOrders, setAddToGuideOrders] = useState<Sale[] | null>(null);
  const [isAddingToGuide, setIsAddingToGuide] = useState(false);
  const { guard: guardAdvance, dialog: advanceDialog } = usePendingAdvanceGuard();
  const [cancelSale, setCancelSale] = useState<Sale | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [courierAssignSales, setCourierAssignSales] = useState<Sale[] | null>(null);
  const [isAssigningCourier, setIsAssigningCourier] = useState(false);
  const [reassignSale, setReassignSale] = useState<Sale | null>(null);
  const [isReassigning, setIsReassigning] = useState(false);
  const [rescheduleTarget, setRescheduleTarget] = useState<RescheduleTarget>(null);

  useEffect(() => {
    if (!auth?.company?.id) return;
    fetchCouriers(auth.company.id)
      .then((data) => setApiCouriers(data.map((c) => c.name)))
      .catch(() => toast.error("No se pudieron cargar los couriers"));
  }, [auth?.company?.id]);

  // Filas de la página actual y datos de la pestaña, listos para las tablas.
  const sales = useMemo(() => (page?.data ?? []).map(mapOrderToSale), [page?.data]);
  const tabData: OperationsTabData = useMemo(
    () => ({
      sales,
      groups: page?.groups,
      total: page?.total ?? 0,
      totalOrders: page?.totalOrders,
      totalPages: page?.totalPages ?? 1,
      counts: page?.counts,
      window: page?.window,
      metadata: page?.metadata,
      loading,
      fetching: isFetching,
    }),
    [sales, page, loading, isFetching],
  );

  // Pedidos vistos en esta visita: las acciones masivas se resuelven por id contra este cache
  // (la selección cruza páginas y la página visible ya no tiene todos los pedidos).
  const seenSales = useRef(new Map<string, Sale>());
  for (const sale of sales) seenSales.current.set(sale.id, sale);
  const salesById = seenSales.current;

  /** Pedidos concretos (máx. 100) de Preparados, pedidos al servidor: restaurar la selección y acciones por guía. */
  const loadSalesByIds = useCallback(
    async (ids: string[]): Promise<Sale[]> => {
      if (!ids.length || !storeIds.length) return [];
      const out: Sale[] = [];
      for (let i = 0; i < ids.length; i += 100) {
        const result = await getOperationsPedidosPage(storeIds, {
          tab: "preparados", ids: ids.slice(i, i + 100), page: 1, limit: 100, filters: {}, includeSummary: false,
        });
        for (const order of result.data) {
          const sale = mapOrderToSale(order);
          seenSales.current.set(sale.id, sale);
          out.push(sale);
        }
      }
      return out;
    },
    [storeIds],
  );

  // Vuelta desde /registrar-venta (editar tipo de entrega): se vuelven a pedir los pedidos de la
  // selección para recalcular la elegibilidad con datos frescos. Ver guideReviewReturn.ts.
  const { pending: guideReturn, clear: clearGuideReturn } = useGuideReviewReturn(canFetch && !loading, loadSalesByIds);
  // Pedidos que acaban de entrar a una guía: Preparados los saca de su selección (si no, quedan marcados
  // con datos viejos y se cuelan en la próxima guía). `n` hace que dos guías seguidas con los mismos ids se noten.
  const [assignedToGuide, setAssignedToGuide] = useState<{ ids: string[]; n: number } | null>(null);
  const markAssignedToGuide = useCallback((ids: Iterable<string>) => {
    setAssignedToGuide((prev) => ({ ids: Array.from(ids), n: (prev?.n ?? 0) + 1 }));
  }, []);
  useEffect(() => {
    if (guideReturn) setActiveTab("preparados");
  }, [guideReturn]);

  const [lifecycle, setLifecycle] = useState<{ orderId: string; action: SaleUnitLifecycleAction } | null>(null);
  const [courierReturnOrder, setCourierReturnOrder] = useState<{ id: string; orderNumber: string } | null>(null);

  const patchOrderWithAssignment = useCallback(async (url: string, payload: Record<string, unknown>) => {
    const orderId = url.split("/").pop() ?? "";
    const sale = salesById.get(orderId);
    const blocked = sale && typeof payload.status === "string"
      ? salesStatusBlockReason(sale, payload.status) || assignmentBlockReason(sale, payload.status)
      : null;
    if (blocked) throw new Error(blocked);
    return axios.patch(saleMutationUrl(API_VENTAS || "", orderId, sale), payload);
  }, [salesById]);

  /* ------------------------------ Handlers ------------------------------ */

  const handleChangeStatus = useCallback(
    async (saleId: string, newStatus: OrderStatus) => {
      const sale = salesById.get(saleId);
      if (await routeSaleLifecycle(sale, newStatus, (action) => setLifecycle({ orderId: saleId, action }))) return;
      if (newStatus === "ANULADO") {
        if (sale) setCancelSale(sale);
        return;
      }
      if (newStatus === "DESPACHADO" && sale && sale.status !== "EN_ENVIO") {
        toast.error("Solo un pedido En camino con la guía aprobada puede pasar a Despachado. Aprueba la guía primero.");
        return;
      }
      if (["EN_ENVIO", "DESPACHADO"].includes(newStatus)) {
        const isPickup = sale?.deliveryType.toUpperCase().includes("RETIRO");
        if (sale && !sale.courier && !isPickup) {
          toast.error("Debe asignar un courier antes de cambiar a EN_ENVIO");
          return;
        }
      }
      try {
        // Atajos como Pendiente → En envío no son un salto válido de un solo
        // paso para el backend — se encadenan los estados intermedios acá.
        // Pasar por LLAMADO siempre marca callStatus CONFIRMED (igual que el
        // módulo viejo: "Contactado" tocaba status Y callStatus a la vez).
        const steps = sale ? getStatusChainSteps(sale.status, newStatus) : [newStatus];
        for (const step of steps) {
          await patchOrderWithAssignment(`${API_VENTAS}/order-header/${saleId}`, {
            status: step,
            ...(step === "LLAMADO" && { callStatus: "CONFIRMED" }),
            ...getUserInfo(),
          });
        }
        toast.success(`Estado actualizado a ${getStatusLabel(newStatus)}`);
        fetchOrders();
      } catch (error: any) {
        // FEAT-24 H5-L: el 409 de lotes vencidos o bloqueados al despachar se explica con qué hacer.
        toast.error(expiredLotDispatchMessage(error) || error?.response?.data?.message || error?.message || "No se pudo actualizar el estado");
        if (sale && canPrepareDeferredManualOrder(sale)) fetchOrders();
      }
    },
    [salesById, getUserInfo, fetchOrders, patchOrderWithAssignment, routeSaleLifecycle],
  );

  // "No Contesta" — no toca `status`, solo anota el intento de llamada
  // fallido en `callStatus` (mismo criterio que el módulo viejo).
  const handleMarkNoAnswer = useCallback(
    async (saleId: string) => {
      try {
        await patchOrderWithAssignment(`${API_VENTAS}/order-header/${saleId}`, {
          callStatus: "NO_ANSWER",
          ...getUserInfo(),
        });
        toast.success("Marcado como No Contesta");
        fetchOrders();
      } catch (error: any) {
        toast.error(error?.response?.data?.message || "No se pudo actualizar el pedido");
      }
    },
    [getUserInfo, fetchOrders, patchOrderWithAssignment, routeSaleLifecycle],
  );

  const handleBulkMarkNoAnswer = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      const uInfo = getUserInfo();
      let success = 0;
      let failed = 0;
      await Promise.all(
        ids.map(async (id) => {
          try {
            await patchOrderWithAssignment(`${API_VENTAS}/order-header/${id}`, {
              callStatus: "NO_ANSWER",
              ...uInfo,
            });
            success++;
          } catch {
            failed++;
          }
        }),
      );
      if (success > 0) toast.success(`${success} pedido(s) marcados como No Contesta`);
      if (failed > 0) toast.error(`${failed} pedido(s) no pudieron actualizarse`);
      fetchOrders();
    },
    [getUserInfo, fetchOrders, patchOrderWithAssignment, routeSaleLifecycle],
  );

  const handleBulkStatusChange = useCallback(
    async (ids: string[], newStatus: OrderStatus) => {
      if (ids.length === 0) return;
      if (newStatus === "ANULADO") {
        toast.error("Para anular pedidos, use la opción individual con motivo de cancelación.");
        return;
      }
      for (const id of ids) {
        if (await routeSaleLifecycle(salesById.get(id), newStatus, () => toast.error("Reactiva las ventas con IMEI/series individualmente para seleccionar y confirmar sus unidades."))) return;
      }
      if (newStatus === "DESPACHADO") {
        // Despachar es entregar el paquete al courier: solo aplica a pedidos con la guía aprobada (EN_ENVIO,
        // stock ya reservado). Un ASIGNADO_A_GUIA (guía por aprobar) debe aprobarse primero.
        const notReady = ids.filter((id) => salesById.get(id)?.status !== "EN_ENVIO");
        if (notReady.length > 0) {
          toast.error(`${notReady.length} pedido(s) no están En camino con la guía aprobada. Aprueba la guía antes de despachar.`);
          return;
        }
      }
      if (["EN_ENVIO", "DESPACHADO"].includes(newStatus)) {
        const missing = ids.filter((id) => {
          const s = salesById.get(id);
          return s && !s.courier && !s.deliveryType.toUpperCase().includes("RETIRO");
        });
        if (missing.length > 0) {
          toast.error(`${missing.length} pedido(s) sin courier asignado. No se puede pasar a EN_ENVIO.`);
          return;
        }
      }
      setIsBulkLoading(true);
      const uInfo = getUserInfo();
      let success = 0;
      let failed = 0;
      // Cada pedido puede partir de un estado distinto, así que el
      // encadenado (ver handleChangeStatus) se calcula por pedido — en
      // tandas de 10 para no saturar la API con selecciones grandes.
      const BATCH_SIZE = 10;
      for (let i = 0; i < ids.length; i += BATCH_SIZE) {
        const batch = ids.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async (id) => {
            const sale = salesById.get(id);
            const steps = sale ? getStatusChainSteps(sale.status, newStatus) : [newStatus];
            try {
              for (const step of steps) {
                await patchOrderWithAssignment(`${API_VENTAS}/order-header/${id}`, {
                  status: step,
                  ...(step === "LLAMADO" && { callStatus: "CONFIRMED" }),
                  ...uInfo,
                });
              }
              success++;
            } catch {
              failed++;
            }
          }),
        );
      }
      if (success > 0) toast.success(`${success} pedido(s) actualizados a ${getStatusLabel(newStatus)}`);
      if (failed > 0) toast.error(`${failed} pedido(s) no pudieron actualizarse`);
      setIsBulkLoading(false);
      fetchOrders();
    },
    [salesById, getUserInfo, fetchOrders, patchOrderWithAssignment, routeSaleLifecycle],
  );

  // Reprogramación de ENTREGA (no de llamada — eso vive solo dentro del
  // modal de pedido, tab "Llamada & Promo" de CustomerServiceModal). No
  // existe un campo estructurado propio, se reutiliza `callbackAt` sin
  // tocar `callStatus`/`status` — ver nota en operations-pedidos-tabs.ts.
  const handleRescheduleConfirm = useCallback(
    async (callbackAt: Date) => {
      if (!rescheduleTarget) return;
      const { saleIds } = rescheduleTarget;
      setRescheduleTarget(null);
      try {
        await Promise.all(
          saleIds.map((id) =>
            patchOrderWithAssignment(`${API_VENTAS}/order-header/${id}`, {
              callbackAt: callbackAt.toISOString(),
              callStatus: "SCHEDULED",
              ...getUserInfo(),
            }),
          ),
        );
        toast.success("Entrega reprogramada");
        fetchOrders();
      } catch {
        toast.error("Error al reprogramar");
      }
    },
    [rescheduleTarget, getUserInfo, fetchOrders, patchOrderWithAssignment],
  );

  const handleConfirmCancellation = useCallback(
    async (reason: CancellationReason, notes?: string) => {
      if (!cancelSale) return;
      if (await routeSaleLifecycle(salesById.get(cancelSale.id) ?? cancelSale, "ANULADO", (action) => {
        setCancelSale(null);
        setLifecycle({ orderId: cancelSale.id, action });
      })) return;
      setIsCancelling(true);
      try {
        await patchOrderWithAssignment(`${API_VENTAS}/order-header/${cancelSale.id}`, {
          status: "ANULADO",
          cancellationReason: reason,
          notes,
          ...getUserInfo(),
        });
        toast.success(`Venta ${cancelSale.orderNumber} anulada`);
        setCancelSale(null);
        fetchOrders();
      } catch (error: any) {
        toast.error(error?.response?.data?.message || "No se pudo anular la venta");
      } finally {
        setIsCancelling(false);
      }
    },
    [cancelSale, salesById, getUserInfo, fetchOrders, patchOrderWithAssignment, routeSaleLifecycle],
  );

  const handleAssignCourierConfirm = useCallback(
    async (courier: string, courierId?: string) => {
      const eligible = courierAssignSales ?? [];
      if (eligible.length === 0) return;
      setIsAssigningCourier(true);
      let success = 0;
      let failed = 0;
      for (const sale of eligible) {
        try {
          await patchOrderWithAssignment(`${API_VENTAS}/order-header/${sale.id}`, {
            status: "EN_ENVIO",
            courier,
            courierId: courierId || null,
            ...getUserInfo(),
          });
          success++;
        } catch {
          failed++;
        }
      }
      if (success > 0) toast.success(`${success} pedido(s) asignados, pendientes de despacho`);
      if (failed > 0) toast.error(`${failed} pedido(s) no pudieron actualizarse`);
      setIsAssigningCourier(false);
      setCourierAssignSales(null);
      fetchOrders();
    },
    [courierAssignSales, getUserInfo, fetchOrders, patchOrderWithAssignment],
  );

  const handleCreateGuideConfirm = useCallback(
    async (guidesData: CreateGuideData[]) => {
      setIsCreatingGuide(true);
      const createdGuides: string[] = [];
      const createdOrderIds = new Set<string>();
      let updatingGuide: string | null = null;
      try {
        let totalOrders = 0;
        for (const guideData of guidesData) {
          for (const id of guideData.orderIds) {
            const sale = salesById.get(id);
            const blocked = sale && assignmentBlockReason(sale, "ASIGNADO_A_GUIA");
            if (blocked) throw new Error(blocked);
          }
          const res = await axios.post(`${API_COURIER}/shipping-guides`, guideData);
          const guideNumber = res.data.guideNumber;
          createdGuides.push(guideNumber);
          // El POST ya persistió la guía y sus pedidos, aunque falle un PATCH
          // posterior. Esos pedidos no deben volver a enviarse al reintentar.
          guideData.orderIds.forEach((id) => createdOrderIds.add(id));
          updatingGuide = guideNumber;
          totalOrders += guideData.orderIds.length;
          for (const orderId of guideData.orderIds) {
            // ORDER_STATUS_FLOW solo permite ASIGNADO_A_GUIA desde LLAMADO —
            // si el pedido viene de PREPARADO se encadenan los pasos
            // intermedios hasta LLAMADO acá mismo, transparente para quien
            // despacha. Los pendientes se preparan desde su propia cola antes
            // de ser elegibles para una guía. getStatusChainSteps no
            // retrocede ni repite estado: LLAMADO y ASIGNADO_A_GUIA devuelven
            // `[]` y no generan PATCH.
            const currentStatus = salesById.get(orderId)?.status;
            if (currentStatus) {
              const bridge = getStatusChainSteps(currentStatus, "LLAMADO");
              for (const step of bridge) {
                await patchOrderWithAssignment(`${API_VENTAS}/order-header/${orderId}`, {
                  status: step,
                  ...getUserInfo(),
                });
              }
            }
            // La guía queda CREADA hasta que se apruebe explícitamente con el
            // botón "Aprobar Guía" (GuideDetailsModal) — recién ahí el pedido
            // pasa a EN_ENVIO. Mismo criterio que Guías & Courier.
            await patchOrderWithAssignment(`${API_VENTAS}/order-header/${orderId}`, {
              guideNumber,
              status: "ASIGNADO_A_GUIA",
              courier: guideData.courierName,
              courierId: guideData.courierId || null,
              // FEAT-39 T2: el costo de envío lo guarda ms-courier al crear la guía (ficha + lo editado en el modal).
              ...getUserInfo(),
            });
          }
          updatingGuide = null;
        }
        toast.success(
          createdGuides.length === 1
            ? `Guía ${createdGuides[0]} creada con ${totalOrders} pedido(s)`
            : `${createdGuides.length} guías creadas con ${totalOrders} pedido(s). Revísalas en Guías & Courier para aprobarlas.`,
        );
        // Abre el detalle de la guía recién creada para que "Aprobar Guía"
        // quede a la vista de una — no hay que ir a buscarlo.
        const firstOrder = createGuideOrders?.[0] ?? null;
        markAssignedToGuide(createdOrderIds);
        setCreateGuideOrders(null);
        fetchOrders();
        if (firstOrder) setGuideSale(firstOrder);
      } catch (error: any) {
        const message = error?.response?.data?.message || "Error creando guía";
        if (createdGuides.length > 0) {
          markAssignedToGuide(createdOrderIds);
          setCreateGuideOrders((selected) => {
            const remaining = selected?.filter((order) => !createdOrderIds.has(order.id)) ?? [];
            return remaining.length > 0 ? remaining : null;
          });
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
        setIsCreatingGuide(false);
      }
    },
    [getUserInfo, fetchOrders, invalidateBusinessData, createGuideOrders, salesById, patchOrderWithAssignment, markAssignedToGuide],
  );

  const handleAddToGuideConfirm = useCallback(
    async (
      guideId: string,
      guideNumber: string,
      guideStatus: string,
      courierName?: string | null,
    ) => {
      const selected = addToGuideOrders ?? [];
      if (selected.length === 0) return;
      setIsAddingToGuide(true);
      try {
        for (const sale of selected) {
          const blocked = assignmentBlockReason(sale, "ASIGNADO_A_GUIA");
          if (blocked) throw new Error(blocked);
        }
        await axios.post(`${API_COURIER}/shipping-guides/${guideId}/orders`, {
          orderIds: selected.map((s) => s.id),
        });
          // Agregarlo a una guía aprobada reserva el envío; el despacho físico
        // se confirma por separado, incluso si otros pedidos ya están en ruta.
        const guideAlreadyApproved = ["APROBADA", "EN_RUTA"].includes(guideStatus ?? "");
        for (const sale of selected) {
          // Puente genérico: lleva un pedido PREPARADO hasta LLAMADO sin
          // violar el flujo del backend, encadenando un PATCH por paso
          // (los pedidos pendientes se preparan antes de generar una guía).
          // getStatusChainSteps no retrocede ni repite estado, así que un
          // pedido ya en LLAMADO o más adelante (ASIGNADO_A_GUIA) no genera
          // PATCH.
          const bridge = getStatusChainSteps(sale.status, "LLAMADO");
          for (const step of bridge) {
            await patchOrderWithAssignment(`${API_VENTAS}/order-header/${sale.id}`, {
              status: step,
              ...getUserInfo(),
            });
          }
          // PATCH final: adjunta la guía y avanza el último salto (válido de
          // un paso desde LLAMADO/ASIGNADO_A_GUIA). Si la guía ya está
          // despachada, el pedido queda EN_ENVIO con el courier en el
          // MISMO PATCH (invariante "courier antes de EN_ENVIO"). Si no, queda
          // en ASIGNADO_A_GUIA hasta que se apruebe la guía.
          await patchOrderWithAssignment(`${API_VENTAS}/order-header/${sale.id}`, {
            guideNumber,
            status: guideAlreadyApproved ? "EN_ENVIO" : "ASIGNADO_A_GUIA",
            ...(guideAlreadyApproved
              ? { courier: courierName ?? undefined }
              : {}),
            ...getUserInfo(),
          });
        }
        toast.success(
          guideAlreadyApproved
            ? `${selected.length} pedido(s) agregados a la guía ${guideNumber} y listos para despacho`
            : `${selected.length} pedido(s) agregados a la guía ${guideNumber}`,
        );
        markAssignedToGuide(selected.map((order) => order.id));
        setAddToGuideOrders(null);
        fetchOrders();
        setGuideSale(selected[0]);
      } catch (error: any) {
        toast.error(error?.response?.data?.message || "Error al agregar a la guía");
        return false;
      } finally {
        setIsAddingToGuide(false);
      }
    },
    [addToGuideOrders, getUserInfo, fetchOrders, patchOrderWithAssignment, markAssignedToGuide],
  );

  const handleReassignSellerConfirm = useCallback(
    async (sellerId: string, sellerName: string) => {
      if (!reassignSale) return;
      setIsReassigning(true);
      try {
        const uInfo = getUserInfo();
        await reassignSeller(reassignSale.id, sellerId, sellerName, uInfo.userId, uInfo.sellerName);
        toast.success("Vendedor reasignado correctamente");
        setReassignSale(null);
        fetchOrders();
      } catch {
        toast.error("No se pudo reasignar el vendedor");
      } finally {
        setIsReassigning(false);
      }
    },
    [reassignSale, getUserInfo, fetchOrders, patchOrderWithAssignment],
  );

  const handleCopySelected = useCallback(async (selected: Sale[]) => {
    if (selected.length === 0) {
      toast.warning("No hay pedidos seleccionados");
      return;
    }
    await navigator.clipboard.writeText(formatSalesForClipboard(selected));
    toast.success(`${selected.length} pedido(s) copiados`);
  }, []);

  const handleExportExcel = useCallback((selected: Sale[], tabName: string, productFilter?: string) => {
    if (selected.length === 0) {
      toast.warning("No hay datos para exportar");
      return;
    }
    exportSalesToExcel(buildPedidosExportRows(selected, productFilter), `operaciones_pedidos_${tabName}`);
    toast.success(`Exportados ${selected.length} registros`);
  }, []);

  // Imprimir la etiqueta de picking es la señal de que el pedido queda
  // preparado para despacho — mismo criterio que "Imprimir" en
  // CustomerServiceModal (handlePrint/handleConfirmPrintStatus), pero
  // acá no hace falta el diálogo de confirmación: seleccionar e imprimir
  // en lote ya es la confirmación explícita. La cola Pendientes avanza
  // a PREPARADO; las etapas posteriores conservan su estado.
  // Lo llaman la ruta vieja (después de `printReceipts`) y el modal nuevo (`afterPrint`).
  const prepareAfterPrint = useCallback(async (printedSales: Sale[]) => {
    const toPrepare = printedSales.filter(
      (sale) => getStatusChainSteps(sale.status, "PREPARADO").length > 0,
    );
    if (toPrepare.length > 0) {
      const uInfo = getUserInfo();
      const patchResults = await Promise.allSettled(
        toPrepare.map((sale) =>
          patchOrderWithAssignment(`${API_VENTAS}/order-header/${sale.id}`, {
            status: "PREPARADO",
            ...uInfo,
          }),
        ),
      );
      const patchFailed = patchResults.filter((r) => r.status === "rejected").length;
      if (patchFailed > 0) {
        toast.error(`${patchFailed} pedido(s) se imprimieron pero no pudieron pasar a PREPARADO. Revisa sus estados antes de despachar.`);
      }
      fetchOrders();
    }
  }, [getUserInfo, fetchOrders, patchOrderWithAssignment]);

  const handleBulkPrint = useCallback(async (selected: Sale[]) => {
    if (selected.length === 0) {
      toast.warning("No hay pedidos seleccionados para imprimir");
      return;
    }

    // Abrir la ventana ANTES de cualquier await: si se abre después de
    // esperar las requests de abajo, el navegador la bloquea en silencio
    // (así se veía el bug: "queda cargando y da error" con varios pedidos).
    const blocked = selected.map((sale) => salesPhysicalOperationBlockReason(sale) || assignmentBlockReason(sale, "PREPARADO")).find(Boolean);
    if (blocked) { toast.error(blocked); return; }

    // FEAT-40 F5: con la bandera prendida, el modal nuevo imprime (sin ventana ni recibos de acá) y, al
    // terminar el lote de picking, `afterPrint` pasa a PREPARADO como la ruta vieja.
    if (labelsEnabled) {
      const epoch = printEpoch.current;
      const isCurrent = () => epoch === printEpoch.current && printScope === activePrintScope.current;
      openLabels({
        orders: selected.map((sale) => ({ id: sale.id, orderNumber: sale.orderNumber })),
        initialTab: "picking",
        isCurrent,
        afterPrint: (ids) => prepareAfterPrint(selected.filter((sale) => ids.includes(sale.id))),
      });
      return;
    }

    const printWindow = openPrintWindow();
    if (!printWindow) {
      toast.error("No se pudo abrir la ventana de impresión. Verifica que los popups no estén bloqueados.");
      return;
    }
    printWindows.current.add(printWindow);
    const epoch = printEpoch.current;
    const isCurrent = () => epoch === printEpoch.current && printScope === activePrintScope.current;

    setIsBulkLoading(true);
    try {
      const results = await Promise.allSettled(
        selected.map(async (sale) => {
          const result = await axios.get<ReceiptData>(saleReceiptUrl(API_VENTAS || "", sale.id, sale));
          if (result.data?.orderId !== sale.id) throw new Error("El comprobante no corresponde al pedido seleccionado.");
          return result;
        }),
      );
      if (!isCurrent()) return;

      const receipts: ReceiptData[] = [];
      const printedSales: Sale[] = [];
      const failures: ReceiptFailure[] = [];
      results.forEach((result, i) => {
        if (result.status === "fulfilled") {
          receipts.push({ ...result.value.data, labelContext: toLabelOrderContext(selected[i]) });
          printedSales.push(selected[i]);
        } else {
          failures.push({ orderNumber: selected[i].orderNumber, reason: describeReceiptError(result.reason) });
          console.error(`Error al obtener el comprobante de ${selected[i].orderNumber}`, result.reason);
        }
      });

      if (receipts.length === 0) {
        printWindow.close();
        toast.error(`No se pudo obtener ningún pedido seleccionado. ${summarizeReceiptFailures(failures)}`);
        return;
      }

      await printReceipts(receipts, auth?.company, printWindow, isCurrent);
      if (!isCurrent()) return;

      if (failures.length > 0) {
        toast.warning(`Se imprimieron ${receipts.length} etiqueta(s). No se pudo obtener el recibo de ${summarizeReceiptFailures(failures)}`);
      }

      await prepareAfterPrint(printedSales);
    } catch (error) {
      printWindow.close();
      if (!isCurrent()) return;
      console.error("Error al generar etiquetas en lote", error);
      toast.error(`No se pudieron generar las etiquetas: ${describeReceiptError(error)}`);
    } finally {
      printWindows.current.delete(printWindow);
      if (isCurrent()) setIsBulkLoading(false);
    }
  }, [auth?.company, printScope, labelsEnabled, openLabels, prepareAfterPrint]);

  const handleBulkWhatsApp = useCallback((selected: Sale[]) => {
    if (selected.length === 0) {
      toast.warning("No hay pedidos seleccionados para enviar WhatsApp");
      return;
    }
    // Más de 50 ventanas por clic no es operable: se atienden los primeros y el resto queda para el siguiente clic.
    const batch = selected.slice(0, WHATSAPP_MAX_WINDOWS);
    if (batch.length > 5) {
      toast.info(`Se abrirán ${batch.length} ventanas de WhatsApp. Permite los pop-ups.`);
    }
    if (selected.length > batch.length) {
      toast.info(`Se abren ${batch.length} de ${selected.length}: quedan ${selected.length - batch.length} seleccionados para el siguiente clic.`);
    }
    batch.forEach((sale, index) => {
      setTimeout(() => openWhatsApp(sale.phoneNumber, sale.orderNumber, sale.clientName), index * 600);
    });
    return batch.length;
  }, []);

  const handleEdit = useCallback(
    (sale: Sale) => {
      router.push(`/registrar-venta?orderId=${sale.id}`);
    },
    [router],
  );

  // El tipo de entrega solo se persiste con el PUT completo del formulario
  // de venta (que además exige método de envío para DOMICILIO): no hay un
  // PATCH comprobado para cambiarlo suelto, así que se reutiliza ese
  // formulario y se vuelve acá al guardar.
  const handleEditDeliveryType = useCallback(
    (sale: Sale, context: { selectedIds: string[] }) => {
      const returnTo = buildGuideReviewReturnTo(
        context.selectedIds,
      );
      router.push(
        `/registrar-venta?orderId=${encodeURIComponent(sale.id)}&returnTo=${encodeURIComponent(returnTo)}`,
      );
    },
    [router],
  );

  const handleSyncCourier = useCallback(() => {
    toast.promise(fetchOrders(), {
      loading: "Sincronizando con courier...",
      success: "Pedidos actualizados",
      error: "No se pudo sincronizar",
    });
  }, [fetchOrders]);

  // FEAT-24 H2-F: «Devuelto por courier» reemplaza a «Reingresar a stock» y «Marcar merma». El pedido se
  // anula y la devolución queda por recibir en Inventario › Recepciones (allí se decide stock o merma).
  // Las ventas con IMEI/series siguen por su flujo de retorno físico de unidades.
  const handleCourierReturn = useCallback(
    async (sale: Sale) => {
      if (await routeSaleLifecycle(sale, "ANULADO", (action) => setLifecycle({ orderId: sale.id, action }))) return;
      setCourierReturnOrder({ id: sale.id, orderNumber: sale.orderNumber });
    },
    [routeSaleLifecycle],
  );

  const salesChannels = auth?.company?.sales_channels?.length
    ? auth.company.sales_channels
    : DEFAULT_SALES_CHANNELS;

  // Pasar pedidos a un estado de despacho (Asignado a guía / En envío) con un adelanto sin aprobar:
  // el courier cobraría el total. Se avisa y, si se confirma, corre el manejador de siempre.
  const guardStatusChange = (ids: string[], status: OrderStatus, run: () => void | Promise<void>) => {
    const rows = isDispatchStatus(status)
      ? advanceRowsFromSales(ids.flatMap((id) => {
          const sale = salesById.get(id);
          return sale ? [sale] : [];
        }))
      : [];
    const label = getStatusLabel(status);
    return guardAdvance(
      { rows, action: `Si ${ids.length === 1 ? "lo" : "los"} pasas a «${label}»`, confirmLabel: `Pasar a ${label} igual` },
      run,
    );
  };

  const actions: PedidosActions = {
    can,
    apiCouriers,
    salesChannels,
    isBulkLoading,
    onOpenPayment: setPaymentSale,
    onOpenGuide: setGuideSale,
    onReassignSeller: setReassignSale,
    onCancel: (sale) => { void handleChangeStatus(sale.id, "ANULADO"); },
    onChangeStatus: (saleId, status) => guardStatusChange([saleId], status, () => handleChangeStatus(saleId, status)),
    onMarkNoAnswer: handleMarkNoAnswer,
    onBulkMarkNoAnswer: handleBulkMarkNoAnswer,
    onDeliveryReschedule: (sale) => setRescheduleTarget({ saleIds: [sale.id] }),
    onBulkDeliveryReschedule: (ids) => setRescheduleTarget({ saleIds: ids }),
    onOpenCreateGuide: (selected) => {
      void guardAdvance(
        { rows: advanceRowsFromSales(selected), action: "Si generas la guía ahora", confirmLabel: "Generar guía igual" },
        () => setCreateGuideOrders(selected),
      );
    },
    onOpenAddToGuide: (selected) => {
      void guardAdvance(
        { rows: advanceRowsFromSales(selected), action: "Si los agregas a la guía ahora", confirmLabel: "Agregar igual" },
        () => setAddToGuideOrders(selected),
      );
    },
    onAssignCourierBulk: setCourierAssignSales,
    onBulkStatusChange: (ids, status) => guardStatusChange(ids, status, () => handleBulkStatusChange(ids, status)),
    onBulkWhatsApp: handleBulkWhatsApp,
    onBulkPrint: handleBulkPrint,
    onCopySelected: handleCopySelected,
    onExportExcel: handleExportExcel,
    onWhatsApp: (sale) => openWhatsApp(sale.phoneNumber, sale.orderNumber, sale.clientName),
    onEdit: handleEdit,
    onEditDeliveryType: handleEditDeliveryType,
    onSyncCourier: handleSyncCourier,
    onAgencySaved: () => { void fetchOrders(); void invalidateBusinessData(); },
    loadSalesByIds,
    onCourierReturn: handleCourierReturn,
    companyId: auth?.company?.id,
  };

  // `{labels.dialog}` va SIEMPRE en el segundo hijo del fragmento, también en las ramas de error y de carga: un
  // refetch que falla (incluido el `fetchOrders()` de `prepareAfterPrint`) cambia el primer hijo, pero no debe
  // desmontar el modal de etiquetas ni perder el lote que se acaba de imprimir.
  if (error) return <><OperationsDataError retry={retry} />{labels.dialog}</>;

  if (loading) {
    return <><PowipPulseLoader label="Cargando pedidos..." />{labels.dialog}</>;
  }

  return (
    <>
    <OrderDetailModalProvider onOrderUpdated={fetchOrders} isOperaciones showTracking>
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">Pedidos</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Despacho, seguimiento y atención de pedidos — el flujo completo, en un solo lugar.
            </p>
          </div>
          <Button
            size="sm"
            className="gap-1.5 bg-primary text-white hover:bg-primary/90"
            onClick={() => setScannerOpen(true)}
          >
            <ScanLine className="h-4 w-4" />
            Escanear
          </Button>
        </div>

        <OperationsTabCards counts={page?.counts} active={activeTab} onSelect={setActiveTab} />

        <div role="tabpanel" aria-label={tabDef.label} className="space-y-3">
          {activeTab === "preparados" && (
            <PreparadosTab
              data={tabData}
              state={state}
              query={serverQuery}
              onState={patchActiveTab}
              actions={actions}
              guideReturn={guideReturn}
              onGuideReturnHandled={clearGuideReturn}
              assignedToGuide={assignedToGuide}
              dispatchLabels={dispatchLabels}
            />
          )}
          {(activeTab === "camino" || activeTab === "despachados") && (
            <TransitTab variant={activeTab} data={tabData} state={state} query={serverQuery} onState={patchActiveTab} actions={actions} />
          )}
          {(activeTab === "entregados" || activeTab === "anulados" || activeTab === "historial") && (
            <ClosedTab variant={activeTab} data={tabData} state={state} query={serverQuery} onState={patchActiveTab} actions={actions} />
          )}
          {activeTab === "atencion" && (
            <AtencionTab
              sales={sales}
              total={page?.total}
              actions={actions}
              onResolved={() => { void fetchOrders(); void invalidateBusinessData(); }}
              initialSearch={initialResolved.tab === "atencion" ? initialQ : undefined}
              initialQf={initialResolved.tab === "atencion" ? initialQf : undefined}
            />
          )}
        </div>

        {/* ------------------------------ Modales ------------------------------ */}

        {lifecycle && <SaleUnitLifecycleModal open {...lifecycle} onClose={() => setLifecycle(null)} onUpdated={() => { void fetchOrders(); }} />}
        <CourierReturnDialog order={courierReturnOrder} onClose={() => setCourierReturnOrder(null)} onDone={() => { void fetchOrders(); }} />
        {paymentSale && (
          <PaymentVerificationModal
            open={!!paymentSale}
            onClose={() => setPaymentSale(null)}
            orderId={paymentSale.id}
            orderNumber={paymentSale.orderNumber}
            onPaymentUpdated={fetchOrders}
            canApprove={can(OPS_PERMISSIONS.APPROVE_PAYMENTS)}
          />
        )}

        {guideSale && (
          <GuideDetailsModal
            open={!!guideSale}
            onClose={() => setGuideSale(null)}
            orderId={guideSale.id}
            defaultCourier={guideSale.courier}
            onGuideUpdated={fetchOrders}
          />
        )}

        {createGuideOrders && (
          <CreateGuideModal
            open={!!createGuideOrders}
            onClose={() => setCreateGuideOrders(null)}
            selectedOrders={createGuideOrders}
            storeId={createGuideOrders?.[0]?.storeId || ""}
            onConfirm={handleCreateGuideConfirm}
            isLoading={isCreatingGuide}
            onRemoveOrder={(orderId) =>
              setCreateGuideOrders((prev) =>
                prev ? prev.filter((o) => o.id !== orderId) : prev,
              )
            }
          />
        )}

        {advanceDialog}

        {addToGuideOrders && (
          <AddToExistingGuideModal
            open={!!addToGuideOrders}
            onClose={() => setAddToGuideOrders(null)}
            selectedOrders={addToGuideOrders}
            storeId={addToGuideOrders?.[0]?.storeId || ""}
            onConfirm={handleAddToGuideConfirm}
            isLoading={isAddingToGuide}
          />
        )}

        {cancelSale && (
          <CancellationModal
            open={!!cancelSale}
            onClose={() => setCancelSale(null)}
            orderNumber={cancelSale.orderNumber}
            orderId={cancelSale.id}
            orderStatus={cancelSale.status}
            onConfirm={handleConfirmCancellation}
            isLoading={isCancelling}
          />
        )}

        {courierAssignSales && (
          <CourierAssignmentModal
            open={!!courierAssignSales}
            onClose={() => setCourierAssignSales(null)}
            selectedCount={courierAssignSales.length}
            onConfirm={handleAssignCourierConfirm}
            isLoading={isAssigningCourier}
          />
        )}

        {reassignSale && (
          <ReassignSellerModal
            open={!!reassignSale}
            onClose={() => setReassignSale(null)}
            orderNumber={reassignSale.orderNumber}
            currentSellerName={reassignSale.sellerName}
            companyId={auth?.company?.id || ""}
            onConfirm={handleReassignSellerConfirm}
            isLoading={isReassigning}
          />
        )}

        <RescheduleDialog
          open={!!rescheduleTarget}
          onOpenChange={(v) => !v && setRescheduleTarget(null)}
          onConfirm={handleRescheduleConfirm}
        />

        <GlobalScanner open={scannerOpen} onOpenChange={setScannerOpen} />
      </div>
    </OrderDetailModalProvider>
    {labels.dialog}
    </>
  );
}
