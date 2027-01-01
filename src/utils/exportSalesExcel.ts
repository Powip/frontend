import * as XLSX from "xlsx";
import { EXTERNAL_ORDER_NUMBER_LABEL, hasExternalOrderNumbers } from "@/lib/externalOrderNumber";
import { saveAs } from "file-saver";

/**
 * Interface for sale data to export
 */
export interface SaleExportData {
  commercialStage?: "LEAD" | "SALE" | null;
  commercialLeadId?: string | null;
  currency?: string | null;
  storeId?: string;
  storeName?: string;
  inventoryId?: string | null;
  stockStoreId?: string | null;
  orderNumber: string;
  externalOrderNumber?: string | null;
  clientName: string;
  phoneNumber: string;
  documentType?: string | null;
  documentNumber?: string | null;
  date: string;
  total: number;
  advancePayment: number;
  pendingPayment: number;
  status: string;
  salesRegion: string;
  province?: string;
  city?: string;
  district: string;
  zone?: string;
  address: string;
  googleMapsUrl?: string | null;
  paymentMethod: string;
  deliveryType: string;
  courier?: string | null;
  sellerName?: string | null;
  guideNumber?: string | null;
  products?: string;
  /** Solo con filtro por producto: unidades de ese producto en la orden. */
  filteredProductUnits?: number;
  /**
   * Solo en el export de Pedidos: fecha programada de despacho ya formateada
   * (dd/mm/aaaa) o null si el pedido no tiene fecha. Con `undefined` en todas
   * las filas la columna no se agrega (otros módulos no la usan).
   */
  scheduledDispatchDate?: string | null;
  /**
   * Solo en el export de Pedidos: referencia de la dirección de entrega, o
   * null si el pedido no tiene. Con `undefined` en todas las filas la columna
   * no se agrega (otros módulos no la usan).
   */
  reference?: string | null;
  /** FEAT-44: solo empresas con v2.3 (`columnasCambio`). */
  tipoCambio?: string;
  pedidoOrigen?: string;
}

export const FILTERED_PRODUCT_UNITS_HEADER = "Unidades del producto filtrado";
export const SCHEDULED_DISPATCH_HEADER = "Fecha programada de despacho";
export const REFERENCE_HEADER = "Referencia";

/**
 * Texto de la columna "Productos": todos los ítems de la orden como
 * "Nombre (atributos) xCant", separados por "; " (los nombres pueden traer
 * comas). Una fila por orden — no se desglosa en filas por ítem.
 */
export function formatProductsForExport(
  items:
    | {
        productName: string;
        quantity: number;
        attributes?: Record<string, string> | null;
      }[]
    | null
    | undefined,
): string {
  if (!items || items.length === 0) return "";
  return items
    .map((it) => {
      const attrs = Object.values(it.attributes ?? {}).filter(Boolean).join(" / ");
      return `${it.productName}${attrs ? ` (${attrs})` : ""} x${it.quantity}`;
    })
    .join("; ");
}

/**
 * Export sales data to Excel (XLSX format)
 * @param sales - Array of sale data to export
 * @param filenamePrefix - Prefix for the filename (e.g., "operaciones_preparados")
 */
export function exportSalesToExcel(
  sales: SaleExportData[],
  filenamePrefix: string,
): void {
  if (!sales || sales.length === 0) {
    console.warn("No hay datos para exportar");
    return;
  }

  // La columna de unidades aparece solo si el export viene con filtro por
  // producto (todas las filas traen el campo); el Total sigue siendo el de la orden.
  const withOrigin = sales.some((sale) => sale.storeId);
  const withUnits = sales.some((s) => s.filteredProductUnits !== undefined);
  // FEAT-31: igual que en pantalla, «N° Externo» solo si algún pedido exportado lo trae.
  const withExternalNumber = hasExternalOrderNumbers(sales);
  const withScheduledDispatch = sales.some((s) => s.scheduledDispatchDate !== undefined);
  const withCambios = sales.some((s) => s.tipoCambio !== undefined);
  const withReference = sales.some((s) => s.reference !== undefined);

  const exportData = sales.map((s, index) => ({
    "N°": index + 1,
    Orden: s.orderNumber,
    ...(withCambios && { Tipo: s.tipoCambio || "Venta", "Pedido de origen": s.pedidoOrigen || "-" }),
    ...(withExternalNumber && { [EXTERNAL_ORDER_NUMBER_LABEL]: s.externalOrderNumber ?? "" }),
    ...(sales.some((row) => row.commercialStage || row.currency) ? {"Clasificación comercial": s.commercialStage === "LEAD" ? "Lead" : s.commercialStage === "SALE" ? "Venta confirmada" : "Histórico sin clasificar", "Lead ID": s.commercialLeadId || "-", Moneda: s.currency || "No informada"} : {}),
    ...(withOrigin && { Tienda: s.storeName || s.storeId || "-", "ID tienda": s.storeId || "-", "ID almacén": s.inventoryId || "-", "ID tienda de stock": s.stockStoreId || "-" }),
    Cliente: s.clientName,
    Teléfono: s.phoneNumber,
    "Tipo Doc": s.documentType || "-",
    "N° Documento": s.documentNumber || "-",
    Fecha: s.date,
    ...(withScheduledDispatch && {
      [SCHEDULED_DISPATCH_HEADER]: s.scheduledDispatchDate || "-",
    }),
    Productos: s.products || "-",
    ...(withUnits && {
      [FILTERED_PRODUCT_UNITS_HEADER]: s.filteredProductUnits ?? 0,
    }),
    Total: s.total.toFixed(2),
    Adelanto: s.advancePayment.toFixed(2),
    "Por Cobrar": s.pendingPayment.toFixed(2),
    Estado: s.status,
    Región: s.salesRegion,
    Provincia: s.province || "-",
    Ciudad: s.city || "-",
    Distrito: s.district || "-",
    Zona: s.zone || "-",
    Dirección: s.address || "-",
    ...(withReference && { [REFERENCE_HEADER]: s.reference?.trim() || "-" }),
    "Link Maps": s.googleMapsUrl || "-",
    "Método Pago": s.paymentMethod,
    "Tipo Entrega": s.deliveryType,
    Vendedor: s.sellerName || "-",
    Courier: s.courier || "-",
    "N° Guía": s.guideNumber || "-",
  }));

  // Create worksheet
  const worksheet = XLSX.utils.json_to_sheet(exportData);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, filenamePrefix.startsWith("finanzas") ? "Pagos" : "Ventas");

  // Create Excel file
  const excelBuffer = XLSX.write(workbook, {
    bookType: "xlsx",
    type: "array",
  });

  const blob = new Blob([excelBuffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });

  const today = new Date().toISOString().split("T")[0];
  saveAs(blob, `${filenamePrefix}_${today}.xlsx`);
}

