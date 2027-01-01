/**
 * FEAT-40 F3 — nombres que muestra el editor de etiquetas: bloques y campos (contratos §2, mockup
 * `PICK_BLOCKS`/`DESP_BLOCKS`) y bajadas de los tamaños fijos (mockup `SIZES.d`). Módulo puro.
 *
 * Solo nombres, en el orden por defecto: los valores por defecto (qué se enciende, papel, etc.) los
 * da ms-courier en `GET /label-templates/defaults`. El nombre de cada tamaño sale de `sizeName`.
 */
import type { BuiltinSize, LabelTipo } from "./types";

export interface LabelFieldDisplay { key: string; name: string }
export interface LabelBlockDisplay { name: string; description: string; fields: LabelFieldDisplay[] }

type FieldPairs = [key: string, name: string][];

const blockDisplay = (name: string, description: string, fields: FieldPairs): LabelBlockDisplay =>
  ({ name, description, fields: fields.map(([key, fieldName]) => ({ key, name: fieldName })) });

/**
 * Diccionario sin prototipo: un id que el catálogo no conoce (un bloque de un backend más nuevo,
 * o «constructor») da `undefined`, así el editor puede no listarlo sin comprobar `hasOwnProperty`.
 */
const byId = (entries: Record<string, LabelBlockDisplay>): Record<string, LabelBlockDisplay> =>
  Object.assign(Object.create(null) as Record<string, LabelBlockDisplay>, entries);

const customBlock = (): LabelBlockDisplay => blockDisplay("Campos propios", "Textos fijos que agrega el negocio", []);

/**
 * Nombres de contratos §2, en el orden por defecto. Sin defaults. La adenda de la auditoría (punto 4) suma, en el orden
 * de `LABEL_CATALOG` de ms-courier: `ident.entrega` (después de `fecha`), `cliente.referencia` y `dest.referencia`
 * (después de `direccion`).
 */
export const LABEL_BLOCK_CATALOG: Record<LabelTipo, Record<string, LabelBlockDisplay>> = {
  picking: byId({
    cab: blockDisplay("Encabezado", "Logo y nombre de la tienda del pedido", [["logo", "Logo"], ["nombre", "Nombre"], ["razon", "Razón social y RUC"]]),
    ident: blockDisplay("Identificación", "Para escanear y cambiar de estado", [
      ["qr", "QR"], ["barras", "Código de barras"], ["numero", "Nº de pedido"], ["fecha", "Fecha de creación"],
      ["entrega", "Entrega programada"], ["estado", "Estado"],
    ]),
    cobro: blockDisplay("Banda de cobro", "Monto que el courier debe cobrar", [["monto", "Monto por cobrar"], ["metodo", "Método de pago"], ["adelanto", "Adelanto descontado"]]),
    cliente: blockDisplay("Cliente", "Datos de contacto y destino", [
      ["nombre", "Nombre"], ["telefono", "Teléfono"], ["dni", "DNI"], ["direccion", "Dirección o agencia"], ["referencia", "Referencia"],
      ["ubicacion", "Distrito / provincia / depto."], ["canal", "Canal de venta"],
    ]),
    envio: blockDisplay("Envío", "Cómo y desde dónde sale", [
      ["courier", "Courier"], ["modalidad", "Modalidad"], ["almacen", "Almacén"], ["tracking", "Tracking"],
      ["oficina", "Oficina"], ["codigo", "Código de envío"], ["clave", "Clave de retiro"],
    ]),
    prod: blockDisplay("Productos a preparar", "Lista de picking", [
      ["check", "Casilla ✓"], ["cantidad", "Cantidad"], ["variante", "Variante"], ["sku", "SKU"], ["precio", "Precio"],
      ["resumen", "Total de ítems y unidades"], ["series", "IMEI / serie"],
    ]),
    tot: blockDisplay("Totales", "Desglose del pedido", [
      ["sub", "Productos"], ["desc", "Descuento"], ["envio", "Envío"], ["igv", "IGV"], ["total", "Total"],
      ["adelanto", "Adelanto pagado"], ["cobrar", "Por cobrar"],
    ]),
    nota: blockDisplay("Nota del pedido", "Lo que el vendedor escribió en el pedido", [["nota", "Nota"]]),
    custom: customBlock(),
  }),
  despacho: byId({
    rem: blockDisplay("Remitente", "Quién envía", [
      ["logo", "Logo"], ["nombre", "Nombre"], ["razon", "Razón social"], ["direccion", "Dirección"], ["telefono", "Teléfono"],
    ]),
    cour: blockDisplay("Courier y zona", "Para clasificar en el almacén del courier", [
      ["courier", "Courier"], ["modalidad", "Modalidad"], ["zona", "Zona (Lima / Provincias)"],
      ["oficina", "Oficina"], ["codigo", "Código de envío"], ["clave", "Clave de retiro"],
    ]),
    dest: blockDisplay("Destinatario", "Quién recibe", [
      ["nombre", "Nombre"], ["dni", "DNI"], ["telefono", "Teléfono"], ["direccion", "Dirección o agencia"], ["referencia", "Referencia"],
      ["ubicacion", "Distrito / provincia / depto."],
    ]),
    cobro: blockDisplay("Cobro", "Visible para el courier y para quien vea el paquete", [["monto", "Monto por cobrar"], ["metodo", "Método de pago"]]),
    ident: blockDisplay("Identificación", "Pedido y guía", [
      ["qr", "QR"], ["barras", "Código de barras"], ["numero", "Nº de pedido"], ["guia", "Nº de guía"],
      ["items", "Cantidad de ítems"], ["tracking", "Tracking"], ["tracking_grande", "Tracking grande"],
    ]),
    pie: blockDisplay("Pie", "Firma y seguimiento", [["powip", "Generado por POWIP"], ["seguimiento", "Link de seguimiento"]]),
    custom: customBlock(),
  }),
};

/** Orden y bajada de los tamaños fijos (mockup `SIZES.d`). El nombre sale de `sizeName` (F2). */
export const BUILTIN_SIZE_OPTIONS: { key: BuiltinSize; hint: string }[] = [
  { key: "10x10", hint: "Térmica cuadrada" },
  { key: "10x15", hint: "Térmica estándar courier" },
  { key: "t80", hint: "Impresora de tickets" },
  { key: "a4", hint: "Impresora normal, varias por hoja" },
];
