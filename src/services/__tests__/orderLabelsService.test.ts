import axiosAuth from "@/lib/axiosAuth";
import { tokenStore } from "@/lib/tokenStore";
import { ORD_158663, templatesResponse } from "@/lib/order-labels/__tests__/fixtures";
import { fetchLabelDefaults, fetchLabelPayload, fetchLabelTemplates, LabelPayloadError } from "../orderLabelsService";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn() } }));

const get = jest.mocked(axiosAuth.get);
const idsOf = (url: unknown) => new URL(url as string).searchParams.get("orderIds")!.split(",");
const echoOrders = async (url: string) => ({ data: { orders: idsOf(url).map((id) => ({ ...ORD_158663, id })) } });
const notFound = (missingOrderIds: string[]) => ({ isAxiosError: true, response: { status: 404, data: { message: "No encontrados", missingOrderIds } } });

beforeEach(() => {
  jest.clearAllMocks();
  process.env.NEXT_PUBLIC_API_COURIER = "https://courier.test/";
  process.env.NEXT_PUBLIC_API_VENTAS = "https://ventas.test";
  tokenStore.set("tok", JSON.stringify(["u-1", "co 1"]));
});
afterEach(() => tokenStore.set(null));

describe("plantillas y defaults", () => {
  it("plantillas y defaults de la empresa de la sesión", async () => {
    get.mockResolvedValue({ data: templatesResponse() });
    await expect(fetchLabelTemplates()).resolves.toEqual(templatesResponse());
    expect(axiosAuth.get).toHaveBeenCalledWith("https://courier.test/label-templates/company/co%201");
    await fetchLabelDefaults();
    expect(axiosAuth.get).toHaveBeenLastCalledWith("https://courier.test/label-templates/company/co%201/defaults");
  });

  it("sin empresa en la sesión no llama a la API", async () => {
    tokenStore.set(null);
    await expect(fetchLabelTemplates()).rejects.toThrow("No hay una empresa en la sesión");
    await expect(fetchLabelDefaults()).rejects.toThrow("No hay una empresa en la sesión");
    expect(axiosAuth.get).not.toHaveBeenCalled();
  });

  it("sin variable de entorno usa el gateway", async () => {
    delete process.env.NEXT_PUBLIC_API_COURIER;
    get.mockResolvedValue({ data: templatesResponse() });
    await fetchLabelTemplates();
    expect(String(get.mock.calls[0][0])).toMatch(/\/courier\/label-templates\/company\/co%201$/);
  });
});

