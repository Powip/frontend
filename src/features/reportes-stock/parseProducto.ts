/**
 * Separa el nombre de un producto en columnas para filtrar.
 * Los nombres vienen juntos: "FLARE LUCIA LP-A AZUL 26" → raíz FLARE, modelo LUCIA, largo A, color AZUL, talla 26.
 * Si la variante trae atributos de color o talla, mandan sobre lo que se lea del nombre.
 */
export interface ProductoPartes {
  raiz: string;
  modelo: string;
  largo: string;
  color: string;
  talla: string;
  /** Raíz + modelo: lo que se llama «modelo» al ordenar ventas (FLARE LUCIA). */
  modeloCompleto: string;
}

const LARGO_RE = /^LP-?([A-Z0-9]{1,3})$/;
const TALLA_RE = /^(\d{1,3}(?:[/.-]\d{1,3})?|XXS|XS|S|M|L|XL|XXL|XXXL|2XL|3XL|U|UNICA|ÚNICA)$/;
const COLOR_KEYS = ["color", "colour"];
const TALLA_KEYS = ["talla", "size", "medida"];

const clean = (value: unknown) =>
  String(value ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleUpperCase("es");
const isDefaultTitle = (value: string) => value.toLocaleLowerCase("es") === "default title";

function attr(attributes: Record<string, unknown> | null | undefined, keys: string[]): string {
  for (const [key, value] of Object.entries(attributes ?? {})) {
    const normalized = key.trim().toLocaleLowerCase("es").normalize("NFD").replace(/[̀-ͯ]/g, "");
    const text = clean(value);
    if (keys.includes(normalized) && text && !isDefaultTitle(text)) return text;
  }
  return "";
}

export function parseProducto(
  name: string | null | undefined,
  attributes?: Record<string, unknown> | null,
): ProductoPartes {
  const tokens = clean(name).split(" ").filter(Boolean);
  const largoIndex = tokens.findIndex((token) => LARGO_RE.test(token));

  let largo = "";
  let before = tokens;
  let after: string[] = [];
  if (largoIndex >= 0) {
    largo = tokens[largoIndex].replace(/^LP-?/, "");
    before = tokens.slice(0, largoIndex);
    after = tokens.slice(largoIndex + 1);
  }

  let tallaName = "";
  const last = after.length ? after[after.length - 1] : "";
  if (last && TALLA_RE.test(last)) {
    tallaName = last;
    after = after.slice(0, -1);
  } else if (largoIndex < 0 && tokens.length > 2 && TALLA_RE.test(tokens[tokens.length - 1])) {
    tallaName = tokens[tokens.length - 1];
    before = tokens.slice(0, -1);
  }

  const color = attr(attributes, COLOR_KEYS) || after.join(" ");
  const talla = attr(attributes, TALLA_KEYS) || tallaName;
  const raiz = before[0] ?? "";
  const modelo = before.slice(1).join(" ");
  return {
    raiz,
    modelo,
    largo,
    color,
    talla,
    modeloCompleto: [raiz, modelo].filter(Boolean).join(" "),
  };
}

/** Orden natural de tallas: números primero (26, 28…), luego letras (S, M, L…). */
const LETTER_ORDER = [
  "XXS",
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "2XL",
  "XXXL",
  "3XL",
  "U",
  "UNICA",
  "ÚNICA",
];
export function compareTalla(a: string, b: string): number {
  const na = Number.parseFloat(a);
  const nb = Number.parseFloat(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb || a.localeCompare(b, "es");
  if (Number.isFinite(na)) return -1;
  if (Number.isFinite(nb)) return 1;
  const ia = LETTER_ORDER.indexOf(a);
  const ib = LETTER_ORDER.indexOf(b);
  if (ia >= 0 && ib >= 0) return ia - ib;
  return a.localeCompare(b, "es");
}
