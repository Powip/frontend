/**
 * FEAT-40 F2 — datos del pedido que se pueden poner en un campo propio o en
 * una variable `{clave}` (contratos §4). Módulo puro.
 *
 * No existe el dato «clave»: la clave de retiro solo sale por el campo
 * `envio.clave` / `cour.clave`, que respeta la regla de pago.
 */
import { orderLabelStatus } from "@/utils/orderLabelFormat";
import type { LabelRenderOrder } from "./enrich";
import { addressText, hasText, isStorePickup, modalidadText, money, paymentMethodName, salesChannelName } from "./format";
import type { DataFieldKey } from "./types";

/**
 * Claves en el orden de contratos §4 (es también el del selector del editor), con `entrega` y `referencia` de la adenda
 * de la auditoría (punto 6): el mismo orden que `DATA_FIELD_KEYS` de ms-courier.
 */
export const DATA_FIELD_KEYS: readonly DataFieldKey[] = [
  "numero", "fecha", "entrega", "estado", "tienda", "canal", "cliente", "telefono", "dni", "direccion", "referencia",
  "distrito", "provincia", "departamento", "courier", "modalidad", "almacen", "guia", "tracking",
  "oficina", "codigo_envio", "metodo", "total", "adelanto", "cobrar", "items", "unidades", "nota", "asesora",
];

/** Nombre que muestra el editor y que usa un campo propio sin título propio. */
export const DATA_FIELD_NAMES: Record<DataFieldKey, string> = {
  numero: "Nº de pedido",
  fecha: "Fecha de creación",
  entrega: "Fecha de entrega",
  estado: "Estado",
  tienda: "Tienda",
  canal: "Canal de venta",
  cliente: "Nombre del cliente",
  telefono: "Teléfono",
  dni: "DNI",
  direccion: "Dirección o agencia",
  referencia: "Referencia de la dirección",
  distrito: "Distrito",
  provincia: "Provincia",
  departamento: "Departamento",
  courier: "Courier",
  modalidad: "Modalidad de envío",
  almacen: "Almacén",
  guia: "Nº de guía",
  tracking: "Tracking",
  oficina: "Oficina",
  codigo_envio: "Código de envío",
  metodo: "Método de pago",
  total: "Total del pedido",
  adelanto: "Adelanto pagado",
  cobrar: "Monto por cobrar",
  items: "Cantidad de ítems",
  unidades: "Cantidad de unidades",
  nota: "Nota del pedido",
  asesora: "Asesora",
};

/** Texto recortado; nulo, vacío o algo que no es texto → "". */
const str = (value: string | null | undefined): string => (hasText(value) ? value.trim() : "");

/** Cantidad entera; si no es un número → "". */
const count = (n: number): string => (Number.isFinite(n) ? String(Math.trunc(n)) : "");

/**
 * Lo que imprime la etiqueta para el dato `key` del pedido (contratos §4 y §8): lo usan los campos propios
 * de tipo «dato», las variables `{clave}` de los textos y la ayuda del editor. Vacío o ausente → "".
 * Los montos salen formateados (`S/ 199.00`); el adelanto solo si hubo uno. No hay dato «clave». Canal y medio de pago
 * salen con su nombre («WhatsApp», «Yape»); un retiro en tienda no tiene dirección ni referencia.
 */
export function dataFieldValue(key: DataFieldKey, order: LabelRenderOrder): string {
  switch (key) {
    case "numero": return str(order.numero);
    case "fecha": return str(order.fecha);
    case "entrega": return str(order.entrega);
    case "estado": return orderLabelStatus(str(order.estado));
    case "tienda": return str(order.tienda?.nombre);
    case "canal": return salesChannelName(order.canal) ?? "";
    case "cliente": return str(order.cliente?.nombre);
    case "telefono": return str(order.cliente?.telefono);
    case "dni": return str(order.cliente?.dni);
    case "direccion": return addressText(order) ?? "";
    case "referencia": return isStorePickup(order) ? "" : str(order.referencia);
    case "distrito": return str(order.distrito);
    case "provincia": return str(order.provincia);
    case "departamento": return str(order.departamento);
    case "courier": return str(order.courier);
    case "modalidad": return modalidadText(order);
    case "almacen": return str(order.almacen);
    case "guia": return str(order.guia);
    case "tracking": return str(order.tracking);
    case "oficina": return str(order.oficina);
    case "codigo_envio": return str(order.codigo_envio);
    case "metodo": return paymentMethodName(order.metodo_pago) ?? "";
    case "total": return money(order.montos.total);
    case "adelanto": return order.montos.adelanto > 0 ? money(order.montos.adelanto) : "";
    case "cobrar": return money(Math.max(0, order.montos.por_cobrar));
    case "items": return count(order.items.length);
    case "unidades": return count(order.unidades);
    case "nota": return str(order.nota);
    case "asesora": return str(order.asesora);
    default: return "";
  }
}
