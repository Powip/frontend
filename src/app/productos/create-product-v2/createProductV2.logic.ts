// Crear producto v2 — reglas puras del formulario (sin React): validan lo mismo que
// POST /products/create-complete para avisar antes de enviar, arman las combinaciones de
// variantes y el cuerpo de la llamada.

import type { TrackingMode } from "@/services/inventoryTrackingService";

export const NAME_MAX = 100;
export const MAX_OPTIONS = 3;
export const MAX_OPTION_VALUES = 50;
export const OPTION_NAME_MAX = 40;
export const OPTION_VALUE_MAX = 60;
export const MAX_VARIANTS = 300;
export const SHORT_DESCRIPTION_MAX = 160;
export const SKU_MAX = 50;
export const VARIANT_SKU_MAX = 60;
export const BARCODE_MAX = 64;
export const MAX_PRICE = 99_999_999.99;
export const MAX_STOCK = 999_999;
export const MAX_ATTRIBUTES = 30;
export const ATTRIBUTE_MAX = 200;
export const PURCHASE_UNIT_MAX = 30;
export const PURCHASE_FACTOR_MAX = 10_000;

export const OPTION_NAME_SUGGESTIONS = ["Talla", "Color", "Presentación", "Tono", "Material", "Capacidad", "Sabor"];

/** Tipo de producto: solo sugiere opciones y valores (el vínculo con la categoría POWIP queda pendiente). */
export interface ProductTypeChoice {
  id: string;
  label: string;
  options: { name: string; values: string[] }[];
}

export const PRODUCT_TYPES: ProductTypeChoice[] = [
  { id: "ropa", label: "Moda › Ropa", options: [{ name: "Talla", values: ["XS", "S", "M", "L", "XL"] }, { name: "Color", values: ["Negro", "Blanco", "Beige"] }] },
  { id: "calzado", label: "Moda › Calzado", options: [{ name: "Talla", values: ["35", "36", "37", "38", "39", "40"] }, { name: "Color", values: ["Negro", "Blanco", "Nude", "Marrón"] }] },
  { id: "piel", label: "Belleza › Cuidado de la piel", options: [{ name: "Presentación", values: ["30 ml", "50 ml", "100 ml"] }, { name: "Tono", values: ["Claro", "Medio", "Oscuro"] }] },
  { id: "personal", label: "Belleza › Cuidado personal", options: [{ name: "Presentación", values: ["250 ml", "500 ml", "1 L"] }] },
  { id: "tech", label: "Tecnología › Celulares y accesorios", options: [{ name: "Color", values: ["Negro", "Blanco", "Azul"] }, { name: "Capacidad", values: ["64 GB", "128 GB", "256 GB"] }] },
  { id: "otro", label: "Otro / sin sugerencias", options: [] },
];

const VALUE_SUGGESTIONS: Record<string, string[]> = {
  talla: ["XS", "S", "M", "L", "XL", "35", "36", "37", "38", "39", "40"],
  color: ["Negro", "Blanco", "Rojo", "Azul", "Beige", "Nude", "Marrón"],
  presentacion: ["30 ml", "50 ml", "100 ml", "250 ml", "500 ml"],
  tono: ["Claro", "Medio", "Oscuro"],
  capacidad: ["64 GB", "128 GB", "256 GB"],
  material: ["Cuero", "Sintético", "Algodón"],
};

/** Minúsculas, sin tildes y con un solo espacio: para comparar nombres y valores. */
export const normalizeText = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Espacios repetidos fuera y bordes recortados (lo que se guarda). */
export const tidy = (value: string) => value.replace(/\s+/g, " ").trim();

/** Valores sugeridos para una opción según su nombre y el tipo de producto, sin los que ya tiene. */
export function suggestedValues(optionName: string, typeId: string, current: string[]): string[] {
  const key = normalizeText(optionName);
  if (!key) return [];
  const fromType = PRODUCT_TYPES.find((type) => type.id === typeId)?.options.find((option) => normalizeText(option.name) === key)?.values;
  const pool = fromType ?? VALUE_SUGGESTIONS[key] ?? [];
  const taken = new Set(current.map(normalizeText));
  return pool.filter((value) => !taken.has(normalizeText(value)));
}

