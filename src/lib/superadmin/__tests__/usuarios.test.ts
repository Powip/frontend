/**
 * Tests: reglas puras de las acciones sobre usuarios del superadmin (FEAT-37 T3-4, FU1). Qué se ofrece deshabilitado y
 * con qué motivo, y cuándo un cambio de rol cambia quién administra la empresa. T6-2b: las cuentas de los KPIs de
 * Usuarios y los permisos de un rol leídos de la configuración real (`ROUTE_PERMISSIONS`). Datos inventados.
 */
import type { UserSummary } from "../types";
import {
  cambiaAdministrador,
  esDueno,
  esRolProtegido,
  kpisUsuarios,
  MOTIVO_DUENO,
  MOTIVO_INACTIVA,
  MOTIVO_PROPIA,
  MOTIVO_PROTEGIDA,
  MOTIVO_ROL_PROPIO,
  motivosDeFila,
  permisosDelRol,
  permisosQuePide,
  ROLES_GLOBALES,
} from "../usuarios";

const user = (over: Partial<UserSummary> = {}): UserSummary => ({
  id: "u1",
  name: "Nombre",
  surname: "Prueba",
  email: "u1@example.test",
  phoneNumber: null,
  companyId: "c1",
  roleName: "VENTAS",
  status: true,
  createdAt: null,
  lastSignInAt: null,
  ...over,
});

const SIN_MOTIVOS = { editar: null, rol: null, estado: null, link: null };

it("los roles globales son los siete de ms-auth, en ese orden", () => {
  expect([...ROLES_GLOBALES]).toEqual(["USUARIO", "ADMINISTRADOR", "VENTAS", "OPERACIONES", "CALLER", "AGENTES", "COURIER"]);
});

describe("esDueno", () => {
  it("es un ADMINISTRADOR con empresa", () => {
    expect(esDueno(user({ roleName: "ADMINISTRADOR" }))).toBe(true);
    expect(esDueno(user({ roleName: " administrador " }))).toBe(true);
  });

  it("sin empresa o con otro rol no lo es", () => {
    expect(esDueno(user({ roleName: "ADMINISTRADOR", companyId: null }))).toBe(false);
    expect(esDueno(user({ roleName: "VENTAS" }))).toBe(false);
    expect(esDueno(user({ roleName: null }))).toBe(false);
  });
});

describe("cambiaAdministrador: el mismo cálculo que ownerChanged de ms-auth", () => {
  const admin = user({ roleName: "ADMINISTRADOR" });
  const ventas = user({ roleName: "VENTAS" });

  it("sale de ADMINISTRADOR con empresa", () => {
    expect(cambiaAdministrador(admin, "VENTAS")).toBe(true);
  });

  it("entra a ADMINISTRADOR con empresa", () => {
    expect(cambiaAdministrador(ventas, "ADMINISTRADOR")).toBe(true);
  });

  it("de un rol que no administra a otro que tampoco, no cambia", () => {
    expect(cambiaAdministrador(ventas, "COURIER")).toBe(false);
  });

  it("el mismo ADMINISTRADOR no cambia", () => {
    expect(cambiaAdministrador(admin, "ADMINISTRADOR")).toBe(false);
  });

  it("sin empresa nunca cambia: un administrador sin empresa no cuenta", () => {
    expect(cambiaAdministrador(user({ roleName: "ADMINISTRADOR", companyId: null }), "VENTAS")).toBe(false);
    expect(cambiaAdministrador(user({ roleName: "VENTAS", companyId: null }), "ADMINISTRADOR")).toBe(false);
  });

  it("no distingue mayúsculas ni espacios, como ms-auth", () => {
    expect(cambiaAdministrador(user({ roleName: " administrador " }), "ventas")).toBe(true);
    expect(cambiaAdministrador(ventas, " Administrador")).toBe(true);
  });

  it("una cuenta sin rol que pasa a ADMINISTRADOR con empresa también cambia", () => {
    expect(cambiaAdministrador(user({ roleName: null }), "ADMINISTRADOR")).toBe(true);
  });
});

