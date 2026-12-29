/**
 * FEAT-40 F4 — ediciones avanzadas del editor de etiquetas (módulo puro, sin React): variantes por courier,
 * campos requeridos, campos propios y medidas de papel propias. Todas son inmutables y devuelven la misma
 * referencia cuando no hay nada que cambiar, igual que `templateEdits.ts` y `editorState.ts` de F3.
 *
 * `isRequired` y `blockHasRequired` son las de F3 (la regla es una sola, la misma que usa el editor para
 * chips e interruptores); se re-exportan aquí para que las pantallas avanzadas importen todo de un lugar.
 */
import type { CustomField, CustomFieldType, DataFieldKey, LabelPaperSize, LabelTemplate } from "@/lib/order-labels/types";
import type { LabelPaperSizeInput } from "@/services/orderLabelsService";
import { NEW_PAPER_SIZE_PREFIX, allTemplates, replaceSize, withTemplate } from "./editorState";
import type { EditorState, EditorTarget } from "./editorState";
import { copyData, setPaperSize } from "./templateEdits";

export { isRequired, blockHasRequired } from "./templateEdits";

const own = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

/* ───────────── variantes por courier ───────────── */

/**
 * Variante nueva de un courier: copia profunda de la General del momento (mockup `mkVariant`), sin id
 * (se crea al guardar), sin requeridos, sin marca de default y sin fecha. Editar la General después
 * no la cambia.
 */
export function makeVariant(general: LabelTemplate, courierId: string): LabelTemplate {
  const copy = copyData(general);
  return { ...copy, id: null, courier_id: courierId, is_default: false, updated_at: null, config: { ...copy.config, required: {} } };
}

/** Pone la variante del courier; `null` la quita (ese courier vuelve a usar la General). */
export function setVariant(state: EditorState, courierId: string, variant: LabelTemplate | null): EditorState {
  if (variant === null) {
    if (!own(state.variants, courierId)) return state;
    return { ...state, variants: Object.fromEntries(Object.entries(state.variants).filter(([id]) => id !== courierId)) };
  }
  if (own(state.variants, courierId) && state.variants[courierId] === variant) return state;
  return { ...state, variants: { ...state.variants, [courierId]: variant } };
}

/* ───────────── requeridos ───────────── */

/**
 * Cierra o abre el candado de un campo (mockup `toggleReq`). Cerrarlo lo agrega a `config.required` (lista
 * ordenada y sin repetidos), fuerza `fields[campo] = true` y enciende el bloque, que es lo que se imprime
 * y lo que fuerza el backend. Abrirlo lo quita, borra la lista si queda vacía y deja el bloque como está.
 * Un bloque que la plantilla no trae no se puede cerrar (nunca se vería); sí se puede quitar un requerido suelto.
 */
export function toggleRequired(t: LabelTemplate, blockId: string, field: string): LabelTemplate {
  const required = t.config.required ?? {};
  const current = own(required, blockId) && Array.isArray(required[blockId]) ? required[blockId] : [];
  if (current.includes(field)) {
    const rest = current.filter((f) => f !== field);
    const next = Object.fromEntries(Object.entries(required).flatMap(([id, list]): [string, string[]][] =>
      id !== blockId ? [[id, list]] : rest.length ? [[id, rest]] : []));
    return { ...t, config: { ...t.config, required: next } };
  }
  if (!t.config.blocks.some((b) => b.id === blockId)) return t;
  return {
    ...t,
    config: {
      ...t.config,
      blocks: t.config.blocks.map((b) => (b.id === blockId ? { ...b, on: true, fields: { ...b.fields, [field]: true } } : b)),
      required: { ...required, [blockId]: [...current, field].sort() },
    },
  };
}

/* ───────────── campos propios ───────────── */

export const MAX_CUSTOM_FIELDS = 10;
export const CUSTOM_TEXT_MAX = 120;   // `text` y `label` (contratos §6.2)

/** Valores iniciales de un campo propio nuevo (mockup `addCust`): solo lo que corresponde a su tipo, más estilo, alineación y condición. */
export function newCustomField(type: CustomFieldType): CustomField {
  const base = { style: "box", align: "center", cond: "all" } as const;
  if (type === "img") return { type, img_size: "m", ...base };
  if (type === "data") return { type, field: "cobrar", ...base };
  return { type, text: "", ...base };
}

