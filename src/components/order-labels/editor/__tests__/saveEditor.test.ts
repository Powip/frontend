/**
 * FEAT-40 F3 — `saveEditor`: medidas → subidas → plantillas (design §12). Cada éxito avanza la foto guardada, así un
 * reintento no repite lo que ya se guardó. Rulings R3(b), R4, R5 y R7(b) de rulings-F3-F4.md.
 */
import { AxiosError } from "axios";
import type { CustomField, LabelTemplate, LabelTemplateInput, LabelTipo } from "@/lib/order-labels/types";
import type { LabelEditorApi, LabelPaperSizeInput } from "@/services/orderLabelsService";
import { editorStateFrom, isDirty, toTemplateInput, withTemplate, type EditorState } from "../editorState";
import { saveEditor, type SaveDeps } from "../saveEditor";
import { setPaperSize, toggleBlock } from "../templateEdits";
import { labelTemplateFixture, templatesResponseFixture } from "./fixtures";

beforeEach(() => jest.clearAllMocks());

const tpl = labelTemplateFixture;
const P = { tab: "picking" } as const;
const ASSET_URL = "https://sb.test/label-assets/c1/a.png";
const DATA_A = "data:image/png;base64,AA";
const DATA_B = "data:image/png;base64,BB";
const UPLOAD_REJECTED = "La imagen debe ser PNG o JPG de menos de 1 MB. Vuelve a subirla.";
const stores = [{ id: "s-kunca", name: "KUNCA", logo_url: "https://cdn.test/k.png" }, { id: "s-livii", name: "LIVII" }];
const saved = editorStateFrom(templatesResponseFixture(), stores);
const withShalom = editorStateFrom(templatesResponseFixture({ variants: [tpl("despacho", { id: "v1", courier_id: "c-shalom" })] }), stores);

type FakeApi = jest.Mocked<LabelEditorApi>;

/** Cada método por defecto anota su llamada en `calls`; los que se pasan en `overrides` la reemplazan (y no anotan). */
function fakeApi(overrides: Partial<FakeApi> = {}): { api: FakeApi; calls: string[] } {
  const calls: string[] = [];
  let created = 0;
  const api: FakeApi = {
    createPaperSize: jest.fn(async (input: LabelPaperSizeInput) => {
      calls.push(`POST medida ${input.nombre}`);
      created += 1;
      return { id: `uuid-${created}`, ...input };
    }),
    updatePaperSize: jest.fn(async (id: string, input: LabelPaperSizeInput) => {
      calls.push(`PUT medida ${id}`);
      return { id, ...input };
    }),
    deletePaperSize: jest.fn(async (id: string) => {
      calls.push(`DELETE medida ${id}`);
      return { reassigned: 1 };
    }),
    uploadAsset: jest.fn(async () => {
      calls.push("POST asset");
      return { url: ASSET_URL };
    }),
    uploadStoreLogo: jest.fn(async (storeId: string) => {
      calls.push(`POST logo ${storeId}`);
      return { logo_url: `https://sb.test/logos/${storeId}.png` };
    }),
    deleteStoreLogo: jest.fn(async (storeId: string) => {
      calls.push(`DELETE logo ${storeId}`);
    }),
    saveTemplate: jest.fn(async (tipo: LabelTipo, courierId: string | null, input: LabelTemplateInput) => {
      calls.push(`PUT ${tipo} ${courierId ?? "general"}`);
      return { ...labelTemplateFixture(tipo), ...input, id: `saved-${tipo}-${courierId ?? "g"}`, courier_id: courierId, is_default: false };
    }),
    deleteVariant: jest.fn(async (courierId: string) => {
      calls.push(`DELETE variante ${courierId}`);
    }),
    ...overrides,
  };
  return { api, calls };
}

const STORE_NAMES: Record<string, string> = { "s-kunca": "KUNCA", "s-livii": "LIVII" };
const COURIER_NAMES: Record<string, string> = { "c-shalom": "Shalom", "c-olva": "Olva Courier" };
const deps = (api: LabelEditorApi, files: ReadonlyMap<string, Blob> = new Map()): SaveDeps => ({
  api,
  files,
  storeName: (id) => STORE_NAMES[id] ?? "?",
  courierName: (id) => COURIER_NAMES[id] ?? "?",
});

const axiosError = (status: number, message: string) => Object.assign(new AxiosError("x"), { response: { status, data: { message } } });