/**
 * Interface for seguimiento (shipping tracking) export data
 */
export interface SeguimientoExportData extends SaleExportData {
  daysSinceCreated?: number;
  guideStatus?: string;
  trackingLink?: string;
  externalTrackingNumber?: string;
  shippingCode?: string;
  shippingKey?: string;
  shippingOffice?: string;
}

/**
 * Export seguimiento data to Excel with additional shipping columns
 */
export function exportSeguimientoToExcel(
  items: SeguimientoExportData[],
  filenamePrefix: string,
): void {
  if (!items || items.length === 0) {
    console.warn("No hay datos para exportar");
    return;
  }

  const exportData = items.map((s, index) => ({
    "N°": index + 1,
    FECHA: s.date,
    "# PEDIDO": s.orderNumber,
    "NOMBRES Y APELLIDOS": s.clientName,
    DNI: s.documentNumber || "-",
    TELEFONO: s.phoneNumber,
    DEPARTAMENTO: s.province || "-",
    PROVINCIA: s.province || "-",
    DISTRITO: s.district || "-",
    "OFICINA - DIRECCION": s.shippingOffice
      ? `${s.shippingOffice}${s.address && s.address !== "-" ? ` - ${s.address}` : ""}`
      : s.address || "-",
    "N° DE ORDEN": s.externalTrackingNumber || "-",
    CODIGO: s.shippingCode || "-",
    CLAVE: s.pendingPayment <= 0 ? s.shippingKey || "-" : "Bloqueada",
    "VENDEDOR/A": s.sellerName || "-",
    ESTADO: s.status,
    "METODO PAGO": s.paymentMethod || "-",
    "M.VENTA": s.total.toFixed(2),
    ADELANTO: s.advancePayment.toFixed(2),
    "ESTADO SALIDA": s.guideStatus || "-",
    "MONTO SALDO PENDIENTE": s.pendingPayment.toFixed(2),
    "ESTADO FINAL": s.guideStatus || "-",
    COURIER: s.courier || "-",
    "N° GUIA": s.guideNumber || "-",
    REGION: s.salesRegion,
    "LINK RASTREO": s.trackingLink || "-",
    "DIAS TRANSCURRIDOS": s.daysSinceCreated ?? "-",
  }));

  const worksheet = XLSX.utils.json_to_sheet(exportData);

  // Make LINK RASTREO column clickable hyperlinks
  const range = XLSX.utils.decode_range(worksheet["!ref"] || "A1");
  // Find the column index for "LINK RASTREO"
  let linkColIndex = -1;
  for (let c = range.s.c; c <= range.e.c; c++) {
    const headerCell = worksheet[XLSX.utils.encode_cell({ r: 0, c })];
    if (headerCell && headerCell.v === "LINK RASTREO") {
      linkColIndex = c;
      break;
    }
  }
  if (linkColIndex >= 0) {
    for (let r = 1; r <= range.e.r; r++) {
      const cellRef = XLSX.utils.encode_cell({ r, c: linkColIndex });
      const cell = worksheet[cellRef];
      if (cell && cell.v && cell.v !== "-") {
        cell.l = { Target: cell.v, Tooltip: "Abrir rastreo" };
      }
    }
  }

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Seguimiento");

  const excelBuffer = XLSX.write(workbook, {
    bookType: "xlsx",
    type: "array",
  });

  const blob = new Blob([excelBuffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });

  const today = new Date().toISOString().split("T")[0];
  saveAs(blob, `${filenamePrefix}_${today}.xlsx`);
}
