import type { ShalomDeclaracionTipo } from "@/features/shipping/types";

/**
 * FEAT-39 T6 (6.11) — tipos de paquete y de declaración jurada de Shalom Pro. Los usan «Enviar a Shalom Pro» y la
 * ficha del courier (sección Shalom Pro), para que la ficha solo guarde valores que Shalom acepta.
 */

// Sentinel para representar el valor vacío "" que exige la API de Shalom.
// Radix Select no admite value="" en SelectItem — usar este sentinel y mapear al enviar.
export const DECLARACION_JURADA_NINGUNA = "__ninguna__";

/**
 * Declaración jurada que acepta Shalom Pro ('' = Ninguna), con el texto exacto de Shalom. La lista la define Shalom:
 * el 2026-12-04 la cambió a estos valores y dejó de aceptar los anteriores («Artículos de uso personal», «Ropa»…).
 */
export const SHALOM_DECLARACION_TIPOS: readonly ShalomDeclaracionTipo[] = [
  "",
  "Documentos (Uso personal)",
  "Ropa (Uso personal)",
  "Electrodomésticos (Uso personal)",
  "Calzado (Uso personal)",
  "Repuestos (Uso personal)",
  "Juguetes (Uso personal)",
  "Cosméticos / Bisutería (Uso personal)",
  "Herramientas / Ferretería (Uso personal)",
];

export const isShalomDeclaracionTipo = (value: unknown): value is ShalomDeclaracionTipo =>
  typeof value === "string" && (SHALOM_DECLARACION_TIPOS as readonly string[]).includes(value);

// Opciones del select: la lista de Shalom con «Ninguna» como sentinel.
export const DECLARACION_JURADA_OPTIONS = SHALOM_DECLARACION_TIPOS.map((value) => ({
  value: value === "" ? DECLARACION_JURADA_NINGUNA : value,
  label: value === "" ? "Ninguna" : value,
}));

/**
 * Qué hacer cuando Shalom rechaza el envío por la declaración jurada; `null` si el error es otro.
 * «Debe seleccionar una opción…»: ese envío la exige. «Seleccione una opción válida…»: no acepta la elegida.
 */
export const declaracionJuradaErrorHint = (message: string | null | undefined): string | null => {
  if (!message || !/declaraci[oó]n\s+jurada/i.test(message)) return null;
  if (/debe\s+seleccionar/i.test(message)) {
    return "Shalom exige declaración jurada para este envío: elige una en «Declaración jurada» y vuelve a enviar.";
  }
  if (/opci[oó]n\s+v[aá]lida/i.test(message)) {
    return "Shalom no acepta esa declaración jurada: elige una de la lista y vuelve a enviar.";
  }
  return null;
};

export interface ShalomPackageType {
  label: string;
  value: string;
  /** Medidas en cm; «Mercadería General» no tiene medidas fijas. */
  h?: number;
  w?: number;
  l?: number;
}

export const SHALOM_PACKAGE_TYPES: readonly ShalomPackageType[] = [
  { label: "SOBRE (5x30x20 cm)", value: "SOBRE", h: 5, w: 30, l: 20 },
  { label: "PAQUETE XXS (10x15x10 cm)", value: "PAQUETE XXS", h: 10, w: 15, l: 10 },
  { label: "PAQUETE XS (15x20x12 cm)", value: "PAQUETE XS", h: 15, w: 20, l: 12 },
  { label: "PAQUETE S (20x30x12 cm)", value: "PAQUETE S", h: 20, w: 30, l: 12 },
  { label: "PAQUETE M (24x30x20 cm)", value: "PAQUETE M", h: 24, w: 30, l: 20 },
  { label: "PAQUETE L (30x42x23 cm)", value: "PAQUETE L", h: 30, w: 42, l: 23 },
  { label: "CAJA (30x30x30 cm)", value: "CAJA", h: 30, w: 30, l: 30 },
  { label: "BULTO (40x40x40 cm)", value: "BULTO", h: 40, w: 40, l: 40 },
  { label: "Mercadería General (Manual)", value: "MERCADERIA" },
];

/** El tipo de paquete de Shalom que corresponde a un texto (sin importar espacios ni mayúsculas). */
export const findShalomPackageType = (value: string | null | undefined): ShalomPackageType | undefined => {
  const key = value?.trim().toUpperCase();
  return key ? SHALOM_PACKAGE_TYPES.find((p) => p.value === key) : undefined;
};
