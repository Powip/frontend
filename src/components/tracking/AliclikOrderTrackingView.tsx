"use client";

import { OrderOriginLabel } from "@/app/operaciones/_shared/OrderOriginLabel";

import { OperationsDataError } from "@/app/operaciones/_shared/OperationsDataError";
import { useBusinessOrders } from "@/hooks/useBusinessOrders";

import { useEffect, useMemo, useState, useCallback } from "react";
import * as XLSX from "xlsx";
import { saveAs } from "file-saver";
import {
  Search,
  RefreshCw,
  AlertTriangle,
  FileSpreadsheet,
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
import { ChevronDown } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { useCanExportGuides } from "@/components/guides-v23/useCanExportGuides";
import axios from "@/lib/axiosAuth";
import { toast } from "sonner";
import { OrderHeader } from "@/interfaces/IOrder";
import AliclikStatusBadge from "@/components/aliclik/AliclikStatusBadge";
import CancelAliclikButton from "@/components/aliclik/CancelAliclikButton";
import {
  OrderDetailButton,
  OrderDetailModalProvider,
} from "@/components/orders/OrderDetailModal";
import { getPendingPayment } from "@/app/centro-envios/components/shipmentUtils";

const ITEMS_PER_PAGE = 15;

// ─── TIPOS ──────────────────────────────────────────────────────────────────

type AliclikFilter = "all" | "problem" | "canceled";

// ─── HELPERS ────────────────────────────────────────────────────────────────

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("es-PE");
  } catch {
    return iso;
  }
}

