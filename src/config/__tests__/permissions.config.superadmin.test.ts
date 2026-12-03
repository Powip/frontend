import { canEditInventory, DEFAULT_WHATSAPP_ACCESS_EMAILS, hasRouteAccess, isSuperadmin } from "../permissions.config";

// FEAT-37 T3-1: superadmin = el token de ms-auth trae platformAdmin: true (lista única en ms-auth).
describe("isSuperadmin lee platformAdmin del token", () => {
  it.each([
    [{ platformAdmin: true }, true],
    [{ platformAdmin: false }, false],
    [{}, false],
    [{ platformAdmin: null }, false],
    [{ platformAdmin: "true" }, false],
    [null, false],
    [undefined, false],
  ])("isSuperadminLeePlatformAdmin %p → %p", (user, esperado) => {
    expect(isSuperadmin(user as Parameters<typeof isSuperadmin>[0])).toBe(esperado);
  });

  it("un correo, ni siquiera uno que estaba en la lista vieja, ya no alcanza", () => {
    expect(isSuperadmin({ email: "boss@powip.test" } as Parameters<typeof isSuperadmin>[0])).toBe(false);
  });

  it("los helpers que dependen de superadmin siguen igual para superadmins y para el resto", () => {
    const superadmin = { email: "root@powip.test", role: "USUARIO", permissions: [], platformAdmin: true };
    const comun = { email: "root@powip.test", role: "USUARIO", permissions: [] };
    expect(canEditInventory(superadmin)).toBe(true);
    expect(canEditInventory(comun)).toBe(false);
    expect(hasRouteAccess("/superadmin", superadmin)).toBe(true);
    expect(hasRouteAccess("/finanzas", superadmin)).toBe(true);
    expect(hasRouteAccess("/finanzas", comun)).toBe(false);
  });

  it("whatsappYRepartoSiguenIgual: un superadmin no entra a WhatsApp ni a Reparto por serlo", () => {
    const superadmin = { email: "root@powip.test", role: "ADMINISTRADOR", permissions: [], platformAdmin: true };
    expect(hasRouteAccess("/configuracion/whatsapp", superadmin)).toBe(false);
    expect(hasRouteAccess("/configuracion/whatsapp", { email: DEFAULT_WHATSAPP_ACCESS_EMAILS })).toBe(true);
  });
});