describe("motivosDeFila", () => {
  it("una cuenta común no tiene nada deshabilitado", () => {
    expect(motivosDeFila(user(), "otro")).toEqual(SIN_MOTIVOS);
  });

  it("la propia cuenta: todo deshabilitado, con el mismo motivo", () => {
    expect(motivosDeFila(user({ id: "yo" }), "yo")).toEqual({
      editar: MOTIVO_PROPIA,
      rol: MOTIVO_PROPIA,
      estado: MOTIVO_PROPIA,
      link: MOTIVO_PROPIA,
    });
  });

  it("sin id de sesión no se adivina cuál es la propia", () => {
    expect(motivosDeFila(user({ id: "yo" }), undefined)).toEqual(SIN_MOTIVOS);
    expect(motivosDeFila(user({ id: "yo" }), null)).toEqual(SIN_MOTIVOS);
  });

  it("el dueño no se desactiva: dice que se use Suspender en la ficha", () => {
    expect(MOTIVO_DUENO).toBe("Es el dueño: usá Suspender en la ficha");
    expect(motivosDeFila(user({ roleName: "ADMINISTRADOR" }), "otro")).toEqual({ ...SIN_MOTIVOS, estado: MOTIVO_DUENO });
  });

  it("al dueño ya desactivado sí se lo puede reactivar (el link no: está desactivado)", () => {
    expect(motivosDeFila(user({ roleName: "ADMINISTRADOR", status: false }), "otro")).toEqual({ ...SIN_MOTIVOS, link: MOTIVO_INACTIVA });
  });

  it("una cuenta desactivada no recibe el link: dice que está desactivada, y lo demás sigue disponible", () => {
    expect(MOTIVO_INACTIVA).toBe("La cuenta está desactivada");
    expect(motivosDeFila(user({ status: false }), "otro")).toEqual({ ...SIN_MOTIVOS, link: MOTIVO_INACTIVA });
  });

  it("la propia cuenta desactivada sigue con el motivo de ser la propia", () => {
    expect(motivosDeFila(user({ id: "yo", status: false }), "yo").link).toBe(MOTIVO_PROPIA);
  });

  it("un administrador sin empresa se puede desactivar", () => {
    expect(motivosDeFila(user({ roleName: "ADMINISTRADOR", companyId: null }), "otro")).toEqual(SIN_MOTIVOS);
  });

  it("un rol propio de la empresa no se cambia desde acá, pero sí se edita, se desactiva y recibe el link", () => {
    expect(MOTIVO_ROL_PROPIO).toBe("Tiene un rol propio de la empresa");
    expect(motivosDeFila(user({ roleName: "CUSTOM_tienda_x" }), "otro")).toEqual({ ...SIN_MOTIVOS, rol: MOTIVO_ROL_PROPIO });
  });

  it("cualquier rol fuera de la lista global cuenta como rol propio; sin rol, no", () => {
    expect(motivosDeFila(user({ roleName: "VENDEDOR_SENIOR" }), "otro").rol).toBe(MOTIVO_ROL_PROPIO);
    expect(motivosDeFila(user({ roleName: null }), "otro").rol).toBeNull();
    for (const rol of ROLES_GLOBALES) expect(motivosDeFila(user({ roleName: rol, companyId: null }), "otro").rol).toBeNull();
  });

  it("una cuenta con rol SYSTEM o SUPERADMIN: las cuatro acciones deshabilitadas con «Cuenta protegida»", () => {
    expect(MOTIVO_PROTEGIDA).toBe("Cuenta protegida");
    for (const rol of ["SYSTEM", "SUPERADMIN", " superadmin ", "system"]) {
      expect(motivosDeFila(user({ roleName: rol }), "otro")).toEqual({
        editar: MOTIVO_PROTEGIDA,
        rol: MOTIVO_PROTEGIDA,
        estado: MOTIVO_PROTEGIDA,
        link: MOTIVO_PROTEGIDA,
      });
    }
  });

  it("protegida gana sobre desactivada, y la propia cuenta gana sobre protegida", () => {
    expect(motivosDeFila(user({ roleName: "SYSTEM", status: false }), "otro").link).toBe(MOTIVO_PROTEGIDA);
    expect(motivosDeFila(user({ id: "yo", roleName: "SUPERADMIN" }), "yo")).toEqual({
      editar: MOTIVO_PROPIA,
      rol: MOTIVO_PROPIA,
      estado: MOTIVO_PROPIA,
      link: MOTIVO_PROPIA,
    });
  });

  it("esRolProtegido: solo SYSTEM y SUPERADMIN, sin distinguir mayúsculas ni espacios", () => {
    expect(esRolProtegido("SYSTEM")).toBe(true);
    expect(esRolProtegido(" Superadmin")).toBe(true);
    expect(esRolProtegido("ADMINISTRADOR")).toBe(false);
    expect(esRolProtegido("CUSTOM_tienda_x")).toBe(false);
    expect(esRolProtegido(null)).toBe(false);
    expect(esRolProtegido(undefined)).toBe(false);
  });

  it("el motivo de la propia cuenta gana sobre el del dueño y el del rol propio", () => {
    const yo = user({ id: "yo", roleName: "CUSTOM_tienda_x" });
    expect(motivosDeFila(yo, "yo").rol).toBe(MOTIVO_PROPIA);
    expect(motivosDeFila(user({ id: "yo", roleName: "ADMINISTRADOR" }), "yo").estado).toBe(MOTIVO_PROPIA);
  });
});

