import { hasRouteAccess, isAccessGatedRoute } from "../permissions.config";

const ROUTE = "/operaciones/entregas-por-validar";

describe("Entregas por validar: abierta a todas las empresas", () => {
  it("entra cualquier correo; el candado por cuenta lo pone ms-ventas", () => {
    expect(
      hasRouteAccess(ROUTE, { email: "demo@tienda.pe", role: "ADMINISTRADOR", permissions: [] }),
    ).toBe(true);
    expect(
      hasRouteAccess(ROUTE, { email: "ventas@tienda.pe", role: "VENTAS", permissions: [] }),
    ).toBe(true);
  });

  it("conserva las reglas por rol: un courier no entra y el menú le oculta el enlace", () => {
    expect(hasRouteAccess(ROUTE, { email: "moto@tienda.pe", role: "COURIER" })).toBe(false);
    expect(isAccessGatedRoute(ROUTE)).toBe(true);
  });
});
