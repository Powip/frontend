import { shalomSleep } from "./shalomSleep";

/** Margen antes de la primera consulta, entre consultas y antes de la segunda vuelta. */
export const MODALITY_FIRST_DELAY_MS = 30_000;
export const MODALITY_STEP_MS = 15_000;
/** El backend solo vuelve a consultar una misma guía cada 2 minutos. */
export const MODALITY_RETRY_DELAY_MS = 125_000;

export interface ShalomModalityItem {
  orderId: string;
  orderNumber: string;
  orderCode: string;
}

interface ConfirmShalomModalityOptions {
  items: ShalomModalityItem[];
  /** Respuesta de `POST /shalom/track` de una guía. */
  track: (item: ShalomModalityItem) => Promise<unknown>;
  onConfirmed: (orderId: string, aereo: boolean) => void;
  signal: AbortSignal;
}

const readAereo = (response: unknown): boolean | undefined => {
  const aereo = (response as { search?: { data?: { aereo?: unknown } } } | null)?.search?.data?.aereo;
  return typeof aereo === "boolean" ? aereo : undefined;
};

/**
 * Confirma después, de a una y sin apuro, la modalidad que Shalom no dejó verificar al registrar.
 * Solo consulta el rastreo: nunca registra. Como mucho dos vueltas.
 */
export async function confirmShalomModality({
  items,
  track,
  onConfirmed,
  signal,
}: ConfirmShalomModalityOptions): Promise<void> {
  let pending = items;
  for (const delay of [MODALITY_FIRST_DELAY_MS, MODALITY_RETRY_DELAY_MS]) {
    if (pending.length === 0) return;
    await shalomSleep(delay, signal);
    const failed: ShalomModalityItem[] = [];
    for (const [i, item] of pending.entries()) {
      if (i > 0) await shalomSleep(MODALITY_STEP_MS, signal);
      if (signal.aborted) return;
      try {
        const aereo = readAereo(await track(item));
        if (signal.aborted) return;
        if (aereo === undefined) failed.push(item);
        else onConfirmed(item.orderId, aereo);
      } catch {
        failed.push(item);
      }
    }
    pending = failed;
  }
}
