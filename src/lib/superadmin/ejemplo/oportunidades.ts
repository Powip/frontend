/**
 * FEAT-37 T6-2b — datos de ejemplo de Oportunidades (copiados de `buildOportunidades` del mockup): la segmentación de la
 * red por rubro. El cuestionario de registro no trae el rubro del negocio, así que no hay de dónde sacarla; se dibuja con
 * porcentajes escritos y siempre marcada «Datos de ejemplo». `NEXT_PUBLIC_SUPERADMIN_EJEMPLOS=off` la oculta (ver
 * `flag.ts`). Los porcentajes van escritos (suman 100) y acá no se calcula nada.
 *
 * La segmentación por plan NO vive acá: es real (`overview.byPlan`).
 */

export interface RubroEjemplo {
  rubro: string;
  /** Escrito, entero: «42» es «42 %» de los negocios. */
  porcentaje: number;
}

/** «Segmentación de la red» por rubro, como la dibuja el mockup. */
export const RUBROS_EJEMPLO: readonly RubroEjemplo[] = [
  { rubro: "Ropa & Moda", porcentaje: 42 },
  { rubro: "Cosmética / Skincare", porcentaje: 23 },
  { rubro: "Tecnología", porcentaje: 14 },
  { rubro: "Hogar", porcentaje: 11 },
  { rubro: "Otros", porcentaje: 10 },
];
