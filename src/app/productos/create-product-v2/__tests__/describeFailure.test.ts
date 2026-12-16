import { AxiosError, AxiosHeaders } from "axios";
import { describeFailure } from "../CreateProductV2";

jest.mock("@/components/labels/PrintLabelsDialog", () => ({ PrintLabelsDialog: () => null }));
jest.mock("@/components/products/BrandSelect", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/catalog/CategoryQuickCreate", () => ({ __esModule: true, default: () => null }));

const httpError = (status: number, message?: unknown) =>
  new AxiosError("fallo", "ERR", undefined, undefined, {
    status,
    statusText: "",
    data: message === undefined ? {} : { message },
    headers: {},
    config: { headers: new AxiosHeaders() },
  });

describe("describeFailure", () => {
  it("falla en fotos: dice qué foto y que no se creó nada", () => {
    const failure = describeFailure(new Error("Archivo muy grande"), "fotos", "foto.jpg");
    expect(failure.title).toBe("Falló la subida de fotos");
    expect(failure.message).toContain("«foto.jpg»");
    expect(failure.message).toContain("Todavía no se creó nada");
  });

  it("corte de red: reintentar no duplica", () => {
    const failure = describeFailure(new AxiosError("Network Error", "ERR_NETWORK"), "producto", "");
    expect(failure.title).toBe("Se cortó la conexión");
    expect(failure.message).toContain("no se duplica");
  });

  it("403: sin permiso", () => {
    expect(describeFailure(httpError(403), "producto", "").message).toContain("Tu usuario no puede crear productos.");
  });

  it("400: muestra el mensaje del servidor", () => {
    const failure = describeFailure(httpError(400, ["El precio no vale."]), "producto", "");
    expect(failure.message).toBe("El precio no vale. No se creó nada.");
  });

  it("500: nada a medias", () => {
    expect(describeFailure(httpError(500), "producto", "").message).toContain("no quedó nada a medias");
  });
});