const customOf = (t: LabelTemplate): CustomField[] => t.config.custom ?? [];
const validIndex = (list: unknown[], index: number): boolean => Number.isInteger(index) && index >= 0 && index < list.length;
const withCustom = (t: LabelTemplate, custom: CustomField[]): LabelTemplate => ({ ...t, config: { ...t.config, custom } });

/** Agrega un campo propio al final; con 10, sin cambio. */
export function addCustomField(t: LabelTemplate, type: CustomFieldType): LabelTemplate {
  const list = customOf(t);
  if (list.length >= MAX_CUSTOM_FIELDS) return t;
  return withCustom(t, [...list, newCustomField(type)]);
}

/** Cambia claves de un campo propio. Índice fuera de rango o valores que ya estaban, sin cambio. Para cambiar el tipo, `changeCustomFieldType`. */
export function updateCustomField(t: LabelTemplate, index: number, patch: Partial<CustomField>): LabelTemplate {
  const list = customOf(t);
  if (!validIndex(list, index)) return t;
  const current = list[index];
  const keys = Object.keys(patch) as (keyof CustomField)[];
  if (keys.every((key) => Object.is(current[key], patch[key]))) return t;
  return withCustom(t, list.map((f, i) => (i === index ? { ...f, ...patch } : f)));
}

/**
 * Cambia el tipo y conserva todo lo demás escrito (texto, dato, imagen, estilo…): `toTemplateInput` manda solo
 * lo que corresponde al tipo, y volver al tipo anterior recupera lo que había. Solo completa lo que el tipo
 * nuevo necesita: dato sin clave → «cobrar», imagen sin tamaño → «m».
 */
export function changeCustomFieldType(t: LabelTemplate, index: number, type: CustomFieldType): LabelTemplate {
  const list = customOf(t);
  if (!validIndex(list, index) || list[index].type === type) return t;
  const current = list[index];
  const next: CustomField = { ...current, type };
  if (type === "data" && !current.field) next.field = "cobrar";
  if (type === "img" && current.img_size == null) next.img_size = "m";
  return withCustom(t, list.map((f, i) => (i === index ? next : f)));
}

export function removeCustomField(t: LabelTemplate, index: number): LabelTemplate {
  const list = customOf(t);
  if (!validIndex(list, index)) return t;
  return withCustom(t, list.filter((_, i) => i !== index));
}

/**
 * «Insertar dato del pedido»: pone `{clave}` en el cursor, en lugar de la selección, o al final si el campo
 * no tiene foco (`start` null). `caret` es dónde queda el cursor. `null` si el texto pasaría de 120 caracteres.
 */
export function insertVariable(text: string, key: DataFieldKey, start: number | null, end: number | null): { text: string; caret: number } | null {
  const clamp = (n: number) => Math.min(Math.max(n, 0), text.length);
  const from = start === null ? text.length : clamp(start);
  const to = start === null ? from : Math.max(from, clamp(end ?? from));
  const tag = `{${key}}`;
  const next = text.slice(0, from) + tag + text.slice(to);
  if (next.length > CUSTOM_TEXT_MAX) return null;
  return { text: next, caret: from + tag.length };
}

/* ───────────── medidas propias ───────────── */

/** Lo que escribe el usuario en el diálogo de medida (todo texto; `auto` = «Alto automático»). */
export interface PaperSizeForm { nombre: string; ancho: string; alto: string; auto: boolean }

const PAPER_NAME_MAX = 60;
const WIDTH_MM = { min: 40, max: 210 } as const;
const HEIGHT_MM = { min: 30, max: 297 } as const;

const WHOLE_MM = "Usa milímetros enteros.";

/**
 * Qué tiene de malo una medida escrita: `range` si está vacía, no es un número o cae fuera de `[min, max]`; `whole` si
 * está en rango pero no es un entero escrito con dígitos (decimales, signo o notación científica: contratos §6.2 pide
 * enteros); `null` si sirve.
 */
function mmIssue(raw: string, { min, max }: { min: number; max: number }): "range" | "whole" | null {
  const text = raw.trim();
  const n = Number(text);
  if (text === "" || !Number.isFinite(n) || n < min || n > max) return "range";
  return /^\d+$/.test(text) ? null : "whole";
}

/**
 * Primer problema del formulario: el campo que lo tiene y el aviso en castellano. Los del rango son los del mockup
 * (`saveSize`); un valor en rango que no es entero dice «Usa milímetros enteros.».
 */
