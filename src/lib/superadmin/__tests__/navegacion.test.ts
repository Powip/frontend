/**
 * Tests: las 23 secciones del superadmin, sus títulos y los roles de «Ver como».
 */
import {
  ROLES_VER_COMO,
  SECCIONES_SA,
  esRolVerComo,
  puedeVer,
  seccionDe,
  type ClaveSeccion,
} from "../navegacion";

const porClave = (clave: ClaveSeccion) => {
  const s = SECCIONES_SA.find((x) => x.clave === clave);
  if (!s) throw new Error(`falta la sección ${clave}`);
  return s;
};

describe("SECCIONES_SA", () => {
  it("tiene las 23 entradas del mockup en su orden", () => {
    expect(SECCIONES_SA.map((s) => s.etiqueta)).toEqual([
      "Dashboard",
      "Adquisición",
      "Activación / Alta",
      "Seguimiento",
      "Empresas",
      "Oportunidades",
      "Operación de Red",
      "Partners",
      "Finanzas POWIP",
      "Unit Economics",
      "Usuarios",
      "Suscripciones",
      "Facturación",
      "Equipo & Permisos",
      "Integraciones",
      "Marketplace",
      "Campañas",
      "Agentes IA",
      "Soporte",
      "Reportes",
      "Logs del sistema",
      "Configuración",
      "Auditoría",
    ]);
    expect(SECCIONES_SA).toHaveLength(23);
    expect(new Set(SECCIONES_SA.map((s) => s.clave)).size).toBe(23);
    expect(new Set(SECCIONES_SA.map((s) => s.href)).size).toBe(23);
  });

  it("conserva las rutas de hoy", () => {
    expect(porClave("dashboard").href).toBe("/superadmin");
    expect(porClave("adquisicion").href).toBe("/superadmin/crm");
    expect(porClave("activacion").href).toBe("/superadmin/altas");
    expect(porClave("empresas").href).toBe("/superadmin/clientes");
    expect(porClave("finanzas").href).toBe("/superadmin/ingresos");
    expect(porClave("unit").href).toBe("/superadmin/unit-economics");
    expect(porClave("usuarios").href).toBe("/superadmin/usuarios");
    expect(porClave("integraciones").href).toBe("/superadmin/integraciones");
    expect(porClave("config").href).toBe("/superadmin/configuracion");
    expect(porClave("auditoria").href).toBe("/superadmin/historial");
    expect(porClave("oportunidades").href).toBe("/superadmin/oportunidades");

    const partners = porClave("partners");
    expect(partners.href).toBe("/partners/admin");
    expect(partners.externa).toBe(true);

    const nuevas: ClaveSeccion[] = [
      "seguimiento",
      "operacion",
      "suscripciones",
      "facturacion",
      "equipo",
      "marketplace",
      "campanas",
      "agentes",
      "soporte",
      "reportes",
      "logs",
    ];
    for (const clave of nuevas) {
      expect(porClave(clave).href).toBe(`/superadmin/${clave}`);
    }

    // Solo partners sale del superadmin.
    expect(SECCIONES_SA.filter((s) => s.externa).map((s) => s.clave)).toEqual(["partners"]);
  });

  it("insignias Live, Canal y Nuevo", () => {
    expect(porClave("adquisicion").insignia).toBe("Live");
    expect(porClave("partners").insignia).toBe("Canal");
    expect(porClave("agentes").insignia).toBe("Nuevo");
    const conInsignia = SECCIONES_SA.filter((s) => s.insignia).map((s) => s.clave);
    expect(conInsignia).toEqual(["adquisicion", "partners", "agentes"]);
  });

  it("cada sección trae un ícono, un título y un subtítulo", () => {
    for (const s of SECCIONES_SA) {
      expect(s.icono).toBeTruthy();
      expect(s.titulo.trim()).not.toBe("");
      expect(s.subtitulo.trim()).not.toBe("");
    }
  });
});

