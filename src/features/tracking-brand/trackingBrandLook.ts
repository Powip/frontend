import type { TrackingBrandAppearance, TrackingBrandTheme } from "./trackingBrandService";

/**
 * Colores de la vista previa. Siguen la misma regla que la landing (`src/components/rastreo/brand.ts`):
 * el color de la empresa reemplaza al morado de Powip y el texto sobre botones es blanco u oscuro según contraste.
 */
export const POWIP_ACCENT = "#4c2fb5";
const INK = "#111827";
const WHITE = "#ffffff";
const BLACK = "#000000";
export const HEX = /^#[0-9a-f]{6}$/i;

export const TRACKING_ACCENTS = [
  { color: POWIP_ACCENT, label: "Azul Powip" },
  { color: "#027778", label: "Teal" },
  { color: "#e11d48", label: "Rojo" },
  { color: "#f97316", label: "Naranja" },
  { color: "#16a34a", label: "Verde" },
  { color: "#0ea5e9", label: "Celeste" },
  { color: "#111827", label: "Negro" },
] as const;

export interface TrackingLook {
  theme: TrackingBrandTheme;
  color: string;
  displayName: string;
}

export function trackingLook(saved: TrackingBrandAppearance | undefined): TrackingLook {
  return {
    theme: saved?.theme === "light" ? "light" : "dark",
    color: saved?.color && HEX.test(saved.color) ? saved.color.toLowerCase() : POWIP_ACCENT,
    displayName: saved?.displayName?.trim() ?? "",
  };
}

function rgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16) || 0;
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function mix(a: string, b: string, t: number): string {
  const A = rgb(a);
  const B = rgb(b);
  return `#${A.map((v, i) =>
    Math.round(v * (1 - t) + B[i] * t)
      .toString(16)
      .padStart(2, "0"),
  ).join("")}`;
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Texto sobre un botón del color de la empresa. */
export function onAccent(accent: string): string {
  return contrastRatio(accent, WHITE) >= contrastRatio(accent, INK) ? WHITE : INK;
}

/** Acerca el color a blanco o negro hasta que se lea sobre el fondo. */
export function readableOn(color: string, background: string, min = 4.5): string {
  const toward = luminance(background) > 0.5 ? BLACK : WHITE;
  let value = color;
  for (let i = 0; i < 20 && contrastRatio(value, background) < min; i += 1)
    value = mix(value, toward, 0.15);
  return value;
}

/** Colores de la vista previa (fondo, tarjeta, texto y acento legible). */
export function previewPalette(look: TrackingLook) {
  const light = look.theme === "light";
  const card = light ? WHITE : "#1e293b";
  return {
    background: light
      ? `linear-gradient(135deg, #f8fafc 0%, ${mix(look.color, WHITE, 0.88)} 50%, #f8fafc 100%)`
      : `linear-gradient(135deg, #0f172a 0%, ${mix(look.color, BLACK, 0.75)} 50%, #0f172a 100%)`,
    card,
    border: light ? "#e5e7eb" : "rgba(255,255,255,0.1)",
    text: light ? INK : WHITE,
    muted: light ? "#4b5563" : "#cbd5e1",
    accent: look.color,
    accentText: readableOn(look.color, card),
    onAccent: onAccent(look.color),
  };
}

/** Aviso si el color casi no se distingue del fondo elegido (igual se puede guardar). */
export function accentWarning(look: TrackingLook): string {
  const background = look.theme === "light" ? WHITE : "#0f172a";
  return contrastRatio(look.color, background) < 1.6
    ? "Ese color casi no se ve sobre el fondo elegido. Los textos se ajustan solos, pero los botones se verán apagados."
    : "";
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  return (words.length === 1 ? words[0].slice(0, 2) : `${words[0][0]}${words[1][0]}`).toUpperCase();
}

export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];

/** Lo que el servidor también revisa (que sea cuadrado lo revisa solo el servidor). */
export function logoError(file: File): string {
  if (!LOGO_TYPES.includes(file.type)) return "El logo debe ser PNG, JPG, WebP o SVG.";
  if (file.size > 2 * 1024 * 1024) return "El logo debe pesar como máximo 2 MB.";
  return "";
}

/** Revisión rápida en pantalla; el servidor tiene la regla completa. */
export function domainInputError(raw: string): string {
  const value = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
  if (!value) return "Escribe el dominio, por ejemplo rastreo.tutienda.com.";
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+){2,}$/.test(value))
    return "Usa un subdominio de tu web, por ejemplo rastreo.tutienda.com.";
  return "";
}
