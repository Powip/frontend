/**
 * Tests: reglas puras de la 2FA del superadmin (FEAT-37 T5-8): textos de error de ms-auth y lectura de códigos.
 * Secretos y códigos inventados.
 */
import {
  agruparSecreto,
  credencialDe,
  esCodigoDeApp,
  esSinDosPasos,
  mensajeDosPasos,
  minutosDeToken,
  pareceCodigoDeRespaldo,
  textoBloqueo,
  textoCodigos,
} from "../seguridad";

const errorHttp = (status: number, data: unknown) => Object.assign(new Error("Request failed"), { response: { status, data } });

describe("códigos", () => {
  it("el de la app son 6 dígitos, con o sin espacios", () => {
    expect(esCodigoDeApp("123456")).toBe(true);
    expect(esCodigoDeApp("123 456")).toBe(true);
    expect(esCodigoDeApp("12345")).toBe(false);
    expect(esCodigoDeApp("1234567")).toBe(false);
    expect(esCodigoDeApp("12a456")).toBe(false);
  });

  it("el de respaldo son 10 letras o números, con guion o sin él", () => {
    expect(pareceCodigoDeRespaldo("abcde-fgh23")).toBe(true);
    expect(pareceCodigoDeRespaldo("ABCDEFGH23")).toBe(true);
    expect(pareceCodigoDeRespaldo(" abcde fgh23 ")).toBe(true);
    expect(pareceCodigoDeRespaldo("abcde-fgh2")).toBe(false);
    expect(pareceCodigoDeRespaldo("abcde_fgh23")).toBe(false);
  });

  it("credencialDe manda uno solo: el de la app sin espacios o el de respaldo recortado", () => {
    expect(credencialDe(" 123 456 ", false)).toEqual({ code: "123456" });
    expect(credencialDe(" abcde-fgh23 ", true)).toEqual({ backupCode: "abcde-fgh23" });
  });

  it("agruparSecreto arma grupos de 4", () => {
    expect(agruparSecreto("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567")).toBe("ABCD EFGH IJKL MNOP QRST UVWX YZ23 4567");
    expect(agruparSecreto("ABCDEF")).toBe("ABCD EF");
    expect(agruparSecreto("")).toBe("");
  });

  it("textoCodigos lleva un código por línea y la fecha, sin datos de la cuenta", () => {
    const texto = textoCodigos(["aaaaa-bbbbb", "ccccc-ddddd"], new Date("2026-12-10T15:00:00Z"));
    expect(texto.split("\n")).toEqual(expect.arrayContaining(["aaaaa-bbbbb", "ccccc-ddddd"]));
    expect(texto).toContain("2026-12-10");
    expect(texto).toContain("una sola vez");
    expect(texto).not.toMatch(/@/);
  });
});

