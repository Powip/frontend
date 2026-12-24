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

const LARGO_RE = /^(?:LP-?([A-Z0-9]{1,3})|\(([A-Z0-9]{1,3})\))$/;
/** Código de Shopify «XX/LARGO/COLORTALLA» (FL/B/A28): el largo es el tramo del medio. */
const CODIGO_LARGO_RE = /^[A-Z]{1,3}\/([A-Z])\/[A-Z0-9]+$/;
/** Cortes de dos palabras que cuentan como uno solo. */
const CORTES_DOBLES = [
  "WIDE LEG",
  "STRAIGHT LEG",
  "BOOT CUT",
  "SLIM FIT",
  "SKINNY FIT",
  "REGULAR FIT",
  "RELAXED FIT",
];
/** Cortes conocidos (solo se usan para dar vuelta los nombres de Shopify «Lucía – Flare Jeans»). */
const CORTES_CONOCIDOS = new Set([
  ...CORTES_DOBLES,
  "FLARE",
  "RECTO",
  "SKINNY",
  "SLIM",
  "MOM",
  "BAGGY",
  "STRAIGHT",
  "BOOTCUT",
  "JOGGER",
  "CARGO",
  "CULOTTE",
  "PALAZZO",
  "CAMPANA",
  "PITILLO",
]);
const GUION_TOKEN_RE = /^[–—-]$/;
const DASH_SHOPIFY_RE = /\s[–—]\s/;
const TALLA_RE = /^(\d{1,3}(?:[/.-]\d{1,3})?|XXS|XS|S|M|L|XL|XXL|XXXL|2XL|3XL|U|UNICA|ÚNICA)$/;
const COLOR_KEYS = ["color", "colour"];
const TALLA_KEYS = ["talla", "size", "medida"];

