import { shalomSleep } from "./shalomSleep";

/**
 * Pedidos por llamada a «enviar a Shalom». Cada registro tarda varios segundos: con 40 pedidos en
 * una sola llamada la conexión se cortaba a los 5 minutos y parecía que había fallado todo.
 */
export const SHALOM_SEND_GROUP_SIZE = 5;

/**
 * Pausa entre grupos para no llegar al freno. Sin pausa salieron ~15 guías por minuto y Shalom frenó
 * en la 31; con 10 s quedan cerca de 10 por minuto. Shalom no publica su límite: es una estimación.
 */
export const SHALOM_GROUP_PAUSE_MS = 10_000;
/** Pausa entre grupos cuando Shalom ya frenó una vez en este envío. */
export const SHALOM_SLOW_GROUP_PAUSE_MS = 20_000;
/** Esperas crecientes cuando Shalom frena. `Retry-After` manda en la primera y nunca se acorta. */
export const SHALOM_THROTTLE_WAITS_MS = [60_000, 120_000, 240_000, 480_000];
/** Tope de esperas en un mismo envío (además de las 4 seguidas sin ninguna guía nueva). */
export const SHALOM_MAX_TOTAL_WAITS = 10;
const MIN_WAIT_MS = 5_000;
const MAX_WAIT_MS = 30 * 60_000;

const NOT_SENT_GAVE_UP =
  "No se envió: Shalom siguió pidiendo esperar. Vuelve a enviar la guía más tarde.";
const NOT_SENT_CANCELLED = "No se envió: detuviste el envío.";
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
  /** Con seguridad no se creó guía: se puede reintentar solo. */
  retrySafe?: boolean;
  /** No se sabe si Shalom creó la guía: nunca se reintenta solo. */
  outcomeUnknown?: boolean;
  /** Espera que pidió Shalom, si la mandó. */
  retryAfterMs?: number;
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

export interface ShalomThrottleWaitState {
  /** Momento (epoch ms) en que se vuelve a intentar. */
  resumeAt: number;
  done: number;
  total: number;
  pending: number;
}

interface SendShalomInGroupsOptions {
  orderIds: string[];
  send: (onlyOrderIds: string[]) => Promise<ShalomSendResponse>;
  onProgress?: (done: number, total: number) => void;
  /** Se llama al empezar a esperar por el freno de Shalom y con `null` al terminar. */
  onWait?: (wait: ShalomThrottleWaitState | null) => void;
  /** Detiene el envío: el grupo en vuelo termina y no se mandan más. */
  signal?: AbortSignal;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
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

const throttleWaitMs = (previousWaits: number, retryAfterMs?: number) => {
  const step = SHALOM_THROTTLE_WAITS_MS[Math.min(previousWaits, SHALOM_THROTTLE_WAITS_MS.length - 1)];
  const wait =
    retryAfterMs === undefined ? step : previousWaits === 0 ? retryAfterMs : Math.max(retryAfterMs, step);
  return Math.min(Math.max(wait, MIN_WAIT_MS), MAX_WAIT_MS);
};

/**
 * Manda los pedidos en grupos chicos, uno detrás de otro, y junta los resultados. Si Shalom frena,
 * espera y sigue solo con lo que con seguridad no creó guía; lo dudoso queda como error. Si un grupo
 * se cae, no sigue: lo que falta queda como error «No se envió».
 */
export async function sendShalomInGroups({
  orderIds,
  send,
  onProgress,
  onWait,
  signal,
  sleep = shalomSleep,
}: SendShalomInGroupsOptions): Promise<ShalomSendOutcome> {
  const total = orderIds.length;
  const outcome = toOutcome({}, total);
  const addFailed = (ids: string[], error: string, extra: Partial<ShalomShipmentError> = {}) => {
    outcome.errors.push(...ids.map((orderId) => ({ orderId, error, ...extra })));
    outcome.summary.failed += ids.length;
  };

  const queue = [...orderIds];
  let responded = false;
  let throttledOnce = false;
  let waitsWithoutProgress = 0;
  let totalWaits = 0;

  while (queue.length > 0) {
    if (signal?.aborted) {
      addFailed(queue.splice(0), NOT_SENT_CANCELLED, { skipped: true });
      break;
    }
    const group = queue.splice(0, SHALOM_SEND_GROUP_SIZE);
    if (total > SHALOM_SEND_GROUP_SIZE) onProgress?.(total - queue.length - group.length, total);

    let response: ShalomSendOutcome;
    try {
      response = toOutcome(await send(group), group.length);
    } catch (error) {
      if (!responded) throw error;
      const message = (error as { response?: { data?: { message?: string } } }).response?.data?.message;
      addFailed(group, message || GROUP_FAILED);
      addFailed(queue.splice(0), NOT_SENT_AFTER_FAILURE, { skipped: true });
      break;
    }
    responded = true;

    const errors: ShalomShipmentError[] = response.errors.map((e) => ({
      ...e,
      orderId: e.orderId ?? (typeof e.index === "number" ? group[e.index] : undefined),
    }));
    const retryIds: string[] = [];
    const finalErrors = errors.filter((e) => {
      const retry =
        e.throttled && (e.retrySafe || e.skipped) && !e.outcomeUnknown && !!e.orderId && group.includes(e.orderId);
      if (retry) retryIds.push(e.orderId as string);
      return !retry;
    });

    outcome.summary.successful += response.summary.successful;
    outcome.summary.failed += Math.max(0, response.summary.failed - retryIds.length);
    outcome.summary.alreadyRegistered += response.summary.alreadyRegistered;
    outcome.data.push(...response.data);
    outcome.errors.push(...finalErrors);
    Object.assign(outcome.trackingData, response.trackingData);
    queue.unshift(...retryIds);

    if (queue.length === 0 || signal?.aborted) continue;

    if (!errors.some((e) => e.throttled)) {
      await sleep(throttledOnce ? SHALOM_SLOW_GROUP_PAUSE_MS : SHALOM_GROUP_PAUSE_MS, signal);
      continue;
    }

    throttledOnce = true;
    if (response.summary.successful > response.summary.alreadyRegistered) waitsWithoutProgress = 0;
    if (waitsWithoutProgress >= SHALOM_THROTTLE_WAITS_MS.length || totalWaits >= SHALOM_MAX_TOTAL_WAITS) {
      addFailed(queue.splice(0), NOT_SENT_GAVE_UP, { skipped: true, throttled: true });
      break;
    }
    const asked = errors.flatMap((e) => (typeof e.retryAfterMs === "number" ? [e.retryAfterMs] : []));
    const waitMs = throttleWaitMs(waitsWithoutProgress, asked.length ? Math.max(...asked) : undefined);
    waitsWithoutProgress += 1;
    totalWaits += 1;
    onWait?.({ resumeAt: Date.now() + waitMs, done: total - queue.length, total, pending: queue.length });
    await sleep(waitMs, signal);
    onWait?.(null);
  }

  return outcome;
}
