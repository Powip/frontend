import type {
  DespatchAdvice,
  DespatchIdentityDocumentType,
  DespatchTransportMode,
  GreSettings,
} from "../types/despatch-advice.types";
import {
  GRE_MODE,
  GRE_STATUS_LABEL,
  type GreFormState,
  greEmissionBlockReason,
  greErrorMessage,
  greErrorStatus,
  greFieldLabel,
  greFormProblems,
  greLastErrorText,
  greRejectionText,
  isGreEligibleOrderStatus,
  isLiveDespatchAdvice,
} from "./gre-form";

// GRE masivas desde «Detalles de Guía»: una guía de remisión remitente (motivo
// 01) por pedido seleccionado. Cada pedido aporta destinatario, llegada,
// partida e ítems (como en la emisión individual); el transporte, la fecha, el
// peso y los bultos son comunes a todas. Se emite con el mismo POST de la
// emisión individual, de a pocos, y nunca se emite un pedido que ya tiene una
// guía viva (se vuelve a comprobar justo antes de emitir). Funciones puras.

/** Guías que se emiten a la vez. ms-sunat reparte los números de forma atómica. */
export const GRE_BULK_CONCURRENCY = 2;

/** Datos comunes a todas las guías del lote. */
export interface GreBulkCommon {
  sunatProfileId: string;
  transportMode: DespatchTransportMode;
  /** yyyy-mm-dd */
  transferStartDate: string;
  /** Peso bruto por pedido (kg), salvo que la fila tenga el suyo. */
  grossWeightKg: string;
  packageCount: string;
  carrier: { ruc: string; name: string; mtcRegistrationNumber: string };
  vehicle: { plate: string };
  driver: {
    documentType: DespatchIdentityDocumentType;
    documentNumber: string;
    firstName: string;
    familyName: string;
    licenseNumber: string;
  };
}

export function emptyGreBulkCommon(today: string): GreBulkCommon {
  return {
    sunatProfileId: "",
    transportMode: GRE_MODE.PUBLIC,
    transferStartDate: today,
    grossWeightKg: "",
    packageCount: "1",
    carrier: { ruc: "", name: "", mtcRegistrationNumber: "" },
    vehicle: { plate: "" },
    driver: {
      documentType: "1",
      documentNumber: "",
      firstName: "",
      familyName: "",
      licenseNumber: "",
    },
  };
}

/** El formulario del pedido con los datos comunes (y su peso propio, si lo tiene). */
export function applyGreBulkCommon(
  form: GreFormState,
  common: GreBulkCommon,
  weightOverride?: string,
): GreFormState {
  return {
    ...form,
    sunatProfileId: common.sunatProfileId,
    transportMode: common.transportMode,
    transferStartDate: common.transferStartDate,
    grossWeightKg: weightOverride?.trim() ? weightOverride : common.grossWeightKg,
    packageCount: common.packageCount,
    carrier: { ...common.carrier },
    vehicle: { ...common.vehicle },
    driver: { ...common.driver },
  };
}

/** Campos que salen de cada pedido (el resto es común al lote). */
const isOrderPath = (path: string) => /^(recipient|origin|destination|items)(\.|$)/.test(path);

/** Problemas de los datos comunes (los mismos para todas las guías). */
export function greBulkCommonProblems(
  common: GreBulkCommon,
  context: { today: string; issuerRuc: string | null },
  template: GreFormState,
): Record<string, string> {
  const problems = greFormProblems(applyGreBulkCommon(template, common), context);
  return Object.fromEntries(Object.entries(problems).filter(([path]) => !isOrderPath(path)));
}

/** Etiquetas de lo que le falta a un pedido para emitir su guía (vacío = completo). */
export function greBulkOrderMissing(
  form: GreFormState,
  common: GreBulkCommon,
  context: { today: string; issuerRuc: string | null },
  weightOverride?: string,
): string[] {
  const problems = greFormProblems(applyGreBulkCommon(form, common, weightOverride), context);
  const labels = Object.keys(problems)
    .filter(
      (path) => isOrderPath(path) || (path === "grossWeightKg" && Boolean(weightOverride?.trim())),
    )
    .map((path) =>
      path === "destination"
        ? "Llegada igual a la partida"
        : path === "grossWeightKg"
          ? "Peso bruto"
          : greFieldLabel(path),
    );
  return [...new Set(labels)];
}

