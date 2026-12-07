import { canSeeDeliveryReview, hasRouteAccess, isAccessGatedRoute } from "../permissions.config";

const JOEL = "joel@aranni.com.pe";
const ROUTE = "/operaciones/entregas-por-validar";

describe("Entregas por validar: solo joel@aranni.com.pe por defecto", () => {
  it("sin variable solo entra Joel; la variable cambia la lista y «*» la abre", () => {
    expect(canSeeDeliveryReview(JOEL, undefined)).toBe(true);
    expect(canSeeDeliveryReview(" Joel@Aranni.com.pe ", "")).toBe(true);
    expect(canSeeDeliveryReview("demo@tienda.pe", undefined)).toBe(false);
    expect(canSeeDeliveryReview(undefined, undefined)).toBe(false);
    expect(canSeeDeliveryReview("demo@tienda.pe", "demo@tienda.pe,joel@aranni.com.pe")).toBe(true);
    expect(canSeeDeliveryReview("otro@tienda.pe", "*")).toBe(true);
  });

  it("cierra la ruta a otras empresas y a los superadmins; el menú la oculta", () => {
    expect(
      hasRouteAccess(ROUTE, { email: "demo@tienda.pe", role: "ADMINISTRADOR", permissions: [] }),
    ).toBe(false);
    expect(hasRouteAccess(ROUTE, { email: "root@powip.test", platformAdmin: true })).toBe(false);
    expect(hasRouteAccess(ROUTE, { email: JOEL })).toBe(true);
    expect(isAccessGatedRoute(ROUTE)).toBe(true);
  });
});
