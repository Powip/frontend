import axios from "axios";
import axiosAuth from "@/lib/axiosAuth";
import type { LabelPaperSize, LabelTemplateInput } from "@/lib/order-labels/types";
import {
  createLabelEditorApi,
  createLabelPaperSize,
  deleteLabelPaperSize,
  deleteLabelVariant,
  fetchLabelSampleOrderIds,
  saveLabelTemplate,
  updateLabelPaperSize,
  uploadLabelAsset,
} from "../orderLabelsService";

jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), put: jest.fn(), post: jest.fn(), delete: jest.fn() },
}));

const get = jest.mocked(axiosAuth.get);
const put = jest.mocked(axiosAuth.put);
const post = jest.mocked(axiosAuth.post);
const del = jest.mocked(axiosAuth.delete);

const httpError = (status: number, message: string) =>
  Object.assign(new axios.AxiosError(message), { response: { status, data: { message } } });
/** Busca la llamada por su URL: nunca por posición (otros tests dejan llamadas anteriores si falta el clear). */
const callTo = (mock: { mock: { calls: unknown[][] } }, url: string) => mock.mock.calls.find((call) => call[0] === url);

const COURIER = "https://courier.test";
const input = { size: "10x15", a4_por_hoja: 1, header_mode: "tienda", config: { blocks: [], required: {}, labels: {}, custom: [], opts: {} } } as unknown as LabelTemplateInput;
const sizeInput = { nombre: "Rollo 80", ancho_mm: 80, alto_mm: null };
const size: LabelPaperSize = { id: "p1", ...sizeInput };

beforeEach(() => {
  jest.clearAllMocks();
  process.env.NEXT_PUBLIC_API_COURIER = COURIER;
  process.env.NEXT_PUBLIC_API_VENTAS = "https://ventas.test";
  process.env.NEXT_PUBLIC_API_COMPANY = "https://company.test";
});

describe("plantillas (contratos §6.1)", () => {
  it("guarda la General y una variante en sus rutas", async () => {
    put.mockResolvedValue({ data: { id: "t1" } });
    await saveLabelTemplate("c1", "picking", null, input);
    await saveLabelTemplate("c1", "despacho", null, input);
    await saveLabelTemplate("c1", "despacho", "cour-9", input);
    expect(put.mock.calls.map((c) => c[0])).toEqual([
      `${COURIER}/label-templates/company/c1/picking/general`,
      `${COURIER}/label-templates/company/c1/despacho/general`,
      `${COURIER}/label-templates/company/c1/despacho/cour-9`,
    ]);
    expect(put.mock.calls[0][1]).toBe(input);
    expect(put.mock.calls[2][1]).toBe(input);
  });

  it("devuelve la plantilla que responde el servidor y codifica los ids", async () => {
    put.mockResolvedValue({ data: { id: "t9" } });
    await expect(saveLabelTemplate("co 1", "despacho", "a/b", input)).resolves.toEqual({ id: "t9" });
    expect(put).toHaveBeenCalledWith(`${COURIER}/label-templates/company/co%201/despacho/a%2Fb`, input);
  });

  it("un 403 al guardar se propaga con su estado y su mensaje", async () => {
    put.mockRejectedValue(httpError(403, "Solo un administrador puede editar las etiquetas"));
    await expect(saveLabelTemplate("c1", "picking", null, input)).rejects.toMatchObject({
      response: { status: 403, data: { message: "Solo un administrador puede editar las etiquetas" } },
    });
  });

  it("borrar una variante: DELETE a su ruta", async () => {
    del.mockResolvedValue({ status: 204, data: "" });
    await expect(deleteLabelVariant("c1", "cour-9")).resolves.toBeUndefined();
    expect(del).toHaveBeenCalledWith(`${COURIER}/label-templates/company/c1/despacho/cour-9`);
  });

  it("borrar una variante que ya no existe (404) no es error", async () => {
    del.mockRejectedValue(httpError(404, "x"));
    await expect(deleteLabelVariant("c1", "cour-9")).resolves.toBeUndefined();
  });

  it("borrar una variante con otro error (403, 500) sí es error", async () => {
    del.mockRejectedValueOnce(httpError(403, "Solo un administrador puede editar las etiquetas"));
    await expect(deleteLabelVariant("c1", "cour-9")).rejects.toMatchObject({ response: { status: 403 } });
    del.mockRejectedValueOnce(new Error("red caída"));
    await expect(deleteLabelVariant("c1", "cour-9")).rejects.toThrow("red caída");
  });
});

