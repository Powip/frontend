"use client";

import { OrderOriginLabel } from "@/app/operaciones/_shared/OrderOriginLabel";

import { OperationsDataError } from "@/app/operaciones/_shared/OperationsDataError";
import { useBusinessOrders } from "@/hooks/useBusinessOrders";
import { useBusinessGuides } from "@/hooks/useBusinessGuides";

import { useEffect, useMemo, useState, useCallback } from "react";
import {
  Search,
  Truck,
  FileText,
  DollarSign,
  Lock,
  Eye,
  EyeOff,
  RefreshCw,
  Check,
  X,
  Edit2,
  ClipboardList,
  Link2,
  FileSpreadsheet,
  AlertTriangle,
  ChevronDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Pagination } from "@/components/ui/pagination";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useAuth } from "@/contexts/AuthContext";
import { useCanExportGuides } from "@/components/guides-v23/useCanExportGuides";
import { REGISTRO_VENCIDO } from "@/components/guides-v23/registros";
import { sinGuiaVencida, useGuiasVencidas, useRegistrosRastreo } from "@/components/guides-v23/useRegistrosRastreo";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import axios from "@/lib/axiosAuth";
import { toast } from "sonner";
import { OrderHeader } from "@/interfaces/IOrder";
import type { ShippingGuideData } from "@/components/modals/CustomerServiceModal";
import {
  OrderDetailButton,
  OrderDetailModalProvider,
} from "@/components/orders/OrderDetailModal";
import { WhatsAppIcon } from "@/components/shared/WhatsAppIcon";
import GuideDetailsModal from "@/components/modals/GuideDetailsModal";
import ShippingNotesModal from "@/components/modals/ShippingNotesModal";
import PaymentVerificationModal from "@/components/modals/PaymentVerificationModal";
import ShalomPremiumTrackingModal from "@/components/modals/ShalomPremiumTrackingModal";
import { PeriodSelector } from "@/components/dashboard/PeriodSelector";
import { isShalomCourier } from "@/utils/courierNormalizer";
import { ShalomStatusBadge } from "./ShalomStatusBadge";
import { useShalomLiveStatuses, SHALOM_STEP_STYLES, SHALOM_STEP_ICONS } from "./useShalomLiveStatus";
import { formatShalomSyncedAt } from "./shalomSyncedAt";
import { buildTrackingUrl } from "@/lib/trackingToken";
import { guideOrderBalance } from "@/utils/guideOrderBalance";

interface ShippingGuide {
  id: string;
  guideNumber: string;
  notes?: string | null;
  created_at: string;
  orderIds?: string[];
}

interface EnvioItem {
  order: OrderHeader;
  guide?: ShippingGuide | null;
}

const calculatePendingPayment = (order: OrderHeader): number => (order ? guideOrderBalance(order).pending : 0);

const ITEMS_PER_PAGE = 15;

// `matches` agrupa los códigos crudos de `order.shalomStatus` que un mismo
// filtro visual representa — antes "✅ Registrado" solo comparaba contra
// "PENDIENTE" y dejaba afuera los pedidos en "EXITOSO" (mismo significado,
// otro código), mostrando la tabla vacía al filtrar por un estado que sí
// tenía pedidos visibles. `liveLabel` es el label que pinta el badge en
// vivo (SHALOM_STEPS) para ese mismo estado — se usa para preferir el
// estado en vivo sobre el persistido cuando ya se rastreó ese pedido.
const SHALOM_STATUS_FILTER_OPTIONS: {
  value: string;
  label: string;
  matches: string[];
  liveLabel?: string;
}[] = [
  { value: "REGISTRADO", label: "✅ Registrado", matches: ["PENDIENTE", "EXITOSO"], liveLabel: "Registrado" },
  { value: "FALLIDO", label: "❌ Fallido", matches: ["FALLIDO"] },
  { value: "EN_TRANSITO", label: "🚚 En tránsito", matches: ["EN_TRANSITO"], liveLabel: "En tránsito" },
  { value: "EN_DESTINO", label: "📍 En destino", matches: ["EN_DESTINO"], liveLabel: "En destino" },
  { value: "EN_REPARTO", label: "🛵 En reparto", matches: ["EN_REPARTO"], liveLabel: "En reparto" },
  { value: "ENTREGADO", label: "📦 Entregado", matches: ["ENTREGADO"], liveLabel: "Entregado" },
  { value: "DEVUELTO", label: "🔄 Devuelto", matches: ["DEVUELTO"] },
  { value: "CANCELADO", label: "✖ Cancelado", matches: ["CANCELADO"] },
];
/** FEAT-43 C2: lo marca Powip, Shalom no tiene este estado. */
const FILTRO_VENCIDO = { value: "VENCIDO", label: "⌛ Registro vencido" };

