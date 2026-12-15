/**
 * FEAT-37 T6-2b — datos de ejemplo de Adquisición (copiados de `buildAdquisicion` y `WPAYS` del mockup): los pagos que
 * llegan solos por la web y la conversión de la web, que Powip todavía no mide (la cola de Activación no distingue el
 * origen web). Todo se pinta con «Datos de ejemplo» y se oculta con `NEXT_PUBLIC_SUPERADMIN_EJEMPLOS=off`. Cambios contra el
 * mockup (§5.5): solo negocios genéricos (Kunca, Livii, Tech Store, Moda Express, Casa Verde, Demo SAC). Los textos, los
 * montos y los conteos van escritos: acá no se calcula nada.
 *
 * El Rendimiento por SDR y las Demos agendadas del mockup NO viven acá: son reales (`salesperson_breakdown` del resumen del
 * CRM y los leads con `next_demo_date`), así que no llevan personas de ejemplo.
 */

/** «Pagos web hoy»: los pagos de la tabla de abajo que todavía están «Sin confirmar» (escrito, no contado). */
export const PAGOS_WEB_HOY_EJEMPLO = 2;

/** «Conversión web» (demo → pago): el valor y la variación van escritos como en el mockup. */
export const CONVERSION_WEB_EJEMPLO = { valor: "31 %", variacion: "8 %" } as const;

export type EstadoOnboardingEjemplo = "sin_confirmar" | "onboarding" | "listo";

export interface PagoWebEjemplo {
  id: number;
  negocio: string;
  plan: string;
  monto: number;
  /** Cuándo pagó, como lo dice el mockup («Hoy 09:12»). */
  pago: string;
  estado: EstadoOnboardingEjemplo;
}

/** «Pagos web (self-serve)»: clientes que pagaron solos por la web y todavía no son una Empresa. */
export const PAGOS_WEB_EJEMPLO: readonly PagoWebEjemplo[] = [
  { id: 1, negocio: "Kunca", plan: "Scale", monto: 269, pago: "Hoy 09:12", estado: "sin_confirmar" },
  { id: 2, negocio: "Livii", plan: "Pro", monto: 189, pago: "Hoy 08:40", estado: "sin_confirmar" },
  { id: 3, negocio: "Moda Express", plan: "Basic", monto: 99, pago: "Ayer 22:15", estado: "onboarding" },
  { id: 4, negocio: "Casa Verde", plan: "Pro", monto: 189, pago: "Ayer 18:03", estado: "listo" },
];

/** Cómo se dice cada estado de onboarding y el tono de su pastilla. */
export const ONBOARDING_EJEMPLO: Record<EstadoOnboardingEjemplo, { texto: string; tono: "bad" | "warn" | "ok" }> = {
  sin_confirmar: { texto: "Sin confirmar", tono: "bad" },
  onboarding: { texto: "En onboarding", tono: "warn" },
  listo: { texto: "Listo", tono: "ok" },
};
