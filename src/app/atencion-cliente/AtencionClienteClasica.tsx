"use client";

import { ExternalOrderNumberCell, ExternalOrderNumberHead } from "@/components/orders/ExternalOrderNumberColumn";
import { hasExternalOrderNumbers } from "@/lib/externalOrderNumber";
import { useSaleLifecycleRouting } from "@/hooks/useSaleLifecycleRouting";
import { toWhatsAppDigits } from "@/lib/phone";
import SaleUnitLifecycleModal from "@/components/registrar-venta/SaleUnitLifecycleModal";
import { useCallback, useMemo, useState, useEffect, useRef } from "react";
import { DateRange } from "react-day-picker";
import { useAuth } from "@/contexts/AuthContext";
import { useInvalidateBusinessData } from "@/hooks/useInvalidateBusinessData";
import { useBusinessOrders } from "@/hooks/useBusinessOrders";
import { useBusinessScope } from "@/contexts/BusinessScopeContext";
import { useQuery } from "@tanstack/react-query";
import { useCcPedidos } from "@/hooks/useCcPedidos";
import { useCcKpis } from "@/hooks/useCcKpis";
import { OrderHeader, OrderStatus, SubEstadoCc, TipoGestionCC } from "@/interfaces/IOrder";
import { HeaderConfig } from "@/components/header/HeaderConfig";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Gift, FileDown, MessageCircle, Copy } from "lucide-react";
import { toast } from "sonner";
import { exportSalesToExcel } from "@/utils/exportSalesExcel";
import axiosAuth from "@/lib/axiosAuth";
import { confirmOrder } from "@/services/incompleteOrdersService";

import { isSuperadmin, hasAdminAccess } from "@/config/permissions.config";
import { CcMovimientosTab } from "@/components/atencion-cliente/cc-v2/CcMovimientosTab";
import { CcCierreDiaTab } from "@/components/atencion-cliente/cc-v2/cierre-dia/CcCierreDiaTab";
import { CcTabsL1 } from "@/components/atencion-cliente/cc-v2/CcTabsL1";
import { CcTabsL2, defaultSubEstado } from "@/components/atencion-cliente/cc-v2/CcTabsL2";
import { CcKpiBar } from "@/components/atencion-cliente/cc-v2/CcKpiBar";
import { CcToolbar, AGENTE_UNASSIGNED } from "@/components/atencion-cliente/cc-v2/CcToolbar";
import { CcPedidosTable } from "@/components/atencion-cliente/cc-v2/CcPedidosTable";
import { effectiveSubEstadoCc } from "@/components/atencion-cliente/cc-v2/ccPedidoFields";
import { exportCcPedidosToExcel } from "@/utils/exportCcPedidosExcel";
import { useAgentes } from "@/hooks/useAgentes";
import { useAsignacionCc } from "@/hooks/useAsignacionCc";
import { CcRepartoSwitch } from "@/components/atencion-cliente/cc-v2/CcRepartoSwitch";
import { CcMesaView } from "@/components/atencion-cliente/cc-v2/mesa/CcMesaView";
import { readCcCodVista, saveCcCodVista, useCcMesaAcceso, type CcCodVista } from "@/hooks/useCcMesa";
import { ABRIR_MESA_EVENTO } from "@/components/atencion-cliente/cc-v2/mesa/MesaOrderBanner";
import { canManageCustomerServiceOrder } from "@/utils/customerServiceOrderAccess";
import { apiErrorMessage } from "@/lib/orderStock";
import { IncompleteOrdersTab } from "@/components/atencion-cliente/IncompleteOrdersTab";

import { OrderDetailModalProvider } from "@/components/orders/OrderDetailModal";
import { formatGoogleMapsClipboardLine } from "@/components/shared/MapsLink";
import PaymentVerificationModal from "@/components/modals/PaymentVerificationModal";
import ReassignSellerModal from "@/components/modals/ReassignSellerModal";
import {
  reassignSeller,
  recuperarVentaCC,
  reasignarPedido,
  asignarPedidosCc,
  MAX_ASIGNACION_MASIVA,
} from "@/services/atencionClienteService";

import {
  Table, TableBody, TableCell, TableHead,
  TableHeader, TableRow,
} from "@/components/ui/table";
import { SourceBadge } from "@/components/shared/SourceBadge";
import { guideOrderBalance } from "@/utils/guideOrderBalance";

/* -------------------------------------------------------
   Helpers legacy (tabs que coexisten con CC v2)
------------------------------------------------------- */
function mapOrderToLegacySale(order: OrderHeader) {
  const totalPaid = (order.payments ?? [])
    .filter((p) => p.status === "PAID")
    .reduce((s, p) => s + Number(p.amount), 0);
  const grandTotal = Number(order.grandTotal);
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    externalOrderNumber: order.externalOrderNumber ?? null,
    clientName: order.customer?.fullName ?? "—",
    phoneNumber: order.customer?.phoneNumber ?? "—",
    date: new Date(order.created_at).toLocaleDateString("es-PE"),
    total: grandTotal,
    status: order.status,
    paymentMethod: order.payments?.[0]?.paymentMethod ?? "—",
    deliveryType: order.deliveryType,
    salesRegion: order.salesRegion,
    district: order.customer?.district ?? "—",
    address: order.customer?.address ?? "—",
    advancePayment: totalPaid,
    pendingPayment: guideOrderBalance(order).pending,
    callStatus: order.callStatus,
    callbackAt: order.callbackAt
      ? new Date(order.callbackAt).toLocaleString("es-PE")
      : null,
    sellerName: order.sellerName ?? null,
    externalSource: order.externalSource ?? null,
    externalId: (order as any).externalId ?? null,
  };
}

