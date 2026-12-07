import type { Campana } from "@/services/equipoService";
import { avanceCampana, erroresPaso } from "../CampanasScreen";
import { cambioTexto, formDe, inputDe } from "../ConfiguracionScreen";
import {
  areaDeRol,
  autorTexto,
  comparaHoyAyer,
  diasEntre,
  formatPeriodo,
  iniciales,
  personasDeUsuarios,
  resumenACsv,
} from "../equipoFormat";
import { destinatarios } from "../NotasScreen";

type Borrador = Parameters<typeof erroresPaso>[1];

const borrador = (cambios: Partial<Borrador> = {}): Borrador => ({
  name: "Diciembre fuerte",
  startDate: "2026-12-01",
  endDate: "2026-12-31",
  metric: "pedidos",
  scope: "individual",
  winnerMode: "ranking",
  note: "",
  prizeType: "dinero",
  prizeAmount: "100",
  prizeApplies: "ganador",
  prizeDescription: "",
  goal: "",
  teamGoal: "",
  teamPrize: "",
  participantes: ["u1"],
  ...cambios,
});

const personas = [
  { userId: "u1", nombre: "Ana", email: "ana@t.pe", rol: "VENTAS", activo: true },
  { userId: "u2", nombre: "Beto", email: null, rol: "AGENTES", activo: true },
  { userId: "u3", nombre: "Caro", email: null, rol: "ALMACEN", activo: true },
  { userId: "u4", nombre: "Dani", email: null, rol: "VENTAS", activo: false },
];

describe("equipoFormat", () => {
  it("área por rol igual que ms-ventas", () => {
    expect(areaDeRol("vendedora")).toBe("ventas");
    expect(areaDeRol("AGENTES")).toBe("call");
    expect(areaDeRol("Almacen")).toBe("operaciones");
    expect(areaDeRol("ADMINISTRADOR")).toBeNull();
    expect(areaDeRol(null)).toBeNull();
  });

  it("periodo, iniciales y días", () => {
    expect(formatPeriodo("2026-12")).toBe("dic 2026");
    expect(iniciales("Ana María")).toBe("AM");
    expect(iniciales("")).toBe("?");
    expect(diasEntre("2026-12-01", "2026-12-31")).toBe(31);
    expect(diasEntre("2026-12-10", "2026-12-01")).toBe(0);
  });

  it("compara hoy contra ayer en la métrica principal", () => {
    const base = { metricaPrincipal: "pedidos" as const };
    const dia = (pedidos: number) => ({
      pedidos,
      facturacion: 0,
      unidades: 0,
      upsell: 0,
      confirmaciones: 0,
      devoluciones: 0,
    });
    expect(comparaHoyAyer({ ...base, hoy: dia(5), ayer: dia(3) } as never)).toEqual({
      texto: "+2",
      tono: "sube",
    });
    expect(comparaHoyAyer({ ...base, hoy: dia(1), ayer: dia(3) } as never).tono).toBe("baja");
    expect(comparaHoyAyer({ ...base, hoy: dia(2), ayer: dia(2) } as never)).toEqual({
      texto: "=",
      tono: "igual",
    });
  });

  it("normaliza la lista de ms-auth y descarta usuarios sin id", () => {
    const lista = personasDeUsuarios([
      { id: "b", name: "Zoe", surname: "Paz", email: "z@t.pe", roleName: "VENTAS" },
      { id: "a", email: "solo@t.pe", role: { name: "AGENTES" }, isActive: false },
      { name: "Sin id" },
    ]);
    expect(lista).toEqual([
      { userId: "a", nombre: "solo@t.pe", email: "solo@t.pe", rol: "AGENTES", activo: false },
      { userId: "b", nombre: "Zoe Paz", email: "z@t.pe", rol: "VENTAS", activo: true },
    ]);
  });

  it("CSV con «;» y comillas cuando hace falta", () => {
    const csv = resumenACsv(
      [
        {
          nombre: 'Ana "la top"',
          area: "ventas",
          metricaPrincipal: "pedidos",
          metas: { pedidos: 100 },
          avance: 45.5,
          proyeccion: 90,
          estado: "atencion",
          mes: { pedidos: 45, facturacion: 1234.5, unidades: 60, upsell: 0, confirmaciones: 0 },
          comision: { monto: 37.04 },
        } as never,
      ],
      "2026-12",
    );
    const [cabecera, fila] = csv.split("\n");
    expect(cabecera.split(";")).toHaveLength(14);
    expect(fila).toContain('"Ana ""la top"""');
    expect(fila).toContain(";1234.50;");
    expect(fila.endsWith(";37.04")).toBe(true);
  });
});

describe("Notas: destinatarios", () => {
  it("todos = solo activos", () => {
    expect(destinatarios(personas, "todos", [], []).map((d) => d.userId)).toEqual([
      "u1",
      "u2",
      "u3",
    ]);
  });
  it("por rol usa el área", () => {
    expect(
      destinatarios(personas, "rol", ["call", "operaciones"], []).map((d) => d.userId),
    ).toEqual(["u2", "u3"]);
  });
  it("persona solo las elegidas y activas", () => {
    expect(destinatarios(personas, "persona", [], ["u1", "u4"]).map((d) => d.userId)).toEqual([
      "u1",
    ]);
  });
});

