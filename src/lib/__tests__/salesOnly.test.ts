import { isSalesOnlyAuth, salioParaClave } from "../salesOnly";

const auth = (user: object, userId = "dueno") => ({ user: { id: "u1", role: "VENTAS", permissions: [], ...user }, company: { userId } });

it.each([
  ["rol Ventas", {}, true],
  ["rol Ventas en minúsculas", { role: "ventas" }, true],
  ["Ventas con finanzas", { permissions: ["VIEW_FINANCES"] }, false],
  ["Administrador", { role: "ADMINISTRADOR" }, false],
  ["Agentes", { role: "AGENTES" }, false],
  ["rol propio con el panel de vendedora", { role: "Mi rol", permissions: ["PANEL_ROL_VENDEDORA"] }, true],
  ["Ventas con el panel de dueño", { permissions: ["PANEL_ROL_VENDEDORA", "PANEL_ROL_DUENO"] }, false],
  ["superadmin", { platformAdmin: true }, false],
  ["rol desconocido", { role: "OPERACIONES" }, false],
] as const)("perfil solo Ventas: %s", (_n, user, esperado) => {
  expect(isSalesOnlyAuth(auth(user))).toBe(esperado);
});

it("el dueño de la cuenta nunca es solo Ventas, y sin sesión tampoco", () => {
  expect(isSalesOnlyAuth(auth({}, "u1"))).toBe(false);
  expect(isSalesOnlyAuth(null)).toBe(false);
});

it("ya salió: guía, tracking o registro en Shalom", () => {
  expect(salioParaClave({ status: "PREPARADO" })).toBe(false);
  expect(salioParaClave({ status: "PREPARADO", shalomStatus: "FALLIDO" })).toBe(false);
  expect(salioParaClave({ status: "PREPARADO", shalomStatus: "PENDIENTE" })).toBe(true);
  expect(salioParaClave({ status: "PREPARADO", guideNumber: "GE-1" })).toBe(true);
  expect(salioParaClave({ status: "EN_ENVIO" })).toBe(true);
  expect(salioParaClave(null)).toBe(false);
});
