/**
 * FEAT-40 F3 — «Guardar cambios» del editor de etiquetas (design §12): medidas → subidas → plantillas.
 *
 * Cada éxito avanza la foto guardada (`saved`) solo en lo suyo, así un reintento no repite lo que ya se guardó; lo
 * que falló queda en `failures` y sigue como cambio sin guardar. Dentro de un paso se intenta cada elemento. Un fallo
 * en medidas corta todo lo que sigue; un fallo en una imagen de campo propio corta las plantillas (las necesitan); un
 * fallo en un logo de tienda (otro servicio) se informa y las plantillas se guardan igual (rulings R5).
 *
 * No muta `draft` ni `saved`: devuelve estados nuevos.
 */
import { apiErrorInfo } from "@/lib/catalog/catalogPayloads";
import type { CustomField, LabelPaperSize, LabelTemplate, LabelTipo } from "@/lib/order-labels/types";
import type { LabelEditorApi, LabelPaperSizeInput } from "@/services/orderLabelsService";
import { NEW_PAPER_SIZE_PREFIX, allTemplates, replaceSize, sameTemplate, toTemplateInput, type EditorState } from "./editorState";

export type SaveStep = "medidas" | "subidas" | "plantillas";
export interface SaveFailure { step: SaveStep; what: string; message: string }
export interface SaveDeps {
  api: LabelEditorApi;
  files: ReadonlyMap<string, Blob>;   // data: URL de la vista previa → archivo preparado para subir
  storeName(id: string): string;
  courierName(id: string): string;
}
export interface SaveResult { draft: EditorState; saved: EditorState; failures: SaveFailure[] }

/** Tamaño que reemplaza a una medida borrada (lo mismo que hace ms-courier en la transacción del DELETE). */
const FALLBACK_SIZE = "10x15";
const UNKNOWN_ERROR = "Error desconocido";
const MISSING_FILE = "Vuelve a subir la imagen.";
/** 413 (multer de ms-courier) o 422 (ParseFilePipe de ms-company) llegan en inglés (rulings R3(b)). */
const IMAGE_REJECTED = "La imagen debe ser PNG o JPG de menos de 1 MB. Vuelve a subirla.";
const CUSTOM_IMAGE = "Imagen de un campo propio";

const own = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

const isStaged = (url: string | null | undefined): url is string => typeof url === "string" && url.startsWith("data:");

const errorMessage = (error: unknown): string => apiErrorInfo(error, UNKNOWN_ERROR).message;

function uploadErrorMessage(error: unknown): string {
  const { status, message } = apiErrorInfo(error, UNKNOWN_ERROR);
  return status === 413 || status === 422 ? IMAGE_REJECTED : message;
}

/** Solo lo que acepta el DTO: el id (provisorio o real) nunca va en el cuerpo. */
const sizeInput = (size: LabelPaperSize): LabelPaperSizeInput => ({ nombre: size.nombre, ancho_mm: size.ancho_mm, alto_mm: size.alto_mm });

const sameSize = (a: LabelPaperSize, b: LabelPaperSize): boolean =>
  a.nombre === b.nombre && a.ancho_mm === b.ancho_mm && a.alto_mm === b.alto_mm;

const isImage = (field: CustomField, url: string): boolean => field.type === "img" && field.img_url === url;

/** Imágenes de campos propios todavía sin subir (data: URL), sin repetidos, de picking, General y variantes. */
function stagedImages(state: EditorState): string[] {
  const urls = allTemplates(state).flatMap((t) => (t.config.custom ?? []).map((f) => (f.type === "img" ? f.img_url : undefined)));
  return [...new Set(urls.filter(isStaged))];
}

/** Pasa a `to` la imagen `from` de todo campo propio de picking, General y variantes. */
function replaceImageUrl(state: EditorState, from: string, to: string): EditorState {
  const swap = (t: LabelTemplate): LabelTemplate => {
    const custom = t.config.custom ?? [];
    if (!custom.some((f) => isImage(f, from))) return t;
    return { ...t, config: { ...t.config, custom: custom.map((f) => (isImage(f, from) ? { ...f, img_url: to } : f)) } };
  };
  return {
    ...state,
    picking: swap(state.picking),
    general: swap(state.general),
    variants: Object.fromEntries(Object.entries(state.variants).map(([courierId, t]): [string, LabelTemplate] => [courierId, swap(t)])),
  };
}

const withoutKey = <T>(record: Record<string, T>, key: string): Record<string, T> =>
  Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));

