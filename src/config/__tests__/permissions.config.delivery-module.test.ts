import {
  canSeeDeliveryModule,
  hasRouteAccess,
  isAccessGatedRoute,
} from "../permissions.config";

const JOEL = "joel@aranni.com.pe";
const demo = { email: "demo@tienda.pe", role: "ADMINISTRADOR", permissions: [] };

describe("Módulo repartidor: solo joel@aranni.com.pe", () => {
  it("sin variable solo entra Joel, sin importar mayúsculas ni espacios", () => {
    expect(canSeeDeliveryModule(JOEL, undefined)).toBe(true);
    expect(canSeeDeliveryModule(" Joel@Aranni.com.pe ", "")).toBe(true);
    expect(canSeeDeliveryModule("demo@tienda.pe", undefined)).toBe(false);
    expect(canSeeDeliveryModule(undefined, undefined)).toBe(false);
  });

  it("la variable cambia la lista y «*» la abre a todos", () => {
    expect(canSeeDeliveryModule("demo@tienda.pe", "demo@tienda.pe, joel@aranni.com.pe")).toBe(true);
    expect(canSeeDeliveryModule(JOEL, "demo@tienda.pe")).toBe(false);
    expect(canSeeDeliveryModule("otro@tienda.pe", "*")).toBe(true);
  });

  it.each(["/operaciones/links-repartidores", "/operaciones/codigos-entrega", "/operaciones/codigos-entrega/x"])(
    "cierra %s a un administrador y a los demás superadmins",
    (route) => {
      expect(hasRouteAccess(route, demo)).toBe(false);
      expect(hasRouteAccess(route, undefined)).toBe(false);
      // Un superadmin (platformAdmin del token) no entra por serlo.
      for (const superadmin of [{ email: "root@powip.test", platformAdmin: true }, { email: "otro@powip.test", platformAdmin: true }]) {
        expect(hasRouteAccess(route, superadmin)).toBe(false);
      }
      expect(hasRouteAccess(route, { email: JOEL })).toBe(true);
      expect(isAccessGatedRoute(route)).toBe(true);
    },
  );

  it("no cierra el resto de Operaciones", () => {
    expect(hasRouteAccess("/operaciones/guias", demo)).toBe(true);
  });
});