describe("kpisUsuarios (T6-2b)", () => {
  const AHORA = new Date("2026-12-02T15:00:00Z");
  const haceDias = (dias: number) => new Date(AHORA.getTime() - dias * 86_400_000).toISOString();

  it("cuenta el total, los admins con empresa y los creados en los últimos 7 días", () => {
    const lista = [
      user({ id: "a1", roleName: "ADMINISTRADOR", createdAt: haceDias(40) }),
      user({ id: "a2", roleName: "ADMINISTRADOR", createdAt: haceDias(30) }),
      user({ id: "a3", roleName: "ADMINISTRADOR", companyId: null, createdAt: haceDias(20) }),
      user({ id: "v1", roleName: "VENTAS", createdAt: haceDias(3) }),
      user({ id: "v2", roleName: "VENTAS", createdAt: haceDias(3) }),
    ];
    expect(kpisUsuarios(lista, AHORA)).toEqual({ total: 5, adminsVinculados: 2, nuevos7d: 2 });
  });

  it("sin usuarios, todo en cero", () => {
    expect(kpisUsuarios([], AHORA)).toEqual({ total: 0, adminsVinculados: 0, nuevos7d: 0 });
  });

  it("«admin vinculado» es un rol de administración con empresa: sin rol o sin empresa no cuenta", () => {
    const lista = [
      user({ id: "a1", roleName: "ADMINISTRADOR" }),
      user({ id: "a2", roleName: "SUPERADMIN" }),
      user({ id: "a3", roleName: null }),
      user({ id: "a4", roleName: "ADMINISTRADOR", companyId: "" }),
      user({ id: "a5", roleName: "VENTAS" }),
    ];
    expect(kpisUsuarios(lista, AHORA).adminsVinculados).toBe(2);
  });

  it("los 7 días son 7 × 24 h: el borde entra, un segundo antes no; sin fecha o con fecha rota no cuentan", () => {
    const lista = [
      user({ id: "b1", createdAt: new Date(AHORA.getTime() - 7 * 86_400_000).toISOString() }),
      user({ id: "b2", createdAt: new Date(AHORA.getTime() - 7 * 86_400_000 - 1000).toISOString() }),
      user({ id: "b3", createdAt: null }),
      user({ id: "b4", createdAt: "no es una fecha" }),
    ];
    expect(kpisUsuarios(lista, AHORA).nuevos7d).toBe(1);
  });

  it("una cuenta creada después de abrir la pantalla (fecha posterior a `now`) también es nueva", () => {
    expect(kpisUsuarios([user({ createdAt: new Date(AHORA.getTime() + 60_000).toISOString() })], AHORA).nuevos7d).toBe(1);
  });
});

