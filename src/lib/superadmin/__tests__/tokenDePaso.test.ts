/**
 * Tests: token de paso de la 2FA del superadmin (FEAT-37 T5-8). Solo en memoria, con vencimiento y atado a la sesión.
 * Tokens inventados.
 */
import { tokenStore } from "@/lib/tokenStore";
import {
  argsDePaso,
  CABECERA_TOKEN_DE_PASO,
  cabecerasDePaso,
  configDePaso,
  conTokenDePaso,
  esTokenDePasoRequerido,
  MARGEN_VENCIMIENTO_MS,
  tokenDePaso,
} from "../tokenDePaso";

const AHORA = Date.parse("2026-12-10T15:00:00Z");
const EN_10_MIN = "2026-12-10T15:10:00Z";
const errorHttp = (status: number, data: unknown) => Object.assign(new Error("Request failed"), { response: { status, data } });
const PEDIDO = errorHttp(403, { status: 403, code: "STEP_UP_REQUIRED", error: "Confirmá con tu código" });

beforeEach(() => {
  tokenDePaso.limpiar();
  tokenStore.set("sesion-de-prueba", "scope-a");
});

afterEach(() => {
  jest.restoreAllMocks();
  tokenStore.set(null);
});

describe("tokenDePaso (solo memoria)", () => {
  it("sin guardar nada no hay token", () => {
    expect(tokenDePaso.vigente(AHORA)).toBeNull();
  });

  it("guarda el token y vale hasta el vencimiento menos el margen", () => {
    tokenDePaso.guardar("tok-1", EN_10_MIN, AHORA);
    expect(tokenDePaso.vigente(AHORA)).toBe("tok-1");
    const limite = Date.parse(EN_10_MIN) - MARGEN_VENCIMIENTO_MS;
    expect(tokenDePaso.vigente(limite - 1)).toBe("tok-1");
    expect(tokenDePaso.vigente(limite)).toBeNull();
    // Una vez vencido se borra: no vuelve aunque el reloj retroceda.
    expect(tokenDePaso.vigente(AHORA)).toBeNull();
  });

  it("limpiar lo borra", () => {
    tokenDePaso.guardar("tok-1", EN_10_MIN, AHORA);
    tokenDePaso.limpiar();
    expect(tokenDePaso.vigente(AHORA)).toBeNull();
  });

  it("cerrar sesión u otra sesión (cambia la época de tokenStore) lo invalida", () => {
    tokenDePaso.guardar("tok-1", EN_10_MIN, AHORA);
    tokenStore.set(null);
    expect(tokenDePaso.vigente(AHORA)).toBeNull();

    tokenStore.set("sesion-de-prueba", "scope-a");
    tokenDePaso.guardar("tok-2", EN_10_MIN, AHORA);
    tokenStore.set("otra-sesion", "scope-b");
    expect(tokenDePaso.vigente(AHORA)).toBeNull();
  });

  it("renovar el token de acceso de la misma sesión no lo invalida", () => {
    tokenDePaso.guardar("tok-1", EN_10_MIN, AHORA);
    tokenStore.set("sesion-renovada", "scope-a");
    expect(tokenDePaso.vigente(AHORA)).toBe("tok-1");
  });

  it("sin fecha legible, o con el reloj de la compu adelantado, alcanza para el reintento inmediato y no más", () => {
    tokenDePaso.guardar("tok-1", "no-es-fecha", AHORA);
    expect(tokenDePaso.vigente(AHORA + 30_000)).toBe("tok-1");
    expect(tokenDePaso.vigente(AHORA + 61_000)).toBeNull();

    tokenDePaso.guardar("tok-2", "2026-12-10T14:59:00Z", AHORA);
    expect(tokenDePaso.vigente(AHORA)).toBe("tok-2");
    expect(tokenDePaso.vigente(AHORA + 61_000)).toBeNull();
  });

  it("nunca dura más de 15 minutos aunque el backend diga otra cosa (ms-subscription no acepta más)", () => {
    tokenDePaso.guardar("tok-1", "2026-12-11T15:00:00Z", AHORA);
    expect(tokenDePaso.vigente(AHORA + 14 * 60_000)).toBe("tok-1");
    expect(tokenDePaso.vigente(AHORA + 15 * 60_000)).toBeNull();
  });

  it("un token vacío no se guarda", () => {
    tokenDePaso.guardar("tok-1", EN_10_MIN, AHORA);
    tokenDePaso.guardar("", EN_10_MIN, AHORA);
    expect(tokenDePaso.vigente(AHORA)).toBeNull();
  });

  it("nunca toca localStorage, sessionStorage ni cookies", () => {
    const setItem = jest.spyOn(Storage.prototype, "setItem");
    const cookies = document.cookie;
    tokenDePaso.guardar("tok-1", EN_10_MIN, AHORA);
    tokenDePaso.vigente(AHORA);
    tokenDePaso.limpiar();
    expect(setItem).not.toHaveBeenCalled();
    expect(document.cookie).toBe(cookies);
  });
});

