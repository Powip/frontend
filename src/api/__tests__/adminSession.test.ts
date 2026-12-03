import axios from "axios";
import axiosAuth from "@/lib/axiosAuth";
import {
  createGasto,
  createMarketplaceConfig,
  deleteGasto,
  deleteMarketplaceConfig,
  getGastos,
  getMarketplaceConfigs,
  updateGasto,
  updateMarketplaceConfig,
} from "../Admin";
import type { ICreateGastoDto, ICreateMarketplaceConfigDto } from "@/interfaces/IAdmin";

/**
 * Administración › gastos y comisiones de marketplace (ms-company): van con el cliente que lleva la
 * sesión y la renueva ante un 401, y conservan el Bearer explícito que reciben.
 */

jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));
jest.mock("axios", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));

const client = jest.mocked(axiosAuth);
const plain = jest.mocked(axios);
const bearer = { headers: { Authorization: "Bearer jwt" } };
const gasto = { description: "Alquiler" } as unknown as ICreateGastoDto;
const marketplace = { marketplace: "Falabella" } as unknown as ICreateMarketplaceConfigDto;

describe("api/Admin: ms-company con el cliente con sesión", () => {
  const previous = process.env.NEXT_PUBLIC_API_COMPANY;

  beforeEach(() => {
    jest.resetAllMocks();
    client.get.mockResolvedValue({ data: [] });
    client.post.mockResolvedValue({ data: { id: "x" } });
    client.patch.mockResolvedValue({ data: { id: "x" } });
    client.delete.mockResolvedValue({ data: undefined });
  });

  afterAll(() => {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_API_COMPANY;
    else process.env.NEXT_PUBLIC_API_COMPANY = previous;
  });

  it("lee los gastos del periodo con el Bearer recibido", async () => {
    await getGastos("c-1", "2026-11-01", "2026-11-30", "jwt");

    expect(client.get).toHaveBeenCalledWith(
      expect.stringMatching(/\/company\/c-1\/gastos$/),
      { params: { fromDate: "2026-11-01", toDate: "2026-11-30" }, ...bearer },
    );
  });

  it("crea, actualiza y borra un gasto", async () => {
    await createGasto("c-1", gasto, "jwt");
    await updateGasto("c-1", "g-1", { description: "Luz" } as Partial<ICreateGastoDto>, "jwt");
    await deleteGasto("c-1", "g-1", "jwt");

    expect(client.post).toHaveBeenCalledWith(expect.stringMatching(/\/company\/c-1\/gastos$/), gasto, bearer);
    expect(client.patch).toHaveBeenCalledWith(
      expect.stringMatching(/\/company\/c-1\/gastos\/g-1$/),
      { description: "Luz" },
      bearer,
    );
    expect(client.delete).toHaveBeenCalledWith(expect.stringMatching(/\/company\/c-1\/gastos\/g-1$/), bearer);
  });

  it("lee, crea, actualiza y borra la configuración de marketplace", async () => {
    await getMarketplaceConfigs("c-1", "jwt");
    await createMarketplaceConfig("c-1", marketplace, "jwt");
    await updateMarketplaceConfig("c-1", "m-1", { marketplace: "Ripley" } as Partial<ICreateMarketplaceConfigDto>, "jwt");
    await deleteMarketplaceConfig("c-1", "m-1", "jwt");

    expect(client.get).toHaveBeenCalledWith(expect.stringMatching(/\/company\/c-1\/marketplace-config$/), bearer);
    expect(client.post).toHaveBeenCalledWith(
      expect.stringMatching(/\/company\/c-1\/marketplace-config$/),
      marketplace,
      bearer,
    );
    expect(client.patch).toHaveBeenCalledWith(
      expect.stringMatching(/\/company\/c-1\/marketplace-config\/m-1$/),
      { marketplace: "Ripley" },
      bearer,
    );
    expect(client.delete).toHaveBeenCalledWith(
      expect.stringMatching(/\/company\/c-1\/marketplace-config\/m-1$/),
      bearer,
    );
  });

  it("ninguna de las ocho funciones de ms-company usa axios directo", async () => {
    await getGastos("c-1", "2026-11-01", "2026-11-30", "jwt");
    await createGasto("c-1", gasto, "jwt");
    await updateGasto("c-1", "g-1", {}, "jwt");
    await deleteGasto("c-1", "g-1", "jwt");
    await getMarketplaceConfigs("c-1", "jwt");
    await createMarketplaceConfig("c-1", marketplace, "jwt");
    await updateMarketplaceConfig("c-1", "m-1", {}, "jwt");
    await deleteMarketplaceConfig("c-1", "m-1", "jwt");

    for (const method of ["get", "post", "patch", "delete"] as const) {
      expect(client[method]).toHaveBeenCalled();
      expect(plain[method]).not.toHaveBeenCalled();
    }
  });
});