function paperSizeIssue(form: PaperSizeForm): { field: "nombre" | "ancho" | "alto"; message: string } | null {
  const ancho = mmIssue(form.ancho, WIDTH_MM);
  if (ancho === "range") return { field: "ancho", message: `El ancho debe estar entre ${WIDTH_MM.min} y ${WIDTH_MM.max} mm.` };
  if (ancho === "whole") return { field: "ancho", message: WHOLE_MM };
  const alto = form.auto ? null : mmIssue(form.alto, HEIGHT_MM);
  if (alto === "range") {
    return { field: "alto", message: `El alto debe estar entre ${HEIGHT_MM.min} y ${HEIGHT_MM.max} mm, o marca “Alto automático”.` };
  }
  if (alto === "whole") return { field: "alto", message: WHOLE_MM };
  if (form.nombre.trim().length > PAPER_NAME_MAX) {
    return { field: "nombre", message: `El nombre no puede tener más de ${PAPER_NAME_MAX} caracteres.` };
  }
  return null;
}

/** Primer problema del formulario, en castellano, o `null` si se puede guardar (contratos §6.2: enteros). */
export function paperSizeProblem(form: PaperSizeForm): string | null {
  return paperSizeIssue(form)?.message ?? null;
}

/** El campo del primer problema (el mismo que cuenta `paperSizeProblem`), o `null` si se puede guardar. */
export function paperSizeProblemField(form: PaperSizeForm): "nombre" | "ancho" | "alto" | null {
  return paperSizeIssue(form)?.field ?? null;
}

/**
 * La medida a guardar. Pensada para un formulario que ya pasó `paperSizeProblem`. Sin nombre se arma con
 * la medida en cm, como el mockup (`saveSize`): «10 × 12 cm» o «5 × continuo».
 */
export function paperSizeInput(form: PaperSizeForm): LabelPaperSizeInput {
  const ancho_mm = Number(form.ancho.trim());
  const alto_mm = form.auto ? null : Number(form.alto.trim());
  const nombre = form.nombre.trim() || `${ancho_mm / 10} × ${alto_mm ? `${alto_mm / 10} cm` : "continuo"}`;
  return { nombre, ancho_mm, alto_mm };
}

/** Id provisorio: `nuevo-<n>`, con n = 1 + el mayor número ya usado en las medidas del borrador. */
function nextPaperSizeId(sizes: LabelPaperSize[]): string {
  const used = sizes.map((p) => (p.id.startsWith(NEW_PAPER_SIZE_PREFIX) ? p.id.slice(NEW_PAPER_SIZE_PREFIX.length) : ""))
    .filter((n) => /^\d+$/.test(n)).map(Number);
  return `${NEW_PAPER_SIZE_PREFIX}${Math.max(0, ...used) + 1}`;
}

/** Agrega la medida (aún no creada en el servidor) y la elige en la plantilla `target`. */
export function addPaperSize(state: EditorState, input: LabelPaperSizeInput, target: EditorTarget): { state: EditorState; id: string } {
  const id = nextPaperSizeId(state.paperSizes);
  const added: EditorState = { ...state, paperSizes: [...state.paperSizes, { ...input, id }] };
  return { state: withTemplate(added, target, (t) => setPaperSize(t, id)), id };
}

/** Cambia nombre y medidas de una medida propia (mismo id). Id que no existe o sin cambios, el mismo estado. */
export function updatePaperSize(state: EditorState, id: string, input: LabelPaperSizeInput): EditorState {
  const current = state.paperSizes.find((p) => p.id === id);
  if (!current || (current.nombre === input.nombre && current.ancho_mm === input.ancho_mm && current.alto_mm === input.alto_mm)) return state;
  return { ...state, paperSizes: state.paperSizes.map((p) => (p === current ? { ...input, id } : p)) };
}

/** Quita una medida propia; toda plantilla que la usaba pasa a «10x15», como hace el servidor al borrarla. */
export function removePaperSize(state: EditorState, id: string): EditorState {
  if (!state.paperSizes.some((p) => p.id === id)) return state;
  return { ...replaceSize(state, id, "10x15"), paperSizes: state.paperSizes.filter((p) => p.id !== id) };
}

/** Cuántas plantillas (picking, General y variantes) usan la medida. */
export function templatesUsingSize(state: EditorState, id: string): number {
  return allTemplates(state).filter((t) => t.size === id).length;
}