describe("cabeceras", () => {
  it("sin token: nada (la llamada queda igual que antes)", () => {
    expect(cabecerasDePaso()).toEqual({});
    expect(configDePaso()).toEqual({});
    expect(argsDePaso()).toEqual([]);
  });

  it("con token vigente: X-Step-Up", () => {
    jest.spyOn(Date, "now").mockReturnValue(AHORA);
    tokenDePaso.guardar("tok-1", EN_10_MIN, AHORA);
    expect(CABECERA_TOKEN_DE_PASO).toBe("X-Step-Up");
    expect(cabecerasDePaso()).toEqual({ "X-Step-Up": "tok-1" });
    expect(configDePaso()).toEqual({ headers: { "X-Step-Up": "tok-1" } });
    expect(argsDePaso()).toEqual([{ headers: { "X-Step-Up": "tok-1" } }]);
  });

  it("con el token vencido: nada", () => {
    const ahora = jest.spyOn(Date, "now").mockReturnValue(AHORA);
    tokenDePaso.guardar("tok-1", EN_10_MIN, AHORA);
    ahora.mockReturnValue(Date.parse(EN_10_MIN));
    expect(argsDePaso()).toEqual([]);
  });
});

describe("esTokenDePasoRequerido", () => {
  it("solo el 403 con code STEP_UP_REQUIRED", () => {
    expect(esTokenDePasoRequerido(PEDIDO)).toBe(true);
    expect(esTokenDePasoRequerido(errorHttp(403, {}))).toBe(false);
    expect(esTokenDePasoRequerido(errorHttp(401, { code: "STEP_UP_REQUIRED" }))).toBe(false);
    expect(esTokenDePasoRequerido(errorHttp(403, "STEP_UP_REQUIRED"))).toBe(false);
    expect(esTokenDePasoRequerido(new Error("red"))).toBe(false);
    expect(esTokenDePasoRequerido(null)).toBe(false);
  });
});

describe("conTokenDePaso", () => {
  it("sin 403 no pide el código", async () => {
    const pedir = jest.fn();
    await expect(conTokenDePaso(async () => "ok", pedir)).resolves.toBe("ok");
    expect(pedir).not.toHaveBeenCalled();
  });

  it("otro error sube tal cual sin pedir el código", async () => {
    const pedir = jest.fn();
    const otro = errorHttp(409, { code: "SAME_PLAN" });
    await expect(conTokenDePaso(() => Promise.reject(otro), pedir)).rejects.toBe(otro);
    expect(pedir).not.toHaveBeenCalled();
  });

  it("403 STEP_UP_REQUIRED: borra el token viejo, pide el código y repite una vez", async () => {
    tokenDePaso.guardar("tok-viejo", EN_10_MIN, Date.now());
    const intento = jest.fn().mockRejectedValueOnce(PEDIDO).mockResolvedValueOnce("hecho");
    const pedir = jest.fn(async () => {
      expect(tokenDePaso.vigente()).toBeNull();
      return true;
    });
    await expect(conTokenDePaso(intento, pedir)).resolves.toBe("hecho");
    expect(pedir).toHaveBeenCalledTimes(1);
    expect(intento).toHaveBeenCalledTimes(2);
  });

  it("si se cancela, sube el 403 sin repetir", async () => {
    const intento = jest.fn().mockRejectedValue(PEDIDO);
    await expect(conTokenDePaso(intento, async () => false)).rejects.toBe(PEDIDO);
    expect(intento).toHaveBeenCalledTimes(1);
  });

  it("sin quien pida el código (fuera del panel), sube el 403", async () => {
    const intento = jest.fn().mockRejectedValue(PEDIDO);
    await expect(conTokenDePaso(intento, null)).rejects.toBe(PEDIDO);
    expect(intento).toHaveBeenCalledTimes(1);
  });

  it("un segundo 403 no vuelve a pedir el código (no hay bucle) y borra el token rechazado", async () => {
    const intento = jest.fn().mockRejectedValue(PEDIDO);
    const pedir = jest.fn(async () => {
      tokenDePaso.guardar("tok-rechazado", EN_10_MIN, Date.now());
      return true;
    });
    await expect(conTokenDePaso(intento, pedir)).rejects.toBe(PEDIDO);
    expect(pedir).toHaveBeenCalledTimes(1);
    expect(intento).toHaveBeenCalledTimes(2);
    expect(tokenDePaso.vigente()).toBeNull();
  });
});
