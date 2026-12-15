/**
 * FEAT-40 F2 — datos del pedido que se pueden poner en un campo propio o en
 * una variable `{clave}` (contratos §4). Módulo puro.
 *
 * No existe el dato «clave»: la clave de retiro solo sale por el campo
 * `envio.clave` / `cour.clave`, que respeta la regla de pago.
 */
import type { DataFieldKey } from "./types";

/** Claves en el orden de contratos §4 (es también el del selector del editor). */
export const DATA_FIELD_KEYS: readonly DataFieldKey[] = [
  "numero", "fecha", "estado", "tienda", "canal", "cliente", "telefono", "dni", "direccion",
  "distrito", "provincia", "departamento", "courier", "modalidad", "almacen", "guia", "tracking",
  "oficina", "codigo_envio", "metodo", "total", "adelanto", "cobrar", "items", "unidades", "nota",
];

/** Nombre que muestra el editor y que usa un campo propio sin título propio. */
export const DATA_FIELD_NAMES: Record<DataFieldKey, string> = {
  numero: "Nº de pedido",
  fecha: "Fecha de creación",
  estado: "Estado",
  tienda: "Tienda",
  canal: "Canal de venta",
  cliente: "Nombre del cliente",
  telefono: "Teléfono",
  dni: "DNI",
  direccion: "Dirección o agencia",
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
};