// ---------------------------------------------------------------------------------------------------------
// Números
// ---------------------------------------------------------------------------------------------------------

export type ParsedNumber = { ok: true; value: number | null } | { ok: false; error: string };

/** Precio o costo escrito por la persona: acepta coma o punto decimal. Vacío = null. */
export function parseMoney(raw: string, label: "precio" | "costo"): ParsedNumber {
  const text = raw.trim().replace(/\s/g, "");
  if (!text) return { ok: true, value: null };
  const normalized = text.replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return { ok: false, error: `Escribe el ${label} solo con números (ej: 59.90).` };
  const value = Number(normalized);
  if (value < 0) return { ok: false, error: `El ${label} no puede ser negativo.` };
  const decimals = normalized.split(".")[1]?.length ?? 0;
  if (decimals > 2) return { ok: false, error: `Usa hasta 2 decimales en el ${label}.` };
  if (value > MAX_PRICE) return { ok: false, error: `El ${label} es demasiado alto.` };
  return { ok: true, value };
}

/** Stock inicial: entero de 0 a 999 999. Vacío = 0. */
export function parseStock(raw: string): ParsedNumber {
  const text = raw.trim().replace(/\s/g, "");
  if (!text) return { ok: true, value: 0 };
  if (!/^-?\d+([.,]\d+)?$/.test(text)) return { ok: false, error: "Escribe el stock solo con números." };
  const value = Number(text.replace(",", "."));
  if (value < 0) return { ok: false, error: "El stock no puede ser negativo." };
  if (!Number.isInteger(value)) return { ok: false, error: "El stock debe ser un número entero." };
  if (value > MAX_STOCK) return { ok: false, error: `El stock inicial puede ser hasta ${MAX_STOCK.toLocaleString("es-PE")} unidades.` };
  return { ok: true, value };
}

export type MarginLevel = "good" | "mid" | "bad";

/** Margen sobre el precio: (precio − costo) / precio. Null si falta alguno o el precio es 0. */
export function marginOf(price: number | null, cost: number | null): { percent: number; level: MarginLevel } | null {
  if (price === null || cost === null || price <= 0) return null;
  const percent = Math.round(((price - cost) / price) * 100);
  return { percent, level: percent >= 40 ? "good" : percent >= 15 ? "mid" : "bad" };
}