export async function saveEditor(draft: EditorState, saved: EditorState, deps: SaveDeps): Promise<SaveResult> {
  const { api, files } = deps;
  let d = draft;
  let s = saved;
  const failures: SaveFailure[] = [];
  const fail = (step: SaveStep, what: string, message: string) => failures.push({ step, what, message });

  // 1 · Medidas. Las plantillas pueden apuntar a ellas: con cualquier fallo no se sigue.
  for (const size of draft.paperSizes) {
    if (!size.id.startsWith(NEW_PAPER_SIZE_PREFIX)) continue;
    try {
      const created = await api.createPaperSize(sizeInput(size));
      s = { ...s, paperSizes: [...s.paperSizes, created] };
      d = replaceSize({ ...d, paperSizes: d.paperSizes.map((p) => (p.id === size.id ? created : p)) }, size.id, created.id);
    } catch (error) {
      fail("medidas", `Medida «${size.nombre}»`, errorMessage(error));
    }
  }
  for (const size of draft.paperSizes) {
    const before = saved.paperSizes.find((p) => p.id === size.id);
    if (!before || sameSize(before, size)) continue;
    try {
      const updated = await api.updatePaperSize(size.id, sizeInput(size));
      s = { ...s, paperSizes: s.paperSizes.map((p) => (p.id === size.id ? updated : p)) };
      d = { ...d, paperSizes: d.paperSizes.map((p) => (p.id === size.id ? updated : p)) };
    } catch (error) {
      fail("medidas", `Medida «${size.nombre}»`, errorMessage(error));
    }
  }
  for (const size of saved.paperSizes) {
    if (draft.paperSizes.some((p) => p.id === size.id)) continue;
    try {
      await api.deletePaperSize(size.id);   // un 404 resuelve { reassigned: 0 }: ya no existe, cuenta como borrada (R4)
      s = replaceSize({ ...s, paperSizes: s.paperSizes.filter((p) => p.id !== size.id) }, size.id, FALLBACK_SIZE);
      d = replaceSize(d, size.id, FALLBACK_SIZE);   // el servidor ya las pasó a 10x15: el PUT del paso 3 no puede volver a mandar la medida borrada
    } catch (error) {
      fail("medidas", `Eliminar la medida «${size.nombre}»`, errorMessage(error));
    }
  }
  if (failures.length > 0) return { draft: d, saved: s, failures };

  // 2a · Imágenes de campos propios: cada data: URL una sola vez, aunque la usen varias plantillas.
  let imagesFailed = false;
  for (const url of stagedImages(d)) {
    const file = files.get(url);
    if (!file) {
      imagesFailed = true;
      fail("subidas", CUSTOM_IMAGE, MISSING_FILE);
      continue;
    }
    try {
      const uploaded = await api.uploadAsset(file);
      d = replaceImageUrl(d, url, uploaded.url);
    } catch (error) {
      imagesFailed = true;
      fail("subidas", CUSTOM_IMAGE, uploadErrorMessage(error));
    }
  }

  // 2b · Logos de tienda (ms-company). No frenan las plantillas. El editor solo deja null (quitar) o una data: URL
  // (subir) como cambio; otra URL distinta de la guardada no tiene archivo que subir y se deja como está.
  for (const [storeId, logo] of Object.entries(draft.logos)) {
    if (own(saved.logos, storeId) && saved.logos[storeId] === logo) continue;
    const store = deps.storeName(storeId);
    if (logo === null) {
      try {
        await api.deleteStoreLogo(storeId);
        s = { ...s, logos: { ...s.logos, [storeId]: null } };
      } catch (error) {
        fail("subidas", `Quitar el logo de ${store}`, errorMessage(error));
      }
    } else if (isStaged(logo)) {
      const file = files.get(logo);
      if (!file) {
        fail("subidas", `Logo de ${store}`, MISSING_FILE);
        continue;
      }
      try {
        const { logo_url } = await api.uploadStoreLogo(storeId, file);
        d = { ...d, logos: { ...d.logos, [storeId]: logo_url } };
        s = { ...s, logos: { ...s.logos, [storeId]: logo_url } };
      } catch (error) {
        fail("subidas", `Logo de ${store}`, uploadErrorMessage(error));
      }
    }
  }
  if (imagesFailed) return { draft: d, saved: s, failures };

  // 3 · Plantillas. La respuesta del PUT queda en el borrador y en la foto guardada.
  const put = async (what: string, tipo: LabelTipo, courierId: string | null, template: LabelTemplate): Promise<LabelTemplate | null> => {
    try {
      return await api.saveTemplate(tipo, courierId, toTemplateInput(template));
    } catch (error) {
      fail("plantillas", what, errorMessage(error));
      return null;
    }
  };
  if (!sameTemplate(d.picking, s.picking)) {
    const result = await put("Etiqueta de picking", "picking", null, d.picking);
    if (result) {
      d = { ...d, picking: result };
      s = { ...s, picking: result };
    }
  }
  if (!sameTemplate(d.general, s.general)) {
    const result = await put("Plantilla General de despacho", "despacho", null, d.general);
    if (result) {
      d = { ...d, general: result };
      s = { ...s, general: result };
    }
  }
  for (const [courierId, template] of Object.entries(d.variants)) {
    if (own(s.variants, courierId) && sameTemplate(template, s.variants[courierId])) continue;
    const result = await put(`Variante de ${deps.courierName(courierId)}`, "despacho", courierId, template);
    if (result) {
      d = { ...d, variants: { ...d.variants, [courierId]: result } };
      s = { ...s, variants: { ...s.variants, [courierId]: result } };
    }
  }
  for (const courierId of Object.keys(saved.variants)) {
    if (own(d.variants, courierId)) continue;
    try {
      await api.deleteVariant(courierId);
      s = { ...s, variants: withoutKey(s.variants, courierId) };
    } catch (error) {
      fail("plantillas", `Eliminar la variante de ${deps.courierName(courierId)}`, errorMessage(error));
    }
  }

  return { draft: d, saved: s, failures };
}