describe("medidas (contratos §6.1)", () => {
  it("crear, editar y borrar", async () => {
    post.mockResolvedValue({ data: size });
    put.mockResolvedValue({ data: { ...size, nombre: "Rollo 58" } });
    del.mockResolvedValue({ data: { reassigned: 2 } });
    await expect(createLabelPaperSize("c1", sizeInput)).resolves.toEqual(size);
    await expect(updateLabelPaperSize("c1", "p1", { ...sizeInput, nombre: "Rollo 58" })).resolves.toEqual({ ...size, nombre: "Rollo 58" });
    await expect(deleteLabelPaperSize("c1", "p1")).resolves.toEqual({ reassigned: 2 });
    expect(post).toHaveBeenCalledWith(`${COURIER}/label-paper-sizes/company/c1`, sizeInput);
    expect(put).toHaveBeenCalledWith(`${COURIER}/label-paper-sizes/company/c1/p1`, { ...sizeInput, nombre: "Rollo 58" });
    expect(del).toHaveBeenCalledWith(`${COURIER}/label-paper-sizes/company/c1/p1`);
  });

  it("codifica el id de la medida", async () => {
    put.mockResolvedValue({ data: size });
    del.mockResolvedValue({ data: { reassigned: 0 } });
    await updateLabelPaperSize("c1", "a b", sizeInput);
    await deleteLabelPaperSize("c1", "a b");
    expect(put.mock.calls[0][0]).toBe(`${COURIER}/label-paper-sizes/company/c1/a%20b`);
    expect(del.mock.calls[0][0]).toBe(`${COURIER}/label-paper-sizes/company/c1/a%20b`);
  });

  it("R4: borrar una medida que ya no existe (404) resuelve con 0 reasignadas", async () => {
    del.mockRejectedValue(httpError(404, "Medida no encontrada"));
    await expect(deleteLabelPaperSize("c1", "p1")).resolves.toEqual({ reassigned: 0 });
  });

  it("borrar una medida con otro error (403, 500) sí es error", async () => {
    del.mockRejectedValueOnce(httpError(403, "Solo un administrador puede editar las etiquetas"));
    await expect(deleteLabelPaperSize("c1", "p1")).rejects.toMatchObject({ response: { status: 403 } });
    del.mockRejectedValueOnce(httpError(500, "Error interno"));
    await expect(deleteLabelPaperSize("c1", "p1")).rejects.toMatchObject({ response: { status: 500 } });
  });

  it("R4: editar una medida que ya no existe (404) sigue siendo error, con el mensaje del servidor", async () => {
    put.mockRejectedValue(httpError(404, "Medida no encontrada"));
    await expect(updateLabelPaperSize("c1", "p1", sizeInput)).rejects.toMatchObject({
      response: { status: 404, data: { message: "Medida no encontrada" } },
    });
  });

  it("un 400 de validación al crear se propaga con el mensaje en castellano", async () => {
    post.mockRejectedValue(httpError(400, "El ancho debe estar entre 40 y 210 mm"));
    await expect(createLabelPaperSize("c1", { ...sizeInput, ancho_mm: 5 })).rejects.toMatchObject({
      response: { status: 400, data: { message: "El ancho debe estar entre 40 y 210 mm" } },
    });
  });
});

describe("imágenes de campos propios (contratos §6.3)", () => {
  it("sube la imagen como multipart «file»", async () => {
    post.mockResolvedValue({ data: { url: "https://sb.test/a.png" } });
    await expect(uploadLabelAsset("c1", new Blob(["x"], { type: "image/png" }))).resolves.toEqual({ url: "https://sb.test/a.png" });
    const call = callTo(post, `${COURIER}/label-templates/company/c1/assets`);
    expect(call).toBeDefined();
    const file = (call![1] as FormData).get("file");
    expect(file).toBeInstanceOf(Blob);
    expect((file as File).name).toBe("imagen.png");
  });

  it("el nombre sigue al tipo: JPG → imagen.jpg", async () => {
    post.mockResolvedValue({ data: { url: "https://sb.test/a.jpg" } });
    await uploadLabelAsset("c1", new Blob(["x"], { type: "image/jpeg" }));
    const call = callTo(post, `${COURIER}/label-templates/company/c1/assets`);
    expect(((call![1] as FormData).get("file") as File).name).toBe("imagen.jpg");
  });

  it("un 413 de multer y un 400 de imagen inválida se propagan con su estado", async () => {
    post.mockRejectedValueOnce(httpError(413, "File too large"));
    await expect(uploadLabelAsset("c1", new Blob(["x"], { type: "image/png" }))).rejects.toMatchObject({ response: { status: 413 } });
    post.mockRejectedValueOnce(httpError(400, "La imagen no es un PNG o JPG válido"));
    await expect(uploadLabelAsset("c1", new Blob(["x"], { type: "image/png" }))).rejects.toMatchObject({ response: { status: 400 } });
  });

  it("si el servidor no devuelve la URL es un error, no una imagen vacía", async () => {
    post.mockResolvedValue({ data: {} });
    await expect(uploadLabelAsset("c1", new Blob(["x"], { type: "image/png" }))).rejects.toThrow(/URL de la imagen/);
  });
});