const CC_PAGE_SIZE = 50;

/** Estados legacy que Atención al cliente pide al servidor (Correcciones y Preventa). */
const ATENCION_LEGACY_STATUSES: OrderStatus[] = ["INCOMPLETE", "PREVENTA"];

/** Sub-pestañas de Gestión COD que permiten exportar la selección a Excel. */
const CC_EXPORT_TABS: Partial<Record<SubEstadoCc, string>> = {
  contactado: "Contactado",
  no_contesta: "No contesta",
  anulado_cc: "Anulados",
};

/* -------------------------------------------------------
   Page
------------------------------------------------------- */
export function AtencionClienteClasica() {
  const { auth, hasPermission } = useAuth();
  const canReadLegacyOrders = ["VIEW_SALES", "VIEW_FINANCES", "MANAGE_OPERATIONS"].some(hasPermission);
  const routeSaleLifecycle = useSaleLifecycleRouting();
  const { storeIds, scope, scopeKey, canFetch } = useBusinessScope();
  const invalidateBusinessData = useInvalidateBusinessData();


  /* ── CC v2 state ─────────────────────────────────────── */
  const [l1, setL1] = useState<TipoGestionCC>("cod");
  const [l2, setL2] = useState<SubEstadoCc>(defaultSubEstado("cod"));
  const [canalFiltro, setCanalFiltro] = useState("");
  const [agenteFiltro, setAgenteFiltro] = useState("");
  const [dateFiltro, setDateFiltro] = useState<DateRange | undefined>();
  const [pageCc, setPageCc] = useState(1);
  const [selectedCcIds, setSelectedCcIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [exportingCc, setExportingCc] = useState(false);
  const [movimientosActive, setMovimientosActive] = useState(false);
  const [cierreDiaActive, setCierreDiaActive] = useState(false);
  // CRM v16 fase 5: Gestión COD abre en la Mesa de trabajo; la Lista es la vista de siempre. Se recuerda por usuario.
  const [codVista, setCodVista] = useState<CcCodVista>("mesa");
  // Enlace desde «Ver pedido» (cap. 22.6): ?vista=mesa&pedido=… abre la Mesa con ese pedido, sin cambiar la vista guardada.
  const [mesaPedido, setMesaPedido] = useState<string | null>(null);
  const abrirMesaCon = useCallback((pedido: string | null) => {
    setActiveRootTab("cc");
    setL1("cod");
    setMovimientosActive(false);
    setCierreDiaActive(false);
    setCodVista("mesa");
    setMesaPedido(pedido);
  }, []);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("vista") === "mesa") {
      abrirMesaCon(params.get("pedido"));
      return;
    }
    setCodVista(readCcCodVista(auth?.user?.id));
  }, [auth?.user?.id, abrirMesaCon]);
  // Si «Ver pedido» se abrió desde esta misma página, la URL cambia sin volver a montarla.
  useEffect(() => {
    const alAbrir = (e: Event) => abrirMesaCon((e as CustomEvent<string>).detail ?? null);
    window.addEventListener(ABRIR_MESA_EVENTO, alAbrir);
    return () => window.removeEventListener(ABRIR_MESA_EVENTO, alAbrir);
  }, [abrirMesaCon]);
  const cambiarCodVista = (vista: CcCodVista) => {
    setCodVista(vista);
    saveCcCodVista(auth?.user?.id, vista);
  };
  // Mesa: ms-ventas la abre a quien entra al CRM (plan y permisos, sin correos). Las demás ven la Lista de siempre, sin selector.
  const mesaAcceso = useCcMesaAcceso();
  const mesaActiva = mesaAcceso && l1 === "cod" && codVista === "mesa" && !movimientosActive && !cierreDiaActive;
  const [activeRootTab, setActiveRootTab] = useState("cc");
  const legacyTabActive = activeRootTab === "preventa" || activeRootTab === "correcciones";

  // Enlace directo (?tab=correcciones&orderId=…). window.location evita el Suspense que exige useSearchParams.
  const [repairOrderId, setRepairOrderId] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!canReadLegacyOrders || params.get("tab") !== "correcciones") return;
    setActiveRootTab("correcciones");
    setRepairOrderId(params.get("orderId"));
  }, [canReadLegacyOrders]);

  // RBAC: solo admin/owner/superadmin ven la pestaña Movimientos
  const isAdmin =
    isSuperadmin(auth?.user) || hasAdminAccess(auth?.user?.role);

  /* ── CC v2 data ──────────────────────────────────────── */
  const { data: agentes = [], isLoading: agentesLoading, isError: agentesError, refetch: refetchAgentes } = useAgentes(storeIds, auth?.company?.id);
  // Asignación: el gestor ve la cola completa y asigna; la asesora con reparto encendido solo ve lo suyo.
  const { data: asignacion, refetch: refetchAsignacion } = useAsignacionCc();
  const esGestorCc = !!asignacion?.esGestor;
  const soloPropios = !!asignacion?.soloPropios;
  // Sin reparto encendido la empresa trabaja solo con «Vendedor»: no se muestra nada de «Asesora».
  const repartoActivo = !!asignacion?.repartoActivo;
  const agenteElegido = repartoActivo ? agenteFiltro : "";
  const asesoraNombres = useMemo(() => {
    const nombres = new Map<string, string>();
    agentes.forEach((a) => nombres.set(a.id, a.nombre ?? a.email ?? a.id.slice(0, 8)));
    asignacion?.asesoras.forEach((a) => { if (a.nombre) nombres.set(a.id, a.nombre); });
    if (auth?.user?.id && !nombres.has(auth.user.id)) {
      nombres.set(auth.user.id, `${auth.user.name ?? ""} ${auth.user.surname ?? ""}`.trim() || "Tú");
    }
    return nombres;
  }, [agentes, asignacion, auth?.user]);
  const [asignandoId, setAsignandoId] = useState<string | null>(null);
  const [asignandoMasivo, setAsignandoMasivo] = useState(false);

  const ccFilters = {
    storeIds,
    search: search.trim() || undefined,
    tipoGestion: l1,
    subEstado: l2,
    canalOrigen: canalFiltro || undefined,
    agenteId: agenteElegido && agenteElegido !== AGENTE_UNASSIGNED ? agenteElegido : undefined,
    unassigned: agenteElegido === AGENTE_UNASSIGNED ? true : undefined,
    startDate: dateFiltro?.from?.toISOString(),
    endDate: dateFiltro?.to?.toISOString(),
  };

  const { data: ccResult, isLoading: ccPageLoading, isError: ccPageError, refetch: refetchCcPage } = useCcPedidos({
    ...ccFilters,
    page: pageCc,
    limit: CC_PAGE_SIZE,
  });

  const isSearching = search.trim().length > 0;
  const ccPedidos = ccResult?.data ?? [];
  const ccRows = ccPedidos;
  const ccCurrentPage = ccResult?.page ?? pageCc;
  const ccTotalPages = ccResult?.totalPages ?? 1;
  const ccTotal = ccResult?.total;
  const ccLoading = ccPageLoading;

  function refetchCc() {
    refetchCcPage();
    void invalidateBusinessData();
  }

  // Resetear página cuando cambia cualquier filtro (excepto la propia página)
  useEffect(() => {
    setPageCc(1);
  }, [l1, l2, canalFiltro, agenteFiltro, dateFiltro, search, scopeKey]);

  function handleSearchChange(value: string) {
    setSearch(value.slice(0, 200));
    setPageCc(1); // en el mismo render: no mostrar la página N de la búsqueda anterior
  }

  // Pedidos seleccionados por id: permite exportar pedidos seleccionados en
  // otras páginas de la misma pestaña (ccRows solo tiene la página visible).
  const selectedOrdersCache = useRef<Map<string, { order: OrderHeader; page: number }>>(new Map());

  // Limpiar la selección al cambiar de pestaña, filtro o búsqueda: evita que
  // pedidos ya no visibles (otra pestaña/filtro) terminen en WA, Copiar o Exportar.
  useEffect(() => {
    setSelectedCcIds(new Set());
    selectedOrdersCache.current = new Map();
  }, [l1, l2, canalFiltro, agenteFiltro, dateFiltro, search, scopeKey]);

  // KPIs por tab para contadores globales (independiente de la tab activa)
  const codQuery = useCcKpis("cod", storeIds);
  const limaQuery = useCcKpis("lima", storeIds);
  const carritoQuery = useCcKpis("carrito", storeIds);
  const kpisCod = codQuery.data;
  const kpisLima = limaQuery.data;
  const kpisCarrito = carritoQuery.data;
  // KPIs de la tab activa para KpiBar y L2 sub-tabs
  const { data: ccKpis, isLoading: kpisLoading, isError: kpisError, refetch: refetchKpis } = useCcKpis(l1, storeIds);

  // Contadores globales: cada tab muestra su total real sin importar dónde estés
  const l1Counts = useMemo(() => ({
    cod:     (kpisCod?.["por_confirmar"]             ?? 0) +
             (kpisCod?.["contactado"]                ?? 0) +
             (kpisCod?.["no_contesta"]               ?? 0),
    lima:    kpisLima?.["entrega_lima"]              ?? 0,
    carrito: (kpisCarrito?.["carrito_sin_contactar"] ?? 0) +
             (kpisCarrito?.["carrito_contactado"]    ?? 0),
  }), [kpisCod, kpisLima, kpisCarrito]);

  const l2Counts = useMemo(() => {
    const c: Partial<Record<SubEstadoCc, number>> = {};
    if (ccKpis) {
      Object.keys(ccKpis).forEach((k) => {
        if (k !== "efectividadHoy") c[k as SubEstadoCc] = ccKpis[k];
      });
    }
    return c;
  }, [ccKpis]);

  const canaresUnicos = useMemo(
    () => [...new Set(ccPedidos.map((o) => o.canalOrigen).filter(Boolean))] as string[],
    [ccPedidos],
  );

  /* ── Legacy orders ───────────────────────────────────── */
  const { orders: ordersData, loading: legacyLoading, error: legacyError, refetch: refetchOrders } = useBusinessOrders(undefined, undefined, { includeCcLeads: true, statuses: ATENCION_LEGACY_STATUSES, enabled: canReadLegacyOrders && legacyTabActive });
  const incompleteOrders = useMemo(() => ordersData.filter((order) => order.status === "INCOMPLETE"), [ordersData]);
  const incompleteLoading = legacyLoading;
  const refetchIncomplete = refetchOrders;

  const legacySales = useMemo(() => {
    if (!ordersData) return [];
    return [...ordersData]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .map(mapOrderToLegacySale);
  }, [ordersData]);

  const pedidosPreVenta = useMemo(
    () => legacySales.filter((s) => s.status === "PREVENTA"),
    [legacySales],
  );

  /* ── Promos ──────────────────────────────────────────── */
  const [promoFromDate, setPromoFromDate] = useState("");
  const [promoToDate, setPromoToDate] = useState("");
  const promosQuery = useQuery<any[]>({
    queryKey: ["business-sold-promos", scopeKey, promoFromDate, promoToDate],
    enabled: false,
    queryFn: async ({ signal }) => {
      const responses = await Promise.all(storeIds.map((storeId) => axiosAuth.get(
        `${process.env.NEXT_PUBLIC_API_VENTAS}/order-items/promo-items`,
        { params: { storeId, fromDate: promoFromDate || undefined, toDate: promoToDate || undefined }, signal },
      )));
      return responses.flatMap((response) => response.data);
    },
    retry: false,
  });
  const promoItems = promosQuery.data ?? [];
  const promoLoading = promosQuery.isFetching;
  const refetchPromos = promosQuery.refetch;
  const fetchPromoItems = useCallback(() => { if (canFetch) void refetchPromos(); }, [canFetch, refetchPromos]);

  /* ── Modals ──────────────────────────────────────────── */
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentOrderId, setPaymentOrderId] = useState<string | null>(null);
  const [paymentOrderNumber, setPaymentOrderNumber] = useState<string>("");

  const [lifecycleOrderId, setLifecycleOrderId] = useState<string | null>(null);
  const [reassignSellerModalOpen, setReassignSellerModalOpen] = useState(false);
  const [orderToReassign, setOrderToReassign] = useState<OrderHeader | null>(null);
  const [isReassigningLoading, setIsReassigningLoading] = useState(false);

  function openPaymentModal(order: OrderHeader) {
    setPaymentOrderId(order.id);
    setPaymentOrderNumber(order.orderNumber);
    setPaymentModalOpen(true);
  }

  /* ── CC table handlers ───────────────────────────────── */
  function cacheSelectedOrders(ids: string[]) {
    ccRows.forEach((o) => {
      if (ids.includes(o.id)) selectedOrdersCache.current.set(o.id, { order: o, page: ccCurrentPage });
    });
  }

  function handleToggleCc(id: string) {
    cacheSelectedOrders([id]);
    setSelectedCcIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  /** El checkbox de cabecera marca/desmarca solo la página visible y conserva
   *  lo seleccionado en otras páginas de la misma pestaña. */
  function handleToggleAllCc(ids: string[]) {
    cacheSelectedOrders(ids);
    setSelectedCcIds((prev) => {
      const next = new Set(prev);
      const all = ids.every((id) => prev.has(id));
      ids.forEach((id) => (all ? next.delete(id) : next.add(id)));
      return next;
    });
  }

  /**
   * Selección efectiva (la que usan WA Masivo, Copiar y Exportar, y la que
   * muestran sus contadores). Toma la versión más reciente de cada pedido y
   * descarta los que ya no pertenecen a la pestaña activa:
   *  - la página visible es la referencia para los pedidos seleccionados en
   *    ella (si un refresco los sacó de la pestaña, dejan de contarse);
   *  - los de otras páginas usan la copia tomada al seleccionarlos.
   */
  const selectedCcOrders = (() => {
    if (selectedCcIds.size === 0) return [];
    const pageLoaded = !!ccResult;
    const fresh = new Map<string, OrderHeader>();
    ccRows.forEach((o) => fresh.set(o.id, o));

    return [...selectedCcIds]
      .map((id) => {
        const current = fresh.get(id);
        if (current) return current;
        const cached = selectedOrdersCache.current.get(id);
        if (!cached) return undefined;
        if (pageLoaded && cached.page === pageCc) return undefined;
        return cached.order;
      })
      .filter((o): o is OrderHeader => !!o && effectiveSubEstadoCc(o) === l2);
  })();

  const exportTabLabel = l1 === "cod" ? CC_EXPORT_TABS[l2] : undefined;

  async function handleExportarCc() {
    if (!exportTabLabel) return;
    const selected = selectedCcOrders;
    if (!selected.length) { toast.warning("No hay pedidos seleccionados en esta pestaña"); return; }

    setExportingCc(true);
    try {
      await exportCcPedidosToExcel(selected, exportTabLabel, auth?.company?.stores);
      toast.success(`${selected.length} pedido(s) exportados`);
    } catch (err) {
      console.error("Error al exportar pedidos CC:", err);
      toast.error("No se pudo generar el Excel");
    } finally {
      setExportingCc(false);
    }
  }

  function handleWhatsApp(order: OrderHeader) {
    const cleanPhone = toWhatsAppDigits(order.customer?.phoneNumber);
    const msg = `Hola ${order.customer?.fullName ?? ""}! Te contactamos por tu pedido ${order.orderNumber}.`;
    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`, "_blank");
  }

  function handleWhatsAppMasivo() {
    const selected = selectedCcOrders;
    if (!selected.length) { toast.warning("No hay pedidos seleccionados"); return; }
    setSelectedCcIds(new Set());
    toast.info(`Abriendo ${selected.length} pestañas de WhatsApp...`);
    selected.forEach((o, i) => setTimeout(() => handleWhatsApp(o), i * 600));
  }

  async function handleCopiarCc() {
    const selected = selectedCcOrders;
    if (!selected.length) { toast.warning("No hay pedidos seleccionados"); return; }
    const text = selected
      .map((o) => {
        const mapsLine = formatGoogleMapsClipboardLine(o.customer?.googleMapsUrl);
        return `Pedido ${o.orderNumber}\nCliente: ${o.customer?.fullName}\nTel: ${o.customer?.phoneNumber}\nTotal: S/${Number(o.grandTotal).toFixed(2)}${mapsLine ? `\n${mapsLine}` : ""}`;
      })
      .join("\n\n---\n\n");
    await navigator.clipboard.writeText(text);
    toast.success(`${selected.length} pedido(s) copiados`);
  }

  /* ── Reasignación de vendedor ────────────────────────── */
  async function handleReassignSeller(sellerId: string, sellerName: string) {
    if (!orderToReassign) return;
    setIsReassigningLoading(true);
    try {
      await reassignSeller(
        orderToReassign.id,
        sellerId,
        sellerName,
        auth?.user?.id,
        auth?.user ? `${auth.user.name || ""} ${auth.user.surname || ""}`.trim() : undefined,
      );
      toast.success("Vendedor reasignado correctamente");
      setReassignSellerModalOpen(false);
      setOrderToReassign(null);
      refetchCc();
    } catch {
      toast.error("No se pudo reasignar el vendedor");
    } finally {
      setIsReassigningLoading(false);
    }
  }

  /* ── Asesora del pedido (solo gestores) ──────────────── */
  async function handleAsignarAsesora(order: OrderHeader, nuevoAgenteId: string | null) {
    setAsignandoId(order.id);
    try {
      await reasignarPedido(order.id, nuevoAgenteId, order.ccAgenteId ?? null);
      toast.success(
        nuevoAgenteId
          ? `Pedido ${order.orderNumber} asignado a ${asesoraNombres.get(nuevoAgenteId) ?? "la asesora"}`
          : `Pedido ${order.orderNumber} devuelto a la bolsa común`,
      );
    } catch (error) {
      toast.error(apiErrorMessage(error, "No se pudo cambiar la asesora del pedido"));
    } finally {
      setAsignandoId(null);
      refetchCc();
      void refetchAsignacion();
      void refetchAgentes();
    }
  }

  async function handleAsignarSeleccion(nuevoAgenteId: string | null) {
    const pedidos = selectedCcOrders.map((o) => ({ id: o.id, agenteActualId: o.ccAgenteId ?? null }));
    if (!pedidos.length) { toast.warning("No hay pedidos seleccionados"); return; }
    setAsignandoMasivo(true);
    let asignados = 0;
    let conflictos = 0;
    try {
      for (let i = 0; i < pedidos.length; i += MAX_ASIGNACION_MASIVA) {
        const r = await asignarPedidosCc(pedidos.slice(i, i + MAX_ASIGNACION_MASIVA), nuevoAgenteId);
        asignados += r.asignados.length;
        conflictos += r.conflictos.length;
      }
      const destino = nuevoAgenteId ? (asesoraNombres.get(nuevoAgenteId) ?? "la asesora") : "la bolsa común";
      if (asignados) toast.success(`${asignados} pedido(s) pasaron a ${destino}`);
      if (conflictos) {
        toast.warning(`${conflictos} pedido(s) no se movieron: otra persona los cambió o ya salieron de la cola. Revisa la lista actualizada.`);
      }
      setSelectedCcIds(new Set());
      selectedOrdersCache.current = new Map();
    } catch (error) {
      toast.error(apiErrorMessage(error, "No se pudo asignar la selección"));
    } finally {
      setAsignandoMasivo(false);
      refetchCc();
      void refetchAsignacion();
      void refetchAgentes();
    }
  }

  /* ── Recuperar venta anulada ────────────────────────── */
  async function handleRecuperar(order: OrderHeader) {
    if (await routeSaleLifecycle(order, "PENDIENTE", () => setLifecycleOrderId(order.id))) return;
    try {
      await recuperarVentaCC(order.id);
      toast.success("Pedido recuperado exitosamente");
      refetchCc();
    } catch {
      toast.error("No se pudo recuperar el pedido");
    }
  }

  /* ── L1 change: reset L2 y filtros ──────────────────── */
  function handleL1Change(tab: TipoGestionCC) {
    setL1(tab);
    setL2(defaultSubEstado(tab));
    setCanalFiltro("");
    setAgenteFiltro("");
    setDateFiltro(undefined);
    setSearch("");
    setSelectedCcIds(new Set());
    setMovimientosActive(false);
    setCierreDiaActive(false);
  }

  const scopeError = ccPageError || kpisError || legacyError || agentesError || codQuery.isError || limaQuery.isError || carritoQuery.isError;
  if (!auth) return null;
  if (scopeError) return <main className="p-6 space-y-4"><HeaderConfig title="Atención al Cliente" description="Gestión de pedidos" /><div role="alert">No se pudieron cargar todos los datos de Atención al cliente.</div><Button onClick={() => { refetchCc(); void refetchKpis(); if (legacyTabActive) void refetchOrders(); void refetchAgentes(); void codQuery.refetch(); void limaQuery.refetch(); void carritoQuery.refetch(); }}>Reintentar</Button></main>;

  return (
    <OrderDetailModalProvider onOrderUpdated={refetchCc} editLeadInPlace>
      <div className="flex h-screen w-full">
        <main className="flex-1 overflow-auto">

          {/* Header */}
          <div className="px-6 pt-6">
            <HeaderConfig
              title="Atención al Cliente"
              description="Call Center v2 — Gestión de ventas COD, entregas Lima y recupero de carritos"
            />
          </div>

          {/* ── Tabs raíz: CC v2 | Legacy | Otras ─────────────── */}
          <Tabs value={activeRootTab} onValueChange={setActiveRootTab} className="w-full">
            <div className="px-6 pt-4">
              <TabsList>
                <TabsTrigger value="cc">📞 Call Center v2</TabsTrigger>
                {canReadLegacyOrders ? <><TabsTrigger value="preventa" className="text-primary">
                  Pre-Ventas
                  {pedidosPreVenta.length > 0 && (
                    <span className="ml-1 rounded-full bg-primary text-white text-xs px-1.5 py-0.5">
                      {pedidosPreVenta.length}
                    </span>
                  )}
                </TabsTrigger>
                <TabsTrigger value="correcciones" className="text-orange-600">
                  Correcciones
                  {incompleteOrders.length > 0 && (
                    <span className="ml-1 rounded-full bg-orange-600 text-white text-xs px-1.5 py-0.5">
                      {incompleteOrders.length}
                    </span>
                  )}
                </TabsTrigger>
                <TabsTrigger value="promos" className="text-primary">
                  <Gift className="h-3.5 w-3.5 mr-1" />
                  Promos
                </TabsTrigger></> : null}
              </TabsList>
            </div>

            {/* ── TAB: CC v2 ──────────────────────────────────── */}
            <TabsContent value="cc" className="mt-0">
              {/* L1 tabs */}
              <div className="px-6 pt-2">
                <CcTabsL1
                  active={l1}
                  onChange={handleL1Change}
                  counts={l1Counts}
                  showMovimientos={isAdmin}
                  isMovimientos={movimientosActive}
                  onMovimientosClick={() => { setMovimientosActive(true); setCierreDiaActive(false); }}
                  showCierreDia={isAdmin}
                  isCierreDia={cierreDiaActive}
                  onCierreDiaClick={() => { setCierreDiaActive(true); setMovimientosActive(false); }}
                />
              </div>

              {mesaAcceso && l1 === "cod" && !movimientosActive && !cierreDiaActive && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-6 pt-2">
                  <fieldset aria-label="Vista de Gestión COD" className="m-0 inline-flex min-w-0 rounded-lg border bg-white p-0.5 dark:bg-slate-800">
                    {([["mesa", "Mesa de trabajo"], ["lista", "Lista (como hoy)"]] as const).map(([vista, label]) => (
                      <button
                        key={vista}
                        type="button"
                        aria-pressed={codVista === vista}
                        onClick={() => cambiarCodVista(vista)}
                        className={`whitespace-nowrap rounded-md px-3 py-1 text-sm ${codVista === vista ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                      >
                        {label}
                      </button>
                    ))}
                  </fieldset>
                  <p className="text-xs text-muted-foreground">
                    Toda la gestión es por WhatsApp: escribir, llamar y cobrar el adelanto desde aquí. Al confirmar, el pedido pasa a Comercial › Ventas.
                  </p>
                </div>
              )}

              {/* L2 sub-tabs — se ocultan en Movimientos / Cierre del Día y en la Mesa */}
              {!movimientosActive && !cierreDiaActive && !mesaActiva && (
                <CcTabsL2 tipoGestion={l1} active={l2} onChange={setL2} counts={l2Counts} />
              )}

              {/* Content */}
              <div className="p-6 space-y-4 bg-gray-50 dark:bg-slate-900 min-h-screen">
                {cierreDiaActive ? (
                  storeIds.map((storeId) => <section key={storeId} className="space-y-3">
                    {scope === "business" && <h2 className="font-semibold">{auth.company?.stores?.find((store) => store.id === storeId)?.name ?? storeId}</h2>}
                    <CcCierreDiaTab storeId={storeId} />
                  </section>)
                ) : movimientosActive ? (
                  storeIds.map((storeId) => <section key={storeId} className="space-y-3">
                    {scope === "business" && <h2 className="font-semibold">{auth.company?.stores?.find((store) => store.id === storeId)?.name ?? storeId}</h2>}
                    <CcMovimientosTab storeId={storeId} />
                  </section>)
                ) : mesaActiva ? (
                  <CcMesaView
                    storeIds={storeIds}
                    stores={storeIds.map((id) => ({ id, name: auth.company?.stores?.find((store) => store.id === id)?.name ?? "" }))}
                    userId={auth?.user?.id}
                    agentes={Object.fromEntries(asesoraNombres)}
                    esSupervisor={isAdmin || esGestorCc}
                    puedeGestionar={(order) => canManageCustomerServiceOrder(hasPermission, order.canalOrigen, order)}
                    onRegistrarPago={openPaymentModal}
                    pedidoInicial={mesaPedido}
                  />
                ) : (
                  <>
                    <CcKpiBar tipoGestion={l1} kpis={ccKpis} loading={kpisLoading} />
                    {esGestorCc && (
                      <div className="flex justify-end">
                        <CcRepartoSwitch asignacion={asignacion} onCambio={() => { refetchCc(); void refetchKpis(); }} />
                      </div>
                    )}
                    <CcToolbar
                      agenteId={agenteFiltro}
                      canalOrigen={canalFiltro}
                      agentes={agentes}
                      agentesLoading={agentesLoading}
                      onAgenteChange={setAgenteFiltro}
                      onCanalChange={setCanalFiltro}
                      selectedCount={selectedCcOrders.length}
                      onWhatsAppMasivo={handleWhatsAppMasivo}
                      onCopiar={handleCopiarCc}
                      canales={canaresUnicos}
                      date={dateFiltro}
                      onDateChange={setDateFiltro}
                      search={l1 === "cod" ? search : undefined}
                      onSearchChange={l1 === "cod" ? handleSearchChange : undefined}
                      onExportar={exportTabLabel ? handleExportarCc : undefined}
                      exporting={exportingCc}
                      soloPropios={soloPropios}
                      sinReparto={!repartoActivo}
                      asignacion={
                        esGestorCc && asignacion && repartoActivo
                          ? { asesoras: asignacion.asesoras, onAsignar: handleAsignarSeleccion, loading: asignandoMasivo }
                          : undefined
                      }
                    />
                    {ccLoading ? (
                      <div className="bg-white dark:bg-slate-800 rounded-lg p-8 text-center text-gray-400 dark:text-slate-500 text-sm">
                        {isSearching ? "Buscando pedidos..." : "Cargando pedidos..."}
                      </div>
                    ) : (
                      <CcPedidosTable
                        data={ccRows}
                        stores={auth.company?.stores}
                        emptyMessage={
                          isSearching ? (
                            <span>
                              No se encontraron pedidos para “{search.trim()}” con los filtros actuales.{" "}
                              <button
                                type="button"
                                className="underline text-blue-600 hover:text-blue-700"
                                onClick={() => handleSearchChange("")}
                              >
                                Limpiar búsqueda
                              </button>
                            </span>
                          ) : undefined
                        }
                        tipoGestion={l1}
                        selectedIds={selectedCcIds}
                        onToggle={handleToggleCc}
                        onToggleAll={handleToggleAllCc}
                        onWhatsApp={handleWhatsApp}
                        onGestionarPago={openPaymentModal}
                        onReassignSeller={(order) => {
                          setOrderToReassign(order);
                          setReassignSellerModalOpen(true);
                        }}
                        onRecuperar={handleRecuperar}
                        asesoraNombres={repartoActivo ? asesoraNombres : undefined}
                        asesorasActivas={esGestorCc && repartoActivo ? asignacion?.asesoras : undefined}
                        onAsignarAsesora={esGestorCc && repartoActivo ? handleAsignarAsesora : undefined}
                        asignandoId={asignandoId}
                        page={ccCurrentPage}
                        totalPages={ccTotalPages}
                        total={ccTotal}
                        onPageChange={setPageCc}
                      />
                    )}
                  </>
                )}
              </div>
            </TabsContent>

            {/* ── TAB: Pre-Ventas ─────────────────────────────── */}
            <TabsContent value="preventa" className="p-6">
              <Card>
                <CardHeader>
                  <CardTitle>Pre-Ventas — pendientes de confirmación</CardTitle>
                </CardHeader>
                <CardContent>
                  {pedidosPreVenta.length === 0 ? (
                    <p className="text-sm text-muted-foreground py-4 text-center">
                      No hay pedidos en estado Pre-Venta.
                    </p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>N° Pedido</TableHead>
                          {hasExternalOrderNumbers(pedidosPreVenta) && <ExternalOrderNumberHead />}
                          <TableHead>Cliente</TableHead>
                          <TableHead>Teléfono</TableHead>
                          <TableHead>Total</TableHead>
                          <TableHead>Fecha</TableHead>
                          <TableHead>Acción</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pedidosPreVenta.map((sale) => (
                          <TableRow key={sale.id}>
                            <TableCell className="font-mono text-sm">{sale.orderNumber}</TableCell>
                            {hasExternalOrderNumbers(pedidosPreVenta) && <ExternalOrderNumberCell value={sale.externalOrderNumber} />}
                            <TableCell>{sale.clientName}</TableCell>
                            <TableCell>{sale.phoneNumber}</TableCell>
                            <TableCell>S/ {sale.total.toFixed(2)}</TableCell>
                            <TableCell className="text-sm text-muted-foreground">{sale.date}</TableCell>
                            <TableCell>
                              <Button
                                size="sm"
                                onClick={async () => {
                                  try {
                                    await confirmOrder(sale.id);
                                    toast.success(`Pedido ${sale.orderNumber} confirmado`);
                                    refetchOrders();
                                  } catch {
                                    toast.error("Error al confirmar el pedido");
                                  }
                                }}
                              >
                                Confirmar venta
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* ── TAB: Correcciones ───────────────────────────── */}
            <TabsContent value="correcciones" className="p-6">
              <Card>
                <CardHeader>
                  <CardTitle>Pedidos con Errores de Sincronización</CardTitle>
                </CardHeader>
                <CardContent>
                  <IncompleteOrdersTab
                    orders={incompleteOrders}
                    openOrderId={repairOrderId}
                    onOpened={() => setRepairOrderId(null)}
                    isLoading={incompleteLoading}
                    onRepaired={() => { refetchIncomplete(); refetchOrders(); }}
                  />
                </CardContent>
              </Card>
            </TabsContent>

            {/* ── TAB: Promos ─────────────────────────────────── */}
            <TabsContent value="promos" className="p-6">
              <Card className="border-primary/20 dark:border-primary/30">
                <CardHeader className="bg-primary/5 dark:bg-primary/15">
                  <CardTitle className="text-primary dark:text-primary flex items-center gap-2">
                    <Gift className="h-5 w-5" />
                    Promos del Día Vendidas
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 pt-4">
                  <div className="flex gap-4 items-end">
                    <div className="space-y-1">
                      <Label>Desde</Label>
                      <Input type="date" value={promoFromDate} onChange={(e) => setPromoFromDate(e.target.value)} className="w-40" />
                    </div>
                    <div className="space-y-1">
                      <Label>Hasta</Label>
                      <Input type="date" value={promoToDate} onChange={(e) => setPromoToDate(e.target.value)} className="w-40" />
                    </div>
                    <Button onClick={fetchPromoItems} disabled={promoLoading || !canFetch}>
                      {promoLoading ? "Cargando..." : "Buscar"}
                    </Button>
                  </div>
                  {promosQuery.isError && <p role="alert">No se pudieron cargar las promociones vendidas. Vuelve a buscar para reintentar.</p>}
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Fecha</TableHead>
                        <TableHead>Orden</TableHead>
                        <TableHead>Cliente</TableHead>
                        <TableHead>Producto</TableHead>
                        <TableHead className="text-center">Cant.</TableHead>
                        <TableHead className="text-right">Subtotal</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {promoItems.map((promo) => (
                        <TableRow key={promo.id}>
                          <TableCell className="text-xs">
                            {promo.addedAt ? new Date(promo.addedAt).toLocaleDateString("es-PE") : "—"}
                          </TableCell>
                          <TableCell className="font-medium">{promo.orderNumber}</TableCell>
                          <TableCell>{promo.customerName}</TableCell>
                          <TableCell>{promo.productName}</TableCell>
                          <TableCell className="text-center">{promo.quantity}</TableCell>
                          <TableCell className="text-right font-medium">
                            S/{Number(promo.subtotal).toFixed(2)}
                          </TableCell>
                        </TableRow>
                      ))}
                      {promoItems.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={6} className="text-center text-muted-foreground py-6">
                            {promoLoading ? "Cargando..." : "Seleccioná un rango y hacé clic en Buscar"}
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </main>

        {/* ── Modals ─────────────────────────────────────────── */}
        {lifecycleOrderId && <SaleUnitLifecycleModal open orderId={lifecycleOrderId} action="reactivate" onClose={() => setLifecycleOrderId(null)} onUpdated={refetchCc} />}
        <PaymentVerificationModal
          open={paymentModalOpen}
          onClose={() => { setPaymentModalOpen(false); setPaymentOrderId(null); }}
          orderId={paymentOrderId ?? ""}
          orderNumber={paymentOrderNumber}
          onPaymentUpdated={refetchCc}
          canApprove={false}
        />

        {orderToReassign && (
          <ReassignSellerModal
            open={reassignSellerModalOpen}
            onClose={() => {
              setReassignSellerModalOpen(false);
              setOrderToReassign(null);
            }}
            orderNumber={orderToReassign.orderNumber}
            currentSellerName={orderToReassign.sellerName ?? null}
            companyId={auth?.company?.id ?? ""}
            onConfirm={handleReassignSeller}
            isLoading={isReassigningLoading}
          />
        )}
      </div>
    </OrderDetailModalProvider>
  );
}
