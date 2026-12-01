import { isValidPassword, passwordErrorMessage, PASSWORD_RULE } from "../passwordPolicy";

describe("passwordPolicy (la misma regla que ms-auth)", () => {
  it.each(["abcde1", "Clave123", "ñandu1a"])("acepta %s", (value) => expect(isValidPassword(value)).toBe(true));
  it.each(["", "abc1", "123456", "abcdef", "ABCDE1"])("rechaza %s", (value) => expect(isValidPassword(value)).toBe(false));

  it("muestra el motivo que manda ms-auth en un 400 (message o error)", () => {
    expect(passwordErrorMessage({ response: { status: 400, data: { message: PASSWORD_RULE } } }, "x")).toBe(PASSWORD_RULE);
    expect(passwordErrorMessage({ response: { status: 400, data: { error: "Contraseña actual incorrecta" } } }, "x")).toBe("Contraseña actual incorrecta");
  });

  it("con cualquier otra falla muestra el texto general", () => {
    for (const error of [new Error("Network Error"), { response: { status: 500, data: { error: "detalle interno" } } }, { response: { status: 400, data: {} } }, null]) {
      expect(passwordErrorMessage(error, "general")).toBe("general");
    }
  });
});
