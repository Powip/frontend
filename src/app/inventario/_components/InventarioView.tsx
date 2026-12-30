"use client";

import { HeaderConfig } from "@/components/header/HeaderConfig";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { canEditInventory, hasAdminAccess } from "@/config/permissions.config";

import {
  Download,
  Loader2,
  Search,
  ShoppingCart,
  ShoppingBag,
  History,
  LayoutList,
  GitMerge,
  PackageOpen,
  PackageX,
  FileBarChart,
  Bell,
  Lock,
} from "lucide-react";

import { useEffect, useState, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { toast } from "sonner";
import { isAxiosError } from "axios";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useBusinessScope } from "@/contexts/BusinessScopeContext";
import { useBusinessInventories } from "@/hooks/useBusinessInventories";
import { fetchBusinessInventoryItems, type BusinessInventoryItem, archivedWithStock, withoutArchived } from "@/services/businessInventoryItemsService";
import { InventoryItemForSale } from "@/interfaces/IProduct";
import { listWarehouses } from "@/services/warehousesService";

import RegularizeProductModal from "@/components/inventory/RegularizeProductModal";
import InventoryUnitTraceModal from "@/components/inventory/InventoryUnitTraceModal";
import InventoryUnitMovementModal from "@/components/inventory/InventoryUnitMovementModal";
import InventoryUnitsModal from "@/components/inventory/InventoryUnitsModal";
import AdjustStockModal from "@/components/modals/AdjustStockModal";
import { formatVariantLabel } from "@/lib/variantAttributes";
import EditProductImageModal from "@/components/modals/EditProductImageModal";
import { descargarXlsx } from "@/features/reportes-stock/descargar";
import { filasStock, libroStockBuffer } from "@/features/reportes-stock/stockExcel";
import ImportExcelModal from "@/components/modals/ImportExcelModal";
import { Pagination } from "@/components/ui/pagination";
import LazyFallback from "@/components/shared/LazyFallback";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { orderStockAccess } from "@/lib/orderStock";
import { StockByProduct, StockByWarehouse, StockKpis, type StockBoardActions } from "@/components/inventory/StockBoard";
// FEAT-24 RMV: «Quitar del almacén» (baja lógica por almacén, con doble confirmación).
import { RemoveFromWarehouseDialog, type RemoveFromWarehouseItem } from "@/components/inventory/RemoveFromWarehouseDialog";
import type { BusinessInventory } from "@/services/inventoryCatalogService";
// FEAT-24 H10: contador de Alertas.
import { useInventoryAlerts } from "@/hooks/useInventoryAlerts";
import { alertBadgeText } from "@/lib/reports/alerts";
// FEAT-24 H5-C: operación de almacén (traslados, conteos, ajustes y mermas) y alcance de almacenes del usuario (H6).
import { ArrowLeftRight, ClipboardCheck, SlidersHorizontal } from "lucide-react";
import { useMyWarehouses } from "@/hooks/useMyWarehouses";
// FEAT-24 H8: Couriers (stock POWIP contra courier, conciliación y reclamos).
import { Truck } from "lucide-react";
import { courierAccess } from "@/lib/courier";
import { filterStockVariants, groupByProduct, packExcelRows, packStockRows, stockTotals, storesOf, variantPositionsFlat, visibleInventories, STOCK_STATUS_LABEL, type StockMode, type StockStatusFilter } from "@/components/inventory/stockView";
// FEAT-24 H9: los packs se listan en Stock (por producto y por almacén) y en su Excel con el disponible de sus componentes.
import { listAllPacks } from "@/services/packsService";
// FEAT-24 H13-D2: columna «Cobertura» de Stock.
import { useStockCoverage } from "@/hooks/useStockCoverage";
import { BUSINESS_STOCK_KEY, catalogStockKey, inventoryStockKey, reusableStock } from "@/lib/inventory/stockCache";

// Cada pestaña (y el asistente de Shopify) baja su código al abrirse: entrar a Stock no carga las otras once.
const ShopifySyncWizard = dynamic(() => import("@/app/productos/shopify-sync-wizard"), { loading: LazyFallback });
const StockReportTab = dynamic(() => import("@/components/inventory/reports/StockReportTab"), { loading: LazyFallback });
const MovementHistoryTable = dynamic(() => import("@/components/inventory/MovementHistoryTable").then((module) => module.MovementHistoryTable), { loading: LazyFallback });
const TransfersTab = dynamic(() => import("@/components/warehouse-ops/transfers/TransfersTab"), { loading: LazyFallback });
const ReceptionsTab = dynamic(() => import("@/components/inventory/receptions/ReceptionsTab"), { loading: LazyFallback });
const CountsTab = dynamic(() => import("@/components/warehouse-ops/counts/CountsTab"), { loading: LazyFallback });
const AdjustmentsTab = dynamic(() => import("@/components/warehouse-ops/adjustments/AdjustmentsTab"), { loading: LazyFallback });
const OutOfStockTab = dynamic(() => import("@/components/inventory/out-of-stock/OutOfStockTab"), { loading: LazyFallback });
const CouriersTab = dynamic(() => import("@/components/inventory/couriers/CouriersTab"), { loading: LazyFallback });
const AlertsTab = dynamic(() => import("@/components/inventory/reports/AlertsTab"), { loading: LazyFallback });
const SkuConflictsPanel = dynamic(() => import("@/components/catalog/SkuConflictsPanel"), { loading: LazyFallback });
const ReconciliationTab = dynamic(() => import("@/components/inventory/ReconciliationTab").then((module) => module.ReconciliationTab), { loading: LazyFallback });
const PeriodCloseTab = dynamic(() => import("@/components/inventory/reports/PeriodCloseTab"), { loading: LazyFallback });

