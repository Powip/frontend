/**
 * Pedidos por llamada a «enviar a Shalom». Cada registro tarda varios segundos: con 40 pedidos en
 * una sola llamada la conexión se cortaba a los 5 minutos y parecía que había fallado todo.
 */
export const SHALOM_SEND_GROUP_SIZE = 5;

const NOT_SENT_THROTTLED =
  "No se envió: Shalom está limitando los registros. Espera unos minutos y vuelve a enviar la guía.";
const NOT_SENT_AFTER_FAILURE =
  "No se envió porque el grupo anterior no respondió. Vuelve a enviar la guía en unos minutos.";
const GROUP_FAILED = "No se pudo registrar este grupo en Shalom.";

export interface ShalomShipmentError {
  error: string;
  index?: number;
  shipmentInfo?: { recipientDoc?: string; recipientName?: string };
  orderNumber?: string | null;
  /** Pedido de Powip al que pertenece el error (ms-courier lo envía; si no, se deduce). */
  orderId?: string | null;
  /** Shalom respondió que hay demasiadas solicitudes: no conviene seguir mandando. */
  throttled?: boolean;
  /** Este pedido no llegó a enviarse. */
  skipped?: boolean;
}

export interface ShalomRegisteredShipment {
  orderId?: string;
  success?: boolean;
  trackingNumber?: string;
  guideNumber?: string;
  numero_guia?: string;
  recipientName?: string;
  shalomChangedToAereo?: boolean;
  aereoVerificado?: boolean;
  /** El pedido ya tenía guía: no se registró otra. */
  alreadyRegistered?: boolean;
  orderNumber?: string;
  /** La guía ya existía y Powip no guardó su clave de recojo. */
  pickupKeyUnknown?: boolean;
}

export interface ShalomShipmentTracking {
  orderNumber?: string;
  orderCode?: string;
}

interface ShalomSendSummary {
  total: number;
  successful: number;
  failed: number;
  alreadyRegistered: number;
}

/** Respuesta de `POST /shipping-guides/:id/send-to-shalom`. */
export interface ShalomSendResponse {
  summary?: Partial<ShalomSendSummary>;
  data?: ShalomRegisteredShipment[];
  errors?: ShalomShipmentError[];
  trackingData?: Record<string, ShalomShipmentTracking> | null;
}

export interface ShalomSendOutcome {
  summary: ShalomSendSummary;
  data: ShalomRegisteredShipment[];
  errors: ShalomShipmentError[];
  trackingData: Record<string, ShalomShipmentTracking>;
}

interface SendShalomInGroupsOptions {
  orderIds: string[];
  /** Sin argumento = todos los pedidos en una sola llamada. */
  send: (onlyOrderIds?: string[]) => Promise<ShalomSendResponse>;
  onProgress?: (done: number, total: number) => void;
}

function toOutcome(response: ShalomSendResponse, total: number): ShalomSendOutcome {
  const { summary, data, errors, trackingData } = response;
  return {
    summary: {
      total: summary?.total || total,
      successful: summary?.successful || 0,
      failed: summary?.failed || 0,
      alreadyRegistered: summary?.alreadyRegistered || 0,
    },
    data: data ?? [],
    errors: errors ?? [],
    trackingData: trackingData ?? {},
  };
}

/**
 * Manda los pedidos en grupos chicos, uno detrás de otro, y junta los resultados. Deja de mandar
 * si Shalom está limitando o si un grupo se cae; lo que falta queda como error «No se envió».
 * Reenviar después es seguro: los que ya tienen guía no se registran otra vez.
 */
export async function sendShalomInGroups({
  orderIds,
  send,
  onProgress,
}: SendShalomInGroupsOptions): Promise<ShalomSendOutcome> {
  const total = orderIds.length;
  if (total <= SHALOM_SEND_GROUP_SIZE) return toOutcome(await send(), total);

  const outcome = toOutcome({}, total);
  const addFailed = (ids: string[], error: string, extra: Partial<ShalomShipmentError> = {}) => {
    outcome.errors.push(...ids.map((orderId) => ({ orderId, error, ...extra })));
    outcome.summary.failed += ids.length;
  };

  for (let done = 0; done < total; done += SHALOM_SEND_GROUP_SIZE) {
    const group = orderIds.slice(done, done + SHALOM_SEND_GROUP_SIZE);
    const pending = orderIds.slice(done + SHALOM_SEND_GROUP_SIZE);
    onProgress?.(done, total);

    let response: ShalomSendOutcome;
    try {
      response = toOutcome(await send(group), group.length);
    } catch (error) {
      if (done === 0) throw error;
      const message = (error as { response?: { data?: { message?: string } } }).response?.data?.message;
      addFailed(group, message || GROUP_FAILED);
      addFailed(pending, NOT_SENT_AFTER_FAILURE, { skipped: true });
      break;
    }

    outcome.summary.successful += response.summary.successful;
    outcome.summary.failed += response.summary.failed;
    outcome.summary.alreadyRegistered += response.summary.alreadyRegistered;
    outcome.data.push(...response.data);
    outcome.errors.push(
      ...response.errors.map((e) => ({
        ...e,
        orderId: e.orderId ?? (typeof e.index === "number" ? group[e.index] : undefined),
      })),
    );
    Object.assign(outcome.trackingData, response.trackingData);

    if (response.errors.some((e) => e.throttled)) {
      addFailed(pending, NOT_SENT_THROTTLED, { skipped: true });
      break;
    }
  }

  return outcome;
}
