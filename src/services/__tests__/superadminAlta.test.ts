/**
 * Tests: servicio del alta completa del superadmin (FEAT-37 E2). Cada llamada va con axiosAuth y a la ruta real de
 * ms-auth (lookup, owners, invite, actions), ms-subscription (manual-subscription) y ms-company (company).
 */
import axiosAuth from "@/lib/axiosAuth";
import {
  asegurarDueño,
  buscarCuentas,
  crearEmpresaAlta,
  crearSuscripcionManual,
  getAuthActions,
  invitar,
  previsualizarAlta,
} from "../superadminAlta";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));

const get = axiosAuth.get as jest.Mock;
const post = axiosAuth.post as jest.Mock;
const AUTH = "https://auth.test/api/v1/auth/admin";
const SUBS = "https://subs.test/api/v1/subscriptions/admin";
const COMPANY = "https://company.test";

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_USERS = "https://auth.test/api/v1";
  process.env.NEXT_PUBLIC_API_SUBS = "https://subs.test/api/v1";
  process.env.NEXT_PUBLIC_API_COMPANY = COMPANY;
  get.mockReset();
  post.mockReset();
});

describe("buscarCuentas", () => {
  it("hace GET a /users/lookup con q y devuelve las filas", async () => {
    const filas = [{ id: "u-1", email: "ana@ejemplo.test", active: true }];
    get.mockResolvedValue({ data: filas });
    await expect(buscarCuentas("ana@ejemplo.test")).resolves.toBe(filas);
    expect(get).toHaveBeenCalledWith(`${AUTH}/users/lookup`, { params: { q: "ana@ejemplo.test" } });
  });
});

describe("asegurarDueño", () => {
  it("con una cuenta que ya existe manda solo requestId y existingUserId", async () => {
    post.mockResolvedValue({ data: { userId: "u-1", created: false, role: "ADMINISTRADOR" } });
    const body = { requestId: "r-1", existingUserId: "u-1" };
    await expect(asegurarDueño(body)).resolves.toEqual({ userId: "u-1", created: false, role: "ADMINISTRADOR" });
    expect(post).toHaveBeenCalledWith(`${AUTH}/owners`, body);
  });

  it("con una cuenta nueva manda los cinco datos del dueño", async () => {
    post.mockResolvedValue({ data: { userId: "u-2", created: true, role: "ADMINISTRADOR" } });
    const body = {
      requestId: "r-2",
      email: "ana@ejemplo.test",
      firstName: "Ana",
      lastName: "Prueba",
      document: "00000000",
      phone: "999000111",
    };
    await asegurarDueño(body);
    expect(post).toHaveBeenCalledWith(`${AUTH}/owners`, body);
  });
});

describe("crearSuscripcionManual", () => {
  it("hace POST a /clients/{userId}/manual-subscription con el cuerpo tal cual", async () => {
    const resultado = { subscription: { id: "s-1" }, payment: null };
    post.mockResolvedValue({ data: resultado });
    const body = {
      requestId: "r-3",
      planId: "p-1",
      startDate: "2026-12-08",
      addOns: [{ code: "SHALOM_PREMIUM", amount: 30 }],
      payment: { amount: 99, paidOn: "2026-12-08", method: "YAPE" as const, operation: "0001" },
      courtesyUntil: null,
      reason: null,
      acquisition: { channel: "REFERRAL_PARTNER", partnerCode: "SOCIO1" },
    };
    await expect(crearSuscripcionManual("u 1", body)).resolves.toBe(resultado);
    expect(post).toHaveBeenCalledWith(`${SUBS}/clients/u%201/manual-subscription`, body);
  });
});

describe("previsualizarAlta (D5-6)", () => {
  const body = {
    planId: "p-1",
    startDate: "2026-12-08",
    addOns: [{ code: "SHALOM_PREMIUM", amount: null }],
    payment: { paidOn: "2026-12-08" },
    courtesyUntil: null,
  };
  const signal = new AbortController().signal;

  it("con la cuenta conocida va a /clients/{userId}/manual-subscription/preview", async () => {
    const previa = { total: 129 };
    post.mockResolvedValue({ data: previa });
    await expect(previsualizarAlta("u 1", body, signal)).resolves.toBe(previa);
    expect(post).toHaveBeenCalledWith(`${SUBS}/clients/u%201/manual-subscription/preview`, body, { timeout: 10_000, signal });
  });

  it("sin cuenta todavía va a /manual-subscription/preview", async () => {
    post.mockResolvedValue({ data: {} });
    await previsualizarAlta(null, body, signal);
    expect(post).toHaveBeenCalledWith(`${SUBS}/manual-subscription/preview`, body, { timeout: 10_000, signal });
  });
});