const clean = (value: unknown) =>
  String(value ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleUpperCase("es");
/** Quita tildes (conserva la Ñ): así «Lucía» de Shopify y «LUCIA» aprobado suman igual. */
export function sinTildes(value: string): string {
  return value
    .split(/(Ñ|ñ)/)
    .map((parte) =>
      parte === "Ñ" || parte === "ñ" ? parte : parte.normalize("NFD").replace(/\p{M}/gu, ""),
    )
    .join("");
}
const isDefaultTitle = (value: string) => value.toLocaleLowerCase("es") === "default title";

function attr(attributes: Record<string, unknown> | null | undefined, keys: string[]): string {
  for (const [key, value] of Object.entries(attributes ?? {})) {
    const normalized = key.trim().toLocaleLowerCase("es").normalize("NFD").replace(/[̀-ͯ]/g, "");
    const text = clean(value);
    if (keys.includes(normalized) && text && !isDefaultTitle(text)) return text;
  }
  return "";
}

const SEPARADOR_RE = /\s[·/|]\s/;
const SEPARADOR_TOKEN_RE = /^[·/|]$/;

/** Shopify a veces manda un solo atributo «Variante: Negro / L» o «Azul · 32»: color y talla juntos. */
function variante(attributes: Record<string, unknown> | null | undefined): {
  color: string;
  talla: string;
} {
  for (const [key, value] of Object.entries(attributes ?? {})) {
    if (key.trim().toLocaleLowerCase("es") !== "variante") continue;
    const partes = clean(value)
      .split(/\s*[·/|]\s*/)
      .filter((parte) => parte && !isDefaultTitle(parte));
    const ultima = partes[partes.length - 1] ?? "";
    if (partes.length > 1 && TALLA_RE.test(ultima))
      return { color: partes.slice(0, -1).join(" "), talla: ultima };
    return { color: partes.join(" "), talla: "" };
  }
  return { color: "", talla: "" };
}

/** Atributos opcion1/opcion2 de Shopify (con nombre «Modelo – Corte Jeans» o con LP-x): color y talla. */
function opciones(attributes: Record<string, unknown> | null | undefined): {
  color: string;
  talla: string;
} {
  const mapa: Record<string, string> = {};
  for (const [key, value] of Object.entries(attributes ?? {}))
    mapa[key.trim().toLocaleLowerCase("es")] = clean(value);
  const color = mapa.opcion1 ?? "";
  const talla = mapa.opcion2 ?? "";
  if (color && talla && !TALLA_RE.test(color) && TALLA_RE.test(talla)) return { color, talla };
  return { color: "", talla: "" };
}

/** «Flare Jeans», «Jeans Recto», «Wide Leg / Palazzo Jeans» → «FLARE», «RECTO», «WIDE LEG»; vacío si no es un corte conocido. */
function corteDeShopify(descripcion: string): string {
  const principal = descripcion.split(/\s\/\s/)[0] ?? "";
  const palabras = principal.split(" ").filter((p) => p && p !== "JEANS" && p !== "JEAN");
  const corte = palabras.join(" ");
  return CORTES_CONOCIDOS.has(corte) ? corte : "";
}

interface DeShopify {
  raiz: string;
  modelo: string;
  color: string;
  talla: string;
}

/** «Lucía – Flare Jeans [- Celeste focalizado / 34 / Regular]» → corte FLARE, modelo LUCIA. */
function deShopify(nombre: string): DeShopify | null {
  if (!DASH_SHOPIFY_RE.test(nombre)) return null;
  const [izquierda, ...resto] = nombre.split(DASH_SHOPIFY_RE);
  const derecha = resto.join(" ");
  const [descripcion, ...variantePartes] = derecha.split(/\s-\s/);
  const corte = corteDeShopify((descripcion ?? "").trim());
  const modelo = (izquierda ?? "").trim();
  if (!corte || !modelo) return null;
  // Con variante pegada: «Celeste focalizado / 34 / Regular» (el tiro, al final, no es color ni talla).
  const partes = variantePartes
    .join(" - ")
    .split(/\s*[/·|]\s*/)
    .filter((p) => p && !isDefaultTitle(p));
  let color = partes[0] ?? "";
  let talla = "";
  if (partes.length > 1 && TALLA_RE.test(partes[1])) talla = partes[1];
  else if (partes.length === 1 && TALLA_RE.test(partes[0])) {
    talla = partes[0];
    color = "";
  }
  return { raiz: sinTildes(corte), modelo: sinTildes(modelo), color, talla };
}

/** «Celeste focalizado / 34 / Regular» → color y talla; lo que sobra después de la talla (el tiro) no cuenta. */
function colorYTalla(texto: string): { color: string; talla: string } {
  const partes = texto
    .split(/\s*[/·|]\s*/)
    .map((p) => p.trim())
    .filter((p) => p && !isDefaultTitle(p));
  if (partes.length > 1 && TALLA_RE.test(partes[1])) return { color: partes[0], talla: partes[1] };
  if (partes.length === 1 && TALLA_RE.test(partes[0])) return { color: "", talla: partes[0] };
  return { color: partes.join(" "), talla: "" };
}

function raizYModelo(before: string[]): { raiz: string; modelo: string } {
  const dobles = `${before[0] ?? ""} ${before[1] ?? ""}`;
  if (before.length >= 2 && CORTES_DOBLES.includes(dobles))
    return { raiz: dobles, modelo: before.slice(2).join(" ") };
  return { raiz: before[0] ?? "", modelo: before.slice(1).join(" ") };
}

export function parseProducto(
  name: string | null | undefined,
  attributes?: Record<string, unknown> | null,
  sku?: string | null,
): ProductoPartes {
  const nombre = clean(name);
  const codigoLargo = CODIGO_LARGO_RE.exec(clean(sku))?.[1] ?? "";
  const shopify = deShopify(nombre);
  if (shopify) {
    const deOpcion = opciones(attributes);
    const color = attr(attributes, COLOR_KEYS) || deOpcion.color || shopify.color;
    const talla = attr(attributes, TALLA_KEYS) || deOpcion.talla || shopify.talla;
    return {
      raiz: shopify.raiz,
      modelo: shopify.modelo,
      largo: codigoLargo,
      color,
      talla,
      modeloCompleto: `${shopify.raiz} ${shopify.modelo}`,
    };
  }
  const tokens = nombre
    .split(" ")
    .filter((token) => token && !SEPARADOR_TOKEN_RE.test(token) && !GUION_TOKEN_RE.test(token));
  const largoIndex = tokens.findIndex((token) => LARGO_RE.test(token));

  let largo = "";
  let before = tokens;
  let after: string[] = [];
  let varianteNombre: { color: string; talla: string } | null = null;
  if (largoIndex >= 0) {
    const m = LARGO_RE.exec(tokens[largoIndex]);
    largo = m?.[1] ?? m?.[2] ?? "";
    before = tokens.slice(0, largoIndex);
    after = tokens.slice(largoIndex + 1);
    // Venta de Shopify con el nombre aprobado: «FLARE LUCIA LP-A - Celeste focalizado / 34 / Regular».
    const crudos = nombre.split(" ").filter(Boolean);
    const crudoIndex = crudos.findIndex((token) => LARGO_RE.test(token));
    if (GUION_TOKEN_RE.test(crudos[crudoIndex + 1] ?? "")) {
      const v = colorYTalla(crudos.slice(crudoIndex + 2).join(" "));
      varianteNombre = v;
      after = [];
    }
  }

  let tallaName = "";
  const last = after.length ? after[after.length - 1] : "";
  if (last && TALLA_RE.test(last)) {
    tallaName = last;
    after = after.slice(0, -1);
  } else if (largoIndex < 0 && SEPARADOR_RE.test(nombre)) {
    // «Polo Aura · Blanco · M» / «Jean Slim Hombre Azul / 30»: lo que va antes del primer separador es el modelo.
    const segmentos = nombre.split(SEPARADOR_RE).map((parte) => parte.trim());
    const ultimo = segmentos[segmentos.length - 1];
    if (segmentos.length > 1 && TALLA_RE.test(ultimo)) {
      tallaName = ultimo;
      segmentos.pop();
    }
    before = (segmentos[0] ?? "").split(" ").filter((t) => t && !GUION_TOKEN_RE.test(t));
    after = segmentos.slice(1).join(" ").split(" ").filter(Boolean);
  } else if (largoIndex < 0 && tokens.length > 2 && TALLA_RE.test(tokens[tokens.length - 1])) {
    tallaName = tokens[tokens.length - 1];
    before = tokens.slice(0, -1);
  }

  const deVariante = variante(attributes);
  // opcion1/opcion2 (Shopify) solo con LP-x en el nombre: otras empresas podrían usarlas distinto.
  const deOpcion = largoIndex >= 0 ? opciones(attributes) : { color: "", talla: "" };
  const color =
    attr(attributes, COLOR_KEYS) ||
    deVariante.color ||
    deOpcion.color ||
    varianteNombre?.color ||
    after.join(" ");
  const talla =
    attr(attributes, TALLA_KEYS) ||
    deVariante.talla ||
    deOpcion.talla ||
    varianteNombre?.talla ||
    tallaName;
  const partes = raizYModelo(before);
  const raiz = sinTildes(partes.raiz);
  const modelo = sinTildes(partes.modelo);
  return {
    raiz,
    modelo,
    largo: largo || codigoLargo,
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
