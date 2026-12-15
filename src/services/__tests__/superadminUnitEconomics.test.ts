/**
 * Tests: superadminUnitEconomics — URL, parámetros y cuerpo de cada llamada de Unit Economics y del canal.
 */
import axiosAuth from "@/lib/axiosAuth";
import { cambiarCanal, getUnitEconomics, getUnitEconomicsInputs, guardarSupuestos } from "../superadminUnitEconomics";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), put: jest.fn() } }));

const get = axiosAuth.get as jest.Mock;
const put = axiosAuth.put as jest.Mock;
const BASE = "https://subs.test/api/v1/subscriptions/admin";

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_SUBS = "https://subs.test/api/v1";
  get.mockReset();
  put.mockReset();
  get.mockResolvedValue({ data: { ok: true } });
  put.mockResolvedValue({ data: { guardado: true } });
});

it("sin mes pide el mes en curso: no manda el parámetro", async () => {
  await expect(getUnitEconomics()).resolves.toEqual({ ok: true });
  expect(get).toHaveBeenCalledWith(`${BASE}/unit-economics`);
});

it("con mes lo manda como parámetro", async () => {
  await getUnitEconomics("2026-11");
  expect(get).toHaveBeenCalledWith(`${BASE}/unit-economics`, { params: { month: "2026-11" } });
});

it("los supuestos de un mes se leen de /inputs/{mes}", async () => {
  await getUnitEconomicsInputs("2026-12");
  expect(get).toHaveBeenCalledWith(`${BASE}/unit-economics/inputs/2026-12`);
});

it("guardar supuestos es un PUT con el cuerpo tal cual, con los vacíos en null y los ceros en 0", async () => {
  const body = {
    requestId: "r-1",
    infraPerClient: null,
    gatewayPct: 3,
    supportPerClient: 12,
    courierOpsPerClient: 0,
    sunatOpsPerClient: null,
    adSpend: { META_ADS: 0, GOOGLE_LANDING: null },
  };
  await expect(guardarSupuestos("2026-12", body)).resolves.toEqual({ guardado: true });
  expect(put).toHaveBeenCalledWith(`${BASE}/unit-economics/inputs/2026-12`, body);
});

it("cambiar el canal es un PUT a /clients/{id}/acquisition con el id codificado", async () => {
  const body = { requestId: "r-2", channel: "REFERRAL_PARTNER", partnerCode: "socio-1" };
  await cambiarCanal("u 1/x", body);
  expect(put).toHaveBeenCalledWith(`${BASE}/clients/u%201%2Fx/acquisition`, body);
});
