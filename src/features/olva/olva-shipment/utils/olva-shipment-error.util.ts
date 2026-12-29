import { getOlvaErrorMessage } from "../../shared/utils/olva-error.util";
import { OLVA_SHIPMENT_ERROR_CODES } from "../constants/olva-shipment-error-codes.constants";
import { OLVA_PACKAGE_CATEGORY_REQUIRED_MESSAGE } from "./olva-package-category.util";

const DESTINATION_NOT_SERVED_MESSAGE = "Olva ya no atiende ese destino. Elige otro.";

export const OLVA_SHIPMENT_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  [OLVA_SHIPMENT_ERROR_CODES.ALREADY_EXISTS]: "Este pedido ya tiene un envío de Olva activo.",
  [OLVA_SHIPMENT_ERROR_CODES.ORIGIN_NOT_FOUND]:
    "La sede de origen no existe en Olva. Elige otra e intenta de nuevo.",
  [OLVA_SHIPMENT_ERROR_CODES.ORIGIN_DOES_NOT_ACCEPT_PAYMENT]:
    "La sede de origen no acepta esa forma de pago. Elige otra forma de pago.",
  [OLVA_SHIPMENT_ERROR_CODES.DESTINATION_UBIGEO_NOT_FOUND]: DESTINATION_NOT_SERVED_MESSAGE,
  [OLVA_SHIPMENT_ERROR_CODES.DESTINATION_AGENCY_NOT_FOUND]: DESTINATION_NOT_SERVED_MESSAGE,
  [OLVA_SHIPMENT_ERROR_CODES.PAYMENT_PROVIDER_UNAVAILABLE]:
    "PagoEfectivo no está disponible en este momento. Intenta de nuevo en unos minutos; si es recojo en agencia, también puedes elegir otra forma de pago.",
  [OLVA_SHIPMENT_ERROR_CODES.PACKAGE_CATEGORY_REQUIRED]: `${OLVA_PACKAGE_CATEGORY_REQUIRED_MESSAGE}.`,
  [OLVA_SHIPMENT_ERROR_CODES.ORDER_NOT_FOUND]: "El pedido no existe en Powip.",
  [OLVA_SHIPMENT_ERROR_CODES.ORDER_NOT_DISPATCHABLE]:
    "El pedido no se puede despachar en su estado actual.",
  [OLVA_SHIPMENT_ERROR_CODES.ORDER_NOT_VERIFIED]:
    "No pudimos verificar el pedido. Intenta de nuevo en unos minutos.",
  [OLVA_SHIPMENT_ERROR_CODES.NOT_RETRYABLE]:
    "Este envío ya no está esperando a Olva: actualiza la lista.",
  [OLVA_SHIPMENT_ERROR_CODES.MANUAL_REVIEW]:
    "Olva no confirmó este envío. Antes de reintentar, pide a soporte de Powip que revise en Olva si la guía ya existe: reintentar sin revisarlo puede generar una segunda guía.",
  // REJECTED_BY_OLVA has no fixed text on purpose: its `message` already carries Olva's own
  // reason ("reason: detail"), and a generic sentence here would hide it from the user
};

/** Message for any error of a shipment call: shipment codes first, then the generic Olva ones. */
export function getOlvaShipmentErrorMessage(error: unknown): string {
  return getOlvaErrorMessage(error, OLVA_SHIPMENT_ERROR_MESSAGES);
}