describe("Campañas: validación por paso", () => {
  it("paso 1: nombre y fechas", () => {
    expect(erroresPaso(0, borrador())).toEqual([]);
    expect(erroresPaso(0, borrador({ name: " " }))).toHaveLength(1);
    expect(erroresPaso(0, borrador({ endDate: "2026-11-30" }))).toEqual([
      "La fecha de fin es anterior al inicio.",
    ]);
  });
  it("paso 2: premio, meta y meta de equipo", () => {
    expect(erroresPaso(1, borrador({ prizeAmount: "0" }))).toContain(
      "El premio en dinero necesita un monto.",
    );
    expect(erroresPaso(1, borrador({ prizeType: "regalo" }))).toContain("Describe el regalo.");
    expect(erroresPaso(1, borrador({ winnerMode: "primero" }))).toContain(
      "Esta modalidad necesita una meta para ganar.",
    );
    expect(erroresPaso(1, borrador({ scope: "ambos", goal: "10" }))).toContain(
      "Pon la meta del equipo.",
    );
    expect(
      erroresPaso(1, borrador({ scope: "equipo", winnerMode: "todos", teamGoal: "50" })),
    ).toEqual([]);
  });
  it("paso 3: al menos un participante", () => {
    expect(erroresPaso(2, borrador({ participantes: [] }))).toEqual([
      "Elige al menos un participante.",
    ]);
  });

  it("avance: equipo usa el % del equipo; individual promedia contra la meta (tope 100)", () => {
    const base = {
      scope: "individual",
      porPersonaDisponible: true,
      goal: 10,
      equipoPct: 7,
      ranking: [{ valor: 5 }, { valor: 20 }],
    };
    expect(avanceCampana(base as unknown as Campana)).toBe(75);
    expect(avanceCampana({ ...base, scope: "equipo" } as unknown as Campana)).toBe(7);
    expect(avanceCampana({ ...base, goal: null } as unknown as Campana)).toBe(7);
  });
});

describe("Configuración de colaboradores", () => {
  it("formulario por defecto igual que ms-ventas sin configuración", () => {
    const f = formDe(undefined);
    expect(f.cuotasActivas).toBe(true);
    expect(f.rankingVisible).toBe(true);
    expect(f.comisionesActivas).toBe(false);
    expect(f.metricas).toEqual(["pedidos"]);
  });

  it("cuerpo del PUT: metas solo de las métricas elegidas y comisión solo si está activa", () => {
    const f = {
      ...formDe(undefined),
      metricas: ["pedidos", "facturacion"],
      metas: { pedidos: "120", facturacion: "8000", unidades: "9" },
    } as ReturnType<typeof formDe>;
    const body = inputDe(f, personas[0], "2026-12", [personas[2]]);
    expect(body.metas).toMatchObject({ pedidos: 120, facturacion: 8000, unidades: 0 });
    expect(body.commissionType).toBeUndefined();
    expect(body.area).toBe("ventas");
    expect(body.aplicarA).toEqual([
      { userId: "u3", userName: "Caro", userEmail: undefined, roleLabel: "ALMACEN" },
    ]);

    const conComision = inputDe(
      { ...f, comisionesActivas: true, commissionValue: "3" },
      personas[0],
      "2026-12",
    );
    expect(conComision.commissionType).toBe("pct_ventas");
    expect(conComision.commissionValue).toBe(3);
  });

  it("ranking queda oculto si las cuotas están apagadas", () => {
    expect(
      inputDe({ ...formDe(undefined), cuotasActivas: false }, personas[0], "2026-12")
        .rankingVisible,
    ).toBe(false);
  });

  it("texto del historial", () => {
    expect(cambioTexto({ campo: "meta.pedidos", antes: 100, despues: 120 })).toBe(
      "Meta de pedidos vendidos: 100 → 120",
    );
    expect(cambioTexto({ campo: "comisionesActivas", antes: false, despues: true })).toBe(
      "Comisiones: no → sí",
    );
    expect(cambioTexto({ campo: "origen", antes: null, despues: "Copiado de Ana" })).toBe(
      "Copiado de Ana",
    );
    expect(cambioTexto({ campo: "funciones", antes: [], despues: ["upsell"] })).toBe(
      "Funciones: ninguna → Upsell",
    );
    expect(cambioTexto({ campo: "commissionMode", antes: null, despues: "solo_meta" })).toBe(
      "Modo de comisión: — → solo si cumple la meta",
    );
    expect(cambioTexto({ campo: "area", antes: null, despues: "ventas" })).toBe("Área: — → Ventas");
    expect(cambioTexto({ campo: "roleLabel", antes: null, despues: "VENTAS" })).toBe(
      "Rol: — → VENTAS",
    );
  });
});

describe("autorTexto", () => {
  const gente = [
    { userId: "u1", nombre: "Ana Pérez", email: "ana@x.pe", rol: "VENTAS", activo: true },
  ];
  it("muestra el nombre y nunca el correo a secas", () => {
    expect(autorTexto("ana@x.pe", gente)).toBe("Ana Pérez");
    expect(autorTexto("u1", gente)).toBe("Ana Pérez");
    expect(autorTexto("otro@x.pe", gente)).toBe("Administrador");
    expect(autorTexto(null)).toBe("Administrador");
    expect(autorTexto("Joel")).toBe("Joel");
  });
});
