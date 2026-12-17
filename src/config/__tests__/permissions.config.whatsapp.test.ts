import {
  canSeeWhatsAppTab,
  hasRouteAccess,
  isAccessGatedRoute,
} from "../permissions.config";

const demo = { email: "demo@tienda.pe", role: "ADMINISTRADOR", permissions: [] };

describe("Pestaña de WhatsApp: va con el CRM, sin listas de correos", () => {
  it("solo abre con una respuesta allowed=true de ms-crm", () => {
    expect(canSeeWhatsAppTab(true)).toBe(true);
    expect(canSeeWhatsAppTab(false)).toBe(false);
    expect(canSeeWhatsAppTab(undefined)).toBe(false);
    expect(canSeeWhatsAppTab(null)).toBe(false);
  });

  it.each(["/configuracion/whatsapp", "/configuracion/whatsapp/ajustes"])(
    "%s: sin CRM queda cerrada para todos, también para un superadmin y para joel@aranni.com.pe",
    (route) => {
      expect(hasRouteAccess(route, demo)).toBe(false);
      expect(hasRouteAccess(route, undefined)).toBe(false);
      expect(hasRouteAccess(route, { email: "joel@aranni.com.pe", role: "ADMINISTRADOR" })).toBe(false);
      expect(hasRouteAccess(route, { email: "root@powip.test", platformAdmin: true })).toBe(false);
      expect(hasRouteAccess(route, demo, { crm: false })).toBe(false);
    },
  );

  it.each(["/configuracion/whatsapp", "/configuracion/whatsapp/ajustes"])(
    "%s: con CRM entra cualquier correo",
    (route) => {
      expect(hasRouteAccess(route, demo, { crm: true })).toBe(true);
      expect(hasRouteAccess(route, { email: "otra@tienda.pe", role: "ADMINISTRADOR" }, { crm: true })).toBe(true);
    },
  );

  it("no cierra el resto de Configuración y el menú oculta el enlace", () => {
    expect(hasRouteAccess("/configuracion", demo)).toBe(true);
    expect(hasRouteAccess("/configuracion/integraciones", demo)).toBe(true);
    expect(isAccessGatedRoute("/configuracion/whatsapp")).toBe(true);
    expect(isAccessGatedRoute("/configuracion")).toBe(false);
  });
});
