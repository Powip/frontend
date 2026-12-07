import { userSaveMessage } from "../userErrors";

const http = (status: number, data: unknown) => ({ response: { status, data } });

test("409 de correo repetido da un mensaje claro", () => {
  expect(userSaveMessage(http(409, { code: "EMAIL_ALREADY_EXISTS", message: "x" }))).toMatch(
    /correo ya está registrado/,
  );
});

test("409 de documento repetido da un mensaje claro", () => {
  expect(
    userSaveMessage(http(409, { code: "IDENTITY_DOCUMENT_ALREADY_EXISTS", message: "x" })),
  ).toMatch(/documento de identidad ya está registrado/);
});

test("409 sin código conocido usa mensaje genérico de datos repetidos", () => {
  expect(userSaveMessage(http(409, {}))).toMatch(/correo o documento/);
});

test("usa el mensaje del servidor y los errores de validación", () => {
  expect(userSaveMessage(http(400, { message: "Contraseña débil" }))).toBe("Contraseña débil");
  expect(userSaveMessage(http(400, { errors: [{ defaultMessage: "A" }, { message: "B" }] }))).toBe(
    "A. B",
  );
});

test("403 y errores sin respuesta", () => {
  expect(userSaveMessage(http(403, ""))).toMatch(/no tiene permiso/);
  expect(userSaveMessage(new Error("Network Error"))).toBe("Network Error");
  expect(userSaveMessage(undefined)).toBe("Error al guardar usuario");
});
