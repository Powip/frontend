/**
 * Tests: FEAT-37 T5-8 — el 403 `STEP_UP_REQUIRED` de ms-subscription (y el 422/429 de la 2FA en ms-auth) NO disparan la
 * renovación de sesión de `axiosAuth`: solo el 401 la dispara. Con un 401 el panel renovaría y entraría en bucle.
 * También, de punta a punta con el axiosAuth real, que `X-Step-Up` viaja solo con un token de paso vigente.
 */
import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from "axios";
import { tokenDePaso } from "@/lib/superadmin/tokenDePaso";
import { registrarPago } from "@/services/superadminActions";
import axiosAuth from "../axiosAuth";
import { cancelSessionRefresh, registerSessionRefresher } from "../sessionRefresh";
import { tokenStore } from "../tokenStore";

const SCOPE = "user-a:company-a";
let unregister: (() => void) | undefined;

function respuesta(config: InternalAxiosRequestConfig, status: number, data: unknown = {}): AxiosResponse {
  return { data, status, statusText: String(status), headers: {}, config };
}

function rechazar(config: InternalAxiosRequestConfig, status: number, data: unknown): never {
  throw new AxiosError("Request rejected", AxiosError.ERR_BAD_REQUEST, config, undefined, respuesta(config, status, data));
}

beforeEach(() => {
  tokenStore.set("sesion-de-prueba", SCOPE);
  tokenDePaso.limpiar();
  jest.spyOn(axios, "post").mockResolvedValue({ data: { accessToken: "renovado" } });
});

afterEach(() => {
  unregister?.();
  unregister = undefined;
  cancelSessionRefresh();
  tokenDePaso.limpiar();
  tokenStore.set(null);
  jest.restoreAllMocks();
});

it.each([
  [403, { status: 403, code: "STEP_UP_REQUIRED", error: "Confirmá con tu código" }],
  [422, { code: "INVALID_CODE", message: "x", details: { attemptsLeft: 4 } }],
  [429, { code: "TWO_FACTOR_LOCKED", message: "x", details: { retryAfterSeconds: 900 } }],
])("un %i de la 2FA sube tal cual: sin renovar la sesión ni reintentar", async (status, data) => {
  const renovar = jest.fn(async () => true);
  unregister = registerSessionRefresher(renovar);
  const adapter = jest.fn(async (config: InternalAxiosRequestConfig) => rechazar(config, status, data));

  await expect(axiosAuth.post("https://subs.test/api/v1/subscriptions/admin/subscriptions/s-1/payments", {}, { adapter })).rejects.toMatchObject({
    response: { status, data },
  });
  expect(adapter).toHaveBeenCalledTimes(1);
  expect(renovar).not.toHaveBeenCalled();
  expect(axios.post).not.toHaveBeenCalled();
  expect(tokenStore.get()).toBe("sesion-de-prueba");
});

describe("de punta a punta con el axiosAuth real", () => {
  const enviado: { bearer: unknown; paso: unknown }[] = [];
  let adapterOriginal: typeof axiosAuth.defaults.adapter;

  beforeEach(() => {
    enviado.length = 0;
    process.env.NEXT_PUBLIC_API_SUBS = "https://subs.test/api/v1";
    adapterOriginal = axiosAuth.defaults.adapter;
    axiosAuth.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
      enviado.push({ bearer: config.headers.get("Authorization"), paso: config.headers.get("X-Step-Up") });
      return respuesta(config, 200, { subscription: {}, payment: null });
    };
  });

  afterEach(() => {
    axiosAuth.defaults.adapter = adapterOriginal;
  });

  const pagar = () =>
    registrarPago("s-1", { requestId: "r-1", amount: 99, paidOn: "2026-12-10", method: "YAPE", operation: null, renew: true });

  it("sin token de paso: solo el Bearer", async () => {
    await pagar();
    expect(enviado).toEqual([{ bearer: "Bearer sesion-de-prueba", paso: undefined }]);
  });

  it("con token de paso vigente: el Bearer y X-Step-Up", async () => {
    tokenDePaso.guardar("tok-de-prueba", new Date(Date.now() + 10 * 60_000).toISOString());
    await pagar();
    expect(enviado).toEqual([{ bearer: "Bearer sesion-de-prueba", paso: "tok-de-prueba" }]);
  });
});