function formatSyncedAt(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("es-PE", {
      day: "2-digit",
      month: "2-digit",
      year: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

// ─── CONTADORES POR ESTADO ──────────────────────────────────────────────────

const ALICLIK_STATUS_LABELS: Record<string, string> = {
  TO_PREPARE: "Por preparar",
  IN_TRANSIT: "En tránsito",
  DELIVERED:  "Entregados",
  CANCELED:   "Cancelados",
  RETURNED:   "Devueltos",
  PENDING:    "Pendientes",
  PICKED_UP:  "Recogidos",
};

interface StatusCount {
  status: string;
  label: string;
  count: number;
  colorClass: string;
}

const STATUS_COLORS: Record<string, string> = {
  TO_PREPARE: "bg-amber-100 text-amber-700",
  IN_TRANSIT: "bg-blue-100 text-blue-700",
  DELIVERED:  "bg-green-100 text-green-700",
  CANCELED:   "bg-gray-100 text-gray-600",
  RETURNED:   "bg-red-100 text-red-700",
  PENDING:    "bg-yellow-100 text-yellow-700",
  PICKED_UP:  "bg-indigo-100 text-indigo-700",
};

const ALICLIK_STATUS_FILTER_OPTIONS: { value: string; label: string }[] = [
  { value: "TO_PREPARE", label: "Por preparar" },
  { value: "PENDING", label: "Pendiente" },
  { value: "PICKED_UP", label: "Recogido" },
  { value: "IN_TRANSIT", label: "En tránsito" },
  { value: "DELIVERED", label: "Entregado" },
  { value: "RETURNED", label: "Devuelto" },
  { value: "CANCELED", label: "Cancelado" },
];

// ─── COMPONENTE PRINCIPAL ───────────────────────────────────────────────────

export default function AliclikOrderTrackingView() {
  const { auth } = useAuth();
  const canExport = useCanExportGuides();

  const { orders: businessOrders, loading, error, retry, refetch: fetchOrders } = useBusinessOrders();
  const orders = useMemo(() => businessOrders.filter((o) => o.aliclikDispatchStatus !== null && o.aliclikDispatchStatus !== undefined).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()), [businessOrders]);
  const [search, setSearch] = useState("");
  const [statusFilters, setStatusFilters] = useState<string[]>([]);
  const [activeFilter, setActiveFilter] = useState<AliclikFilter>("all");
  const [saldoFilter, setSaldoFilter] = useState<"all" | "pending" | "paid">("all");
  const [page, setPage] = useState(1);

  // ── Fetch ────────────────────────────────────────────────────────────────

  // ── Filtrado ─────────────────────────────────────────────────────────────

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      // Filtro de búsqueda por número de pedido o cliente
      if (search) {
        const q = search.toLowerCase();
        const matchesNum = order.orderNumber.toLowerCase().includes(q);
        const matchesName = order.customer?.fullName?.toLowerCase().includes(q);
        if (!matchesNum && !matchesName) return false;
      }

      // Filtro por estado Aliclik (multi-selección)
      if (
        statusFilters.length > 0 &&
        !statusFilters.includes(order.aliclikDispatchStatus ?? "")
      )
        return false;

      // Filtro de tabs internas
      if (activeFilter === "problem" && order.aliclikDispatchStatus !== "RETURNED") return false;
      if (activeFilter === "canceled" && order.aliclikDispatchStatus !== "CANCELED") return false;

      if (saldoFilter !== "all") {
        const pending = getPendingPayment(order);
        if (saldoFilter === "pending" && pending <= 0) return false;
        if (saldoFilter === "paid" && pending > 0) return false;
      }

      return true;
    });
  }, [orders, search, statusFilters, activeFilter, saldoFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilters, activeFilter, saldoFilter]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredOrders.length / ITEMS_PER_PAGE),
  );
  const pagedOrders = filteredOrders.slice(
    (page - 1) * ITEMS_PER_PAGE,
    page * ITEMS_PER_PAGE,
  );

  // ── Contadores por estado ─────────────────────────────────────────────────

  const statusCounts = useMemo<StatusCount[]>(() => {
    const counts: Record<string, number> = {};
    orders.forEach((o) => {
      const s = o.aliclikDispatchStatus ?? "UNKNOWN";
      counts[s] = (counts[s] ?? 0) + 1;
    });
    return Object.entries(counts)
      .filter(([status]) => status !== "UNKNOWN")
      .map(([status, count]) => ({
        status,
        label: ALICLIK_STATUS_LABELS[status] ?? status,
        count,
        colorClass: STATUS_COLORS[status] ?? "bg-primary/10 text-primary",
      }))
      .sort((a, b) => b.count - a.count);
  }, [orders]);

  // ── Banners de alerta ─────────────────────────────────────────────────────

  const returnedCount = useMemo(
    () => orders.filter((o) => o.aliclikDispatchStatus === "RETURNED").length,
    [orders],
  );

  // ── Exportar Excel (respeta los filtros activos) ────────────────────────

  const handleExportExcel = () => {
    if (filteredOrders.length === 0) {
      toast.warning("No hay pedidos para exportar con los filtros aplicados");
      return;
    }
    const rows = filteredOrders.map((o) => ({
      "N° Pedido": o.orderNumber,
        Tienda: o.storeName || o.storeId || "",
        Almacén: o.stockStoreName || o.inventoryId || o.stockStoreId || "",
      Cliente: o.customer?.fullName || "-",
      "Estado Aliclik": ALICLIK_STATUS_LABELS[o.aliclikDispatchStatus ?? ""] ?? o.aliclikDispatchStatus ?? "-",
      Sincronizado: o.aliclikSyncedAt ? formatSyncedAt(o.aliclikSyncedAt) : "-",
      "Fecha pedido": formatDate(o.created_at),
      "Saldo de deuda": getPendingPayment(o),
      "Número de tracking": o.externalTrackingNumber || "-",
      "Código de envío": o.shippingCode || "-",
      Oficina: o.shippingOffice || "-",
      "Clave de envío": getPendingPayment(o) <= 0 ? o.shippingKey || "-" : "Bloqueada",
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Aliclik");
    const buffer = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    saveAs(
      new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      `aliclik_${new Date().toISOString().slice(0, 10)}.xlsx`,
    );
  };

  // ─── RENDER ───────────────────────────────────────────────────────────────

  if (error) return <OperationsDataError retry={retry} />;

  return (
    <OrderDetailModalProvider
      onOrderUpdated={fetchOrders}
      isOperaciones
      showTracking
      initialTab="seguimiento"
    >
      <div className="space-y-4">

        {/* ── Resumen de estados ── */}
        {statusCounts.length > 0 && (
          <div className="flex flex-wrap gap-2 p-3 border rounded-xl bg-muted/20">
            {statusCounts.map(({ status, label, count, colorClass }) => (
              <button
                key={status}
                type="button"
                onClick={() =>
                  setStatusFilters((prev) =>
                    prev.includes(status)
                      ? prev.filter((v) => v !== status)
                      : [...prev, status],
                  )
                }
                className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border transition
                  ${colorClass}
                  ${statusFilters.includes(status) ? "ring-2 ring-offset-1 ring-current" : "opacity-90 hover:opacity-100"}
                `}
              >
                <span>{label}</span>
                <span className="bg-white/50 rounded-full px-1.5 py-0.5 font-bold text-[11px]">
                  {count}
                </span>
              </button>
            ))}
            {statusFilters.length > 0 && (
              <button
                type="button"
                onClick={() => setStatusFilters([])}
                className="text-xs text-muted-foreground underline self-center ml-1"
              >
                Limpiar filtro
              </button>
            )}
          </div>
        )}

        {/* ── Barra de filtros ── */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-4 border rounded-xl bg-muted/20">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Búsqueda rápida</Label>
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="N° pedido o cliente..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 h-9"
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Estado Aliclik</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className="w-full h-9 text-sm justify-between font-normal"
                >
                  {statusFilters.length === 0
                    ? "Todos los estados"
                    : statusFilters.length === 1
                      ? ALICLIK_STATUS_FILTER_OPTIONS.find(
                          (opt) => opt.value === statusFilters[0],
                        )?.label
                      : `${statusFilters.length} estados seleccionados`}
                  <ChevronDown className="h-4 w-4 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-56 p-2" align="start">
                <div className="flex items-center justify-between px-1 pb-1.5 mb-1 border-b">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Filtrar por estado
                  </span>
                  {statusFilters.length > 0 && (
                    <button
                      type="button"
                      className="text-xs text-primary hover:underline"
                      onClick={() => setStatusFilters([])}
                    >
                      Limpiar
                    </button>
                  )}
                </div>
                <div className="space-y-1">
                  {ALICLIK_STATUS_FILTER_OPTIONS.map((opt) => (
                    <label
                      key={opt.value}
                      className="flex items-center gap-2 px-1 py-1 rounded hover:bg-muted/50 cursor-pointer text-sm"
                    >
                      <Checkbox
                        checked={statusFilters.includes(opt.value)}
                        onCheckedChange={(checked) => {
                          setStatusFilters((prev) =>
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
            <Select value={saldoFilter} onValueChange={(v) => setSaldoFilter(v as typeof saldoFilter)}>
              <SelectTrigger className="h-9 bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Con y sin saldo</SelectItem>
                <SelectItem value="pending">Con saldo pendiente</SelectItem>
                <SelectItem value="paid">Pagado completo</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* ── Tabs de filtro interno ── */}
        <div className="flex items-center gap-2">
          {(
            [
              { key: "all",      label: "Todos" },
              { key: "problem",  label: "Con problemas" },
              { key: "canceled", label: "Cancelados" },
            ] as { key: AliclikFilter; label: string }[]
          ).map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveFilter(key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors
                ${
                  activeFilter === key
                    ? "bg-foreground text-background border-foreground"
                    : "bg-muted/30 text-muted-foreground border-border hover:bg-muted/60"
                }
              `}
            >
              {label}
            </button>
          ))}
          <span className="ml-auto text-xs text-muted-foreground">
            {filteredOrders.length} registro{filteredOrders.length !== 1 ? "s" : ""}
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void fetchOrders()}
            disabled={loading}
            className="gap-2"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Actualizar
          </Button>
          {canExport && (
            <Button size="sm" variant="outline" onClick={handleExportExcel} className="gap-2">
              <FileSpreadsheet className="h-4 w-4" />
              Exportar Excel
            </Button>
          )}
        </div>

        {/* ── Banner de devueltos ── */}
        {returnedCount > 0 && activeFilter !== "problem" && (
          <div
            role="alert"
            className="flex items-center justify-between p-3 bg-red-50 border border-red-200 rounded-lg"
          >
            <span className="flex items-center gap-2 text-sm font-medium text-red-800">
              <AlertTriangle className="h-4 w-4 flex-shrink-0" />
              {returnedCount} pedido{returnedCount !== 1 ? "s" : ""} devuelto{returnedCount !== 1 ? "s" : ""} en Aliclik
            </span>
            <Button
              size="sm"
              variant="outline"
              className="border-red-300 text-red-700 hover:bg-red-100"
              onClick={() => setActiveFilter("problem")}
            >
              Ver devueltos
            </Button>
          </div>
        )}

        {/* ── Tabla ── */}
        <div className="border rounded-xl overflow-hidden bg-background">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead className="text-[11px] uppercase font-bold px-4">
                  N° Pedido
                </TableHead>
                <TableHead className="text-[11px] uppercase font-bold px-4">
                  Cliente
                </TableHead>
                <TableHead className="text-[11px] uppercase font-bold px-4 text-center">
                  Estado Aliclik
                </TableHead>
                <TableHead className="text-[11px] uppercase font-bold px-4 text-center">
                  Sincronizado
                </TableHead>
                <TableHead className="text-[11px] uppercase font-bold px-4">
                  Fecha pedido
                </TableHead>
                <TableHead className="text-[11px] uppercase font-bold px-4 text-right">
                  Acciones
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell
                      colSpan={6}
                      className="h-12 animate-pulse bg-muted/20"
                    />
                  </TableRow>
                ))
              ) : filteredOrders.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="h-32 text-center text-muted-foreground"
                  >
                    No hay pedidos enviados a Aliclik
                    {(search || statusFilters.length > 0 || activeFilter !== "all" || saldoFilter !== "all") && (
                      <span className="block text-xs mt-1">
                        Probá quitando los filtros activos
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                pagedOrders.map((order) => (
                  <TableRow
                    key={order.id}
                    className="hover:bg-muted/30 transition-colors"
                  >
                    {/* N° Pedido */}
                    <TableCell className="px-4 py-3 text-xs font-bold font-mono">
                      <span>{order.orderNumber}</span><OrderOriginLabel {...order} />
                    </TableCell>

                    {/* Cliente */}
                    <TableCell className="px-4 py-3 text-xs max-w-[140px] truncate">
                      {order.customer?.fullName ?? (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>

                    {/* Estado Aliclik */}
                    <TableCell className="px-4 py-3 text-center">
                      <AliclikStatusBadge
                        aliclikDispatchStatus={order.aliclikDispatchStatus}
                        aliclikSyncedAt={order.aliclikSyncedAt}
                      />
                    </TableCell>

                    {/* Sincronizado */}
                    <TableCell className="px-4 py-3 text-center">
                      {order.aliclikSyncedAt ? (
                        <Badge
                          variant="outline"
                          className="text-[10px] font-mono bg-muted/30"
                        >
                          {formatSyncedAt(order.aliclikSyncedAt)}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground text-[11px]">—</span>
                      )}
                    </TableCell>

                    {/* Fecha pedido */}
                    <TableCell className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                      {formatDate(order.created_at)}
                    </TableCell>

                    {/* Acciones */}
                    <TableCell className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        <OrderDetailButton
                          orderId={order.id}
                          ariaLabel={`Ver seguimiento del pedido ${order.orderNumber}`}
                        />
                        <CancelAliclikButton
                          orderId={order.id}
                          companyId={auth?.company?.id}
                          aliclikDispatchStatus={order.aliclikDispatchStatus}
                          onSuccess={fetchOrders}
                          variant="outline"
                          size="sm"
                          className="h-7 text-[11px] px-2 gap-1 border-red-200 text-red-600 hover:bg-red-50"
                          label="Cancelar"
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                ))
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
      </div>
    </OrderDetailModalProvider>
  );
}
