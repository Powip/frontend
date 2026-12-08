import {
  canSeeTrackingBrand,
  hasRouteAccess,
  isAccessGatedRoute,
  TRACKING_BRAND_ROUTE,
} from "../permissions.config";

const JOEL = "joel@aranni.com.pe";

describe("Marca del rastreo: solo joel@aranni.com.pe", () => {
  it("sin variable solo entra Joel", () => {
    expect(canSeeTrackingBrand(JOEL, undefined)).toBe(true);
    expect(canSeeTrackingBrand(" Joel@Aranni.com.pe ", "")).toBe(true);
    expect(canSeeTrackingBrand("demo@tienda.pe", undefined)).toBe(false);
    expect(canSeeTrackingBrand(undefined, undefined)).toBe(false);
  });

  it("la variable cambia la lista y «*» la abre a todos", () => {
    expect(canSeeTrackingBrand("demo@tienda.pe", "demo@tienda.pe")).toBe(true);
    expect(canSeeTrackingBrand(JOEL, "demo@tienda.pe")).toBe(false);
    expect(canSeeTrackingBrand("otro@tienda.pe", "*")).toBe(true);
  });

  it("cierra la ruta a los demás, incluso a un superadmin", () => {
    expect(
      hasRouteAccess(TRACKING_BRAND_ROUTE, {
        email: "demo@tienda.pe",
        role: "ADMINISTRADOR",
        permissions: [],
      }),
    ).toBe(false);
    expect(
      hasRouteAccess(TRACKING_BRAND_ROUTE, { email: "root@powip.test", platformAdmin: true }),
    ).toBe(false);
    expect(hasRouteAccess(TRACKING_BRAND_ROUTE, { email: JOEL })).toBe(true);
    expect(isAccessGatedRoute(TRACKING_BRAND_ROUTE)).toBe(true);
    expect(
      hasRouteAccess("/configuracion/empresa", {
        email: "demo@tienda.pe",
        role: "ADMINISTRADOR",
        permissions: [],
      }),
    ).toBe(true);
  });
});
