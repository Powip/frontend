/**
 * FEAT-40 F2 — cuándo se muestra un bloque o un campo (doc §7.4, que manda sobre el `F` del mockup).
 * Módulo puro. Los campos obligatorios (`required`, solo variantes de despacho) se ven aunque el
 * bloque o el campo estén apagados; un bloque o campo que la plantilla no trae cuenta como apagado.
 */
import type { LabelTemplate } from "./types";

const has = (obj: object | null | undefined, key: string): boolean =>
  obj != null && Object.prototype.hasOwnProperty.call(obj, key);

/**
 * Campos obligatorios del bloque; vacío si no hay (o si la config viene desfasada).
 * El editor (F3 `templateEdits.ts`: `isRequired`, `blockHasRequired`) usa esta misma regla.
 */
export function requiredFields(template: LabelTemplate, blockId: string): readonly string[] {
  const required = template.config?.required;
  if (!has(required, blockId)) return [];
  const list = required[blockId];
  return Array.isArray(list) ? list : [];
}

function findBlock(template: LabelTemplate, blockId: string) {
  const blocks = template.config?.blocks;
  return Array.isArray(blocks) ? blocks.find((b) => b?.id === blockId) : undefined;
}

/**
 * El bloque se imprime: la plantilla lo trae y está encendido o tiene al menos un campo obligatorio.
 * Un bloque que no está en `config.blocks` nunca se ve, aunque figure en `required` (mockup `blkOn`).
 */
export function isBlockVisible(template: LabelTemplate, blockId: string): boolean {
  const block = findBlock(template, blockId);
  if (!block) return false;
  return block.on === true || requiredFields(template, blockId).length > 0;
}

/** El campo se imprime: es obligatorio, o su bloque está encendido y el campo también. */
export function isFieldVisible(template: LabelTemplate, blockId: string, field: string): boolean {
  if (requiredFields(template, blockId).includes(field)) return true;
  const block = findBlock(template, blockId);
  if (!block || block.on !== true || !has(block.fields, field)) return false;
  return block.fields[field] === true;
}