const img = (img_url: string): CustomField => ({ type: "img", img_url, img_size: "m", style: "", align: "center", cond: "all" });
const withCustom = (t: LabelTemplate, custom: CustomField[]): LabelTemplate => ({ ...t, config: { ...t.config, custom } });

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

describe("saveEditor", () => {
  it("sin cambios no llama a nada", async () => {
    const { api, calls } = fakeApi();
    expect(await saveEditor(saved, saved, deps(api))).toEqual({ draft: saved, saved, failures: [] });
    expect(calls).toEqual([]);
  });

  it("orden medidas → subidas → plantillas y el id real reemplaza al provisorio en todas las plantillas", async () => {
    const draft = { ...saved,
      paperSizes: [{ id: "nuevo-1", nombre: "Rollo 5 × 8", ancho_mm: 50, alto_mm: 80 }],
      picking: setPaperSize(saved.picking, "nuevo-1"),
      variants: { "c-shalom": tpl("despacho", { courier_id: "c-shalom", size: "nuevo-1" }) },
      logos: { ...saved.logos, "s-livii": "data:image/png;base64,AA" } };
    const { api, calls } = fakeApi();
    const r = await saveEditor(draft, saved, deps(api, new Map([["data:image/png;base64,AA", new Blob(["x"])]])));
    expect(calls).toEqual(["POST medida Rollo 5 × 8", "POST logo s-livii", "PUT picking general", "PUT despacho c-shalom"]);
    expect(api.saveTemplate.mock.calls[0][2].size).toBe("uuid-1");
    expect(r.failures).toEqual([]);
    expect(isDirty(r.draft, r.saved)).toBe(false);
    expect(r.saved.logos["s-livii"]).toBe("https://sb.test/logos/s-livii.png");
  });

  it("el POST de una medida nueva no manda el id provisorio (el DTO rechaza propiedades de más)", async () => {
    const draft = { ...saved, paperSizes: [{ id: "nuevo-1", nombre: "Rollo 5 × 8", ancho_mm: 50, alto_mm: null }] };
    const { api } = fakeApi();
    const r = await saveEditor(draft, saved, deps(api));
    expect(api.createPaperSize).toHaveBeenCalledWith({ nombre: "Rollo 5 × 8", ancho_mm: 50, alto_mm: null });
    expect(Object.keys(api.createPaperSize.mock.calls[0][0]).sort()).toEqual(["alto_mm", "ancho_mm", "nombre"]);
    expect(r.draft.paperSizes).toEqual([{ id: "uuid-1", nombre: "Rollo 5 × 8", ancho_mm: 50, alto_mm: null }]);
    expect(r.saved.paperSizes).toEqual(r.draft.paperSizes);
  });

  it("borrar una medida en uso imita el paso a 10x15 del servidor: no hay PUT de plantillas solo por eso", async () => {
    const withSize = { ...saved, paperSizes: [{ id: "uuid-9", nombre: "Olva", ancho_mm: 100, alto_mm: 120 }], picking: setPaperSize(saved.picking, "uuid-9") };
    const draft = { ...withSize, paperSizes: [], picking: setPaperSize(withSize.picking, "10x15") };
    const { api, calls } = fakeApi();
    const r = await saveEditor(draft, withSize, deps(api));
    expect(calls).toEqual(["DELETE medida uuid-9"]);
    expect(isDirty(r.draft, r.saved)).toBe(false);
  });

  it("borrar una medida bien reasigna también el borrador: una plantilla que todavía la usa sale en el PUT con 10x15", async () => {
    const withSize = { ...saved, paperSizes: [{ id: "uuid-9", nombre: "Olva", ancho_mm: 100, alto_mm: 120 }], picking: setPaperSize(saved.picking, "uuid-9") };
    // El borrador quita la medida pero la plantilla de picking sigue apuntando a ella y tiene otro cambio (el bloque «nota»).
    const draft = { ...withTemplate(withSize, P, (t) => toggleBlock(t, "nota")), paperSizes: [] };
    expect(draft.picking.size).toBe("uuid-9");
    const { api, calls } = fakeApi();
    const r = await saveEditor(draft, withSize, deps(api));
    expect(calls).toEqual(["DELETE medida uuid-9", "PUT picking general"]);
    expect(api.saveTemplate.mock.calls[0][2].size).toBe("10x15");
    expect(r.failures).toEqual([]);
  });

  it("una medida que ya no existe (404 → reassigned 0) cuenta como borrada: sale de lo guardado y lo que la usaba pasa a 10x15", async () => {
    const withSize = { ...saved, paperSizes: [{ id: "uuid-9", nombre: "Olva", ancho_mm: 100, alto_mm: 120 }], picking: setPaperSize(saved.picking, "uuid-9") };
    const draft = { ...withSize, paperSizes: [], picking: setPaperSize(withSize.picking, "10x15") };
    const { api } = fakeApi({ deletePaperSize: jest.fn().mockResolvedValue({ reassigned: 0 }) });
    const r = await saveEditor(draft, withSize, deps(api));
    expect(api.deletePaperSize).toHaveBeenCalledWith("uuid-9");
    expect(r.failures).toEqual([]);
    expect(r.saved.paperSizes).toEqual([]);
    expect(r.saved.picking.size).toBe("10x15");
    expect(api.saveTemplate).not.toHaveBeenCalled();
    expect(isDirty(r.draft, r.saved)).toBe(false);
  });

  it("una medida editada viaja con PUT, sin id en el cuerpo, y queda guardada", async () => {
    const withSize = { ...saved, paperSizes: [{ id: "uuid-9", nombre: "Olva", ancho_mm: 100, alto_mm: 120 }] };
    const draft = { ...withSize, paperSizes: [{ id: "uuid-9", nombre: "Olva grande", ancho_mm: 100, alto_mm: 150 }] };
    const { api, calls } = fakeApi();
    const r = await saveEditor(draft, withSize, deps(api));
    expect(calls).toEqual(["PUT medida uuid-9"]);
    expect(api.updatePaperSize).toHaveBeenCalledWith("uuid-9", { nombre: "Olva grande", ancho_mm: 100, alto_mm: 150 });
    expect(Object.keys(api.updatePaperSize.mock.calls[0][1]).sort()).toEqual(["alto_mm", "ancho_mm", "nombre"]);
    expect(r.saved.paperSizes).toEqual(draft.paperSizes);
    expect(isDirty(r.draft, r.saved)).toBe(false);
  });

  it("si falla una medida no se intenta lo siguiente y el borrador conserva el id provisorio", async () => {
    const { api, calls } = fakeApi({ createPaperSize: jest.fn().mockRejectedValue(axiosError(400, "El ancho debe estar entre 40 y 210")) });
    const draft = { ...saved, paperSizes: [{ id: "nuevo-1", nombre: "Rara", ancho_mm: 50, alto_mm: null }], picking: setPaperSize(saved.picking, "nuevo-1") };
    const r = await saveEditor(draft, saved, deps(api));
    expect(calls).toEqual([]);
    expect(r.failures).toEqual([{ step: "medidas", what: "Medida «Rara»", message: "El ancho debe estar entre 40 y 210" }]);
    expect(r.draft.picking.size).toBe("nuevo-1");
    expect(r.saved).toEqual(saved);
  });

  it("dentro del paso de medidas se intenta cada una; el reintento solo crea la que falló", async () => {
    const draft = { ...saved,
      paperSizes: [{ id: "nuevo-1", nombre: "A", ancho_mm: 50, alto_mm: 80 }, { id: "nuevo-2", nombre: "B", ancho_mm: 60, alto_mm: 90 }],
      picking: setPaperSize(saved.picking, "nuevo-1"),
      general: setPaperSize(saved.general, "nuevo-2") };
    const { api } = fakeApi({
      createPaperSize: jest.fn()
        .mockRejectedValueOnce(axiosError(400, "Ya tienes una medida con ese nombre"))
        .mockImplementationOnce(async (input: LabelPaperSizeInput) => ({ id: "uuid-2", ...input })),
    });
    const r1 = await saveEditor(draft, saved, deps(api));
    expect(api.createPaperSize).toHaveBeenCalledTimes(2);
    expect(r1.failures).toEqual([{ step: "medidas", what: "Medida «A»", message: "Ya tienes una medida con ese nombre" }]);
    expect(r1.draft.paperSizes.map((p) => p.id)).toEqual(["nuevo-1", "uuid-2"]);
    expect(r1.draft.picking.size).toBe("nuevo-1");
    expect(r1.draft.general.size).toBe("uuid-2");
    expect(r1.saved.paperSizes).toEqual([{ id: "uuid-2", nombre: "B", ancho_mm: 60, alto_mm: 90 }]);
    expect(api.saveTemplate).not.toHaveBeenCalled();

    const second = fakeApi();
    const r2 = await saveEditor(r1.draft, r1.saved, deps(second.api));
    expect(second.calls).toEqual(["POST medida A", "PUT picking general", "PUT despacho general"]);
    expect(second.api.saveTemplate.mock.calls.map(([, , input]) => input.size)).toEqual(["uuid-1", "uuid-2"]);
    expect(isDirty(r2.draft, r2.saved)).toBe(false);
  });

  it("una medida que no se puede editar (también un 404) o borrar se informa con el mensaje del servidor y frena las plantillas", async () => {
    const withSizes = { ...saved, paperSizes: [
      { id: "uuid-8", nombre: "Vieja", ancho_mm: 80, alto_mm: null },
      { id: "uuid-9", nombre: "Olva", ancho_mm: 100, alto_mm: 120 },
    ] };
    const draft = { ...withTemplate(withSizes, P, (t) => toggleBlock(t, "nota")), paperSizes: [{ id: "uuid-9", nombre: "Olva grande", ancho_mm: 100, alto_mm: 150 }] };
    const { api } = fakeApi({
      updatePaperSize: jest.fn().mockRejectedValue(axiosError(404, "Medida no encontrada")),
      deletePaperSize: jest.fn().mockRejectedValue(axiosError(403, "Solo un administrador puede editar las etiquetas")),
    });
    const r = await saveEditor(draft, withSizes, deps(api));
    expect(r.failures).toEqual([
      { step: "medidas", what: "Medida «Olva grande»", message: "Medida no encontrada" },
      { step: "medidas", what: "Eliminar la medida «Vieja»", message: "Solo un administrador puede editar las etiquetas" },
    ]);
    expect(r.saved).toEqual(withSizes);
    expect(api.saveTemplate).not.toHaveBeenCalled();
  });

  it("reintento: el logo subido no se repite cuando la plantilla dio 403", async () => {
    const draft = { ...withTemplate(saved, { tab: "picking" }, (t) => toggleBlock(t, "nota")), logos: { ...saved.logos, "s-livii": "data:image/png;base64,AA" } };
    const files = new Map([["data:image/png;base64,AA", new Blob(["x"])]]);
    const first = fakeApi({ saveTemplate: jest.fn().mockRejectedValue(axiosError(403, "Solo un administrador puede editar las etiquetas")) });
    const r1 = await saveEditor(draft, saved, deps(first.api, files));
    expect(r1.failures).toEqual([{ step: "plantillas", what: "Etiqueta de picking", message: "Solo un administrador puede editar las etiquetas" }]);
    expect(isDirty(r1.draft, r1.saved)).toBe(true);
    const second = fakeApi();
    await saveEditor(r1.draft, r1.saved, deps(second.api, files));
    expect(second.calls).toEqual(["PUT picking general"]);
  });

  it("el logo falla y la plantilla se guarda", async () => {
    const draft = { ...withTemplate(saved, P, (t) => toggleBlock(t, "nota")), logos: { ...saved.logos, "s-livii": DATA_A } };
    const { api, calls } = fakeApi({ uploadStoreLogo: jest.fn().mockRejectedValue(axiosError(403, "No tienes permiso para editar esta tienda")) });
    const r = await saveEditor(draft, saved, deps(api, new Map([[DATA_A, new Blob(["a"])]])));
    expect(calls).toEqual(["PUT picking general"]);
    expect(r.failures).toEqual([{ step: "subidas", what: "Logo de LIVII", message: "No tienes permiso para editar esta tienda" }]);
    expect(r.saved.picking).toBe(r.draft.picking);
    expect(r.draft.logos["s-livii"]).toBe(DATA_A);
    expect(r.saved.logos["s-livii"]).toBeNull();
    expect(isDirty(r.draft, r.saved)).toBe(true);
  });

  it("logo sin archivo preparado → «Logo de …» / «Vuelve a subir la imagen.», y las plantillas se guardan igual", async () => {
    const draft = { ...withTemplate(saved, P, (t) => toggleBlock(t, "nota")), logos: { ...saved.logos, "s-livii": DATA_A } };
    const { api, calls } = fakeApi();
    const r = await saveEditor(draft, saved, deps(api));
    expect(calls).toEqual(["PUT picking general"]);
    expect(r.failures).toEqual([{ step: "subidas", what: "Logo de LIVII", message: "Vuelve a subir la imagen." }]);
  });

  it.each([413, 422])("un %i al subir un logo o una imagen pide volver a subirla en castellano", async (status) => {
    const draft = { ...saved, general: withCustom(saved.general, [img(DATA_B)]), logos: { ...saved.logos, "s-livii": DATA_A } };
    const { api } = fakeApi({
      uploadAsset: jest.fn().mockRejectedValue(axiosError(status, "File too large")),
      uploadStoreLogo: jest.fn().mockRejectedValue(axiosError(status, "Validation failed (expected size is less than 1000000)")),
    });
    const r = await saveEditor(draft, saved, deps(api, new Map([[DATA_A, new Blob(["a"])], [DATA_B, new Blob(["b"])]])));
    expect(r.failures).toEqual([
      { step: "subidas", what: "Imagen de un campo propio", message: UPLOAD_REJECTED },
      { step: "subidas", what: "Logo de LIVII", message: UPLOAD_REJECTED },
    ]);
  });

  it("la misma imagen en la General y en una variante se sube una vez", async () => {
    const draft = { ...saved,
      general: withCustom(saved.general, [img(DATA_B)]),
      variants: { "c-shalom": withCustom(tpl("despacho", { courier_id: "c-shalom" }), [img(DATA_B)]) } };
    const blob = new Blob(["b"]);
    const { api, calls } = fakeApi();
    const r = await saveEditor(draft, saved, deps(api, new Map([[DATA_B, blob]])));
    expect(calls).toEqual(["POST asset", "PUT despacho general", "PUT despacho c-shalom"]);
    expect(calls.filter((c) => c === "POST asset")).toHaveLength(1);
    expect(api.uploadAsset).toHaveBeenCalledWith(blob);
    expect(api.saveTemplate.mock.calls.map(([, , input]) => input.config.custom[0].img_url)).toEqual([ASSET_URL, ASSET_URL]);
    expect(r.failures).toEqual([]);
    expect(isDirty(r.draft, r.saved)).toBe(false);
  });

  it("imagen sin archivo preparado → falla «Imagen de un campo propio» / «Vuelve a subir la imagen.»", async () => {
    const draft = { ...saved, general: withCustom(saved.general, [img(DATA_B)]) };
    const { api, calls } = fakeApi();
    const r = await saveEditor(draft, saved, deps(api));
    expect(calls).toEqual([]);
    expect(r.failures).toEqual([{ step: "subidas", what: "Imagen de un campo propio", message: "Vuelve a subir la imagen." }]);
    expect(r.draft).toEqual(draft);
    expect(r.saved).toEqual(saved);
  });

  it("una imagen que falla frena las plantillas pero no los logos; otros errores llevan el mensaje del servidor", async () => {
    const draft = { ...saved, general: withCustom(saved.general, [img(DATA_B)]), logos: { ...saved.logos, "s-livii": DATA_A } };
    const { api, calls } = fakeApi({ uploadAsset: jest.fn().mockRejectedValue(axiosError(400, "El archivo no es una imagen PNG o JPG")) });
    const r = await saveEditor(draft, saved, deps(api, new Map([[DATA_A, new Blob(["a"])], [DATA_B, new Blob(["b"])]])));
    expect(calls).toEqual(["POST logo s-livii"]);
    expect(r.failures).toEqual([{ step: "subidas", what: "Imagen de un campo propio", message: "El archivo no es una imagen PNG o JPG" }]);
    expect(r.saved.logos["s-livii"]).toBe("https://sb.test/logos/s-livii.png");
    expect(r.draft.general.config.custom[0].img_url).toBe(DATA_B);
    expect(api.saveTemplate).not.toHaveBeenCalled();
  });

  it("quitar logo y eliminar variante", async () => {
    const draft = { ...withShalom, variants: {}, logos: { ...withShalom.logos, "s-kunca": null } };
    const { api, calls } = fakeApi();
    const r = await saveEditor(draft, withShalom, deps(api));
    expect(calls).toEqual(["DELETE logo s-kunca", "DELETE variante c-shalom"]);
    expect(r.failures).toEqual([]);
    expect(r.saved.logos["s-kunca"]).toBeNull();
    expect(r.saved.variants).toEqual({});
    expect(isDirty(r.draft, r.saved)).toBe(false);
  });

  it("quitar un logo o una variante que falla se informa con el mensaje del servidor (un 422 al quitar no se reescribe)", async () => {
    const draft = { ...withTemplate(withShalom, P, (t) => toggleBlock(t, "nota")), variants: {}, logos: { ...withShalom.logos, "s-kunca": null } };
    const { api, calls } = fakeApi({
      deleteStoreLogo: jest.fn().mockRejectedValue(axiosError(422, "La tienda no se puede editar")),
      deleteVariant: jest.fn().mockRejectedValue(axiosError(403, "Solo un administrador puede editar las etiquetas")),
    });
    const r = await saveEditor(draft, withShalom, deps(api));
    expect(calls).toEqual(["PUT picking general"]);
    expect(r.failures).toEqual([
      { step: "subidas", what: "Quitar el logo de KUNCA", message: "La tienda no se puede editar" },
      { step: "plantillas", what: "Eliminar la variante de Shalom", message: "Solo un administrador puede editar las etiquetas" },
    ]);
    expect(r.saved.logos["s-kunca"]).toBe("https://cdn.test/k.png");
    expect(r.saved.variants["c-shalom"]).toBe(withShalom.variants["c-shalom"]);
    expect(isDirty(r.draft, r.saved)).toBe(true);
  });

  it("guarda solo la variante que cambió; un error sin mensaje dice «Error desconocido»", async () => {
    const base = editorStateFrom(templatesResponseFixture({ variants: [
      tpl("despacho", { id: "v1", courier_id: "c-shalom" }),
      tpl("despacho", { id: "v2", courier_id: "c-olva" }),
    ] }), stores);
    const draft = withTemplate(base, { tab: "despacho", courierId: "c-olva" }, (t) => toggleBlock(t, "pie"));
    const { api } = fakeApi({ saveTemplate: jest.fn().mockRejectedValue(new Error("")) });
    const r = await saveEditor(draft, base, deps(api));
    expect(api.saveTemplate).toHaveBeenCalledTimes(1);
    expect(api.saveTemplate).toHaveBeenCalledWith("despacho", "c-olva", toTemplateInput(draft.variants["c-olva"]));
    expect(r.failures).toEqual([{ step: "plantillas", what: "Variante de Olva Courier", message: "Error desconocido" }]);
  });

  it("la respuesta del PUT reemplaza a la plantilla en el borrador y en la foto guardada", async () => {
    const draft = withTemplate(saved, P, (t) => toggleBlock(t, "nota"));
    const { api } = fakeApi();
    const r = await saveEditor(draft, saved, deps(api));
    expect(r.draft.picking.id).toBe("saved-picking-g");
    expect(r.saved.picking).toBe(r.draft.picking);
    expect(r.draft.general).toBe(saved.general);
  });

  it("no muta el borrador ni la foto guardada (secuencia completa)", async () => {
    const base = editorStateFrom(templatesResponseFixture({
      variants: [tpl("despacho", { id: "v1", courier_id: "c-shalom" })],
      paper_sizes: [{ id: "uuid-9", nombre: "Olva", ancho_mm: 100, alto_mm: 120 }],
    }), stores);
    const before: EditorState = { ...base, picking: setPaperSize(base.picking, "uuid-9") };
    const draft: EditorState = { ...before,
      paperSizes: [{ id: "nuevo-1", nombre: "Rollo", ancho_mm: 50, alto_mm: 80 }],
      picking: setPaperSize(before.picking, "nuevo-1"),
      general: withCustom(before.general, [img(DATA_B)]),
      variants: {},
      logos: { "s-kunca": null, "s-livii": DATA_A } };
    const snapshot = JSON.stringify([draft, before]);
    deepFreeze(draft);
    deepFreeze(before);
    const { api, calls } = fakeApi();
    const r = await saveEditor(draft, before, deps(api, new Map([[DATA_A, new Blob(["a"])], [DATA_B, new Blob(["b"])]])));
    expect(r.failures).toEqual([]);
    expect(calls).toEqual([
      "POST medida Rollo", "DELETE medida uuid-9",
      "POST asset", "DELETE logo s-kunca", "POST logo s-livii",
      "PUT picking general", "PUT despacho general", "DELETE variante c-shalom",
    ]);
    expect(JSON.stringify([draft, before])).toBe(snapshot);
    expect(isDirty(r.draft, r.saved)).toBe(false);
  });
});
