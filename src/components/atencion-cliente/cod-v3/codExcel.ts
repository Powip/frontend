import { buildReportWorkbook, type CellValue, downloadWorkbook, MONEY_FMT, QTY_FMT, type SheetColumn } from "@/lib/reports/excel";
import type { CierreCod, DetalleMovimientoCod, MovimientosCod } from "@/services/codService";
import { fechaHora } from "./codFormat";

type Fila = Record<string, CellValue>;
const texto = (key: string, header: string, width = 18): SheetColumn => ({ key, header, width });
const monto = (key: string, header: string): SheetColumn => ({ key, header, width: 15, numFmt: MONEY_FMT });
const cantidad = (key: string, header: string): SheetColumn => ({ key, header, width: 13, numFmt: QTY_FMT });
const OPERACION = { porDespachar: "Por despachar", enRuta: "En ruta", entregado: "Entregado", rechazado: "Rechazado" } as const;

export async function descargarMovimientos({ datos, detalle, periodo, tienda }: { datos: MovimientosCod; detalle: DetalleMovimientoCod[]; periodo: string; tienda: string }) {
  await downloadWorkbook(buildReportWorkbook({
    title: "Movimientos COD", filters: [["Periodo", periodo], ["Tienda", tienda]],
    sheets: [
      {
        name: "Detalle por pedido",
        columns: [texto("numero", "Pedido"), texto("tienda", "Tienda"), texto("cliente", "Cliente", 28), texto("telefono", "Teléfono"), texto("ingreso", "Ingresó"), texto("estado", "Estado"), texto("asesora", "Asesora", 24),
          texto("confirmadoPor", "Confirmó", 24), texto("confirmado", "Fecha de confirmación", 22), texto("operacion", "Operaciones"), cantidad("intentos", "Intentos"), texto("productos", "Productos", 50), monto("upsell", "Upsell"), monto("total", "Total"), monto("pagado", "Pagado")],
        rows: detalle.map((d): Fila => ({ ...d, ingreso: fechaHora(d.ingresoAt), confirmado: d.confirmadoAt ? fechaHora(d.confirmadoAt) : null, operacion: d.operacion ? OPERACION[d.operacion] : null })),
      },
      {
        name: "Por asesora",
        columns: [texto("nombre", "Asesora", 26), cantidad("asignados", "Asignados"), cantidad("gestionados", "Gestionados"), cantidad("confirmados", "Confirmados"), cantidad("efectividad", "Efectividad %"), cantidad("conUpsell", "Con upsell"), monto("upsell", "Upsell"), monto("facturacion", "Facturación"), monto("ticket", "Ticket")],
        rows: datos.asesoras.map((a): Fila => ({ ...a })),
      },
      {
        name: "Por tienda",
        columns: [texto("nombre", "Tienda", 26), cantidad("ingresados", "Ingresados"), cantidad("confirmados", "Confirmados"), cantidad("efectividad", "Efectividad %"), monto("facturacion", "Facturación"), monto("ticketBase", "Ticket base"), monto("ticket", "Ticket con upsell"), monto("upsell", "Upsell"), cantidad("pendientes", "Pendientes"), monto("pendienteMonto", "Monto pendiente")],
        rows: datos.tiendas.map((t): Fila => ({ ...t })),
      },
    ],
  }), "Movimientos_COD");
}

export async function descargarCierre({ datos, periodo, tienda, publicidad, bruto, neto }: { datos: CierreCod; periodo: string; tienda: string; publicidad: number | null; bruto: number | null; neto: number | null }) {
  const { upsell: u } = datos;
  await downloadWorkbook(buildReportWorkbook({
    title: "Cierre COD", filters: [["Periodo", periodo], ["Tienda", tienda]],
    sheets: [
      {
        name: "Resumen", columns: [texto("dato", "Dato", 40), { key: "valor", header: "Valor", width: 18 }, monto("monto", "Monto")],
        rows: [
          { dato: "Leads ingresados", valor: datos.ingresados }, { dato: "Confirmados de esos leads", valor: datos.confirmadosDeIngresados }, { dato: "Perdidos", valor: datos.perdidos }, { dato: "Siguen en gestión", valor: datos.enGestion },
          { dato: "Ventas confirmadas en el periodo", valor: datos.ventas, monto: datos.facturacion }, { dato: "Upsell", valor: u.pedidos, monto: u.monto },
          ...(datos.verCostos ? [{ dato: "Costo de producto", valor: datos.costo === null ? "Hay productos sin costo" : null, monto: datos.costo }, { dato: "Publicidad", monto: publicidad }, { dato: "Margen bruto", monto: bruto }, { dato: "Margen neto", monto: neto }] : []),
          ...datos.estados.map((e) => ({ dato: `Estado: ${e.nombre}`, valor: e.n })),
        ],
      },
      {
        name: "Por producto",
        columns: [texto("producto", "Producto", 40), texto("tienda", "Tienda"), cantidad("porConfirmar", "Por confirmar"), cantidad("enGestion", "En gestión"), cantidad("confirmadas", "Confirmadas"), cantidad("despachadas", "Despachadas"), cantidad("entregadas", "Entregadas"), cantidad("perdidas", "Perdidas"), cantidad("upsell", "Upsell"), monto("ingreso", "Ingreso"),
          ...(datos.verCostos ? [monto("costo", "Costo")] : [])],
        rows: datos.productos.map((p): Fila => ({ ...p })),
      },
    ],
  }), "Cierre_COD");
}