describe("mensajeDosPasos", () => {
  it("422 INVALID_CODE dice cuántos intentos quedan y lo de la hora del teléfono", () => {
    const texto = mensajeDosPasos(errorHttp(422, { code: "INVALID_CODE", message: "x", details: { attemptsLeft: 3 } }));
    expect(texto).toContain("no es válido");
    expect(texto).toContain("Te quedan 3 intentos");
    expect(texto).toContain("hora del teléfono");
    expect(mensajeDosPasos(errorHttp(422, { code: "INVALID_CODE", details: { attemptsLeft: 1 } }))).toContain("Te queda 1 intento.");
    expect(mensajeDosPasos(errorHttp(422, { code: "INVALID_CODE" }))).not.toContain("Te queda");
  });

  it("422 INVALID_PASSWORD muestra el texto de ms-auth (no dice si falló la contraseña o el código) y los intentos", () => {
    const texto = mensajeDosPasos(
      errorHttp(422, { code: "INVALID_PASSWORD", message: "La contraseña o el código no son correctos.", details: { attemptsLeft: 2 } }),
    );
    expect(texto).toBe("La contraseña o el código no son correctos. Te quedan 2 intentos.");
    expect(mensajeDosPasos(errorHttp(422, { code: "INVALID_PASSWORD" }))).toBe("La contraseña o el código no son correctos.");
    expect(mensajeDosPasos(errorHttp(400, { code: "PASSWORD_REQUIRED", message: "x" }))).toBe("Escribí tu contraseña actual.");
  });

  it("429 TWO_FACTOR_LOCKED dice cuánto esperar; el de 24 horas, en horas y que otro superadmin la puede resetear", () => {
    expect(mensajeDosPasos(errorHttp(429, { code: "TWO_FACTOR_LOCKED", details: { retryAfterSeconds: 610 } }))).toContain(
      "Probá de nuevo en 11 minutos",
    );
    expect(mensajeDosPasos(errorHttp(429, { code: "TWO_FACTOR_LOCKED", details: { retryAfterSeconds: 30 } }))).toContain("en 1 minuto.");
    expect(mensajeDosPasos(errorHttp(429, {}))).toContain("en 15 minutos");
    const diario = mensajeDosPasos(errorHttp(429, { code: "TWO_FACTOR_LOCKED", details: { retryAfterSeconds: 86_400 } }));
    expect(diario).toContain("en 24 horas");
    expect(diario).toContain("Probá de nuevo en 24 horas o pedile a otro superadmin que la resetee.");
    expect(mensajeDosPasos(errorHttp(429, { code: "TWO_FACTOR_LOCKED", details: { retryAfterSeconds: 3_000 } }))).toContain("en 50 minutos");
  });

  it("textoBloqueo: hasta la hora si es corto, con el día si es el de 24 horas (hora de Lima)", () => {
    const ahora = new Date("2026-12-10T20:35:00Z");
    expect(textoBloqueo(new Date("2026-12-10T20:45:00Z"), ahora)).toBe("hasta las 15:45");
    expect(textoBloqueo(new Date("2026-12-11T20:35:00Z"), ahora)).toBe(
      "hasta el 11-12 a las 15:35 (o hasta que otro superadmin la resetee)",
    );
  });

  it("minutosDeToken: lo que falta según expiresAt, 10 si no se lee", () => {
    const ahora = Date.parse("2026-12-10T15:00:00Z");
    expect(minutosDeToken("2026-12-10T15:10:00Z", ahora)).toBe(10);
    expect(minutosDeToken("2026-12-10T15:05:00Z", ahora)).toBe(5);
    expect(minutosDeToken("no-es-fecha", ahora)).toBe(10);
    expect(minutosDeToken(null, ahora)).toBe(10);
    expect(minutosDeToken("2026-12-10T14:00:00Z", ahora)).toBe(10);
  });

  it("503 = la 2FA no está configurada en el servidor (cualquiera de los dos códigos)", () => {
    expect(mensajeDosPasos(errorHttp(503, { code: "TWO_FACTOR_NOT_CONFIGURED" }))).toBe("La 2FA no está configurada en el servidor.");
    expect(mensajeDosPasos(errorHttp(503, { code: "STEP_UP_NOT_CONFIGURED" }))).toBe("La 2FA no está configurada en el servidor.");
  });

  it("409 de cada caso", () => {
    const sinActivar = errorHttp(409, { code: "TWO_FACTOR_NOT_ENROLLED" });
    expect(mensajeDosPasos(sinActivar)).toContain("Activala en Seguridad");
    expect(esSinDosPasos(sinActivar)).toBe(true);
    expect(esSinDosPasos(errorHttp(422, { code: "INVALID_CODE" }))).toBe(false);
    expect(mensajeDosPasos(errorHttp(409, { code: "TWO_FACTOR_ALREADY_ENABLED" }))).toContain("ya está activa");
    expect(mensajeDosPasos(errorHttp(409, { code: "TWO_FACTOR_NOT_PENDING" }))).toContain("Activar");
    expect(mensajeDosPasos(errorHttp(409, { code: "TWO_FACTOR_UNREADABLE" }))).toContain("código de respaldo");
  });

  it("sin respuesta, ruta que todavía no existe, 403 y el texto del backend", () => {
    expect(mensajeDosPasos(new Error("Network Error"))).toBe("No se pudo conectar. Probá de nuevo.");
    expect(mensajeDosPasos(errorHttp(404, { error: "Not Found" }))).toContain("todavía no está disponible");
    expect(mensajeDosPasos(errorHttp(403, {}))).toContain("Solo un superadmin");
    expect(mensajeDosPasos(errorHttp(400, { code: "CODE_REQUIRED", message: "Ingresá el código." }))).toBe("Ingresá el código.");
    expect(mensajeDosPasos(errorHttp(500, {}))).toBe("No se pudo completar (error 500).");
  });
});
