/**
 * Tests: el Perfil 360 en página propia (FEAT-37 T6-2a) — su enlace, la clave que llega en la ruta, las 12 pestañas del
 * mockup, la ficha armada con lo que ya está en la lista y cuándo se ofrece «Cambiar plan». Datos inventados.
 */
import { clienteAdmin, fila, insights, usuario } from "@/app/superadmin/__tests__/fixtures/insights";
import {
  PESTAÑAS_PERFIL,
  claveDeRuta,
  empresasDelDueñoDe,
  esPestaña,
  fichaDesdeFilas,
  hrefPerfil,
  puedeCambiarPlan,
} from "../perfil";

describe("hrefPerfil", () => {
  it("lleva a la página de la empresa, con la clave escapada y la pestaña si viene", () => {
    expect(hrefPerfil("c1")).toBe("/superadmin/clientes/c1");
    expect(hrefPerfil("user:u9")).toBe("/superadmin/clientes/user%3Au9");
    expect(hrefPerfil("c1", "suscripcion")).toBe("/superadmin/clientes/c1?pestana=suscripcion");
  });
});

describe("claveDeRuta", () => {
  it("decodifica la clave de la ruta y deja igual la que ya viene decodificada", () => {
    expect(claveDeRuta("user%3Au9")).toBe("user:u9");
    expect(claveDeRuta("user:u9")).toBe("user:u9");
  });

  it("una clave mal escapada se devuelve tal cual, sin romper", () => {
    expect(() => claveDeRuta("%E0%A4%A")).not.toThrow();
    expect(claveDeRuta("%E0%A4%A")).toBe("%E0%A4%A");
  });
});

describe("PESTAÑAS_PERFIL", () => {
  it("son las 12 del mockup, en su orden", () => {
    expect(PESTAÑAS_PERFIL.map((p) => p.etiqueta)).toEqual([
      "Salud",
      "Ventas & GMV",
      "Pedidos",
      "Productos & SKUs",
      "Facturación",
      "Pagos & Recaudos",
      "Envíos & Couriers",
      "Integraciones & Upsell",
      "Suscripción",
      "Usuarios",
      "Soporte",
      "Actividad",
    ]);
  });

  it("esPestaña reconoce solo las claves de la lista", () => {
    expect(esPestaña("pagos")).toBe(true);
    expect(esPestaña("x")).toBe(false);
    expect(esPestaña(null)).toBe(false);
  });
});

describe("fichaDesdeFilas", () => {
  const datos = () =>
    insights({
      rows: [
        fila("c1", { ownerId: "u1", owner: usuario("u1", { companyId: "c1" }) }),
        fila("c5", { ownerId: "u1", owner: usuario("u1", { companyId: "c1" }) }),
        fila("c2"),
        fila("user:u1", { ownerId: "u1" }),
      ],
    });

  it("arma la ficha con la fila y las empresas del mismo dueño que están en la lista", () => {
    const d = datos();
    const ficha = fichaDesdeFilas(d, "c1");
    expect(ficha).toEqual({
      generatedAt: d.generatedAt,
      today: d.today,
      sources: d.sources,
      thresholds: d.thresholds,
      riskHelp: d.riskHelp,
      row: d.rows[0],
      // La fila sin empresa del mismo dueño no se ofrece para cortar.
      ownerCompanies: [
        { key: "c1", companyId: "c1", name: "Empresa c1" },
        { key: "c5", companyId: "c5", name: "Empresa c5" },
      ],
    });
  });

  it("sin datos o sin la fila en la lista no arma nada", () => {
    expect(fichaDesdeFilas(undefined, "c1")).toBeUndefined();
    expect(fichaDesdeFilas(datos(), "c9")).toBeUndefined();
  });

  it("una fila sin dueño no tiene empresas del dueño", () => {
    const d = insights({ rows: [fila("c3", { ownerId: null })] });
    expect(fichaDesdeFilas(d, "c3")?.ownerCompanies).toEqual([]);
  });
});

describe("empresasDelDueñoDe", () => {
  it("cada empresa del dueño copia la fila abierta, con su exención y suspensión si está en la lista", () => {
    const abierta = fila("c1", { ownerId: "u1" });
    const otra = fila("c5", { ownerId: "u1", exempt: true, suspended: true });
    const empresas = empresasDelDueñoDe(
      abierta,
      [
        { key: "c1", companyId: "c1", name: "Empresa c1" },
        { key: "c5", companyId: "c5", name: "Empresa c5" },
        { key: "c8", companyId: "c8", name: "Otra del dueño" },
      ],
      [abierta, otra],
    );
    expect(empresas.map((e) => [e.key, e.companyId, e.name, e.exempt, e.suspended])).toEqual([
      ["c1", "c1", "Empresa c1", false, false],
      ["c5", "c5", "Empresa c5", true, true],
      // La que no está en la lista: no se sabe, se dice que no.
      ["c8", "c8", "Otra del dueño", false, false],
    ]);
  });

  it("sin fila abierta o sin empresas del dueño es una lista vacía", () => {
    expect(empresasDelDueñoDe(null, [{ key: "c1", companyId: "c1", name: "Empresa c1" }], [])).toEqual([]);
    expect(empresasDelDueñoDe(fila("c1"), undefined, [])).toEqual([]);
  });
});

describe("puedeCambiarPlan", () => {
  const conPlan = (gateway: string, over: Parameters<typeof fila>[1] = {}) =>
    fila("c1", { client: clienteAdmin("u1", { gateway, subscriptionId: "s1" }), state: "PAYING", ...over });

  it("se ofrece en una manual o una de Flow vigentes", () => {
    expect(puedeCambiarPlan(conPlan("MANUAL"))).toBe(true);
    expect(puedeCambiarPlan(conPlan("FLOW"))).toBe(true);
  });

  it("no se ofrece en otra pasarela, con el plan terminado ni con la baja programada", () => {
    expect(puedeCambiarPlan(conPlan("SHOPIFY"))).toBe(false);
    expect(puedeCambiarPlan(conPlan("FLOW", { state: "LOST" }))).toBe(false);
    expect(puedeCambiarPlan(conPlan("MANUAL", { state: "NEVER_PAID" }))).toBe(false);
    expect(puedeCambiarPlan(conPlan("FLOW", { cancelScheduled: true }))).toBe(false);
  });

  it("sin suscripción que mostrar no se ofrece", () => {
    expect(puedeCambiarPlan(fila("c1", { client: clienteAdmin("u1", { gateway: "MANUAL", subscriptionId: null }) }))).toBe(false);
    expect(puedeCambiarPlan(fila("c1", { client: null }))).toBe(false);
  });
});
