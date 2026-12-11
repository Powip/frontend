import { hasRouteAccess, isAccessGatedRoute } from "../permissions.config";

const demo = { email: "demo@tienda.pe", role: "ADMINISTRADOR", permissions: [] };

describe("Punto de Venta: la ruta no depende de una variable del frontend", () => {
  it.each(["/punto-de-venta", "/punto-de-venta/vender", "/punto-de-venta/mi-plan"])(
    "%s: quién entra lo decide ms-ventas (GET /pos/acceso)",
    (route) => {
      // La pantalla pregunta a ms-ventas y muestra el 403; la ruta no se cierra por correo.
      expect(hasRouteAccess(route, demo)).toBe(true);
      // El courier sigue solo con su portal.
      expect(
        hasRouteAccess(route, { email: "c@tienda.pe", role: "COURIER", permissions: [] }),
      ).toBe(false);
      // Sin acceso no se muestra en el menú.
      expect(isAccessGatedRoute(route)).toBe(true);
    },
  );
});