const ITEMS_PER_PAGE = 10;
// FEAT-24 H11: las variantes con SKU repetido salen agrupadas en «Por unificar»; arriba queda solo el SKU base.
const PRODUCT_SKU_CONFLICTS: Array<"product"> = ["product"];

/** Pestañas del módulo (mockup vistainv.html, grupo «Almacén»). Cada una vive en su propia ruta. */
export type InventarioTab =
  | "stock"
  | "reporte" // FEAT-24 H10
  | "movimientos"
  | "traslados" // FEAT-24 H5-C
  | "recepciones"
  | "conteos" // FEAT-24 H5-C
  | "ajustes" // FEAT-24 H5-C
  | "pedidos-sin-stock"
  | "couriers" // FEAT-24 H8
  | "alertas" // FEAT-24 H10
  | "unificacion"
  | "cierre"; // FEAT-24 H10
export const INVENTARIO_TAB_ROUTES: Record<InventarioTab, string> = {
  // Mismo orden que las pestañas del mockup. FEAT-24 H10: reporte, alertas y cierre; H5-C: traslados, conteos y ajustes.
  stock: "/inventario/stock",
  reporte: "/inventario/reporte",
  movimientos: "/inventario/movimientos",
  traslados: "/inventario/traslados",
  recepciones: "/inventario/recepciones",
  conteos: "/inventario/conteos",
  ajustes: "/inventario/ajustes",
  "pedidos-sin-stock": "/inventario/pedidos-sin-stock",
  couriers: "/inventario/couriers",
  alertas: "/inventario/alertas",
  unificacion: "/inventario/unificacion",
  cierre: "/inventario/cierre",
};

