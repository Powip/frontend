/**
 * FEAT-40 F3 — ediciones de una plantilla de etiqueta (módulo puro). Todas son inmutables: devuelven
 * una plantilla nueva, o la misma referencia si no hay nada que cambiar.
 *
 * El interruptor sigue lo que se imprime (`isBlockVisible` de F2) y el chip, lo guardado en el campo
 * (mockup `togF`, auditoría #36): un campo requerido por el courier no se apaga y un bloque con
 * requeridos no se apaga. Los bloques que el catálogo del frontend no conoce (backend más nuevo) se
 * conservan tal cual en cada edición.
 */
import { isBlockVisible, requiredFields } from "@/lib/order-labels/visibility";
import type { BlockTextSize, HeaderMode, LabelBlock, LabelTemplate, LabelTemplateInput, SizeKey, TemplateConfig } from "@/lib/order-labels/types";

/** El courier exige el campo (`config.required`, solo variantes de despacho). */
export function isRequired(t: LabelTemplate, blockId: string, field: string): boolean {
  return requiredFields(t, blockId).includes(field);
}

/** El bloque tiene algún campo requerido: se imprime siempre y su interruptor queda trabado. */
export function blockHasRequired(t: LabelTemplate, blockId: string): boolean {
  return requiredFields(t, blockId).length > 0;
}

/** Copia profunda de datos JSON (objetos y arreglos). No usa `structuredClone`: el jsdom de los tests no lo trae. */
export function copyData<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => copyData(item)) as T;
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copyData(item)])) as T;
  }
  return value;
}

const withConfig = (t: LabelTemplate, patch: Partial<TemplateConfig>): LabelTemplate => ({ ...t, config: { ...t.config, ...patch } });

const hasBlock = (t: LabelTemplate, blockId: string): boolean => t.config.blocks.some((b) => b.id === blockId);

const editBlock = (t: LabelTemplate, blockId: string, edit: (b: LabelBlock) => LabelBlock): LabelTemplate =>
  withConfig(t, { blocks: t.config.blocks.map((b) => (b.id === blockId ? edit(b) : b)) });

export function setPaperSize(t: LabelTemplate, size: SizeKey): LabelTemplate {
  return { ...t, size };
}

export function setA4PerSheet(t: LabelTemplate, n: 1 | 2 | 4): LabelTemplate {
  return { ...t, a4_por_hoja: n };
}

export function setHeaderMode(t: LabelTemplate, mode: HeaderMode): LabelTemplate {
  return { ...t, header_mode: mode };
}

/**
 * «Tamaño del texto» del bloque: `null` = Normal (se quita la clave, así la plantilla sigue idéntica a la de antes y un
 * ms-courier sin esta función no la rechaza). Bloque desconocido o mismo valor: la misma plantilla.
 */
export function setBlockSize(t: LabelTemplate, blockId: string, size: BlockTextSize | null): LabelTemplate {
  const block = t.config.blocks.find((b) => b.id === blockId);
  if (!block || (block.size ?? null) === size) return t;
  return editBlock(t, blockId, (b) => {
    const { size: _old, ...rest } = b;
    return size === null ? rest : { ...rest, size };
  });
}

/** Prende o apaga el bloque según se imprima o no. No apaga un bloque con requeridos. */
export function toggleBlock(t: LabelTemplate, blockId: string): LabelTemplate {
  if (!hasBlock(t, blockId) || blockHasRequired(t, blockId)) return t;
  const on = !isBlockVisible(t, blockId);
  return editBlock(t, blockId, (b) => ({ ...b, on }));
}

/**
 * Invierte lo guardado en el campo y nada más (mockup `togF`): con el bloque apagado, un campo encendido
 * se apaga y el bloque sigue apagado. Si el campo queda encendido, enciende también el bloque. No apaga
 * un requerido.
 */
export function toggleField(t: LabelTemplate, blockId: string, field: string): LabelTemplate {
  if (!hasBlock(t, blockId) || isRequired(t, blockId, field)) return t;
  return editBlock(t, blockId, (b) => {
    const on = b.fields?.[field] !== true;
    return { ...b, ...(on ? { on: true } : {}), fields: { ...b.fields, [field]: on } };
  });
}

/** Cambia el bloque `index` con su vecino de arriba (-1) o de abajo (1). Fuera de rango, sin cambio. */
export function moveBlock(t: LabelTemplate, index: number, delta: -1 | 1): LabelTemplate {
  const blocks = t.config.blocks;
  const to = index + delta;
  if (!Number.isInteger(index) || index < 0 || index >= blocks.length || to < 0 || to >= blocks.length) return t;
  const next = [...blocks];
  [next[index], next[to]] = [next[to], next[index]];
  return withConfig(t, { blocks: next });
}

/** Guarda el texto tal cual (también vacío o con espacios): `toTemplateInput` lo limpia al comparar y al guardar. */
export function setTitle(t: LabelTemplate, key: string, value: string): LabelTemplate {
  return withConfig(t, { labels: { ...t.config.labels, [key]: value } });
}

export function setOpt<K extends keyof TemplateConfig["opts"]>(t: LabelTemplate, key: K, value: TemplateConfig["opts"][K]): LabelTemplate {
  return withConfig(t, { opts: { ...t.config.opts, [key]: value } });
}

/**
 * «Restaurar»: papel, hoja, encabezado y config salen del default de POWIP (copia profunda; títulos y
 * campos propios vuelven a vacío). Se quedan la identidad (`id`, `tipo`, `courier_id`, `is_default`,
 * `updated_at`) y los requeridos del courier. Cada requerido queda con `fields[campo] = true`, que es lo
 * que fuerza el backend (contratos §6.2); el backend no toca `on`, pero acá también se enciende el bloque:
 * con requeridos se imprime igual (`isBlockVisible`) y así el interruptor muestra lo que sale.
 */
export function restoredTemplate(current: LabelTemplate, defaults: LabelTemplateInput): LabelTemplate {
  const config = copyData(defaults.config);
  const required = copyData(current.config.required ?? {});
  for (const [blockId, fields] of Object.entries(required)) {
    const block = config.blocks.find((b) => b.id === blockId);
    if (!block || !Array.isArray(fields) || fields.length === 0) continue;
    block.on = true;
    for (const field of fields) block.fields[field] = true;
  }
  return {
    ...current,
    size: defaults.size,
    a4_por_hoja: defaults.a4_por_hoja,
    header_mode: defaults.header_mode,
    config: { ...config, required },
  };
}