describe("pedidos de ejemplo (contratos §6.4)", () => {
  it("ids de pedidos de ejemplo", async () => {
    get.mockResolvedValue({ data: { orderIds: ["o1", "o2"] } });
    await expect(fetchLabelSampleOrderIds()).resolves.toEqual(["o1", "o2"]);
    expect(get).toHaveBeenCalledWith("https://ventas.test/labels/sample-orders");
  });

  it("una respuesta sin lista da lista vacía", async () => {
    get.mockResolvedValue({ data: {} });
    await expect(fetchLabelSampleOrderIds()).resolves.toEqual([]);
  });

  it("un error (500) se propaga: la vista previa decide qué hacer", async () => {
    get.mockRejectedValue(httpError(500, "Error interno"));
    await expect(fetchLabelSampleOrderIds()).rejects.toMatchObject({ response: { status: 500 } });
  });
});

describe("empresa", () => {
  it("sin empresa no llama a la API", async () => {
    await expect(saveLabelTemplate("", "picking", null, input)).rejects.toThrow("No hay una empresa en la sesión");
    await expect(deleteLabelVariant("", "c")).rejects.toThrow("No hay una empresa en la sesión");
    await expect(createLabelPaperSize("", sizeInput)).rejects.toThrow("No hay una empresa en la sesión");
    await expect(updateLabelPaperSize("", "p1", sizeInput)).rejects.toThrow("No hay una empresa en la sesión");
    await expect(deleteLabelPaperSize("", "p1")).rejects.toThrow("No hay una empresa en la sesión");
    await expect(uploadLabelAsset("", new Blob(["x"], { type: "image/png" }))).rejects.toThrow("No hay una empresa en la sesión");
    expect(() => createLabelEditorApi("")).toThrow("No hay una empresa en la sesión");
    expect(put).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
    expect(del).not.toHaveBeenCalled();
  });
});

describe("createLabelEditorApi", () => {
  it("ata la empresa a las funciones de ms-courier", async () => {
    const api = createLabelEditorApi("c1");
    post.mockResolvedValue({ data: size });
    put.mockResolvedValue({ data: size });
    del.mockResolvedValue({ data: { reassigned: 1 } });
    await api.createPaperSize(sizeInput);
    await api.updatePaperSize("p1", sizeInput);
    await expect(api.deletePaperSize("p1")).resolves.toEqual({ reassigned: 1 });
    await api.saveTemplate("despacho", "cour-9", input);
    await api.saveTemplate("picking", null, input);
    await api.deleteVariant("cour-9");
    expect(post).toHaveBeenCalledWith(`${COURIER}/label-paper-sizes/company/c1`, sizeInput);
    expect(put).toHaveBeenCalledWith(`${COURIER}/label-paper-sizes/company/c1/p1`, sizeInput);
    expect(del).toHaveBeenCalledWith(`${COURIER}/label-paper-sizes/company/c1/p1`);
    expect(put).toHaveBeenCalledWith(`${COURIER}/label-templates/company/c1/despacho/cour-9`, input);
    expect(put).toHaveBeenCalledWith(`${COURIER}/label-templates/company/c1/picking/general`, input);
    expect(del).toHaveBeenCalledWith(`${COURIER}/label-templates/company/c1/despacho/cour-9`);
  });

  it("ata la empresa a la imagen y deja el logo de la tienda en ms-company", async () => {
    const api = createLabelEditorApi("c1");
    post.mockImplementation(async (url: string) =>
      url.endsWith("/assets") ? { data: { url: "https://sb.test/a.png" } } : { data: { logo_url: "https://sb.test/l.png" } },
    );
    del.mockResolvedValue({ data: undefined });
    const blob = new Blob(["x"], { type: "image/png" });
    await expect(api.uploadAsset(blob)).resolves.toEqual({ url: "https://sb.test/a.png" });
    await expect(api.uploadStoreLogo("s1", blob)).resolves.toEqual({ logo_url: "https://sb.test/l.png" });
    await expect(api.deleteStoreLogo("s1")).resolves.toBeUndefined();
    expect(callTo(post, `${COURIER}/label-templates/company/c1/assets`)).toBeDefined();
    expect(callTo(post, "https://company.test/stores/s1/logo")).toBeDefined();
    expect(del).toHaveBeenCalledWith("https://company.test/stores/s1/logo");
  });
});