describe("crearEmpresaAlta", () => {
  it("hace POST a /company con los nombres del DTO de ms-company y devuelve la sincronización", async () => {
    const respuesta = { id: "c-1", name: "Tienda Ejemplo", store_id: "st-1", ownerSync: "ok", warehouse: "failed" };
    post.mockResolvedValue({ data: respuesta });
    await expect(
      crearEmpresaAlta({
        userId: "u-1",
        name: "Tienda Ejemplo",
        ruc: "20000000001",
        billingAddress: "Av. Ejemplo 123",
        phone: "999000111",
        billingEmail: "facturacion@ejemplo.test",
      }),
    ).resolves.toBe(respuesta);
    expect(post).toHaveBeenCalledWith(`${COMPANY}/company`, {
      user_id: "u-1",
      name: "Tienda Ejemplo",
      cuit: "20000000001",
      billing_address: "Av. Ejemplo 123",
      phone: "999000111",
      billing_email: "facturacion@ejemplo.test",
    });
  });

  it("sin RUC no manda cuit", async () => {
    post.mockResolvedValue({ data: {} });
    await crearEmpresaAlta({
      userId: "u-1",
      name: "Tienda Ejemplo",
      ruc: null,
      billingAddress: "Av. Ejemplo 123",
      phone: "999000111",
      billingEmail: "facturacion@ejemplo.test",
    });
    expect(post.mock.calls[0][1]).not.toHaveProperty("cuit");
  });
});

describe("invitar", () => {
  it("hace POST a /users/{id}/invite con el requestId", async () => {
    const respuesta = { sentTo: "ana@ejemplo.test", expiresAt: "2026-12-11T15:00:00Z" };
    post.mockResolvedValue({ data: respuesta });
    await expect(invitar("u 1", { requestId: "r-4" })).resolves.toBe(respuesta);
    expect(post).toHaveBeenCalledWith(`${AUTH}/users/u%201/invite`, { requestId: "r-4" });
  });
});

describe("getAuthActions", () => {
  it("lee /actions y marca cada fila como de usuarios, sin suscripción", async () => {
    get.mockResolvedValue({
      data: [
        {
          id: "a-1",
          createdAt: "2026-12-08T15:00:00Z",
          actorUserId: "u-9",
          action: "OWNER_CREATED",
          targetUserId: "u-1",
          companyId: null,
          reason: null,
          detail: { role: "ADMINISTRADOR" },
        },
      ],
    });
    const filas = await getAuthActions({ userId: "u-1", limit: 50 });
    expect(get).toHaveBeenCalledWith(`${AUTH}/actions`, { params: { userId: "u-1", limit: 50 } });
    expect(filas).toEqual([
      {
        id: "a-1",
        createdAt: "2026-12-08T15:00:00Z",
        actorUserId: "u-9",
        action: "OWNER_CREATED",
        targetUserId: "u-1",
        companyId: null,
        subscriptionId: null,
        reason: null,
        detail: { role: "ADMINISTRADOR" },
        source: "usuarios",
      },
    ]);
  });

  it("sin filtro pide todo", async () => {
    get.mockResolvedValue({ data: [] });
    await expect(getAuthActions()).resolves.toEqual([]);
    expect(get).toHaveBeenCalledWith(`${AUTH}/actions`, { params: {} });
  });

  it("con el usuario y la empresa pide las dos cosas: ms-auth trae lo del usuario y lo de cualquier cuenta de la empresa", async () => {
    get.mockResolvedValue({ data: [] });
    await getAuthActions({ userId: "u-1", companyId: "c-1", limit: 10 });
    expect(get).toHaveBeenCalledWith(`${AUTH}/actions`, { params: { userId: "u-1", companyId: "c-1", limit: 10 } });
  });
});