export default function ShalomOrderTrackingView() {
  const { auth } = useAuth();
  const canExport = useCanExportGuides();
  const orderQuery = useBusinessOrders();
  const guideQuery = useBusinessGuides<ShippingGuide>();
  const loading = orderQuery.loading || guideQuery.loading;
  const error = orderQuery.error || guideQuery.error;
  const fetchShalomOrders = useCallback(() => Promise.all([orderQuery.refetch(), guideQuery.refetch()]), [orderQuery.refetch, guideQuery.refetch]);
  // FEAT-43 C2: el número de un registro vencido no es el tracking del pedido, tampoco en el Excel ni en el filtro.
  const guiasV23 = useGuiasV23();
  const { vencidas, cargando: cargandoVencidas } = useGuiasVencidas(orderQuery.orders, guiasV23);
  const shalomOrders = useMemo<EnvioItem[]>(() => orderQuery.orders
    .filter((o) => isShalomCourier(o.courier) || isShalomCourier(o.shippingOffice))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((order) => ({ order: sinGuiaVencida(order, vencidas.has(order.id)), guide: guideQuery.guides.find((g) => g.orderIds?.includes(order.id)) ?? null })), [orderQuery.orders, guideQuery.guides, vencidas]);
  const [guideSearch, setGuideSearch] = useState("");
  const [guideStatusFilters, setGuideStatusFilters] = useState<string[]>([]);
  const [pendingFilter, setPendingFilter] = useState<"all" | "pending" | "paid">("all");
  const [dateFrom, setDateFrom] = useState<string | null>(null);
  const [dateTo, setDateTo] = useState<string | null>(null);
  const [selectedSaleIds, setSelectedSaleIds] = useState<Set<string>>(
    new Set(),
  );
  const [page, setPage] = useState(1);

  // Modal states
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const [guideModalOpen, setGuideModalOpen] = useState(false);
  const [notesModalOpen, setNotesModalOpen] = useState(false);
  const [selectedGuideForNotes, setSelectedGuideForNotes] = useState<{
    id: string;
    notes: string;
  } | null>(null);

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedOrderForPayment, setSelectedOrderForPayment] = useState<{
    id: string;
    orderNumber: string;
  } | null>(null);

  // New features states
  const [editingKeyId, setEditingKeyId] = useState<string | null>(null);
  const [tempKey, setTempKey] = useState("");
  const [isUpdatingKey, setIsUpdatingKey] = useState(false);
  const [visibleKeyOrders, setVisibleKeyOrders] = useState<
    Record<string, boolean>
  >({});

  const [premiumModalOpen, setPremiumModalOpen] = useState(false);
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);
  const [selectedEnvio, setSelectedEnvio] = useState<EnvioItem | null>(null);

  // Pedidos Shalom con tracking+código, sobre TODA la lista (no solo la
  // página visible) — para que el filtro de estados pueda preferir el
  // estado en vivo (el mismo que ve el usuario en el badge) sobre
  // `order.shalomStatus` (que solo se actualiza por webhook y puede haber
  // quedado atrás). Solo se dispara cuando hay un filtro de estado activo.
  const shalomEligibleForFilter = useMemo(
    () =>
      shalomOrders
        .map(({ order }) => order)
        .filter((o) => o.externalTrackingNumber && o.shippingCode),
    [shalomOrders],
  );
  const shalomFilterTrackScope = useMemo(
    () => (guideStatusFilters.some((f) => f !== FILTRO_VENCIDO.value) ? shalomEligibleForFilter : []),
    [guideStatusFilters, shalomEligibleForFilter],
  );
  const {
    liveStatuses: filterLiveStatuses,
    loadingLiveStatuses: loadingFilterLiveStatuses,
  } = useShalomLiveStatuses(shalomFilterTrackScope);

  const filteredOrders = useMemo(() => {
    return shalomOrders.filter(({ order, guide }) => {
      if (guideSearch) {
        const search = guideSearch.toLowerCase();
        const matchesName = order.customer?.fullName?.toLowerCase().includes(search);
        const matchesNum = order.orderNumber.toLowerCase().includes(search);
        const matchesGuide =
          guide?.guideNumber?.toLowerCase().includes(search) ||
          order.guideNumber?.toLowerCase().includes(search);
        if (!matchesName && !matchesNum && !matchesGuide) return false;
      }

      if (guideStatusFilters.length > 0 && vencidas.has(order.id)) {
        if (!guideStatusFilters.includes(FILTRO_VENCIDO.value)) return false;
      } else if (guideStatusFilters.length > 0) {
        const liveLabel = filterLiveStatuses[order.id];
        const matchesLive = liveLabel
          ? SHALOM_STATUS_FILTER_OPTIONS.some(
              (o) => o.liveLabel === liveLabel && guideStatusFilters.includes(o.value),
            )
          : false;
        const matchesPersisted = SHALOM_STATUS_FILTER_OPTIONS.some(
          (o) =>
            guideStatusFilters.includes(o.value) &&
            o.matches.includes(order.shalomStatus ?? ""),
        );
        if (!matchesLive && !matchesPersisted) return false;
      }

      if (pendingFilter !== "all") {
        const pending = calculatePendingPayment(order);
        if (pendingFilter === "pending" && pending <= 0) return false;
        if (pendingFilter === "paid" && pending > 0) return false;
      }

      if (dateFrom || dateTo) {
        const orderDate = new Date(order.created_at);
        orderDate.setHours(0, 0, 0, 0);
        if (dateFrom) {
          const from = new Date(dateFrom + "T00:00:00");
          if (orderDate < from) return false;
        }
        if (dateTo) {
          const to = new Date(dateTo + "T23:59:59");
          if (orderDate > to) return false;
        }
      }

      return true;
    });
  }, [
    shalomOrders,
    guideSearch,
    guideStatusFilters,
    vencidas,
    filterLiveStatuses,
    pendingFilter,
    dateFrom,
    dateTo,
  ]);

  useEffect(() => {
    setPage(1);
  }, [guideSearch, guideStatusFilters, pendingFilter, dateFrom, dateTo]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredOrders.length / ITEMS_PER_PAGE),
  );

  // Memoizado (antes era un `.slice()` plano) para que `pagedShalomHeaders` de
  // abajo no reciba una referencia nueva en cada render — si no, el rastreo en
  // vivo de Shalom se dispararía otra vez con cualquier estado no relacionado
  // (hover, edición de clave, etc.), no solo al cambiar de página o filtro.
  const pageItems = useMemo(
    () =>
      filteredOrders.slice(
        (page - 1) * ITEMS_PER_PAGE,
        page * ITEMS_PER_PAGE,
      ),
    [filteredOrders, page],
  );
  const pageOrders = useMemo(() => pageItems.map(({ order }) => order), [pageItems]);
  const registros = useRegistrosRastreo(pageOrders, guideQuery.guides, guiasV23);
  const pagedOrders = useMemo(
    () => pageItems.map((item) => ({ ...item, order: sinGuiaVencida(item.order, !!registros.get(item.order.id)?.vencidoEn) })),
    [pageItems, registros],
  );

  // Estado en vivo de Shalom SOLO sobre la página visible (máx. ITEMS_PER_PAGE
  // filas). Antes se consultaban TODOS los pedidos Shalom de la tienda de una,
  // disparando una cantidad ilimitada de requests en paralelo al proveedor
  // (429 que también rompían cotización y agencias por compartir la API key
  // global). Mismo patrón que `CourierTrackingView`.
  const pagedShalomHeaders = useMemo(
    () =>
      pagedOrders
        .map(({ order }) => order)
        .filter(
          (o) =>
            isShalomCourier(o.courier) || isShalomCourier(o.shippingOffice),
        ),
    [pagedOrders],
  );
  const { liveStatuses, liveSyncedAt, loadingLiveStatuses, refreshLiveStatuses } =
    useShalomLiveStatuses(pagedShalomHeaders);

  const handleRefreshLiveStatuses = async () => {
    const result = await refreshLiveStatuses(pagedShalomHeaders);

    if (result.requested === 0) {
      toast.warning("No hay pedidos visibles con número y código de seguimiento");
      return;
    }
    if (result.updated === result.requested) {
      toast.success(
        `Estados actualizados desde Shalom (${result.updated}/${result.requested})`,
      );
      return;
    }
    if (result.updated > 0) {
      toast.warning(
        `Shalom actualizó ${result.updated} de ${result.requested} pedidos. Revisa los restantes.`,
      );
      return;
    }
    if (result.failed > 0) {
      toast.error("Shalom no respondió. Intenta actualizar nuevamente.");
      return;
    }
    toast.warning("Shalom respondió, pero no devolvió un estado reconocible");
  };

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedSaleIds(new Set(filteredOrders.map((o) => o.order.id)));
    } else {
      setSelectedSaleIds(new Set());
    }
  };

  const handleSelectRow = (id: string) => {
    const next = new Set(selectedSaleIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedSaleIds(next);
  };

  const handleBulkWhatsApp = () => {
    toast.info("WhatsApp Masivo en desarrollo");
  };

  const handleOpenGuide = (item: EnvioItem) => {
    setSelectedOrderId(item.order.id);
    setGuideModalOpen(true);
  };

  const handleOpenNotes = (item: EnvioItem) => {
    setSelectedEnvio(item);
    setPremiumModalOpen(true);
  };

  const handleStartEditKey = (order: OrderHeader) => {
    setEditingKeyId(order.id);
    setTempKey(order.shippingKey || "");
  };

  const handleSaveKey = async (orderId: string) => {
    if (!auth?.accessToken) return;
    setIsUpdatingKey(true);
    try {
      await axios.patch(
        `${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/${orderId}`,
        { shippingKey: tempKey },
        { headers: { Authorization: `Bearer ${auth.accessToken}` } },
      );
      toast.success("Clave actualizada");
      fetchShalomOrders();
      setEditingKeyId(null);
    } catch (error) {
      console.error("Error updating key", error);
      toast.error("No se pudo actualizar la clave");
    } finally {
      setIsUpdatingKey(false);
    }
  };

  const toggleKeyVisibility = (orderId: string) => {
    setVisibleKeyOrders((prev) => ({ ...prev, [orderId]: !prev[orderId] }));
  };

  const handleExportExcel = async () => {
    if (filteredOrders.length === 0) {
      toast.warning("No hay datos para exportar");
      return;
    }

    const ExcelJS = (await import("exceljs")).default;
    const workbook = new ExcelJS.Workbook();
    const ws = workbook.addWorksheet("Seguimiento Shalom");

    const DARK_NAVY = "FF1B2A3B";
    const HEADER_FONT: any = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    const TITLE_FONT: any = { bold: true, size: 13, color: { argb: "FF1B2A3B" } };
    const THIN_BORDER: any = {
      top: { style: "thin", color: { argb: "FFDDDDDD" } },
      left: { style: "thin", color: { argb: "FFDDDDDD" } },
      bottom: { style: "thin", color: { argb: "FFDDDDDD" } },
      right: { style: "thin", color: { argb: "FFDDDDDD" } },
    };

    const COLUMNS = [
      { header: "Fecha", width: 14 },
      { header: "Días", width: 8 },
      { header: "Saldo", width: 14 },
      { header: "Estado", width: 16 },
      { header: "Clave", width: 12 },
      { header: "N° Orden", width: 16 },
      { header: "Cliente", width: 26 },
      { header: "N° Guía Shalom", width: 20 },
      { header: "Código", width: 14 },
      { header: "Oficina", width: 16 },
      { header: "Origen", width: 22 },
      { header: "Destino", width: 22 },
      { header: "DNI", width: 14 },
      { header: "Teléfono", width: 14 },
    ];

    const today = new Date(); today.setHours(0, 0, 0, 0);
    const fecha = today.toLocaleDateString("es-PE");

    ws.addRow([`SEGUIMIENTO SHALOM — ${fecha}`]);
    ws.mergeCells(1, 1, 1, COLUMNS.length);
    const titleCell = ws.getCell("A1");
    titleCell.font = TITLE_FONT;
    titleCell.alignment = { horizontal: "center", vertical: "middle" };
    ws.getRow(1).height = 28;

    ws.addRow([`Total registros: ${filteredOrders.length}`]);
    ws.addRow([]);

    const headerRow = ws.addRow(COLUMNS.map((c) => c.header));
    headerRow.height = 22;
    headerRow.eachCell((cell) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: DARK_NAVY } };
      cell.font = HEADER_FONT;
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = THIN_BORDER;
    });

    const STATUS_LABELS: Record<string, string> = {
      PENDIENTE: "Registrado",
      EXITOSO: "Registrado",
      FALLIDO: "Fallido",
      EN_TRANSITO: "En tránsito",
      EN_DESTINO: "En destino",
      EN_REPARTO: "En reparto",
      ENTREGADO: "Entregado",
    };

    filteredOrders.forEach(({ order }) => {
      const created = new Date(order.created_at); created.setHours(0, 0, 0, 0);
      const days = Math.max(0, Math.floor((today.getTime() - created.getTime()) / 86400000));
      const pending = calculatePendingPayment(order);
      const saldoText = pending <= 0 ? "Pagado" : `S/ ${pending.toFixed(2)}`;
      const estadoText = vencidas.has(order.id) ? REGISTRO_VENCIDO.texto : order.shalomStatus ? (STATUS_LABELS[order.shalomStatus] || order.shalomStatus) : "Sin registrar";

      const dataRow = ws.addRow([
        new Date(order.created_at).toLocaleDateString("es-PE"),
        days,
        saldoText,
        estadoText,
        pending <= 0 ? order.shippingKey || "-" : "Bloqueada",
        order.orderNumber,
        order.customer?.fullName || "-",
        order.externalTrackingNumber || "-",
        order.shippingCode || "-",
        order.shippingOffice || "-",
        order.shalomOriginAgency || "-",
        order.shalomDestinationAgency || "-",
        order.shalomRecipientDoc || "-",
        order.shalomRecipientPhone || "-",
      ]);

      dataRow.eachCell({ includeEmpty: true }, (cell) => {
        cell.border = THIN_BORDER;
        cell.alignment = { vertical: "middle" };
      });
    });

    COLUMNS.forEach((col, i) => { ws.getColumn(i + 1).width = col.width; });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Shalom_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
    toast.success(`${filteredOrders.length} registros exportados`);
  };

  if (error) return <OperationsDataError retry={fetchShalomOrders} />;

  return (
    <OrderDetailModalProvider onOrderUpdated={fetchShalomOrders} hideCallManagement>
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 p-4 border rounded-xl bg-muted/20">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Búsqueda rápida</Label>
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Orden, guía o cliente..."
                value={guideSearch}
                onChange={(e) => setGuideSearch(e.target.value)}
                className="pl-9 h-9"
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Período</Label>
            <PeriodSelector
              onPeriodChange={(from, to) => { setDateFrom(from); setDateTo(to); }}
              className="w-full"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Estado Shalom</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className="w-full h-9 text-sm justify-between font-normal"
                >
                  {guideStatusFilters.length === 0
                    ? "Todos los estados"
                    : guideStatusFilters.length === 1
                      ? [...SHALOM_STATUS_FILTER_OPTIONS, FILTRO_VENCIDO].find(
                          (opt) => opt.value === guideStatusFilters[0],
                        )?.label
                      : `${guideStatusFilters.length} estados seleccionados`}
                  <ChevronDown className="h-4 w-4 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-56 p-2" align="start">
                <div className="flex items-center justify-between px-1 pb-1.5 mb-1 border-b">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Filtrar por estado
                  </span>
                  {guideStatusFilters.length > 0 && (
                    <button
                      type="button"
                      className="text-xs text-primary hover:underline"
                      onClick={() => setGuideStatusFilters([])}
                    >
                      Limpiar
                    </button>
                  )}
                </div>
                <div className="space-y-1">
                  {[...SHALOM_STATUS_FILTER_OPTIONS, ...(guiasV23 ? [FILTRO_VENCIDO] : [])].map((opt) => (
                    <label
                      key={opt.value}
                      className="flex items-center gap-2 px-1 py-1 rounded hover:bg-muted/50 cursor-pointer text-sm"
                    >
                      <Checkbox
                        checked={guideStatusFilters.includes(opt.value)}
                        onCheckedChange={(checked) => {
                          setGuideStatusFilters((prev) =>
                            checked
                              ? [...prev, opt.value]
                              : prev.filter((v) => v !== opt.value),
                          );
                        }}
                      />
                      {opt.label}
                    </label>
                  ))}
                </div>
              </PopoverContent>
            </Popover>
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Saldo</Label>
            <select
              className="w-full h-9 text-sm border rounded-md px-3 bg-background"
              value={pendingFilter}
              onChange={(e) => setPendingFilter(e.target.value as "all" | "pending" | "paid")}
            >
              <option value="all">Todos</option>
              <option value="pending">Con saldo pendiente</option>
              <option value="paid">Pagado completo</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {filteredOrders.length} registro{filteredOrders.length !== 1 ? "s" : ""}
          </span>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={handleRefreshLiveStatuses}
              disabled={loading || loadingLiveStatuses}
              className="gap-2"
            >
              <RefreshCw className={`h-4 w-4 ${loadingLiveStatuses ? "animate-spin" : ""}`} />
              Actualizar estados
            </Button>
            {canExport && (
              <Button
                size="sm"
                variant="outline"
                onClick={handleExportExcel}
                disabled={filteredOrders.length === 0 || cargandoVencidas}
                className="gap-2 text-green-700 border-green-200 hover:bg-green-50"
              >
                <FileSpreadsheet className="h-4 w-4" />
                Exportar Excel
              </Button>
            )}
          </div>
        </div>

        {selectedSaleIds.size > 0 && (
          <div className="flex items-center justify-between p-3 bg-orange-50 border border-orange-200 rounded-lg">
            <span className="text-sm font-medium text-orange-800">
              {selectedSaleIds.size} pedidos seleccionados
            </span>
            <div className="flex gap-2">
              <Button
                size="sm"
                className="bg-green-600 hover:bg-green-700"
                onClick={handleBulkWhatsApp}
              >
                <WhatsAppIcon className="h-4 w-4 mr-2" /> WhatsApp Masivo
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setSelectedSaleIds(new Set())}
              >
                Cancelar
              </Button>
            </div>
          </div>
        )}

        {(() => {
          const failedCount = shalomOrders.filter(
            ({ order }) => order.shalomStatus === "FALLIDO",
          ).length;
          if (failedCount === 0 || guideStatusFilters.includes("FALLIDO"))
            return null;
          return (
            <div role="alert" className="flex items-center justify-between p-3 bg-red-50 border border-red-200 rounded-lg">
              <span className="flex items-center gap-2 text-sm font-medium text-red-800">
                <AlertTriangle className="h-4 w-4 flex-shrink-0" />
                {failedCount} despacho{failedCount !== 1 ? "s" : ""} fallido{failedCount !== 1 ? "s" : ""} requieren atención
              </span>
              <Button
                size="sm"
                variant="outline"
                className="border-red-300 text-red-700 hover:bg-red-100"
                onClick={() => setGuideStatusFilters(["FALLIDO"])}
              >
                Ver fallidos
              </Button>
            </div>
          );
        })()}

        <div className="border rounded-xl overflow-hidden bg-background">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead className="w-10 text-center">
                  <input
                    type="checkbox"
                    onChange={handleSelectAll}
                    checked={
                      filteredOrders.length > 0 &&
                      selectedSaleIds.size === filteredOrders.length
                    }
                  />
                </TableHead>
                <TableHead className="text-[11px] uppercase font-bold">
                  Fecha
                </TableHead>
                <TableHead className="text-[11px] uppercase font-bold text-center">
                  Días
                </TableHead>
                <TableHead className="text-[11px] uppercase font-bold text-right">
                  Saldo
                </TableHead>
                <TableHead className="text-[11px] uppercase font-bold text-center">
                  Estado
                </TableHead>
                <TableHead className="text-[11px] uppercase font-bold text-center">
                  Clave
                </TableHead>
                <TableHead className="text-[11px] uppercase font-bold">
                  N° Orden
                </TableHead>
                <TableHead className="text-[11px] uppercase font-bold">
                  Cliente
                </TableHead>
                <TableHead className="text-[11px] uppercase font-bold">
                  N° Guía Shalom
                </TableHead>
                <TableHead className="text-[11px] uppercase font-bold">
                  Código
                </TableHead>
                <TableHead className="text-[11px] uppercase font-bold">
                  Origen
                </TableHead>
                <TableHead className="text-[11px] uppercase font-bold">
                  Destino
                </TableHead>
                <TableHead className="text-[11px] uppercase font-bold">
                  DNI
                </TableHead>
                <TableHead className="text-[11px] uppercase font-bold">
                  Teléfono
                </TableHead>
                <TableHead className="text-[11px] uppercase font-bold text-right">
                  Acciones
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell
                      colSpan={15}
                      className="h-12 animate-pulse bg-muted/20"
                    />
                  </TableRow>
                ))
              ) : filteredOrders.length === 0 && loadingFilterLiveStatuses ? (
                <TableRow>
                  <TableCell
                    colSpan={15}
                    className="h-12 text-center text-sm text-muted-foreground"
                  >
                    <div className="flex items-center justify-center gap-2">
                      <RefreshCw className="h-4 w-4 animate-spin" />
                      Verificando estado en vivo con Shalom...
                    </div>
                  </TableCell>
                </TableRow>
              ) : filteredOrders.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={15}
                    className="h-32 text-center text-muted-foreground"
                  >
                    No hay órdenes Shalom
                  </TableCell>
                </TableRow>
              ) : (
                pagedOrders.map((item) => {
                  const { order, guide } = item;
                  const pending = calculatePendingPayment(order);
                  return (
                    <TableRow
                      key={order.id}
                      className={
                        selectedSaleIds.has(order.id) ? "bg-orange-50/30" : ""
                      }
                    >
                      <TableCell className="text-center">
                        <input
                          type="checkbox"
                          checked={selectedSaleIds.has(order.id)}
                          onChange={() => handleSelectRow(order.id)}
                        />
                      </TableCell>
                      <TableCell className="text-xs">
                        {new Date(order.created_at).toLocaleDateString()}
                      </TableCell>
                      <TableCell className="text-center">
                        {(() => {
                          const today = new Date(); today.setHours(0,0,0,0);
                          const created = new Date(order.created_at); created.setHours(0,0,0,0);
                          const days = Math.max(0, Math.floor((today.getTime() - created.getTime()) / 86400000));
                          const color = days <= 3
                            ? "bg-green-50 text-green-700 border-green-200"
                            : days <= 7
                            ? "bg-amber-50 text-amber-700 border-amber-200"
                            : "bg-red-50 text-red-700 border-red-200";
                          return (
                            <Badge variant="outline" className={`text-[10px] font-bold ${color}`}>
                              {days}d
                            </Badge>
                          );
                        })()}
                      </TableCell>
                      <TableCell className="text-right">
                        {(() => {
                          const pending = calculatePendingPayment(order);
                          if (pending <= 0) {
                            return <span className="text-[10px] font-bold text-green-600">Pagado</span>;
                          }
                          return <span className="text-xs font-bold text-red-600">S/ {pending.toFixed(2)}</span>;
                        })()}
                      </TableCell>
                      <TableCell className="text-center">
                        {(() => {
                          if (vencidas.has(order.id) || registros.get(order.id)?.vencidoEn) {
                            return (
                              <Badge
                                variant="outline"
                                className={`text-[10px] ${REGISTRO_VENCIDO.clase}`}
                                title="Pasaron 24 horas y Shalom eliminó este registro. Registra una guía nueva."
                              >
                                {REGISTRO_VENCIDO.texto}
                              </Badge>
                            );
                          }

                          const liveLabel = liveStatuses[order.id];

                          if (liveLabel) {
                            const style = SHALOM_STEP_STYLES[liveLabel] ?? "bg-amber-50 text-amber-700 border-amber-200";
                            const icon = SHALOM_STEP_ICONS[liveLabel] ?? "•";
                            return (
                              <Badge
                                variant="outline"
                                className={`text-[10px] ${style}`}
                                title={
                                  formatShalomSyncedAt(liveSyncedAt[order.id]) ??
                                  undefined
                                }
                              >
                                {icon} {liveLabel}
                              </Badge>
                            );
                          }

                          if (loadingLiveStatuses && order.externalTrackingNumber && order.shippingCode) {
                            return (
                              <Badge variant="outline" className="bg-slate-50 text-slate-400 border-slate-200 text-[10px]">
                                ⏳ Cargando...
                              </Badge>
                            );
                          }

                          return <ShalomStatusBadge status={order.shalomStatus} error={order.shalomError} />;
                        })()}
                      </TableCell>
                      <TableCell className="text-center min-w-[120px]">
                        <div className="flex items-center justify-center gap-1">
                          {pending > 0 ? (
                            <Badge
                              variant="outline"
                              className="text-[10px] bg-amber-50 text-amber-700 border-amber-200 gap-1"
                              title="La clave solo es visible cuando no hay saldo pendiente"
                            >
                              <Lock className="h-3 w-3" />
                              Bloqueada
                            </Badge>
                          ) : editingKeyId === order.id ? (
                            <div className="flex items-center gap-1">
                              <Input
                                className="h-7 w-20 text-[10px] px-1"
                                value={tempKey}
                                onChange={(e) => setTempKey(e.target.value)}
                                autoFocus
                              />
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-6 w-6 text-green-600"
                                onClick={() => handleSaveKey(order.id)}
                                disabled={isUpdatingKey}
                              >
                                <Check className="h-3 w-3" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-6 w-6 text-red-600"
                                onClick={() => setEditingKeyId(null)}
                              >
                                <X className="h-3 w-3" />
                              </Button>
                            </div>
                          ) : (
                            <div className="group flex items-center gap-1">
                              <Badge
                                variant="outline"
                                className="text-[10px] bg-green-50 text-green-700 border-green-200"
                              >
                                {visibleKeyOrders[order.id]
                                  ? order.shippingKey || "-"
                                  : "****"}
                              </Badge>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-5 w-5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity"
                                onClick={() => toggleKeyVisibility(order.id)}
                                title={
                                  visibleKeyOrders[order.id]
                                    ? "Ocultar clave"
                                    : "Mostrar clave"
                                }
                              >
                                {visibleKeyOrders[order.id] ? (
                                  <EyeOff className="h-3 w-3" />
                                ) : (
                                  <Eye className="h-3 w-3" />
                                )}
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-5 w-5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity"
                                onClick={() => handleStartEditKey(order)}
                                title="Editar clave"
                              >
                                <Edit2 className="h-3 w-3" />
                              </Button>
                            </div>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs font-bold">
                        <span>{order.orderNumber}</span><OrderOriginLabel {...order} />
                      </TableCell>
                      <TableCell className="text-xs max-w-[120px] truncate">
                        {order.customer?.fullName}
                      </TableCell>
                      <TableCell className="text-xs font-mono">
                        {order.externalTrackingNumber ? (
                          <a
                            href={order.trackingUrl || "#"}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 hover:underline"
                          >
                            {order.externalTrackingNumber}
                          </a>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs font-mono">
                        {order.shippingCode || <span className="text-muted-foreground">-</span>}
                      </TableCell>
                      <TableCell className="text-xs max-w-[130px] truncate">
                        {order.shalomOriginAgency || <span className="text-muted-foreground">-</span>}
                      </TableCell>
                      <TableCell className="text-xs max-w-[130px] truncate">
                        {order.shalomDestinationAgency || <span className="text-muted-foreground">-</span>}
                      </TableCell>
                      <TableCell className="text-xs font-mono">
                        {order.shalomRecipientDoc || <span className="text-muted-foreground">-</span>}
                      </TableCell>
                      <TableCell className="text-xs font-mono">
                        {order.shalomRecipientPhone || <span className="text-muted-foreground">-</span>}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            title="Copiar link de rastreo"
                            onClick={() => {
                              const url = buildTrackingUrl(order.orderNumber, "https://www.powip.lat");
                              navigator.clipboard.writeText(url);
                              setCopiedOrderId(order.id);
                              setTimeout(() => setCopiedOrderId(null), 2000);
                            }}
                          >
                            {copiedOrderId === order.id
                              ? <Check className="h-4 w-4 text-green-500" />
                              : <Link2 className="h-4 w-4 text-primary" />
                            }
                          </Button>
                          <OrderDetailButton
                            orderId={order.id}
                            orderNumber={order.orderNumber}
                            shippingGuide={guide ? ({ ...guide } as ShippingGuideData) : null}
                          />
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => handleOpenNotes(item)}
                            title="Seguimiento Premium"
                          >
                            <ClipboardList className="h-4 w-4 text-blue-600" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => handleOpenGuide(item)}
                            title="Gestión Guía"
                          >
                            <Truck className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalItems={filteredOrders.length}
            itemsPerPage={ITEMS_PER_PAGE}
            onPageChange={setPage}
            itemName="pedidos"
          />
        </div>

        <GuideDetailsModal
          open={guideModalOpen}
          onClose={() => {
            setGuideModalOpen(false);
            fetchShalomOrders();
          }}
          orderId={selectedOrderId || ""}
          onGuideUpdated={fetchShalomOrders}
        />

        <ShippingNotesModal
          open={notesModalOpen}
          onClose={() => setNotesModalOpen(false)}
          guideId={selectedGuideForNotes?.id || ""}
          initialNotes={selectedGuideForNotes?.notes || "[]"}
          onNoteAdded={fetchShalomOrders}
        />

        <PaymentVerificationModal
          open={paymentModalOpen}
          onClose={() => setPaymentModalOpen(false)}
          orderId={selectedOrderId || ""}
          orderNumber={selectedOrderForPayment?.orderNumber || ""}
          onPaymentUpdated={fetchShalomOrders}
          canApprove={true}
        />

        <ShalomPremiumTrackingModal
          open={premiumModalOpen}
          onClose={() => setPremiumModalOpen(false)}
          order={selectedEnvio?.order || null}
          guide={selectedEnvio?.guide}
        />
      </div>
    </OrderDetailModalProvider>
  );
}
