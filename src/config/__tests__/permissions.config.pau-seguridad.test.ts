import {
  canSeePauSeguridad,
  hasRouteAccess,
  isAccessGatedRoute,
  PAU_SEGURIDAD_ROUTE,
} from "../permissions.config";

const JOEL = "joel@aranni.com.pe";

describe("Seguridad de Pau: módulo en prueba", () => {
  it("sin variable solo entra Joel", () => {
    expect(canSeePauSeguridad(JOEL, undefined)).toBe(true);
    expect(canSeePauSeguridad(" Joel@Aranni.com.pe ", "")).toBe(true);
    expect(canSeePauSeguridad("demo@tienda.pe", undefined)).toBe(false);
    expect(canSeePauSeguridad(undefined, undefined)).toBe(false);
  });

  it("la variable cambia la lista y «*» la abre a todos", () => {
    expect(canSeePauSeguridad("demo@tienda.pe", "demo@tienda.pe")).toBe(true);
    expect(canSeePauSeguridad(JOEL, "demo@tienda.pe")).toBe(false);
    expect(canSeePauSeguridad("otro@tienda.pe", "*")).toBe(true);
  });

  it("cierra la ruta a los demás, incluso a un superadmin, y oculta el enlace", () => {
    expect(
      hasRouteAccess(PAU_SEGURIDAD_ROUTE, { email: "demo@tienda.pe", role: "ADMINISTRADOR", permissions: [] }),
    ).toBe(false);
    expect(hasRouteAccess(PAU_SEGURIDAD_ROUTE, { email: "root@powip.test", platformAdmin: true })).toBe(false);
    expect(hasRouteAccess(PAU_SEGURIDAD_ROUTE, { email: JOEL })).toBe(true);
    expect(isAccessGatedRoute(PAU_SEGURIDAD_ROUTE)).toBe(true);
  });
});
