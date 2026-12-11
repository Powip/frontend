/**
 * Tests: ofertas de add-ons (superadminActions) y uso SUNAT (superadminPlataforma) — FEAT-37 T4-2.
 */
import axiosAuth from "@/lib/axiosAuth";
import { getOfertas, ofrecerAddOn } from "../superadminActions";
import { getUsoAddOns } from "../superadminPlataforma";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));

const get = axiosAuth.get as jest.Mock;
const post = axiosAuth.post as jest.Mock;
const BASE = "https://subs.test/api/v1/subscriptions/admin";

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_SUBS = "https://subs.test/api/v1";
  get.mockReset();
  post.mockReset();
});

it("ofrecerAddOn hace POST a /clients/{userId}/offers con el cuerpo tal cual y devuelve la oferta", async () => {
  const oferta = { id: "o-1", userId: "u 1", addOnCode: "SHALOM_PREMIUM" };
  post.mockResolvedValue({ data: oferta });
  const body = {
    requestId: "r-1",
    companyId: null,
    addOnCode: "SHALOM_PREMIUM",
    channel: "WHATSAPP" as const,
    responsible: null,
    message: "Hola",
    discount: "NONE" as const,
  };
  await expect(ofrecerAddOn("u 1", body)).resolves.toBe(oferta);
  expect(post).toHaveBeenCalledWith(`${BASE}/clients/u%201/offers`, body);
});

it("getOfertas pide /offers con 90 días por defecto", async () => {
  get.mockResolvedValue({ data: [] });
  await expect(getOfertas()).resolves.toEqual([]);
  expect(get).toHaveBeenCalledWith(`${BASE}/offers`, { params: { days: 90 } });
});

it("getOfertas manda los días que se le pidan", async () => {
  get.mockResolvedValue({ data: [{ id: "o-1" }] });
  await getOfertas(30);
  expect(get).toHaveBeenCalledWith(`${BASE}/offers`, { params: { days: 30 } });
});

it("getUsoAddOns lee /api/superadmin/plataforma?parte=uso-addons con la sesión", async () => {
  const cuerpo = { sunat: { ok: true, rows: [{ companyId: "c-1", count: 3 }] } };
  get.mockResolvedValue({ data: cuerpo });
  await expect(getUsoAddOns()).resolves.toBe(cuerpo);
  expect(get).toHaveBeenCalledWith("/api/superadmin/plataforma?parte=uso-addons");
});
