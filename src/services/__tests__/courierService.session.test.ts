import axiosAuth from "@/lib/axiosAuth";
import {
  createCourier,
  deleteCourier,
  fetchCourierGuides,
  fetchCouriers,
  updateCourier,
} from "../courierService";

/**
 * Couriers: todas las llamadas a ms-courier van con el cliente que agrega la sesión
 * y la renueva ante un 401.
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
const courier = { id: "c-1", name: "Courier uno", companyId: "company-1" };

describe("courierService usa el cliente con sesión", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it("lista los couriers de la empresa", async () => {
    client.get.mockResolvedValue({ data: [courier] });
    const signal = new AbortController().signal;

    await expect(fetchCouriers("company-1", { signal })).resolves.toEqual([courier]);

    expect(client.get).toHaveBeenCalledWith(
      expect.stringMatching(/\/couriers\/company\/company-1$/),
      expect.objectContaining({ signal, timeout: 15_000 }),
    );
  });

  it("respeta el token que reciba al listar los couriers", async () => {
    client.get.mockResolvedValue({ data: [courier] });

    await fetchCouriers("company-1", { accessToken: "token-recibido" });

    expect(client.get).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ headers: { Authorization: "Bearer token-recibido" } }),
    );
  });

  it("lee las guías de un courier", async () => {
    client.get.mockResolvedValue({ data: [{ id: "g-1" }] });

    await expect(fetchCourierGuides("c-1")).resolves.toEqual([{ id: "g-1" }]);

    expect(client.get).toHaveBeenCalledWith(expect.stringMatching(/\/couriers\/c-1\/guides$/));
  });

  it("crea un courier", async () => {
    client.post.mockResolvedValue({ data: courier });

    await expect(createCourier({ name: "Courier uno" })).resolves.toEqual(courier);

    expect(client.post).toHaveBeenCalledWith(
      expect.stringMatching(/\/couriers$/),
      { name: "Courier uno" },
    );
  });

  it("actualiza un courier", async () => {
    client.patch.mockResolvedValue({ data: { ...courier, name: "Nuevo" } });

    await expect(updateCourier("c-1", { name: "Nuevo" })).resolves.toEqual({ ...courier, name: "Nuevo" });

    expect(client.patch).toHaveBeenCalledWith(
      expect.stringMatching(/\/couriers\/c-1$/),
      { name: "Nuevo" },
    );
  });

  it("elimina un courier", async () => {
    client.delete.mockResolvedValue({ data: undefined });

    await deleteCourier("c-1");

    expect(client.delete).toHaveBeenCalledWith(expect.stringMatching(/\/couriers\/c-1$/));
  });

  it("no usa axios directo en ninguna de las cinco funciones", async () => {
    const plain = jest.requireMock("axios").default;
    client.get.mockResolvedValue({ data: [] });
    client.post.mockResolvedValue({ data: courier });
    client.patch.mockResolvedValue({ data: courier });
    client.delete.mockResolvedValue({ data: undefined });

    await fetchCouriers("company-1");
    await fetchCourierGuides("c-1");
    await createCourier({ name: "x" });
    await updateCourier("c-1", { name: "y" });
    await deleteCourier("c-1");

    for (const method of ["get", "post", "patch", "delete"] as const) {
      expect(plain[method]).not.toHaveBeenCalled();
    }
  });
});