export const formatMoney = (value: number) =>
  `S/ ${value.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// ---------------------------------------------------------------------------------------------------------
// SKU
// ---------------------------------------------------------------------------------------------------------

/** SKU como se guarda: mayúsculas y sin bordes. Devuelve el error si tiene espacios por dentro. */
export function cleanSku(raw: string, label = "El SKU"): { value: string; error: string | null } {
  const value = raw.trim().toUpperCase();
  if (!value) return { value: "", error: null };
  if (/\s/.test(value)) return { value, error: `${label} no puede tener espacios (usa guion: ${value.replace(/\s+/g, "-")}).` };
  return { value, error: null };
}

// ---------------------------------------------------------------------------------------------------------
// Opciones y combinaciones
// ---------------------------------------------------------------------------------------------------------

export interface OptionDraft {
  id: string;
  name: string;
  values: string[];
}

export interface ComboRow {
  active: boolean;
  price: string;
  cost: string;
  stock: string;
  sku: string;
  barcode: string;
}

export const emptyRow = (): ComboRow => ({ active: true, price: "", cost: "", stock: "", sku: "", barcode: "" });

/** Opciones que generan combinaciones: con nombre y al menos un valor. */
export const usableOptions = (options: OptionDraft[]) => options.filter((option) => tidy(option.name) && option.values.length > 0);

/** Clave estable de una combinación: los valores en el orden de las opciones. */
export const comboKey = (values: Record<string, string>, optionNames: string[]) =>
  optionNames.map((name) => `${name}=${values[name] ?? ""}`).join("|");

/** Todas las combinaciones de valores (producto cartesiano), en el orden de las opciones. */
export function combinations(options: OptionDraft[]): Record<string, string>[] {
  const usable = usableOptions(options);
  if (!usable.length) return [];
  return usable.reduce<Record<string, string>[]>(
    (acc, option) => acc.flatMap((combo) => option.values.map((value) => ({ ...combo, [tidy(option.name)]: value }))),
    [{}],
  );
}

/**
 * Filas de la tabla después de cambiar las opciones: las combinaciones que siguen existiendo conservan lo
 * escrito; una combinación nueva toma los datos de la primera fila anterior que coincide en todos sus
 * valores (así quitar una opción no borra los precios ya puestos).
 */
export function carryRows(
  previous: Record<string, ComboRow>,
  previousCombos: Record<string, string>[],
  nextCombos: Record<string, string>[],
  previousNames: string[],
  nextNames: string[],
): Record<string, ComboRow> {
  const result: Record<string, ComboRow> = {};
  for (const combo of nextCombos) {
    const key = comboKey(combo, nextNames);
    const same = previousNames.length === nextNames.length && previousNames.every((name, index) => name === nextNames[index]) ? previous[key] : undefined;
    if (same) {
      result[key] = same;
      continue;
    }
    const match = previousCombos.find((old) => Object.entries(combo).every(([name, value]) => !(name in old) || old[name] === value) && Object.keys(old).some((name) => name in combo));
    const carried = match ? previous[comboKey(match, previousNames)] : undefined;
    result[key] = carried ? { ...carried, sku: "", barcode: "" } : emptyRow();
  }
  return result;
}

/**
 * Item 235: «XS-S-M-L-XL» o «36/37/38» escrito como un solo valor da una sola variante. Si el valor parece
 * varios valores cortos unidos por «-», «/» o «|», devuelve las partes para ofrecer separarlos; si no, null.
 */
export function splitJoinedValue(raw: string): string[] | null {
  const value = tidy(raw);
  if (!/[-/|]/.test(value)) return null;
  const parts = value.split(/\s*[-/|]\s*/).map(tidy);
  if (parts.length < 3 || parts.some((part) => !part || part.length > 4 || /\s/.test(part))) return null;
  return parts;
}

/** Agrega un valor a una opción. Devuelve el error para mostrar si no entra. */
export function addOptionValue(option: OptionDraft, raw: string): { option: OptionDraft; error: string | null } {
  const parts = raw.split(",").map(tidy).filter(Boolean);
  if (!parts.length) return { option, error: null };
  const values = [...option.values];
  let error: string | null = null;
  for (const part of parts) {
    if (part.length > OPTION_VALUE_MAX) {
      error = `Cada valor puede tener hasta ${OPTION_VALUE_MAX} caracteres.`;
      continue;
    }
    if (values.some((value) => normalizeText(value) === normalizeText(part))) {
      error = `«${part}» ya está en la opción.`;
      continue;
    }
    if (values.length >= MAX_OPTION_VALUES) {
      error = `Una opción puede tener hasta ${MAX_OPTION_VALUES} valores.`;
      break;
    }
    values.push(part);
  }
  return { option: { ...option, values }, error };
}

// ---------------------------------------------------------------------------------------------------------
// Validación completa y cuerpo de la llamada
// ---------------------------------------------------------------------------------------------------------

export interface PhotoDraft {
  id: string;
  file: File;
  previewUrl: string;
  /** URL ya subida (se reutiliza al reintentar). */
  uploadedUrl?: string;
}

export interface FormState {
  name: string;
  photos: PhotoDraft[];
  catalogCategoryId: string;
  productType: string;
  brandId: string;
  hasVariants: boolean;
  simple: { price: string; cost: string; stock: string; sku: string; barcode: string };
  options: OptionDraft[];
  rows: Record<string, ComboRow>;
  inventoryId: string;
  tracksLots: boolean;
  lotNumber: string;
  expiresAt: string;
  channels: { crm: boolean; web: boolean };
  shortDescription: string;
  skuBase: string;
  trackingMode: TrackingMode;
  purchaseUnit: string;
  purchaseFactor: string;
  attributes: { id: string; name: string; value: string }[];
  /** El costo escrito incluye IGV (vale para todas las variantes). */
  costsIncludeIgv: boolean;
}

export type FieldErrors = Partial<Record<string, string>>;

export interface ValidationContext {
  canSeeCosts: boolean;
  /** Hoy en Lima (AAAA-MM-DD). */
  today: string;
  /** El SKU base ya está tomado (lo dijo la consulta al servidor). */
  skuTaken?: boolean;
}

export interface VariantPlan {
  key: string;
  attributeValues: Record<string, string>;
  price: number | null;
  cost: number | null;
  stock: number;
  sku: string;
  barcode: string;
}

export interface Plan {
  errors: FieldErrors;
  variants: VariantPlan[];
  totalStock: number;
  /** Variantes activas (con o sin precio) para el resumen. */
  activeCount: number;
}

/** Hoy en Lima como AAAA-MM-DD. */
export function limaToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Revisa todo el formulario. Las claves de `errors` son los ids de los campos. */
export function planForm(state: FormState, context: ValidationContext): Plan {
  const errors: FieldErrors = {};
  const name = tidy(state.name);
  if (!name) errors.name = "Escribe el nombre del producto.";
  else if (name.length > NAME_MAX) errors.name = `El nombre puede tener hasta ${NAME_MAX} caracteres (tiene ${name.length}).`;

  const tracked = state.trackingMode === "SERIAL" || state.trackingMode === "IMEI";
  const variants: VariantPlan[] = [];
  let activeCount = 0;

  const readRow = (row: ComboRow, prefix: string): Omit<VariantPlan, "key" | "attributeValues"> => {
    const price = parseMoney(row.price, "precio");
    const cost = context.canSeeCosts ? parseMoney(row.cost, "costo") : ({ ok: true, value: null } as ParsedNumber);
    const stock = tracked ? ({ ok: true, value: 0 } as ParsedNumber) : parseStock(row.stock);
    if (!price.ok) errors[`${prefix}price`] = price.error;
    else if (price.value === null || price.value <= 0) errors[`${prefix}price`] = "Ingresa el precio de venta (mayor que 0).";
    if (!cost.ok) errors[`${prefix}cost`] = cost.error;
    if (!stock.ok) errors[`${prefix}stock`] = stock.error;
    const sku = cleanSku(row.sku, "El SKU de la variante");
    if (sku.error) errors[`${prefix}sku`] = sku.error;
    else if (sku.value.length > VARIANT_SKU_MAX) errors[`${prefix}sku`] = `El SKU puede tener hasta ${VARIANT_SKU_MAX} caracteres.`;
    const barcode = row.barcode.trim();
    if (/\s/.test(barcode)) errors[`${prefix}barcode`] = "El código de barras no puede tener espacios.";
    else if (barcode.length > BARCODE_MAX) errors[`${prefix}barcode`] = `El código de barras puede tener hasta ${BARCODE_MAX} caracteres.`;
    return {
      price: price.ok ? price.value : null,
      cost: cost.ok ? cost.value : null,
      stock: stock.ok ? (stock.value ?? 0) : 0,
      sku: sku.value,
      barcode,
    };
  };

  if (!state.hasVariants) {
    activeCount = 1;
    variants.push({ key: "simple", attributeValues: {}, ...readRow({ ...state.simple, active: true }, "simple.") });
  } else {
    const names = state.options.map((option) => tidy(option.name));
    state.options.forEach((option, index) => {
      const optionName = tidy(option.name);
      if (!optionName && option.values.length) errors[`option.${option.id}.name`] = "Ponle nombre a la opción (ej: Talla).";
      else if (optionName.length > OPTION_NAME_MAX) errors[`option.${option.id}.name`] = `El nombre de la opción puede tener hasta ${OPTION_NAME_MAX} caracteres.`;
      else if (optionName && names.findIndex((other) => normalizeText(other) === normalizeText(optionName)) !== index) errors[`option.${option.id}.name`] = "Ya hay otra opción con ese nombre.";
      else if (optionName && !option.values.length) errors[`option.${option.id}.values`] = `La opción «${optionName}» no tiene valores.`;
      else if (!optionName && !option.values.length) errors[`option.${option.id}.name`] = "Completa la opción o quítala.";
    });
    const combos = combinations(state.options);
    const usableNames = usableOptions(state.options).map((option) => tidy(option.name));
    if (!combos.length) errors.options = "Agrega al menos una opción con un valor.";
    else if (combos.length > MAX_VARIANTS) errors.options = `Son ${combos.length} combinaciones: el máximo es ${MAX_VARIANTS}.`;
    for (const combo of combos) {
      const key = comboKey(combo, usableNames);
      const row = state.rows[key] ?? emptyRow();
      if (!row.active) continue;
      activeCount += 1;
      variants.push({ key, attributeValues: combo, ...readRow(row, `row.${key}.`) });
    }
    if (combos.length && !activeCount) errors.options = "Activa al menos una combinación.";
    else if (variants.some((variant) => errors[`row.${variant.key}.price`])) errors.rows = "Hay variantes activas sin precio o con un precio que no vale.";
    const skus = new Map<string, number>();
    for (const variant of variants) if (variant.sku) skus.set(variant.sku, (skus.get(variant.sku) ?? 0) + 1);
    for (const variant of variants) if (variant.sku && (skus.get(variant.sku) ?? 0) > 1) errors[`row.${variant.key}.sku`] = "Ese SKU se repite en otra variante.";
  }

  const totalStock = variants.reduce((sum, variant) => sum + variant.stock, 0);
  if (totalStock > 0 && !state.inventoryId) errors.inventoryId = "Elige el almacén donde entra el stock inicial.";

  if (state.tracksLots && !tracked && totalStock > 0) {
    if (!state.expiresAt) errors.expiresAt = "Ingresa la fecha de vencimiento del stock inicial.";
    else if (!isRealDate(state.expiresAt)) errors.expiresAt = "La fecha de vencimiento no es válida.";
    else if (state.expiresAt < context.today) errors.expiresAt = "La fecha de vencimiento ya pasó.";
    if (state.lotNumber.trim().length > 60) errors.lotNumber = "El lote puede tener hasta 60 caracteres.";
  }

  if (state.shortDescription.trim().length > SHORT_DESCRIPTION_MAX) errors.shortDescription = `Hasta ${SHORT_DESCRIPTION_MAX} caracteres.`;
  const base = cleanSku(state.skuBase, "El SKU base");
  if (base.error) errors.skuBase = base.error;
  else if (base.value.length > SKU_MAX) errors.skuBase = `El SKU base puede tener hasta ${SKU_MAX} caracteres.`;
  else if (base.value && context.skuTaken) errors.skuBase = "Ese SKU ya existe en tu empresa.";

  if (state.purchaseUnit.trim().length > PURCHASE_UNIT_MAX) errors.purchaseUnit = `Hasta ${PURCHASE_UNIT_MAX} caracteres.`;
  const factor = state.purchaseFactor.trim() ? Number(state.purchaseFactor.trim()) : 1;
  if (!Number.isInteger(factor) || factor < 1 || factor > PURCHASE_FACTOR_MAX) errors.purchaseFactor = `Escribe un número entero de 1 a ${PURCHASE_FACTOR_MAX.toLocaleString("es-PE")}.`;

  state.attributes.forEach((attribute) => {
    const text = attributeText(attribute);
    if ((attribute.name.trim() || attribute.value.trim()) && (!attribute.name.trim() || !attribute.value.trim())) errors[`attribute.${attribute.id}`] = "Completa el nombre y el valor, o quita el atributo.";
    else if (text.length > ATTRIBUTE_MAX) errors[`attribute.${attribute.id}`] = `Hasta ${ATTRIBUTE_MAX} caracteres.`;
  });
  if (state.attributes.filter((attribute) => attributeText(attribute)).length > MAX_ATTRIBUTES) errors.attributes = `Hasta ${MAX_ATTRIBUTES} atributos.`;

  return { errors, variants, totalStock, activeCount };
}

const attributeText = (attribute: { name: string; value: string }) =>
  attribute.name.trim() && attribute.value.trim() ? `${tidy(attribute.name)}: ${tidy(attribute.value)}` : "";

export interface CreateCompleteBody {
  name: string;
  categoryId?: string;
  brandId?: string;
  inventoryId: string;
  costsIncludeIgv?: boolean;
  companySku?: string;
  imageUrl?: string;
  trackingMode: TrackingMode;
  tracksLots: boolean;
  purchaseUnit?: string;
  purchaseFactor?: number;
  options: { name: string; values: string[] }[];
  variants: {
    attributeValues: Record<string, string>;
    priceVta: number;
    priceBase?: number;
    stock: number;
    companySku?: string;
    barcode?: string;
  }[];
  initialLot?: { lotNumber?: string; expiresAt: string };
  channels: { crm: boolean; web: boolean; storeIds: string[] };
  content?: {
    shortDescription?: string;
    media?: { kind: "photo"; url: string; origin: "uploaded"; fileName?: string }[];
    features?: string[];
  };
}

/** Cuerpo de POST /products/create-complete. `photoUrls` ya subidas, en orden (la primera es la principal). */
export function buildBody(
  state: FormState,
  plan: Plan,
  extra: { canSeeCosts: boolean; storeIds: string[]; photoUrls: { url: string; fileName: string }[]; fallbackInventoryId: string },
): CreateCompleteBody {
  const tracked = state.trackingMode === "SERIAL" || state.trackingMode === "IMEI";
  const tracksLots = state.tracksLots && !tracked;
  const options = state.hasVariants ? usableOptions(state.options).map((option) => ({ name: tidy(option.name), values: option.values })) : [];
  const skuBase = cleanSku(state.skuBase).value;
  const features = state.attributes.map(attributeText).filter(Boolean);
  const shortDescription = state.shortDescription.trim();
  const body: CreateCompleteBody = {
    name: tidy(state.name),
    inventoryId: state.inventoryId || extra.fallbackInventoryId,
    trackingMode: state.trackingMode,
    tracksLots,
    options,
    variants: plan.variants.map((variant) => ({
      attributeValues: variant.attributeValues,
      priceVta: variant.price ?? 0,
      ...(extra.canSeeCosts && variant.cost !== null ? { priceBase: variant.cost } : {}),
      stock: tracked ? 0 : variant.stock,
      ...(variant.sku ? { companySku: variant.sku } : {}),
      ...(variant.barcode ? { barcode: variant.barcode } : {}),
    })),
    channels: { crm: state.channels.crm, web: state.channels.web, storeIds: extra.storeIds },
  };
  if (state.catalogCategoryId) body.categoryId = state.catalogCategoryId;
  if (state.brandId) body.brandId = state.brandId;
  if (skuBase) body.companySku = skuBase;
  // Con algún costo se manda siempre, sí o no: sin la opción el servidor no registra el costo en Inventario.
  if (body.variants.some((variant) => (variant.priceBase ?? 0) > 0)) body.costsIncludeIgv = state.costsIncludeIgv;
  if (extra.photoUrls[0]) body.imageUrl = extra.photoUrls[0].url;
  if (state.purchaseUnit.trim()) {
    body.purchaseUnit = tidy(state.purchaseUnit);
    body.purchaseFactor = Number(state.purchaseFactor.trim() || "1");
  }
  if (tracksLots && plan.totalStock > 0) {
    body.initialLot = { expiresAt: state.expiresAt, ...(state.lotNumber.trim() ? { lotNumber: state.lotNumber.trim() } : {}) };
  }
  const content: NonNullable<CreateCompleteBody["content"]> = {};
  if (shortDescription) content.shortDescription = shortDescription;
  if (extra.photoUrls.length > 1) content.media = extra.photoUrls.map((photo) => ({ kind: "photo", url: photo.url, origin: "uploaded", fileName: photo.fileName.slice(0, 200) }));
  if (features.length) content.features = features;
  if (Object.keys(content).length) body.content = content;
  return body;
}

/** ¿Escribió algo? (para preguntar antes de descartar). */
export function hasTypedData(state: FormState): boolean {
  return Boolean(
    state.name.trim() ||
      state.photos.length ||
      state.simple.price.trim() ||
      state.simple.cost.trim() ||
      state.simple.stock.trim() ||
      state.options.some((option) => option.name.trim() || option.values.length) ||
      state.shortDescription.trim() ||
      state.skuBase.trim() ||
      state.attributes.some((attribute) => attribute.name.trim() || attribute.value.trim()),
  );
}

// ---------------------------------------------------------------------------------------------------------
// Fotos
// ---------------------------------------------------------------------------------------------------------

/** Mira los primeros bytes: un .pdf con nombre .jpg no pasa. */
export async function looksLikeImage(file: Blob): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const jpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const png = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const ascii = (from: number, to: number) => String.fromCharCode(...head.slice(from, to));
  const webp = ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
  return jpeg || png || webp;
}
