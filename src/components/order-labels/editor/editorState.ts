/**
 * FEAT-40 F3 — estado del editor de etiquetas (módulo puro, sin React).
 *
 * Todo lo que el editor cambia (plantillas, medidas propias, logos de tienda) vive en un `EditorState`
 * hasta «Guardar cambios» (design §12). Se compara el borrador con la foto guardada por lo que viaja
 * al servidor (`toTemplateInput`), así un título escrito y borrado o un `fields` con otro orden de
 * claves no cuentan como cambio. Las funciones no mutan lo que reciben.
 */
import type {
  CustomField, LabelPaperSize, LabelTemplate, LabelTemplateInput, LabelTemplatesResponse, LabelTipo, SizeKey, TemplateConfig,
} from "@/lib/order-labels/types";
import { isBlockTextSize } from "@/lib/order-labels/types";

export type EditorTab = LabelTipo;   // "picking" | "despacho", igual que ?tab=
export type EditorTarget = { tab: "picking" } | { tab: "despacho"; courierId: string | null };  // courierId null = General

export interface EditorState {
  picking: LabelTemplate;
  general: LabelTemplate;
  variants: Record<string, LabelTemplate>;   // courierId → variante
  paperSizes: LabelPaperSize[];               // ids que empiezan con NEW_PAPER_SIZE_PREFIX = aún no creadas (F4)
  logos: Record<string, string | null>;       // storeId → URL guardada, data: URL por subir, o null
}

export interface EditorStore { id: string; name: string; logo_url?: string | null }

export const NEW_PAPER_SIZE_PREFIX = "nuevo-";

const own = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

/** Estado inicial: las plantillas del servidor y el logo de cada tienda de la sesión (todas: el renderer usa la sesión entera). */
export function editorStateFrom(data: LabelTemplatesResponse, stores: EditorStore[]): EditorState {
  return {
    picking: data.picking,
    general: data.despacho.general,
    variants: Object.fromEntries(data.despacho.variants.flatMap((v): [string, LabelTemplate][] => (v.courier_id ? [[v.courier_id, v]] : []))),
    paperSizes: [...data.paper_sizes],
    logos: Object.fromEntries(stores.map((s): [string, string | null] => [s.id, s.logo_url ?? null])),
  };
}

/** Títulos recortados y sin vacíos: vacío o solo espacios = el título de POWIP (contratos §3). */
function cleanLabels(labels: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(labels ?? {}).flatMap(([key, value]): [string, string][] => {
      const text = typeof value === "string" ? value.trim() : "";
      return text ? [[key, text]] : [];
    }),
  );
}

/** Requeridos como conjunto: cada lista sin repetidos y ordenada; sin listas vacías. */
function cleanRequired(required: Record<string, string[]>): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(required ?? {}).flatMap(([blockId, fields]): [string, string[]][] => {
      const list = Array.isArray(fields) ? [...new Set(fields)].sort() : [];
      return list.length ? [[blockId, list]] : [];
    }),
  );
}

/**
 * Solo las claves del tipo del campo (texto: `text`; imagen: `img_url` + `img_size`; dato: `field` + `label`)
 * más `style`, `align` y `cond`, sin claves `undefined`. `img_url: ""` no viaja (ms-courier lo rechaza);
 * `label: ""` sí (= dato sin título).
 */
function cleanCustom(field: CustomField): CustomField {
  const out: CustomField = { type: field.type, style: field.style, align: field.align, cond: field.cond };
  if (field.type === "text") {
    if (field.text != null) out.text = field.text;
  } else if (field.type === "img") {
    if (field.img_url) out.img_url = field.img_url;
    if (field.img_size != null) out.img_size = field.img_size;
  } else if (field.type === "data") {
    if (field.field != null) out.field = field.field;
    if (field.label != null) out.label = field.label;
  }
  return out;
}

/** Lo que se manda al guardar (PUT), limpio. Conserva los bloques que el catálogo del frontend no conoce. */
export function toTemplateInput(t: LabelTemplate): LabelTemplateInput {
  const c = t.config;
  const config: TemplateConfig = {
    blocks: c.blocks.map((b) => ({ id: b.id, on: b.on, fields: { ...b.fields }, ...(isBlockTextSize(b.size) ? { size: b.size } : {}) })),
    required: cleanRequired(c.required),
    labels: cleanLabels(c.labels),
    custom: (c.custom ?? []).map(cleanCustom),
    opts: { ...c.opts },
  };
  return { size: t.size, a4_por_hoja: t.a4_por_hoja, header_mode: t.header_mode, config };
}