describe("seccionDe", () => {
  it("devuelve los títulos del mockup", () => {
    const dash = seccionDe("/superadmin");
    expect(dash.seccion.clave).toBe("dashboard");
    expect(dash.titulo).toBe("Dashboard Super Administrador");
    expect(dash.subtitulo).toBe("Centro de control de todo el ecosistema Powip");

    const crm = seccionDe("/superadmin/crm");
    expect(crm.seccion.clave).toBe("adquisicion");
    expect(crm.titulo).toBe("Adquisición Web");

    // El subtítulo del mockup no correspondía (§6 fila 13).
    expect(seccionDe("/superadmin/facturacion").subtitulo).toBe(
      "Facturas de Powip a sus clientes y cobranza",
    );
  });

  it("las subrutas marcan su sección", () => {
    expect(seccionDe("/superadmin/clientes/abc").seccion.clave).toBe("empresas");
    expect(seccionDe("/superadmin/clientes").seccion.clave).toBe("empresas");

    const seguridad = seccionDe("/superadmin/seguridad");
    expect(seguridad.seccion.clave).toBe("config");
    expect(seguridad.titulo).toBe("Seguridad");
    expect(seguridad.subtitulo).toBe("Verificación en dos pasos de tu cuenta");

    expect(seccionDe("/superadmin/plataforma").seccion.clave).toBe("integraciones");
  });

  it("una ruta desconocida cae en el dashboard", () => {
    const r = seccionDe("/superadmin/no-existe");
    expect(r.seccion.clave).toBe("dashboard");
    expect(r.titulo).toBe("Dashboard Super Administrador");
  });

  it("no confunde prefijos que no son subruta", () => {
    // «/superadmin/clientes-viejos» no es subruta de «/superadmin/clientes».
    expect(seccionDe("/superadmin/clientes-viejos").seccion.clave).toBe("dashboard");
    // «/superadmin» solo coincide exacto: no se lleva todas las rutas.
    expect(seccionDe("/superadmin/crm/lead/9").seccion.clave).toBe("adquisicion");
  });

  it("tolera la barra final y las rutas fuera del superadmin", () => {
    expect(seccionDe("/superadmin/").seccion.clave).toBe("dashboard");
    expect(seccionDe("/superadmin/ingresos/").seccion.clave).toBe("finanzas");
    expect(seccionDe("/partners/admin").seccion.clave).toBe("partners");
    expect(seccionDe("/ventas").seccion.clave).toBe("dashboard");
  });

  it("cada href de las secciones se resuelve a sí misma", () => {
    for (const s of SECCIONES_SA) {
      expect(seccionDe(s.href).seccion.clave).toBe(s.clave);
      expect(seccionDe(s.href).titulo).toBe(s.titulo);
    }
  });
});

describe("roles de «Ver como»", () => {
  it("puedeVer respeta cada rol", () => {
    expect(puedeVer("super", "logs")).toBe(true);
    expect(puedeVer("finanzas", "finanzas")).toBe(true);
    expect(puedeVer("finanzas", "usuarios")).toBe(false);
    expect(puedeVer("soporte", "dashboard")).toBe(true);
    expect(puedeVer("ventas", "soporte")).toBe(false);
  });

  it("super ve las 23 secciones", () => {
    expect(ROLES_VER_COMO.super.secciones).toBe("*");
    for (const s of SECCIONES_SA) expect(puedeVer("super", s.clave)).toBe(true);
  });

  it("las secciones y etiquetas de cada rol son las del mockup", () => {
    expect(ROLES_VER_COMO.ventas.secciones).toEqual(["dashboard", "adquisicion", "seguimiento", "partners"]);
    expect(ROLES_VER_COMO.soporte.secciones).toEqual(["dashboard", "soporte", "empresas"]);
    expect(ROLES_VER_COMO.onboarding.secciones).toEqual(["dashboard", "empresas", "seguimiento", "integraciones"]);
    expect(ROLES_VER_COMO.finanzas.secciones).toEqual(["dashboard", "finanzas", "unit", "facturacion", "suscripciones"]);
    expect(ROLES_VER_COMO.csm.secciones).toEqual(["dashboard", "seguimiento", "empresas", "oportunidades"]);

    expect(ROLES_VER_COMO.super.etiqueta).toBe("Super Admin");
    expect(ROLES_VER_COMO.ventas.etiqueta).toBe("Ventas / Comercial");
    expect(ROLES_VER_COMO.soporte.etiqueta).toBe("Soporte");
    expect(ROLES_VER_COMO.onboarding.etiqueta).toBe("Onboarding");
    expect(ROLES_VER_COMO.finanzas.etiqueta).toBe("Finanzas");
    expect(ROLES_VER_COMO.csm.etiqueta).toBe("CSM / Postventa");
  });

  it("todo rol ve el dashboard y solo claves que existen", () => {
    const claves = new Set<string>(SECCIONES_SA.map((s) => s.clave));
    for (const rol of Object.values(ROLES_VER_COMO)) {
      if (rol.secciones === "*") continue;
      expect(rol.secciones).toContain("dashboard");
      for (const c of rol.secciones) expect(claves.has(c)).toBe(true);
    }
  });
});

describe("esRolVerComo", () => {
  it("acepta los seis roles", () => {
    for (const r of ["super", "ventas", "soporte", "onboarding", "finanzas", "csm"]) {
      expect(esRolVerComo(r)).toBe(true);
    }
  });

  it("rechaza lo que no es un rol", () => {
    expect(esRolVerComo("csm")).toBe(true);
    expect(esRolVerComo("admin")).toBe(false);
    expect(esRolVerComo(null)).toBe(false);
    expect(esRolVerComo(3)).toBe(false);
    expect(esRolVerComo(undefined)).toBe(false);
    // Que no se cuele nada heredado de Object.prototype.
    expect(esRolVerComo("toString")).toBe(false);
    expect(esRolVerComo("constructor")).toBe(false);
  });
});