export type GreBulkSkipCode = "EXISTING" | "STATUS" | "MISSING_DATA" | "LOAD_ERROR" | "BLOCKED";

export type GreBulkPlan =
  | { kind: "ready" }
  | { kind: "skip"; code: GreBulkSkipCode; reason: string };

export interface GreBulkPrepared {
  orderId: string;
  orderNumber: string;
  status: string | null;
  /** null si no se pudo leer el pedido. */
  form: GreFormState | null;
  existing: DespatchAdvice[];
}

const statusText = (status: string) => status.toUpperCase().replace(/_/g, " ").toLowerCase();

export function describeExisting(existing: DespatchAdvice[]): string {
  const live = existing.filter((advice) => isLiveDespatchAdvice(advice.status));
  const list = live
    .map((advice) => `${advice.number} (${GRE_STATUS_LABEL[advice.status].toLowerCase()})`)
    .join(", ");
  return live.length === 1 ? `Ya tiene la guía ${list}.` : `Ya tiene las guías ${list}.`;
}

/**
 * Qué pasará con un pedido del lote. El orden importa: primero lo que no
 * depende de los datos comunes (no se pudo leer, ya tiene guía, estado),
 * después el bloqueo de la empresa (`blockReason`: sin conexión, no
 * habilitada, sin credenciales) y al final los datos que le faltan al propio
 * pedido.
 */
export function planGreBulkOrder(
  prepared: GreBulkPrepared,
  common: GreBulkCommon,
  context: { today: string; issuerRuc: string | null; blockReason: string | null },
  weightOverride?: string,
): GreBulkPlan {
  if (!prepared.form)
    return {
      kind: "skip",
      code: "LOAD_ERROR",
      reason: "No se pudo leer el pedido. Vuelve a intentarlo.",
    };
  if (prepared.existing.some((advice) => isLiveDespatchAdvice(advice.status)))
    return { kind: "skip", code: "EXISTING", reason: describeExisting(prepared.existing) };
  if (!isGreEligibleOrderStatus(prepared.status))
    return {
      kind: "skip",
      code: "STATUS",
      reason: `El pedido está ${statusText(prepared.status ?? "sin estado")}: no corresponde guía de remisión.`,
    };
  if (context.blockReason) return { kind: "skip", code: "BLOCKED", reason: context.blockReason };
  const missing = greBulkOrderMissing(prepared.form, common, context, weightOverride);
  if (missing.length)
    return { kind: "skip", code: "MISSING_DATA", reason: `Faltan datos: ${missing.join(", ")}.` };
  return { kind: "ready" };
}

/** Por qué el RUC elegido no puede emitir ahora (o `null`). Incluye el bloqueo de la empresa. */
export function greBulkBlockReason(
  settings: GreSettings | null | undefined,
  sunatProfileId: string,
): string | null {
  const company = greEmissionBlockReason(settings);
  if (company) return company;
  const profile = settings?.profiles.find((item) => item.sunatProfileId === sunatProfileId);
  if (!profile) return null;
  if (!profile.isActive) return "El RUC elegido está inactivo y no puede emitir.";
  if (!profile.configured)
    return "Este RUC no tiene credenciales GRE: cárgalas en Facturación › Certificado Digital o elige otro.";
  if (profile.seriesBrake)
    return `La serie ${profile.seriesBrake.series} está frenada (SUNAT respondió ${profile.seriesBrake.sunatCode}). Revisa en Facturación › Certificado Digital › Credenciales GRE el próximo número libre.`;
  return null;
}

/* ---------------------------------------------------------------------------
   Resultado por fila
--------------------------------------------------------------------------- */

export type GreBulkOutcome = "issued" | "pending" | "error" | "skipped";

