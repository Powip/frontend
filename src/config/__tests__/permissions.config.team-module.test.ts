import { hasRouteAccess, isAccessGatedRoute } from "../permissions.config";

const demo = { email: "demo@tienda.pe", role: "ADMINISTRADOR", permissions: [] };

describe("Módulo Equipo: la ruta no depende de una variable del frontend", () => {
  const original = process.env.NEXT_PUBLIC_TEAM_MODULE_ACCESS_EMAILS;
  afterEach(() => {
    process.env.NEXT_PUBLIC_TEAM_MODULE_ACCESS_EMAILS = original;
  });

  it.each(["/equipo", "/equipo/cuotas", "/equipo/mi-rendimiento"])(
    "%s: quién entra lo decide ms-ventas (GET /equipo/acceso), no NEXT_PUBLIC_TEAM_MODULE_ACCESS_EMAILS",
    (route) => {
      process.env.NEXT_PUBLIC_TEAM_MODULE_ACCESS_EMAILS = "";
      // La pantalla pregunta a ms-ventas y muestra el 403; la ruta no se cierra por correo.
      expect(hasRouteAccess(route, demo)).toBe(true);
      process.env.NEXT_PUBLIC_TEAM_MODULE_ACCESS_EMAILS = "otro@tienda.pe";
      expect(hasRouteAccess(route, demo)).toBe(true);
      // El courier sigue solo con su portal.
      expect(
        hasRouteAccess(route, { email: "c@tienda.pe", role: "COURIER", permissions: [] }),
      ).toBe(false);
      expect(isAccessGatedRoute(route)).toBe(true);
    },
  );

  it("no cambia el resto de rutas", () => {
    expect(hasRouteAccess("/ventas", demo)).toBe(true);
    expect(isAccessGatedRoute("/ventas")).toBe(false);
  });
});