describe("fetchLabelPayload", () => {
  it("payload en tandas de 80, sin repetidos y en el orden pedido", async () => {
    get.mockImplementation(echoOrders);
    const ids = Array.from({ length: 450 }, (_, i) => `o-${i}`);
    const result = await fetchLabelPayload([...ids, "o-0"]);
    expect(get.mock.calls.map(([url]) => idsOf(url).length)).toEqual([80, 80, 80, 80, 80, 50]);
    expect(get.mock.calls.every(([url]) => String(url).startsWith("https://ventas.test/labels/payload?orderIds="))).toBe(true);
    expect(result.map((o) => o.id)).toEqual(ids);
  });

  it("una tanda de 80 llega entera en una sola llamada y codifica los ids", async () => {
    get.mockImplementation(echoOrders);
    const result = await fetchLabelPayload(["a b", "c/d"]);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith("https://ventas.test/labels/payload?orderIds=a%20b,c%2Fd");
    expect(result.map((o) => o.id)).toEqual(["a b", "c/d"]);
  });

  it("devuelve en el orden pedido aunque el servidor conteste en otro", async () => {
    get.mockImplementation(async (url: string) => ({ data: { orders: idsOf(url).reverse().map((id) => ({ ...ORD_158663, id })) } }));
    const result = await fetchLabelPayload(["o-3", "o-1", "o-2"]);
    expect(result.map((o) => o.id)).toEqual(["o-3", "o-1", "o-2"]);
  });

  it("lista vacía no llama a la API", async () => {
    expect(await fetchLabelPayload([])).toEqual([]);
    expect(axiosAuth.get).not.toHaveBeenCalled();
  });

  it("404 con pedidos que faltan → LabelPayloadError con la lista", async () => {
    get.mockRejectedValue(notFound(["o-2"]));
    await expect(fetchLabelPayload(["o-1", "o-2"])).rejects.toMatchObject({ name: "LabelPayloadError", missingOrderIds: ["o-2"] });
    await expect(fetchLabelPayload(["o-1", "o-2"])).rejects.toBeInstanceOf(LabelPayloadError);
  });

  it("con varias tandas sigue hasta el final y junta TODOS los que faltan, en el orden pedido", async () => {
    const ids = Array.from({ length: 200 }, (_, i) => `o-${i}`);
    get
      .mockRejectedValueOnce(notFound(["o-70"]))
      .mockImplementationOnce(echoOrders)
      .mockRejectedValueOnce(notFound(["o-190", "o-165"]));
    const error = await fetchLabelPayload(ids).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LabelPayloadError);
    expect((error as LabelPayloadError).missingOrderIds).toEqual(["o-70", "o-165", "o-190"]);
    expect(get).toHaveBeenCalledTimes(3);
  });

  it("404 con missingOrderIds vacío: toda esa tanda cuenta como faltante, en el orden pedido (no se pierde en silencio)", async () => {
    const ids = Array.from({ length: 200 }, (_, i) => `o-${i}`);
    get.mockImplementationOnce(echoOrders).mockRejectedValueOnce(notFound([])).mockImplementationOnce(echoOrders);
    const error = await fetchLabelPayload(ids).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LabelPayloadError);
    expect((error as LabelPayloadError).message).toBe("No encontrados");
    expect((error as LabelPayloadError).missingOrderIds).toEqual(ids.slice(80, 160));
    expect(get).toHaveBeenCalledTimes(3);

    // Una lista que queda vacía al filtrar (sin ids de texto) vale lo mismo.
    get.mockRejectedValueOnce(notFound([1, null] as unknown as string[]));
    await expect(fetchLabelPayload(["o-2", "o-1"])).rejects.toMatchObject({ name: "LabelPayloadError", missingOrderIds: ["o-2", "o-1"] });
  });

  it("un error que no es 404 corta de inmediato y se propaga tal cual", async () => {
    const boom = { isAxiosError: true, response: { status: 503, data: { message: "No se puede verificar" } } };
    get.mockImplementationOnce(echoOrders).mockRejectedValueOnce(boom);
    const ids = Array.from({ length: 200 }, (_, i) => `o-${i}`);
    await expect(fetchLabelPayload(ids)).rejects.toBe(boom);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("un 404 sin lista de faltantes (o con otra forma) se propaga tal cual", async () => {
    const plain = { isAxiosError: true, response: { status: 404, data: { message: "Not Found" } } };
    get.mockRejectedValueOnce(plain);
    await expect(fetchLabelPayload(["o-1"])).rejects.toBe(plain);
    const weird = { isAxiosError: true, response: { status: 404, data: { missingOrderIds: "o-1" } } };
    get.mockRejectedValueOnce(weird);
    await expect(fetchLabelPayload(["o-1"])).rejects.toBe(weird);
  });

  it("un 404 sin respuesta (error de red) o una excepción cualquiera se propagan tal cual", async () => {
    const net = { isAxiosError: true, response: undefined };
    get.mockRejectedValueOnce(net);
    await expect(fetchLabelPayload(["o-1"])).rejects.toBe(net);
    const err = new Error("caído");
    get.mockRejectedValueOnce(err);
    await expect(fetchLabelPayload(["o-1"])).rejects.toBe(err);
  });
});

describe("LabelPayloadError", () => {
  it("se construye con mensaje y lista de faltantes", () => {
    const error = new LabelPayloadError("No encontrados", ["o-155373"]);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("LabelPayloadError");
    expect(error.message).toBe("No encontrados");
    expect(error.missingOrderIds).toEqual(["o-155373"]);
  });
});
