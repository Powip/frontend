/**
 * FEAT-37 T6-2a — lo que el Dashboard del superadmin arma con lo que ya llegó del servidor. Solo cuenta filas (empresas que
 * declararon un canal en el cuestionario), ordena, corta y pone nombre: no calcula plata, porcentajes ni estados. El riesgo
 * de cada fila, los conteos del CRM y los de la cola de Activación vienen hechos.
 */
import { SALES_CHANNEL_OPTIONS } from "@/lib/onboardingQuestions";
import { enActivacion } from "./activacion";
import { monthShort } from "./fechas";
import type { AdminOnboarding, InsightsRow } from "./types";

export interface CanalDeLaRed {
  canal: string;
  /** Empresas que lo marcaron en el cuestionario de registro. */
  negocios: number;
}

/** El lugar de un canal en el cuestionario; uno que ya no está en la lista va después de todos. */
const ordenDelCuestionario = (canal: string): number => {
  const i = (SALES_CHANNEL_OPTIONS as readonly string[]).indexOf(canal);
  return i < 0 ? SALES_CHANNEL_OPTIONS.length : i;
};

/**
 * Cuántas empresas venden por cada canal, según el cuestionario de registro (`onboarding_sales_channels` de ms-company):
 * de mayor a menor y, en empate, en el orden del cuestionario. Un canal repetido en una empresa cuenta una vez.
 * `respondieron` son las empresas con al menos un canal.
 */
export function canalesDeLaRed(empresas: readonly { onboarding_sales_channels?: string[] | null }[]): {
  canales: CanalDeLaRed[];
  respondieron: number;
} {
  const cuenta = new Map<string, number>();
  let respondieron = 0;
  for (const empresa of empresas) {
    const propios = new Set((empresa.onboarding_sales_channels ?? []).map((c) => (typeof c === "string" ? c.trim() : "")).filter(Boolean));
    if (propios.size === 0) continue;
    respondieron += 1;
    for (const canal of propios) cuenta.set(canal, (cuenta.get(canal) ?? 0) + 1);
  }
  const canales = [...cuenta.entries()]
    .map(([canal, negocios]) => ({ canal, negocios }))
    .sort(
      (a, b) =>
        b.negocios - a.negocios || ordenDelCuestionario(a.canal) - ordenDelCuestionario(b.canal) || a.canal.localeCompare(b.canal, "es"),
    );
  return { canales, respondieron };
}

/** «Oportunidad de producto» de cada canal del cuestionario (`FEAT` del mockup, con los nombres de canal de Powip). */
export const OPORTUNIDAD_POR_CANAL: Readonly<Record<string, string>> = {
  "Mercado Libre": "Integrar Mercado Libre",
  Falabella: "Integrar Falabella",
  Ripley: "Integrar Ripley",
  "TikTok Live": "Módulo TikTok Live",
  "Shopify con pasarela de pago": "Conector Shopify",
  "Shopify contraentrega": "Conector Shopify",
  "Instagram conversacional": "Catálogo Instagram",
  "WhatsApp conversacional": "Chat IA WhatsApp",
};

/** La oportunidad de un canal, o «—» si no hay una. */
export function oportunidadDe(canal: string): string {
  return Object.prototype.hasOwnProperty.call(OPORTUNIDAD_POR_CANAL, canal) ? OPORTUNIDAD_POR_CANAL[canal] : "—";
}

/**
 * Los clientes en riesgo de más MRR: las filas con alguna regla de riesgo cumplida (`signals.count.risk`, la cuenta el
 * servidor), de más a menos MRR y en el orden del servidor en empate; las primeras `max`.
 */
export function clientesEnRiesgo(rows: readonly InsightsRow[], max = 5): InsightsRow[] {
  return rows
    .filter((r) => r.signals.count.risk > 0)
    .sort((a, b) => (b.client?.mrr ?? 0) - (a.client?.mrr ?? 0))
    .slice(0, max);
}

/** El mes en curso como rango: "2026-12-14" → «1 – 31 dic 2026». */
export function rangoDelMes(today: string): string {
  const año = Number(today.slice(0, 4));
  const mes = Number(today.slice(5, 7));
  const ultimo = new Date(Date.UTC(año, mes, 0)).getUTCDate();
  return `1 – ${ultimo} ${monthShort(today.slice(0, 7))} ${año}`;
}

export interface PasoEmbudo {
  etiqueta: string;
  valor: number;
}

/** Las etapas del CRM que van al embudo, en su orden, con el nombre que se muestra. */
const ETAPAS_CRM: readonly { estado: string; etiqueta: string }[] = [
  { estado: "nuevo", etiqueta: "Sin abordar" },
  { estado: "contactado", etiqueta: "Contactado" },
  { estado: "demo_agendada", etiqueta: "Demo agendada" },
  { estado: "demo_realizada", etiqueta: "Demo realizada" },
  { estado: "pendiente_pago", etiqueta: "Pendiente de pago" },
];

/**
 * Los pasos del embudo comercial: los leads por etapa del CRM (`states_count` del resumen del pipeline) y, si llegó la
 * cola de Activación, «En activación» y «Activos» con sus conteos. Sin cola esos dos pasos no van.
 */
export function pasosEmbudo(estados: Record<string, number> | undefined, cola: AdminOnboarding | undefined): PasoEmbudo[] {
  const pasos = ETAPAS_CRM.map(({ estado, etiqueta }) => ({ etiqueta, valor: estados?.[estado] ?? 0 }));
  if (!cola) return pasos;
  return [...pasos, { etiqueta: "En activación", valor: enActivacion(cola.counts) }, { etiqueta: "Activos", valor: cola.counts.ACTIVE ?? 0 }];
}