describe("permisosDelRol (T6-2b)", () => {
  // Un mapa de mentira con un caso de cada tipo, porque hoy la configuración real no tiene rutas `__ADMIN_ROLE__`.
  const RUTAS = {
    "/abierta": [],
    "/solo-admin": ["__ADMIN_ROLE__"],
    "/inventario-edit": ["__INVENTORY_ROLE__"],
    "/con-permiso": ["VIEW_FINANCES"],
    "/de-plataforma": ["__SUPERADMIN__"],
  };

  it("ADMINISTRADOR entra a las rutas `__ADMIN_ROLE__` y a las de inventario", () => {
    const p = permisosDelRol("ADMINISTRADOR", RUTAS);
    expect(p.entra).toEqual(["/abierta", "/solo-admin", "/inventario-edit"]);
    expect(p.conPermiso).toEqual(["/con-permiso"]);
    expect(p.noEntra).toEqual([]);
    expect(p.nota).toBeNull();
  });

  it("VENTAS manda las `__ADMIN_ROLE__` y las de inventario a «no entra»", () => {
    const p = permisosDelRol("VENTAS", RUTAS);
    expect(p.entra).toEqual(["/abierta"]);
    expect(p.noEntra).toEqual(["/solo-admin", "/inventario-edit"]);
    expect(p.conPermiso).toEqual(["/con-permiso"]);
  });

  it("OPERACIONES edita inventario pero no administra", () => {
    const p = permisosDelRol("OPERACIONES", RUTAS);
    expect(p.entra).toEqual(["/abierta", "/inventario-edit"]);
    expect(p.noEntra).toEqual(["/solo-admin"]);
  });

  it("las pantallas de plataforma (`__SUPERADMIN__`) no las da ningún rol: no salen en ninguna lista", () => {
    for (const rol of ["ADMINISTRADOR", "VENTAS", "SUPERADMIN", null]) {
      const p = permisosDelRol(rol, RUTAS);
      expect([...p.entra, ...p.conPermiso, ...p.noEntra]).not.toContain("/de-plataforma");
    }
  });

  it("sobre la configuración real: Administrador entra a Compras y Ventas no; Finanzas va «con permiso»", () => {
    const admin = permisosDelRol("ADMINISTRADOR");
    expect(admin.entra).toEqual(expect.arrayContaining(["/dashboard", "/compras", "/registrar-compra"]));
    expect(admin.conPermiso).toEqual(expect.arrayContaining(["/finanzas"]));
    expect(admin.noEntra).toEqual([]);
    const ventas = permisosDelRol("VENTAS");
    expect(ventas.entra).toContain("/dashboard");
    expect(ventas.entra).not.toContain("/compras");
    expect(ventas.noEntra).toEqual(["/compras", "/registrar-compra"]);
    expect(ventas.conPermiso).toEqual(expect.arrayContaining(["/finanzas"]));
    expect([...admin.entra, ...admin.conPermiso, ...ventas.noEntra]).not.toContain("/superadmin");
  });

  it("cada ruta cae en una sola lista", () => {
    const p = permisosDelRol("OPERACIONES");
    const todas = [...p.entra, ...p.conPermiso, ...p.noEntra];
    expect(new Set(todas).size).toBe(todas.length);
  });

  it("COURIER solo ve el almacén, y lo dice", () => {
    expect(permisosDelRol("COURIER")).toEqual({ entra: ["/almacen"], conPermiso: [], noEntra: [], nota: "El courier solo ve el almacén." });
    expect(permisosDelRol(" courier ").entra).toEqual(["/almacen"]);
  });

  it("un rol propio de la empresa trae la nota de que lo define la empresa", () => {
    const p = permisosDelRol("CUSTOM_tienda_x");
    expect(p.nota).toBe("Rol propio de la empresa: sus permisos los define la empresa.");
    expect(p.entra).toContain("/dashboard");
  });

  it("sin rol no rompe y dice que no tiene", () => {
    const p = permisosDelRol(null);
    expect(p.entra).toContain("/dashboard");
    expect(p.noEntra).toEqual(["/compras", "/registrar-compra"]);
    expect(p.nota).toBe("La cuenta no tiene rol asignado.");
  });
});

describe("permisosQuePide (T6-2b, ronda 1)", () => {
  it("dice qué permisos del token abren una pantalla, tal como los pide la configuración de rutas", () => {
    expect(permisosQuePide("/administracion")).toEqual(["VIEW_FINANCES"]);
    expect(permisosQuePide("/leads-comerciales")).toEqual(["VIEW_LEADS", "MANAGE_LEADS", "MANAGE_LEAD_TYPES"]);
  });

  it("/finanzas también se abre con APPROVE_PAYMENTS (solo la pantalla, no sus subrutas): es lo que decide `hasRouteAccess`", () => {
    expect(permisosQuePide("/finanzas")).toEqual(["VIEW_FINANCES", "APPROVE_PAYMENTS"]);
  });

  it("una pantalla que no está en la configuración no pide nada", () => {
    expect(permisosQuePide("/no-existe")).toEqual([]);
  });
});
