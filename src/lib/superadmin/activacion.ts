// FEAT-37 T5-3 — Activación: nombres y etiquetas de lo que calcula ms-subscription (`admin/onboarding`). Nada se deduce
// acá: los pasos, el estado, los días y las alertas llegan armados; esto solo les pone nombre.
import { CON_PLAN } from "./model";
import type {
  AdminOnboarding,
  EstadoActivacion,
  EstadoPaso,
  FilaActivacion,
  FuenteActivacion,
  InsightsAlert,
  PasoActivacion,
  PasoChecklist,
} from "./types";

type Tono = "ok" | "warn" | "bad" | "info" | "neutro";

/** Los estados de la cola, en el orden del checklist. */
export const ESTADOS_COLA: EstadoActivacion[] = ["PAYMENT", "ACCOUNT", "INTEGRATION", "TRAINING", "READY"];

/**
 * Cuántos hay en la cola de Activación (los estados de `ESTADOS_COLA`), con los conteos que manda el servidor. Es el
 * «En activación» de Altas y del embudo del Dashboard; un estado que no vino cuenta 0.
 */
export function enActivacion(counts: AdminOnboarding["counts"]): number {
  return ESTADOS_COLA.reduce((suma, e) => suma + (counts[e] ?? 0), 0);
}

export const ESTADO_ACTIVACION: Record<EstadoActivacion, { texto: string; tono: Tono }> = {
  PAYMENT: { texto: "Pendiente de pago", tono: "warn" },
  ACCOUNT: { texto: "Cuenta", tono: "warn" },
  INTEGRATION: { texto: "Integración", tono: "warn" },
  TRAINING: { texto: "Capacitación", tono: "warn" },
  READY: { texto: "Lista para activar", tono: "info" },
  ACTIVE: { texto: "Activa", tono: "ok" },
  DISCARDED: { texto: "Descartada", tono: "neutro" },
  LEGACY: { texto: "Activo antes del checklist", tono: "ok" },
  OLD_UNPAID: { texto: "Registrado sin pagar (viejo)", tono: "neutro" },
};

export const NOMBRE_PASO: Record<PasoChecklist, string> = {
  PAYMENT: "Pago",
  ACCOUNT: "Cuenta",
  INTEGRATION: "Integración",
  TRAINING: "Capacitación",
};

/** Los cuatro pasos de una fila, en orden, con su nombre. */
export function pasosDe(fila: FilaActivacion): { clave: PasoChecklist; nombre: string; paso: PasoActivacion }[] {
  return [
    { clave: "PAYMENT", nombre: NOMBRE_PASO.PAYMENT, paso: fila.steps.payment },
    { clave: "ACCOUNT", nombre: NOMBRE_PASO.ACCOUNT, paso: fila.steps.account },
    { clave: "INTEGRATION", nombre: NOMBRE_PASO.INTEGRATION, paso: fila.steps.integration },
    { clave: "TRAINING", nombre: NOMBRE_PASO.TRAINING, paso: fila.steps.training },
  ];
}

/** El ícono y su texto para lectores de pantalla. «Sin datos» no es «falta»: la fuente no respondió. */
export const ICONO_PASO: Record<EstadoPaso, { icono: string; texto: string; tono: Tono }> = {
  DONE: { icono: "✓", texto: "Hecho", tono: "ok" },
  PENDING: { icono: "○", texto: "Falta", tono: "warn" },
  NO_DATA: { icono: "?", texto: "Sin datos", tono: "neutro" },
};

/** «Pago», «Pago y Cuenta», «Pago, Cuenta y Capacitación». */
export function enLista(textos: string[]): string {
  if (textos.length <= 1) return textos[0] ?? "";
  return `${textos.slice(0, -1).join(", ")} y ${textos[textos.length - 1]}`;
}

/** Los nombres de los pasos que faltan; un código que este panel no conoce se muestra tal cual. */
export function nombresDePasos(pasos: unknown): string[] {
  if (!Array.isArray(pasos)) return [];
  return pasos.filter((p): p is string => typeof p === "string").map((p) => NOMBRE_PASO[p as PasoChecklist] ?? p);
}

/** Por qué «Activar» está deshabilitado; null si no falta nada. */
export function motivoSinActivar(fila: FilaActivacion): string | null {
  if (fila.state === "DISCARDED") return "Está descartada: no se puede activar.";
  if (fila.state === "ACTIVE") return null;
  const faltan = nombresDePasos(fila.missing);
  return faltan.length > 0 ? `Para activar falta: ${enLista(faltan)}.` : null;
}

/** Cómo se nombra cada fuente de la Activación y qué paso queda «sin datos» sin ella. */
export const FUENTES_ACTIVACION: Record<FuenteActivacion, string> = {
  subscriptions: "suscripciones",
  companies: "empresas",
  users: "usuarios",
  onboardingUsers: "ingresos y links de las cuentas",
  integrations: "integraciones",
  sunat: "comprobantes de SUNAT",
};

/**
 * El nombre que se muestra: la empresa (la que manda el backend o, si no la manda, la de las filas de insights), si no el
 * dueño, si no su correo. Sin nada, el comienzo del id.
 */
export function nombreDeFila(fila: FilaActivacion, empresaDeInsights?: string | null): string {
  return (
    fila.companyName?.trim() ||
    empresaDeInsights?.trim() ||
    fila.name?.trim() ||
    fila.email?.trim() ||
    `Usuario ${fila.userId.slice(0, 8)}`
  );
}

/**
 * El alta que se retoma desde Altas: «empresa» si tiene plan y le falta la empresa; «cuenta» si se registró y nunca tuvo
 * plan (paga por fuera); null en el resto (se sigue desde la ficha). Lo decide el paso «Cuenta» que manda el backend.
 */
export function altaPendiente(fila: FilaActivacion): "empresa" | "cuenta" | null {
  if (fila.steps.account.code !== "NO_COMPANY") return null;
  if (fila.clientState && CON_PLAN.includes(fila.clientState)) return "empresa";
  if (fila.clientState === null || fila.clientState === "NEVER_PAID") return "cuenta";
  return null;
}

/** El enlace del aviso del Resumen: Altas con el filtro «Fuera de plazo». */
export const HREF_FUERA_DE_PLAZO = "/superadmin/altas?filtro=fuera-de-plazo";

/** «N altas fuera de plazo» para «Qué atender hoy», con el número que manda el backend (`outOfTime`); null si es 0. */
export function avisoActivacion(cola: AdminOnboarding | undefined): InsightsAlert | null {
  const n = cola?.outOfTime ?? 0;
  if (n <= 0) return null;
  return {
    id: "altas-fuera-de-plazo",
    tone: "warn",
    text: n === 1 ? "1 alta fuera de plazo" : `${n} altas fuera de plazo`,
    href: HREF_FUERA_DE_PLAZO,
    count: n,
    amount: null,
  };
}
