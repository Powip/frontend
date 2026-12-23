import axios from "axios";
import axiosAuth from "@/lib/axiosAuth";
import { deleteStoreLogo, uploadStoreLogo } from "../storeLogoService";

jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), put: jest.fn(), post: jest.fn(), delete: jest.fn() },
}));

const post = jest.mocked(axiosAuth.post);
const del = jest.mocked(axiosAuth.delete);
const httpError = (status: number, message: string) =>
  Object.assign(new axios.AxiosError(message), { response: { status, data: { message } } });
/** Busca la llamada por su URL: nunca por posición. */
const callTo = (mock: { mock: { calls: unknown[][] } }, url: string) => mock.mock.calls.find((call) => call[0] === url);

beforeEach(() => {
  jest.clearAllMocks();
  process.env.NEXT_PUBLIC_API_COMPANY = "https://company.test";
});

describe("logo de la tienda (ms-company, contratos §6.5)", () => {
  it("sube el logo como multipart «file» y devuelve la URL", async () => {
    post.mockResolvedValue({ data: { logo_url: "https://sb.test/stores/logos/logo.png" } });
    const blob = new Blob(["x"], { type: "image/png" });
    await expect(uploadStoreLogo("s1", blob)).resolves.toEqual({ logo_url: "https://sb.test/stores/logos/logo.png" });
    const call = callTo(post, "https://company.test/stores/s1/logo");
    expect(call).toBeDefined();
    const file = (call![1] as FormData).get("file");
    expect(file).toBeInstanceOf(Blob);
    expect((file as File).name).toBe("logo.png");
  });

  it("el nombre del archivo sigue al tipo: PNG → logo.png, JPG → logo.jpg", async () => {
    post.mockResolvedValue({ data: { logo_url: "https://sb.test/l" } });
    await uploadStoreLogo("s1", new Blob(["x"], { type: "image/jpeg" }));
    await uploadStoreLogo("s2", new Blob(["x"], { type: "image/png" }));
    expect(((callTo(post, "https://company.test/stores/s1/logo")![1] as FormData).get("file") as File).name).toBe("logo.jpg");
    expect(((callTo(post, "https://company.test/stores/s2/logo")![1] as FormData).get("file") as File).name).toBe("logo.png");
  });

  it("codifica el id de la tienda y quita la barra final de la base", async () => {
    process.env.NEXT_PUBLIC_API_COMPANY = "https://company.test/";
    post.mockResolvedValue({ data: { logo_url: "https://sb.test/l" } });
    del.mockResolvedValue({ data: undefined });
    await uploadStoreLogo("a/b", new Blob(["x"], { type: "image/png" }));
    await deleteStoreLogo("a/b");
    expect(callTo(post, "https://company.test/stores/a%2Fb/logo")).toBeDefined();
    expect(del).toHaveBeenCalledWith("https://company.test/stores/a%2Fb/logo");
  });

  it("quita el logo de la tienda", async () => {
    del.mockResolvedValue({ data: undefined });
    await expect(deleteStoreLogo("s1")).resolves.toBeUndefined();
    expect(del).toHaveBeenCalledWith("https://company.test/stores/s1/logo");
  });

  it("sin variable de entorno usa el gateway", async () => {
    delete process.env.NEXT_PUBLIC_API_COMPANY;
    del.mockResolvedValue({ data: undefined });
    await deleteStoreLogo("s1");
    expect(String(del.mock.calls[0][0])).toMatch(/\/company\/stores\/s1\/logo$/);
  });

  it("un rechazo (413, 422, 403) se propaga con su estado para que el editor lo explique", async () => {
    post.mockRejectedValueOnce(httpError(422, "Validation failed (expected size is less than 1000000)"));
    await expect(uploadStoreLogo("s1", new Blob(["x"], { type: "image/png" }))).rejects.toMatchObject({
      response: { status: 422 },
    });
    post.mockRejectedValueOnce(httpError(413, "File too large"));
    await expect(uploadStoreLogo("s1", new Blob(["x"], { type: "image/png" }))).rejects.toMatchObject({
      response: { status: 413 },
    });
    del.mockRejectedValueOnce(httpError(403, "Sin permiso"));
    await expect(deleteStoreLogo("s1")).rejects.toMatchObject({ response: { status: 403 } });
  });

  it("si el servidor no devuelve la URL del logo es un error, no un logo vacío", async () => {
    post.mockResolvedValue({ data: {} });
    await expect(uploadStoreLogo("s1", new Blob(["x"], { type: "image/png" }))).rejects.toThrow(/URL del logo/);
  });
});