export default function InventarioView({ tab = "stock", initialMovementSearch = "", initialMovementVariantId, initialCourier }: { tab?: InventarioTab; initialMovementSearch?: string; initialMovementVariantId?: string; initialCourier?: { inventoryId?: string; claimId?: string } }) {
  const { auth, hasPermission } = useAuth();
  // Pedidos sin stock / sin reserva: Atención al cliente y Operaciones (los mismos permisos que ms-ventas).
  const stockAccess = orderStockAccess((permission) => hasPermission?.(permission) ?? false);
  // Editar inventario (ajustes, mermas, transferencias, importar Excel, compras, reconciliación): solo
  // Administrador y Operaciones. El resto sigue viendo el stock en solo lectura.
  const canEdit = canEditInventory(auth?.user);
  // FEAT-24 H8: Couriers lo ven Administrador, Operaciones y Almacén (el courier usa su portal en /almacen).
  const couriers = courierAccess(auth?.user);
  const canSeeCouriers = couriers.view && !couriers.courier;
  const activeTab: InventarioTab =
    (tab === "unificacion" && !canEdit) || (tab === "pedidos-sin-stock" && !stockAccess.sinReserva) || (tab === "couriers" && !canSeeCouriers) ? "stock" : tab;
  // FEAT-24 H10-D8: contador de la pestaña Alertas (misma consulta que el menú lateral).
  const alerts = useInventoryAlerts();
  const alertTotal = alerts.data?.total ?? 0;
  const queryClient = useQueryClient();
  const { scope, storeIds, canFetch } = useBusinessScope();
  const warehouses = useBusinessInventories({ scope, storeIds });
  // FEAT-24 H6: solo los almacenes que el usuario ve (sin restricciones o si /me/warehouses falla, todos).
  const myWarehouses = useMyWarehouses();
  const storeInventories = useMemo(() => myWarehouses.visible(warehouses.inventories), [myWarehouses, warehouses.inventories]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedInventoryId, setSelectedInventoryId] = useState("all");
  const [selectedStoreId, setSelectedStoreId] = useState("all");
  const [statusFilter, setStatusFilter] = useState<StockStatusFilter>("all");
  const [stockMode, setStockMode] = useState<StockMode>("producto");
  const [isExporting, setIsExporting] = useState(false);
  const [isExportingFiltrable, setIsExportingFiltrable] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [mode, setMode] = useState<"table" | "shopify">("table");
  const [includeInactive, setIncludeInactive] = useState(false);
  // Un producto archivado no se lista; si todavía le queda stock, un aviso permite verlo.
  const [showArchived, setShowArchived] = useState(false);
  const listsArchived = includeInactive || showArchived;
  const companyId = auth?.company?.id ?? "";
  const stockScope = { companyId, userId: auth?.user?.id, scope, storeIds, inventories: storeInventories };
  // Solo Stock lo muestra: las demás pestañas no descargan el inventario entero para no usarlo.
  const stockReady = activeTab === "stock" && canFetch && warehouses.isSuccess && !myWarehouses.isLoading;
  const inventoryQuery = useQuery<BusinessInventoryItem[]>({
    queryKey: inventoryStockKey(stockScope, includeInactive),
    // FEAT-24 RMV: lo quitado de un almacén no se lista aquí (vuelve a aparecer cuando entra stock).
    queryFn: ({ signal }) => fetchBusinessInventoryItems({ inventories: storeInventories, companyId, accessToken: auth?.accessToken ?? "", signal, includeInactive, excludeRemoved: true }),
    enabled: stockReady,
    retry: false,
    // Al volver a la pestaña se muestra lo guardado; si tiene más de un minuto, se actualiza por detrás.
    staleTime: 60_000,
    // Viniendo de /productos, su stock se ve mientras llega este. Nunca antes de saber qué almacenes ve el usuario.
    placeholderData: () => (stockReady && !includeInactive ? reusableStock<BusinessInventoryItem[]>(queryClient, catalogStockKey(stockScope)) : undefined),
  });
  // Tipo y «Principal» de cada almacén (pantalla de almacenes de la empresa). Es un adorno: si falla, no se muestra.
  const warehouseMetaQuery = useQuery({
    queryKey: ["company-warehouses", companyId],
    queryFn: () => listWarehouses(),
    enabled: Boolean(companyId && auth?.accessToken) && activeTab === "stock",
    retry: false,
    staleTime: 60_000,
  });
  const warehouseMeta = useMemo(() => new Map((warehouseMetaQuery.data?.warehouses ?? []).map((w) => [w.id, { type: w.type, isMain: w.is_main }])), [warehouseMetaQuery.data]);
  // FEAT-24 H9: packs activos con su disponible por almacén (lo calcula ms-products). Como el tipo de almacén, es
  // un agregado: si falla, la tabla sale sin el bloque de packs.
  const packsQuery = useQuery({
    queryKey: ["inventory-packs-stock", companyId],
    queryFn: ({ signal }) => listAllPacks({ active: true }, signal),
    enabled: Boolean(companyId && auth?.accessToken) && activeTab === "stock",
    retry: false,
    staleTime: 60_000,
  });
  const stockFilters = useMemo(() => ({ search: searchQuery, storeId: selectedStoreId, inventoryId: selectedInventoryId, status: statusFilter }), [searchQuery, selectedStoreId, selectedInventoryId, statusFilter]);
  // Variantes (con sus posiciones por almacén) agrupadas por producto: la paginación cuenta productos.
  const stockRows = useMemo(() => (listsArchived ? inventoryQuery.data ?? [] : withoutArchived(inventoryQuery.data ?? [])), [inventoryQuery.data, listsArchived]);
  const archivedStock = useMemo(() => archivedWithStock(inventoryQuery.data ?? []), [inventoryQuery.data]);
  const variantRows = useMemo(() => filterStockVariants(stockRows, stockFilters), [stockRows, stockFilters]);
  const productGroups = useMemo(() => groupByProduct(variantRows), [variantRows]);
  const stores = useMemo(() => storesOf(storeInventories), [storeInventories]);
  const warehouseColumns = useMemo(() => visibleInventories(storeInventories, stockFilters), [storeInventories, stockFilters]);
  const warehouseOptions = useMemo(() => visibleInventories(storeInventories, { storeId: selectedStoreId, inventoryId: "all" }), [storeInventories, selectedStoreId]);
  const packRows = useMemo(() => packStockRows(packsQuery.data ?? [], warehouseColumns, stockFilters), [packsQuery.data, warehouseColumns, stockFilters]);
  const totalItems = productGroups.length;
  const totalPages = Math.ceil(totalItems / ITEMS_PER_PAGE);
  const pagedGroups = productGroups.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);
  const isLoadingInventories = warehouses.isPending;
  const isLoading = warehouses.isPending || (warehouses.isSuccess && inventoryQuery.isPending);
  const loadError = warehouses.error || inventoryQuery.error;
  const refreshItems = async () => {
    // El disponible de los packs depende del de sus componentes: se refresca aparte y sin bloquear.
    if (packsQuery.isFetched) void packsQuery.refetch();
    // Una descarga que ya estaba en curso trae el stock de antes del cambio: no se espera a esa.
    await queryClient.cancelQueries({ queryKey: [BUSINESS_STOCK_KEY, companyId] });
    // Lo que hayan descargado /productos y la ficha quedó viejo: lo vuelven a pedir al abrirse.
    await queryClient.invalidateQueries({ queryKey: [BUSINESS_STOCK_KEY, companyId], refetchType: "none" });
    await inventoryQuery.refetch({ throwOnError: true });
  };
  const handleStockRefresh = () => {
    void refreshItems().catch(() => {
      toast.warning("Los cambios se guardaron, pero no se pudo actualizar el almacén. Recarga la página.");
    });
  };
  const totals = useMemo(() => stockTotals(variantRows), [variantRows]);
  // FEAT-24 H13-D2: cobertura del almacén elegido (o del único de la vista); si no, de todos los que ve el usuario.
  const coverageInventoryId = selectedInventoryId !== "all" ? selectedInventoryId : warehouseColumns.length === 1 ? warehouseColumns[0].id : undefined;
  const stockCoverage = useStockCoverage({ inventoryId: coverageInventoryId, enabled: activeTab === "stock" && warehouses.isSuccess && !myWarehouses.isLoading });
  const coverageMap = stockCoverage.byVariant;

  const router = useRouter();

  const [unitTrace, setUnitTrace] = useState<{ companyId: string; userId: string; code: string } | null>(null);
  const [trackingItem, setTrackingItem] = useState<{ item: BusinessInventoryItem; companyId: string; action: "regularize" | "units" | "transfer" | "write-off" } | null>(null);
  // FEAT-24 RMV: lo que se está por quitar y de qué almacén (el único de la vista).
  const [removing, setRemoving] = useState<{ item: RemoveFromWarehouseItem; warehouse: BusinessInventory; companyId: string } | null>(null);
  useEffect(() => { setTrackingItem(null); setUnitTrace(null); setRemoving(null); }, [companyId, auth?.user?.id]);

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<InventoryItemForSale | null>(
    null,
  );
  const [imageItem, setImageItem] = useState<InventoryItemForSale | null>(null);
  const imageTriggerRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setCurrentPage(1); }, [searchQuery, selectedInventoryId, selectedStoreId, statusFilter, showArchived]);
  useEffect(() => {
    setCurrentPage((page) => Math.min(page, Math.max(totalPages, 1)));
  }, [totalPages]);
  useEffect(() => {
    if (selectedInventoryId !== "all" && warehouses.isSuccess && !warehouseOptions.some((inv) => inv.id === selectedInventoryId)) setSelectedInventoryId("all");
  }, [selectedInventoryId, warehouseOptions, warehouses.isSuccess]);
  useEffect(() => {
    if (selectedStoreId !== "all" && warehouses.isSuccess && !stores.some((store) => store.id === selectedStoreId)) setSelectedStoreId("all");
  }, [selectedStoreId, stores, warehouses.isSuccess]);

  // La unificación es de quienes editan inventario: el resto vuelve al stock.
  useEffect(() => {
    if (auth && tab === "unificacion" && !canEdit) router.replace(INVENTARIO_TAB_ROUTES.stock);
    if (auth && tab === "pedidos-sin-stock" && !stockAccess.sinReserva) router.replace(INVENTARIO_TAB_ROUTES.stock);
    if (auth && tab === "couriers" && !canSeeCouriers) router.replace(INVENTARIO_TAB_ROUTES.stock);
  }, [auth, tab, canEdit, stockAccess.sinReserva, canSeeCouriers, router]);

  if (!auth) return null;
  // FEAT-24 RMV: la papelera es de quien edita inventario y solo con UN almacén en la vista (si no, ¿de cuál?).
  const removeWarehouse = canEdit && warehouseColumns.length === 1 ? warehouseColumns[0] : null;
  const stockActions: StockBoardActions = {
    canEdit,
    onImage: (item, trigger) => { imageTriggerRef.current = trigger; setImageItem(item); },
    onTracking: (item, action) => setTrackingItem({ item, companyId, action }),
    onAdjust: (item) => { setSelectedItem(item); setAdjustOpen(true); },
    onEdit: (variantId) => router.push(`/productos?edit=${variantId}`),
    onKardex: (variantId, label) => router.push(`${INVENTARIO_TAB_ROUTES.movimientos}?variantId=${encodeURIComponent(variantId)}&q=${encodeURIComponent(label)}`),
    onRemove: removeWarehouse
      ? (target) => setRemoving({
        warehouse: removeWarehouse,
        companyId,
        item: target.kind === "product"
          ? { kind: "product", productId: target.productId, name: target.productName }
          : { kind: "variant", variantId: target.item.variantId, name: [target.item.productName, formatVariantLabel(target.item.attributes)].filter(Boolean).join(" · "), sku: target.item.companySku || target.item.sku },
      })
      : undefined,
  };

  // Excel para las vendedoras: nombre separado en columnas (raíz, modelo, largo, color, talla), filtros y matriz de tallas.
  const handleExportExcelFiltrable = async () => {
    if (loadError || isLoading) { toast.error("Espera a que el inventario termine de cargar correctamente."); return; }
    setIsExportingFiltrable(true);
    try {
      const fresh = await fetchBusinessInventoryItems({ inventories: storeInventories, companyId, accessToken: auth.accessToken, includeInactive, excludeRemoved: true });
      const filas = filasStock(filterStockVariants(listsArchived ? fresh : withoutArchived(fresh), stockFilters));
      if (filas.length === 0) { toast.warning("No hay productos para exportar"); return; }
      descargarXlsx(await libroStockBuffer(filas), `Stock_filtrable_${scope === "business" ? "Negocio" : "Tienda"}.xlsx`);
      toast.success(`Excel filtrable listo: ${filas.length} variante(s)`);
    } catch (err) {
      console.error("Error al exportar el Excel filtrable de stock:", err);
      toast.error("No se pudo generar el Excel filtrable");
    } finally {
      setIsExportingFiltrable(false);
    }
  };

  const handleExportExcel = async () => {
    if (loadError || isLoading) { toast.error("Espera a que el inventario termine de cargar correctamente."); return; }

    setIsExporting(true);

    try {
      // FEAT-24 H9: los packs se piden frescos junto con el stock; si fallan, se usa lo que ya está en pantalla.
      const [fresh, freshPacks] = await Promise.all([
        fetchBusinessInventoryItems({ inventories: storeInventories, companyId, accessToken: auth.accessToken, includeInactive, excludeRemoved: true }),
        listAllPacks({ active: true }).catch(() => packsQuery.data ?? null),
      ]);
      const items = variantPositionsFlat(filterStockVariants(listsArchived ? fresh : withoutArchived(fresh), stockFilters));
      const exportPacks = packStockRows(freshPacks ?? [], warehouseColumns, stockFilters);
      const packLines = packExcelRows(exportPacks, warehouseColumns);

      if (items.length === 0) {
        toast.warning("No hay productos para exportar");
        return;
      }

      const { default: ExcelJS } = await import("exceljs");
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet("Almacén");

      worksheet.columns = [
        { header: "SKU Empresa", key: "companySku", width: 20 },
        { header: "SKU POWIP", key: "sku", width: 20 },
        { header: "Nombre", key: "name", width: 30 },
        { header: "Variante", key: "variante", width: 30 },
        { header: "Tienda", key: "store", width: 25 },
        { header: "Almacén", key: "inventory", width: 25 },
        { header: "Físico", key: "stock", width: 12 },
        { header: "Reservado", key: "reservado", width: 12 },
        { header: "Disponible", key: "disponible", width: 12 },
        { header: "Precio venta", key: "precio", width: 15, style: { numFmt: '"S/" #,##0.00' } },
        // FEAT-24 H13-D2: la cobertura ya cargada en pantalla (por variante, no por almacén).
        ...(coverageMap ? [{ header: "Cobertura (días)", key: "cobertura", width: 16 }] : []),
      ];

      worksheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
      worksheet.getRow(1).alignment = { horizontal: "center" };
      worksheet.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF02A8E1" },
      };

      items.forEach((prod) => {
        worksheet.addRow({
          companySku: prod.companySku ?? "",
          sku: prod.sku,
          name: prod.productName,
          variante: formatVariantLabel(prod.attributes),
          store: prod.storeName || prod.storeId,
          inventory: prod.inventoryName,
          stock: prod.physicalStock,
          reservado: prod.reservedStock,
          disponible: prod.availableStock,
          precio: prod.priceVta,
          ...(coverageMap ? { cobertura: coverageMap.get(prod.variantId)?.coverageDays ?? "Sin ventas" } : {}),
        });
      });

      // FEAT-24 H9: sección «Packs» al final, con el disponible calculado de sus componentes (sin físico ni reservado propios).
      if (packLines.length > 0) {
        worksheet.addRow({});
        const title = worksheet.addRow({ companySku: "Packs · su stock es el de sus componentes" });
        title.font = { bold: true };
        packLines.forEach((pack) => {
          worksheet.addRow({
            companySku: pack.companySku,
            sku: "",
            name: pack.name,
            variante: "Pack",
            store: pack.store,
            inventory: pack.inventory,
            stock: "",
            reservado: "",
            disponible: pack.available,
            precio: pack.price,
            ...(coverageMap ? { cobertura: "—" } : {}),
          });
        });
      }

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Almacen_${scope === "business" ? "Negocio" : "Tienda"}.xlsx`;
      a.click();
      window.URL.revokeObjectURL(url);

      toast.success(`Exportados ${items.length} producto(s)${packLines.length > 0 ? ` y ${exportPacks.length} pack(s)` : ""}`);
      if (!freshPacks) toast.warning("El Excel salió sin packs: no se pudo leer su stock calculado.");
    } catch (err) {
      console.error("Error al exportar el inventario:", err);

      // Señal principal: el API Gateway (Spring Cloud Gateway, response-timeout
      // 20s) corta la conexión y devuelve un 5xx (típicamente 504) cuando el
      // fetch de "todo" se demora demasiado. ECONNABORTED (timeout del lado
      // cliente de axios) queda como señal secundaria: axiosAuth hoy no
      // configura timeout propio, así que casi nunca se dispara en producción.
      const isTimeout =
        isAxiosError(err) &&
        ((err.response?.status ?? 0) >= 500 || err.code === "ECONNABORTED");

      toast.error(
        isTimeout
          ? "La exportación tardó demasiado. Intente nuevamente o aplique un filtro más específico."
          : "No se pudo exportar el inventario. Intente nuevamente.",
      );
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="h-screen flex flex-col px-6">
      {trackingItem?.companyId === companyId && trackingItem.action === "regularize" ? <RegularizeProductModal key={`${companyId}:${trackingItem.item.productId}`} companyId={companyId} productId={trackingItem.item.productId} productName={trackingItem.item.productName} onClose={() => setTrackingItem(null)} onSaved={handleStockRefresh} /> : null}
      {trackingItem?.companyId === companyId && trackingItem.action === "units" ? <InventoryUnitsModal key={`${companyId}:${trackingItem.item.inventoryItemId}`} companyId={companyId} inventoryItemId={trackingItem.item.inventoryItemId} productName={trackingItem.item.productName} onViewHistory={(code) => setUnitTrace({ companyId, userId: auth.user.id, code })} onClose={() => setTrackingItem(null)} /> : null}
      {trackingItem?.companyId === companyId && (trackingItem.action === "transfer" || trackingItem.action === "write-off") ? <InventoryUnitMovementModal key={`${companyId}:${auth.user?.id}:${trackingItem.item.inventoryItemId}:${trackingItem.action}`} companyId={companyId} source={trackingItem.item} action={trackingItem.action} onClose={() => setTrackingItem(null)} onSaved={() => {
        handleStockRefresh();
        void queryClient.invalidateQueries({ queryKey: ["admin-shrinkage-list", companyId] });
        void queryClient.invalidateQueries({ queryKey: ["admin-shrinkage-summary", companyId] });
        void queryClient.invalidateQueries({ queryKey: ["inventory-kardex", companyId] });
      }} /> : null}
      {removing?.companyId === companyId ? (
        <RemoveFromWarehouseDialog
          key={`${removing.warehouse.id}:${removing.item.kind === "product" ? removing.item.productId : removing.item.variantId}`}
          item={removing.item}
          warehouse={{ id: removing.warehouse.id, name: removing.warehouse.name, storeName: removing.warehouse.storeName }}
          onClose={() => setRemoving(null)}
          // Tras un rechazo (409) se refresca en silencio: no se guardó nada.
          onChanged={(saved) => { if (saved) handleStockRefresh(); else void refreshItems().catch(() => undefined); }}
        />
      ) : null}
      {unitTrace?.companyId === companyId && unitTrace.userId === auth.user.id ? <InventoryUnitTraceModal companyId={companyId} initialCode={unitTrace.code} onClose={() => setUnitTrace(null)} /> : null}
      <HeaderConfig
        title="Almacén"
        description="Control de stock por tienda y almacén"
      />

      {mode === "shopify" ? (
        <div className="flex flex-col items-center justify-center py-10">
          <ShopifySyncWizard onBack={() => setMode("table")} />
        </div>
      ) : (
        <Tabs value={activeTab} onValueChange={(next) => router.push(INVENTARIO_TAB_ROUTES[next as InventarioTab])} className="flex-1 flex flex-col">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <TabsList className="h-auto flex-wrap">
              <TabsTrigger value="stock" className="flex items-center gap-2">
                <LayoutList className="h-4 w-4" />
                Stock
              </TabsTrigger>
              <TabsTrigger value="reporte" className="flex items-center gap-2">
                <FileBarChart className="h-4 w-4" />
                Reporte general
              </TabsTrigger>
              <TabsTrigger value="movimientos" className="flex items-center gap-2">
                <History className="h-4 w-4" />
                Movimientos
              </TabsTrigger>
              <TabsTrigger value="traslados" className="flex items-center gap-2">
                <ArrowLeftRight className="h-4 w-4" />
                Traslados
              </TabsTrigger>
              <TabsTrigger value="recepciones" className="flex items-center gap-2">
                <PackageOpen className="h-4 w-4" />
                Recepciones
              </TabsTrigger>
              <TabsTrigger value="conteos" className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4" />
                Conteos
              </TabsTrigger>
              <TabsTrigger value="ajustes" className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4" />
                Ajustes y mermas
              </TabsTrigger>
              {stockAccess.sinReserva && (
                <TabsTrigger value="pedidos-sin-stock" className="flex items-center gap-2">
                  <PackageX className="h-4 w-4" />
                  Pedidos sin stock
                </TabsTrigger>
              )}
              {canSeeCouriers && (
                <TabsTrigger value="couriers" className="flex items-center gap-2">
                  <Truck className="h-4 w-4" />
                  Couriers
                </TabsTrigger>
              )}
              <TabsTrigger value="alertas" className="flex items-center gap-2">
                <Bell className="h-4 w-4" />
                Alertas
                {alertTotal > 0 ? (
                  <span aria-label={`${alertTotal} alertas`} className="rounded-full bg-red-500 px-1.5 text-[11px] font-semibold leading-5 text-white">{alertBadgeText(alertTotal)}</span>
                ) : null}
              </TabsTrigger>
              {canEdit && (
                <TabsTrigger
                  value="unificacion"
                  className="flex items-center gap-2"
                >
                  <GitMerge className="h-4 w-4" />
                  Unificación
                </TabsTrigger>
              )}
              <TabsTrigger value="cierre" className="flex items-center gap-2">
                <Lock className="h-4 w-4" />
                Cierre mensual
              </TabsTrigger>
            </TabsList>

            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setUnitTrace({ companyId, userId: auth.user.id, code: "" })}>Buscar IMEI/serie</Button>
              {canEdit && (
                <Link href="/compras">
                  <Button variant="outline" size="sm">
                    <ShoppingCart className="mr-2 h-4 w-4" />
                    Compras
                  </Button>
                </Link>
              )}
              {/* FEAT-24 SEC (sec6b): sincronizar con Shopify es solo de un administrador (ms-integrations da 403). */}
              {hasAdminAccess(auth?.user?.role) && (
                <Button
                  variant="outline"
                  size="sm"
                  className="border-teal-100 dark:border-teal-900/30 text-teal-600 hover:bg-teal-50 dark:hover:bg-teal-950/20"
                  onClick={() => setMode("shopify")}
                >
                  <ShoppingBag className="mr-2 h-4 w-4" />
                  Sincronizar Shopify
                </Button>
              )}
            </div>
          </div>

          <TabsContent value="stock" className="flex-1 flex flex-col mt-0">
            <Card className="flex-1 flex flex-col">
              <CardContent className="p-6 flex-1 flex flex-col">
                <StockKpis totals={totals} variantCount={variantRows.length} />

                <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
                  <div className="relative flex-1 lg:min-w-[260px] lg:max-w-md">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      ref={searchInputRef}
                      placeholder="Buscar por SKU, nombre o variante..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9"
                    />
                  </div>

                  {scope === "business" && stores.length > 1 ? (
                    <Select value={selectedStoreId} onValueChange={setSelectedStoreId}>
                      <SelectTrigger className="lg:w-[200px]" aria-label="Tienda"><SelectValue placeholder="Tienda" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todas las tiendas</SelectItem>
                        {stores.map((store) => <SelectItem key={store.id} value={store.id}>{store.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Tienda: <span className="font-medium text-foreground">{scope === "business" ? "Todo el negocio" : auth.company?.stores?.find((store) => store.id === storeIds[0])?.name || "Tienda seleccionada"}</span>
                    </p>
                  )}

                  {isLoadingInventories ? (
                    <div className="flex h-9 items-center gap-2 rounded-md border bg-muted px-3">
                      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                      <span className="text-sm text-muted-foreground">Cargando almacenes...</span>
                    </div>
                  ) : (
                    <Select value={selectedInventoryId || undefined} onValueChange={setSelectedInventoryId} disabled={storeInventories.length === 0}>
                      <SelectTrigger className="lg:w-[240px]" aria-label="Almacén"><SelectValue placeholder="Seleccionar almacén" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todos mis almacenes</SelectItem>
                        {warehouseOptions.map((inv) => (
                          <SelectItem key={inv.id} value={inv.id}>
                            {inv.name} {inv.storeName ? `· ${inv.storeName}` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}

                  <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as StockStatusFilter)}>
                    <SelectTrigger className="lg:w-[170px]" aria-label="Estado"><SelectValue placeholder="Estado" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos los estados</SelectItem>
                      <SelectItem value="agotado">{STOCK_STATUS_LABEL.agotado}</SelectItem>
                      <SelectItem value="bajo">{STOCK_STATUS_LABEL.bajo}</SelectItem>
                      <SelectItem value="normal">{STOCK_STATUS_LABEL.normal}</SelectItem>
                    </SelectContent>
                  </Select>

                  <div className="inline-flex rounded-md border p-0.5" role="group" aria-label="Vista del stock">
                    {(["producto", "almacen"] as const).map((value) => (
                      <Button key={value} type="button" size="sm" variant={stockMode === value ? "default" : "ghost"} aria-pressed={stockMode === value} onClick={() => setStockMode(value)}>
                        {value === "producto" ? "Por producto" : "Por almacén"}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm text-muted-foreground">
                    <p>{!isLoading && !loadError ? `${totalItems} producto(s) · ${variantRows.length} variante(s)${inventoryQuery.isFetching ? " · Actualizando…" : ""}` : ""}</p>
                    {archivedStock.products > 0 && !includeInactive ? (
                      <p className="text-xs" data-testid="aviso-archivados">
                        {archivedStock.products === 1 ? "1 producto archivado todavía tiene" : `${archivedStock.products} productos archivados todavía tienen`} stock o reservas.{" "}
                        <button type="button" className="underline" onClick={() => setShowArchived((current) => !current)}>{showArchived ? "Ocultar" : "Ver"}</button>
                      </p>
                    ) : null}
                    {canEdit && stockMode === "producto" && warehouseColumns.length > 1 ? (
                      <p className="text-xs" data-testid="hint-quitar-del-almacen">Para quitar un producto de un almacén, elige ese almacén en el filtro «Almacén».</p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2 text-sm text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={includeInactive}
                        onChange={(event) => setIncludeInactive(event.target.checked)}
                      />
                      Mostrar inactivas
                    </label>
                    {canEdit && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setImportOpen(true)}
                      >
                        <Download className="mr-2 h-4 w-4 rotate-180" />
                        Importar Excel
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleExportExcel}
                      disabled={isExporting || isLoading || Boolean(loadError)}
                    >
                      {isExporting ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Exportando...
                        </>
                      ) : (
                        <>
                          <Download className="mr-2 h-4 w-4" />
                          Exportar en Excel
                        </>
                      )}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleExportExcelFiltrable}
                      disabled={isExportingFiltrable || isLoading || Boolean(loadError)}
                      title="Excel con raíz, modelo, largo, color y talla en columnas separadas, con filtros"
                    >
                      {isExportingFiltrable ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Exportando...
                        </>
                      ) : (
                        <>
                          <Download className="mr-2 h-4 w-4" />
                          Excel filtrable
                        </>
                      )}
                    </Button>
                  </div>
                </div>

                {loadError ? (
                  <div role="alert" className="mb-4 rounded border border-destructive p-4">
                    No se pudo cargar el inventario. {loadError instanceof Error ? loadError.message : "Verifica la sesión."}
                    <Button variant="outline" className="ml-3" onClick={() => { void warehouses.refetch(); if (warehouses.isSuccess) void inventoryQuery.refetch(); }}>Reintentar</Button>
                  </div>
                ) : null}

                {stockMode === "producto" ? (
                  <>
                    {/* Con el stock provisional de la otra vista solo se mira: ajustar o quitar espera al propio. */}
                    <fieldset disabled={inventoryQuery.isPlaceholderData} className="contents">
                    <StockByProduct
                      groups={pagedGroups}
                      inventories={warehouseColumns}
                      meta={warehouseMeta}
                      isLoading={isLoading}
                      emptyText={loadError ? "No se pudo consultar el stock" : "No hay productos con estos filtros"}
                      actions={stockActions}
                      packs={currentPage >= totalPages ? packRows : []}
                      coverage={coverageMap ? { byVariant: coverageMap, targetDays: stockCoverage.targetDays } : undefined}
                    />
                    </fieldset>
                    {!isLoading && (
                      <div className="mt-4">
                        <Pagination
                          currentPage={currentPage}
                          totalPages={totalPages}
                          totalItems={totalItems}
                          itemsPerPage={ITEMS_PER_PAGE}
                          onPageChange={setCurrentPage}
                          itemName="productos"
                        />
                      </div>
                    )}
                  </>
                ) : (
                  <StockByWarehouse variants={variantRows} inventories={warehouseColumns} isLoading={isLoading} meta={warehouseMeta} packs={packRows} />
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="movimientos" className="flex-1 flex flex-col mt-0">
            <Card className="flex-1 flex flex-col">
              <CardContent className="p-6 overflow-auto">
                {/* FEAT-24 H10 + H6: el kardex ofrece solo los almacenes que el usuario ve; en una tienda espera a /me/warehouses para no leer uno ajeno. */}
                <MovementHistoryTable initialSearch={initialMovementSearch} initialVariantId={initialMovementVariantId} companyId={auth?.company?.id} scope={scope} inventories={storeInventories} scopeReady={warehouses.isSuccess && !myWarehouses.isLoading} scopeError={scope === "store" ? warehouses.error : undefined} onRetryScope={() => void warehouses.refetch()} />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="reporte" className="flex-1 flex flex-col mt-0">
            <Card className="flex-1 flex flex-col">
              <CardContent className="p-6 overflow-auto">
                {activeTab === "reporte" ? <StockReportTab /> : null}
              </CardContent>
            </Card>
          </TabsContent>

          {canSeeCouriers && (
            <TabsContent value="couriers" className="flex-1 flex flex-col mt-0">
              <Card className="flex-1 flex flex-col">
                <CardContent className="p-6 overflow-auto">
                  {activeTab === "couriers" ? <CouriersTab initialInventoryId={initialCourier?.inventoryId} initialClaimId={initialCourier?.claimId} /> : null}
                </CardContent>
              </Card>
            </TabsContent>
          )}

          <TabsContent value="alertas" className="flex-1 flex flex-col mt-0">
            <Card className="flex-1 flex flex-col">
              <CardContent className="p-6 overflow-auto">
                {activeTab === "alertas" ? <AlertsTab /> : null}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="cierre" className="flex-1 flex flex-col mt-0">
            <Card className="flex-1 flex flex-col">
              <CardContent className="p-6 overflow-auto">
                {activeTab === "cierre" ? <PeriodCloseTab /> : null}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="traslados" className="flex-1 flex flex-col mt-0">
            <Card className="flex-1 flex flex-col">
              <CardContent className="p-6 overflow-auto">
                {activeTab === "traslados" ? <TransfersTab companyId={companyId} /> : null}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="recepciones" className="flex-1 flex flex-col mt-0">
            <Card className="flex-1 flex flex-col">
              <CardContent className="p-6 overflow-auto">
                <ReceptionsTab
                  companyId={companyId}
                  canEdit={canEdit}
                  scopeInventoryIds={scope === "store" ? (warehouses.isSuccess ? storeInventories.map((inv) => inv.id) : []) : null}
                />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="conteos" className="flex-1 flex flex-col mt-0">
            <Card className="flex-1 flex flex-col">
              <CardContent className="p-6 overflow-auto">
                {activeTab === "conteos" ? <CountsTab companyId={companyId} /> : null}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="ajustes" className="flex-1 flex flex-col mt-0">
            <Card className="flex-1 flex flex-col">
              <CardContent className="p-6 overflow-auto">
                {activeTab === "ajustes" ? <AdjustmentsTab companyId={companyId} /> : null}
              </CardContent>
            </Card>
          </TabsContent>

          {stockAccess.sinReserva && (
            <TabsContent value="pedidos-sin-stock" className="flex-1 flex flex-col mt-0">
              <Card className="flex-1 flex flex-col">
                <CardContent className="p-6 overflow-auto">
                  <OutOfStockTab companyId={companyId} access={stockAccess} />
                </CardContent>
              </Card>
            </TabsContent>
          )}

          {canEdit && (
          <TabsContent
            value="unificacion"
            className="flex-1 flex flex-col mt-0"
          >
            <Card className="flex-1 flex flex-col">
              <CardContent className="p-6 overflow-auto">
                <p className="mb-3 text-sm text-muted-foreground">Unificación del catálogo de todo el negocio.</p>
                {/* FEAT-24 H4: productos con «SKU base repetido» (sku_conflict) para renombrar; las variantes van en «Por unificar» (H11). */}
                <SkuConflictsPanel companyId={auth?.company?.id} kinds={PRODUCT_SKU_CONFLICTS} />
                <ReconciliationTab companyId={auth?.company?.id} />
              </CardContent>
            </Card>
          </TabsContent>
          )}
        </Tabs>
      )}

      <ImportExcelModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        inventoryId={selectedInventoryId === "all" ? "" : selectedInventoryId}
        onSuccess={handleStockRefresh}
      />

      <AdjustStockModal
        open={adjustOpen}
        item={selectedItem}
        onClose={() => setAdjustOpen(false)}
        onSuccess={handleStockRefresh}
      />

      {imageItem && (
        <EditProductImageModal
          key={imageItem.inventoryItemId}
          item={imageItem}
          onClose={() => setImageItem(null)}
          onCloseAutoFocus={() => {
            if (imageTriggerRef.current?.isConnected) {
              imageTriggerRef.current.focus();
            } else {
              searchInputRef.current?.focus();
            }
          }}
          onSuccess={async (imageUrl) => {
            const queryKey = [BUSINESS_STOCK_KEY, companyId, auth.user?.id];
            await queryClient.cancelQueries({ queryKey }, { revert: false, silent: true });
            queryClient.setQueriesData<BusinessInventoryItem[]>(
              { queryKey },
              (items) => items?.map((item) =>
                (imageItem.productId
                  ? item.productId === imageItem.productId
                  : item.variantId === imageItem.variantId)
                  ? { ...item, imageUrl }
                  : item,
              ),
            );
            void refreshItems().catch(() => {
              toast.warning("Imagen guardada, pero no se pudo actualizar el almacén. Recarga la página.");
            });
          }}
        />
      )}
    </div>
  );
}
