import type { ProDefaults, ShalomDeclaracionTipo } from "@/features/shipping/types";
import { findShalomPackageType, isShalomDeclaracionTipo } from "./shalomPackageTypes";

const positive = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : undefined);

/** FEAT-39 T6 (6.11) — la declaración de la ficha, solo si es un valor del enum de Shalom. La ficha vieja (sí/no) no dice cuál. */
const declaracionOf = (pro: ProDefaults): ShalomDeclaracionTipo | undefined =>
  isShalomDeclaracionTipo(pro.declaracionTipo) ? pro.declaracionTipo : undefined;

/**
 * FEAT-39 T2/T6 — lo que la ficha del courier (Shalom Pro) precarga en cada envío: tipo de paquete (si «Mercadería» es
 * uno de los tipos de Shalom), peso, medidas, aéreo, agencia de origen y declaración jurada (si está en el enum).
 */
export function shipmentDefaultsFromCard(pro: ProDefaults | null | undefined) {
  if (!pro) return null;
  const pkg = findShalomPackageType(pro.content);
  return {
    content: pkg?.value,
    aereo: typeof pro.aereo === "boolean" ? pro.aereo : undefined,
    weight: positive(pro.weightKg),
    height: positive(pro.heightCm) ?? pkg?.h,
    width: positive(pro.widthCm) ?? pkg?.w,
    length: positive(pro.lengthCm) ?? pkg?.l,
    originAgencyName: pro.originAgencyName?.trim() || undefined,
    declaracion: declaracionOf(pro),
  };
}

/** Lo que muestra el select «Declaración jurada» de la ficha: el tipo, «Ninguna» ('') o «Elegir tipo» (ficha vieja con «sí»). */
export type CardDeclaracionChoice = ShalomDeclaracionTipo | "ELEGIR";

export function cardDeclaracionChoice(pro: ProDefaults): CardDeclaracionChoice {
  const tipo = declaracionOf(pro);
  if (tipo !== undefined) return tipo;
  return pro.declaracionTipo === undefined && pro.declaracionJurada === true ? "ELEGIR" : "";
}

/** Lo que muestra el select «Mercadería» de la ficha: vacío, un tipo de Shalom o el texto libre de una ficha vieja (LEGACY). */
export function cardContentChoice(content: string | null | undefined): string {
  if (!content?.trim()) return "";
  return findShalomPackageType(content)?.value ?? "LEGACY";
}