export interface GreBulkResult {
  outcome: GreBulkOutcome;
  /** Texto corto de la fila. */
  label: string;
  detail?: string;
  advice?: DespatchAdvice;
  /** Se puede volver a intentar sin riesgo (no hubo guía o falló antes de pedir número). */
  retryable: boolean;
}

/**
 * Lo que devolvió ms-sunat. 201 no es «emitida» por sí solo: PENDING es una
 * guía numerada que no llegó a SUNAT y REJECTED es una guía rechazada.
 */
export function greBulkResultFromAdvice(advice: DespatchAdvice): GreBulkResult {
  switch (advice.status) {
    case "ACCEPTED":
    case "ACCEPTED_WITH_OBSERVATION":
      return {
        outcome: "issued",
        label: `Emitida ${advice.number}`,
        detail: GRE_STATUS_LABEL[advice.status],
        advice,
        retryable: false,
      };
    case "SENT":
      return {
        outcome: "issued",
        label: `Emitida ${advice.number}`,
        detail: "Enviada a SUNAT, esperando su respuesta.",
        advice,
        retryable: false,
      };
    case "PENDING":
      return {
        outcome: "pending",
        label: `${advice.number} pendiente de envío`,
        detail: `${greLastErrorText(advice.lastError) ?? "SUNAT todavía no la recibió."} Reenvíala desde Facturación › Guías de remisión.`,
        advice,
        retryable: false,
      };
    case "REJECTED":
      return {
        outcome: "error",
        label: `SUNAT rechazó ${advice.number}`,
        detail: `${greRejectionText(advice.sunatCode, advice.sunatDescription).replace(/\.$/, "")}. Corrige el pedido y emítela desde el pedido.`,
        advice,
        retryable: false,
      };
    default:
      return { outcome: "error", label: "Estado desconocido", advice, retryable: false };
  }
}

export function greBulkResultFromError(error: unknown): GreBulkResult {
  return {
    outcome: "error",
    label: "No se emitió",
    detail: greErrorMessage(error, "No se pudo emitir la guía. Inténtalo de nuevo."),
    retryable: true,
  };
}

const STOP_CODES = new Set([
  "GRE_NO_HABILITADA",
  "GRE_CREDENTIALS_NOT_CONFIGURED",
  "GRE_CREDENTIALS_NOT_FOUND",
  "GRE_SERIE_FRENADA",
  "SUNAT_PROFILE_NOT_FOUND",
  "SUNAT_DEFAULT_PROFILE_NOT_FOUND",
  "SUNAT_PROFILE_INACTIVE",
  "DESPATCH_ADVICE_CERTIFICATE_UNUSABLE",
]);

/** Errores que fallarían igual en todas las guías siguientes: se detiene el lote. */
export function greBulkShouldStop(error: unknown): boolean {
  const code = (error as { response?: { data?: { code?: string } } } | null)?.response?.data?.code;
  const status = greErrorStatus(error);
  return (code !== undefined && STOP_CODES.has(code)) || status === 401 || status === 403;
}

/** Un rechazo 1033 frena la serie en ms-sunat: las demás guías fallarían. */
export function greBulkAdviceStops(advice: DespatchAdvice): boolean {
  if (advice.status !== "REJECTED") return false;
  const code = advice.sunatCode ? /(\d+)\s*$/.exec(advice.sunatCode)?.[1] : undefined;
  return (
    code === "1033" ||
    /registrado previamente|informado anteriormente/i.test(advice.sunatDescription ?? "")
  );
}

/**
 * Corre `worker` sobre `items` con a lo sumo `limit` a la vez. Si `shouldStop`
 * se vuelve true no se empieza ningún ítem más; los que quedan se devuelven.
 */
export async function runGreBulkQueue<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
  shouldStop: () => boolean = () => false,
): Promise<T[]> {
  let next = 0;
  const lanes = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length && !shouldStop()) {
      const item = items[next];
      next += 1;
      await worker(item);
    }
  });
  await Promise.all(lanes);
  return items.slice(next);
}