/** Claves con valor `undefined` cuentan como ausentes (como en el JSON que viaja). */
const definedKeys = (obj: object): string[] => Object.keys(obj).filter((k) => (obj as Record<string, unknown>)[k] !== undefined);

/** Igualdad de datos: objetos sin importar el orden de claves; arreglos en orden. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b || Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, i) => deepEqual(item, b[i]));
  }
  const keysA = definedKeys(a);
  if (keysA.length !== definedKeys(b).length) return false;
  const recA = a as Record<string, unknown>;
  const recB = b as Record<string, unknown>;
  return keysA.every((k) => own(recB, k) && deepEqual(recA[k], recB[k]));
}

/** Misma plantilla para guardar (ignora id, courier, `is_default` y `updated_at`). */
export function sameTemplate(a: LabelTemplate, b: LabelTemplate): boolean {
  return deepEqual(toTemplateInput(a), toTemplateInput(b));
}

const sizesById = (sizes: LabelPaperSize[]) =>
  Object.fromEntries(sizes.map((p): [string, Omit<LabelPaperSize, "id">] => [p.id, { nombre: p.nombre, ancho_mm: p.ancho_mm, alto_mm: p.alto_mm }]));

/** Hay algo sin guardar: plantillas, variantes creadas o quitadas, medidas (sin importar el orden) o logos. */
export function isDirty(draft: EditorState, saved: EditorState): boolean {
  if (!sameTemplate(draft.picking, saved.picking) || !sameTemplate(draft.general, saved.general)) return true;
  const couriers = Object.keys(draft.variants).sort();
  if (!deepEqual(couriers, Object.keys(saved.variants).sort())) return true;
  if (couriers.some((id) => !sameTemplate(draft.variants[id], saved.variants[id]))) return true;
  if (!deepEqual(sizesById(draft.paperSizes), sizesById(saved.paperSizes))) return true;
  return !deepEqual(draft.logos, saved.logos);
}

/** La plantilla que edita el destino; `null` = ese courier no tiene variante (usa la General). */
export function templateOf(state: EditorState, target: EditorTarget): LabelTemplate | null {
  if (target.tab === "picking") return state.picking;
  if (target.courierId === null) return state.general;
  return own(state.variants, target.courierId) ? state.variants[target.courierId] : null;
}

/** Aplica `edit` a la plantilla del destino. Sin plantilla, o si `edit` devuelve la misma, devuelve el mismo estado. */
export function withTemplate(state: EditorState, target: EditorTarget, edit: (t: LabelTemplate) => LabelTemplate): EditorState {
  const current = templateOf(state, target);
  if (!current) return state;
  const next = edit(current);
  if (next === current) return state;
  if (target.tab === "picking") return { ...state, picking: next };
  if (target.courierId === null) return { ...state, general: next };
  return { ...state, variants: { ...state.variants, [target.courierId]: next } };
}

/** Picking, General y variantes, en ese orden. */
export function allTemplates(state: EditorState): LabelTemplate[] {
  return [state.picking, state.general, ...Object.values(state.variants)];
}

/**
 * Pasa a `to` toda plantilla con `size === from` (id provisorio → id real al crear una medida; medida
 * borrada → "10x15", como hace el servidor). No toca `paperSizes`. Sin cambios, devuelve el mismo estado.
 */
export function replaceSize(state: EditorState, from: SizeKey, to: SizeKey): EditorState {
  const uses = (t: LabelTemplate) => t.size === from;
  if (from === to || !allTemplates(state).some(uses)) return state;
  const swap = (t: LabelTemplate): LabelTemplate => (uses(t) ? { ...t, size: to } : t);
  return {
    ...state,
    picking: swap(state.picking),
    general: swap(state.general),
    variants: Object.fromEntries(Object.entries(state.variants).map(([courierId, t]): [string, LabelTemplate] => [courierId, swap(t)])),
  };
}
