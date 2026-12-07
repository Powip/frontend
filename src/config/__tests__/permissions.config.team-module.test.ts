import { canSeeTeamModule, hasRouteAccess, isAccessGatedRoute } from "../permissions.config";

const JOEL = "joel@aranni.com.pe";
const LISTA = "joel@aranni.com.pe, vende@tienda.pe";
const demo = { email: "demo@tienda.pe", role: "ADMINISTRADOR", permissions: [] };

describe("Módulo Equipo: lo abre solo la lista de correos", () => {
  const original = process.env.NEXT_PUBLIC_TEAM_MODULE_ACCESS_EMAILS;
  afterEach(() => {
    process.env.NEXT_PUBLIC_TEAM_MODULE_ACCESS_EMAILS = original;
  });

  it("sin variable o vacía queda cerrado para todos, Joel incluido (nada fijo en el código)", () => {
    expect(canSeeTeamModule(JOEL, undefined)).toBe(false);
    expect(canSeeTeamModule(JOEL, "  ")).toBe(false);
  });

  it("abre los correos de la lista tal cual y «*» lo abre a todos", () => {
    expect(canSeeTeamModule(JOEL, LISTA)).toBe(true);
    expect(canSeeTeamModule("vende@tienda.pe", LISTA)).toBe(true);
    expect(canSeeTeamModule("demo@tienda.pe", LISTA)).toBe(false);
    expect(canSeeTeamModule("Joel@Aranni.com.pe", LISTA)).toBe(false);
    expect(canSeeTeamModule(undefined, LISTA)).toBe(false);
    expect(canSeeTeamModule("otro@tienda.pe", "*")).toBe(true);
  });

  it.each(["/equipo", "/equipo/cuotas", "/equipo/mi-rendimiento"])(
    "%s: cierra a quien no está en la lista, aunque sea administrador o superadmin",
    (route) => {
      process.env.NEXT_PUBLIC_TEAM_MODULE_ACCESS_EMAILS = LISTA;
      expect(hasRouteAccess(route, demo)).toBe(false);
      expect(hasRouteAccess(route, undefined)).toBe(false);
      expect(hasRouteAccess(route, { email: "root@powip.test", platformAdmin: true })).toBe(false);
      expect(hasRouteAccess(route, { email: JOEL, role: "ADMINISTRADOR", permissions: [] })).toBe(
        true,
      );
      expect(
        hasRouteAccess(route, { email: "vende@tienda.pe", role: "VENTAS", permissions: [] }),
      ).toBe(true);
      expect(isAccessGatedRoute(route)).toBe(true);
    },
  );

  it("no cambia el resto de rutas", () => {
    process.env.NEXT_PUBLIC_TEAM_MODULE_ACCESS_EMAILS = "";
    expect(hasRouteAccess("/ventas", demo)).toBe(true);
    expect(isAccessGatedRoute("/ventas")).toBe(false);
  });
});
