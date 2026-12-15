/**
 * Tests: mezclarHistorial (FEAT-37 T5-7) — junta dos fuentes paginadas con cursor sin perder ni repetir filas, también con
 * fechas iguales, y dice a qué fuente pedirle la página siguiente. Simula los dos servidores (orden `createdAt desc, id
 * desc`, `before` = la última fila) y carga hasta el final. Datos inventados.
 */
import { claveDeTiempo, compararAcciones, mezclarHistorial, type FuenteHistorial } from "../historialCursor";
import type { AdminAction } from "../types";

const accion = (id: string, createdAt: string, source: FuenteHistorial): AdminAction => ({
  id,
  createdAt,
  actorUserId: null,
  action: "X",
  targetUserId: null,
  companyId: null,
  subscriptionId: null,
  reason: null,
  detail: null,
  source,
});

/** Un servidor de mentira: ordena como Postgres y devuelve la página después de `before` (la última fila de la anterior). */
function servidor(filas: AdminAction[]) {
  const ordenadas = [...filas].sort(compararAcciones);
  return (before: AdminAction | null, limit: number) => {
    const desde = before ? ordenadas.findIndex((a) => compararAcciones(a, before) > 0) : 0;
    const resto = desde === -1 ? [] : ordenadas.slice(desde);
    return { data: resto.slice(0, limit), hayMas: resto.length > limit };
  };
}

/**
 * Lo que hace la pantalla: primera página de cada fuente y «Cargar más» (solo a las fuentes que dice la mezcla) hasta que
 * no queda nada. Devuelve cada vista intermedia.
 */
function cargarTodo(subs: AdminAction[], auth: AdminAction[], limit: number) {
  const fuentes = { suscripciones: servidor(subs), usuarios: servidor(auth) };
  const estado: Record<FuenteHistorial, { acciones: AdminAction[]; hayMas: boolean }> = {
    suscripciones: { acciones: [], hayMas: true },
    usuarios: { acciones: [], hayMas: true },
  };
  const pedir = (f: FuenteHistorial) => {
    const actual = estado[f];
    const pagina = fuentes[f](actual.acciones.at(-1) ?? null, limit);
    estado[f] = { acciones: [...actual.acciones, ...pagina.data], hayMas: pagina.hayMas };
  };
  pedir("suscripciones");
  pedir("usuarios");
  const vistas: AdminAction[][] = [];
  const pedidos: FuenteHistorial[][] = [];
  for (let vuelta = 0; vuelta < 1000; vuelta++) {
    const mezcla = mezclarHistorial((["suscripciones", "usuarios"] as const).map((f) => ({ fuente: f, ...estado[f] })));
    vistas.push(mezcla.visibles);
    if (mezcla.siguientes.length === 0) break;
    pedidos.push(mezcla.siguientes);
    mezcla.siguientes.forEach(pedir);
  }
  return { vistas, pedidos };
}

const clave = (a: AdminAction) => `${a.source}:${a.id}`;

describe("claveDeTiempo", () => {
  it("compara bien instantes con y sin decimales (Jackson saca los ceros del final)", () => {
    expect(claveDeTiempo("2026-12-10T15:00:00Z") < claveDeTiempo("2026-12-10T15:00:00.12Z")).toBe(true);
    expect(claveDeTiempo("2026-12-10T15:00:00.12Z")).toBe(claveDeTiempo("2026-12-10T15:00:00.120000Z"));
    expect(claveDeTiempo("2026-12-10T15:00:00.000001Z") > claveDeTiempo("2026-12-10T15:00:00Z")).toBe(true);
  });

  it("sin zona es UTC; con desfasaje se pasa a UTC", () => {
    expect(claveDeTiempo("2026-12-10T15:00:00")).toBe(claveDeTiempo("2026-12-10T15:00:00Z"));
    expect(claveDeTiempo("2026-12-10T10:00:00.5-05:00")).toBe(claveDeTiempo("2026-12-10T15:00:00.5Z"));
  });
});

describe("compararAcciones", () => {
  it("lo más nuevo primero y, con la misma fecha, el id mayor primero (como `id desc` de Postgres)", () => {
    const filas = [
      accion("aaaa", "2026-12-10T15:00:00Z", "usuarios"),
      accion("ffff", "2026-12-10T15:00:00Z", "suscripciones"),
      accion("bbbb", "2026-12-10T15:00:00.5Z", "usuarios"),
    ].sort(compararAcciones);
    expect(filas.map((a) => a.id)).toEqual(["bbbb", "ffff", "aaaa"]);
  });
});

describe("mezclarHistorial", () => {
  it("sin más en ninguna fuente muestra todo, ordenado", () => {
    const m = mezclarHistorial([
      { fuente: "suscripciones", acciones: [accion("s1", "2026-12-01T10:00:00Z", "suscripciones")], hayMas: false },
      { fuente: "usuarios", acciones: [accion("u1", "2026-12-05T10:00:00Z", "usuarios")], hayMas: false },
    ]);
    expect(m.visibles.map((a) => a.id)).toEqual(["u1", "s1"]);
    expect(m.siguientes).toEqual([]);
  });

  it("no muestra lo que podría quedar detrás de una fila sin pedir, y pide solo a la fuente que frena", () => {
    // ms-auth trajo hasta el día 5 y tiene más: lo de ms-subscription anterior al 5 todavía no se puede mostrar.
    const m = mezclarHistorial([
      {
        fuente: "suscripciones",
        acciones: [accion("s1", "2026-12-08T10:00:00Z", "suscripciones"), accion("s2", "2026-12-02T10:00:00Z", "suscripciones")],
        hayMas: false,
      },
      {
        fuente: "usuarios",
        acciones: [accion("u1", "2026-12-09T10:00:00Z", "usuarios"), accion("u2", "2026-12-05T10:00:00Z", "usuarios")],
        hayMas: true,
      },
    ]);
    expect(m.visibles.map((a) => a.id)).toEqual(["u1", "s1", "u2"]);
    expect(m.siguientes).toEqual(["usuarios"]);
  });

  it("con las dos con más, la frontera es la última más nueva", () => {
    const m = mezclarHistorial([
      { fuente: "suscripciones", acciones: [accion("s1", "2026-12-08T10:00:00Z", "suscripciones")], hayMas: true },
      { fuente: "usuarios", acciones: [accion("u1", "2026-12-09T10:00:00Z", "usuarios"), accion("u2", "2026-12-01T10:00:00Z", "usuarios")], hayMas: true },
    ]);
    expect(m.visibles.map((a) => a.id)).toEqual(["u1", "s1"]);
    expect(m.siguientes).toEqual(["suscripciones"]);
  });

  it("una fila repetida (una página que se volvió a pedir) se muestra una vez", () => {
    const s1 = accion("s1", "2026-12-08T10:00:00Z", "suscripciones");
    const m = mezclarHistorial([
      { fuente: "suscripciones", acciones: [s1, s1], hayMas: false },
      { fuente: "usuarios", acciones: [], hayMas: false },
    ]);
    expect(m.visibles).toHaveLength(1);
  });

  it("una fuente vacía no frena a la otra", () => {
    const m = mezclarHistorial([
      { fuente: "suscripciones", acciones: [accion("s1", "2026-12-08T10:00:00Z", "suscripciones")], hayMas: true },
      { fuente: "usuarios", acciones: [], hayMas: false },
    ]);
    expect(m.visibles.map((a) => a.id)).toEqual(["s1"]);
    expect(m.siguientes).toEqual(["suscripciones"]);
  });
});

describe("cargar hasta el final, con fechas iguales: sin huecos ni repetidos", () => {
  // 7 filas por fuente en solo 3 instantes, con ids entreverados entre las dos fuentes.
  const MISMO = ["2026-12-10T15:00:00Z", "2026-12-10T15:00:00.000Z", "2026-12-09T08:00:00.5Z"];
  const subs = Array.from({ length: 7 }, (_, i) => accion(`${"0123456789abcdef"[i * 2]}000000${i}`, MISMO[i % 3], "suscripciones"));
  const auth = Array.from({ length: 7 }, (_, i) => accion(`${"0123456789abcdef"[i * 2 + 1]}000000${i}`, MISMO[(i + 1) % 3], "usuarios"));
  const esperado = [...subs, ...auth].sort(compararAcciones).map(clave);

  it.each([1, 2, 3, 4, 7, 10])("de a %i por pedido", (limit) => {
    const { vistas } = cargarTodo(subs, auth, limit);
    // Cada vista es el comienzo de la lista completa: no se saltea nada ni cambia de orden al cargar más.
    for (const vista of vistas) {
      expect(vista.map(clave)).toEqual(esperado.slice(0, vista.length));
    }
    // Cada «Cargar más» suma al menos una fila.
    for (let i = 1; i < vistas.length; i++) expect(vistas[i].length).toBeGreaterThan(vistas[i - 1].length);
    expect(vistas.at(-1)!.map(clave)).toEqual(esperado);
  });

  it("«Cargar más» le pide solo a la fuente que frena (nunca a una que ya no tiene más)", () => {
    const soloViejas = Array.from({ length: 5 }, (_, i) => accion(`s${i}`, `2026-11-0${i + 1}T10:00:00Z`, "suscripciones"));
    const nuevas = Array.from({ length: 6 }, (_, i) => accion(`u${i}`, `2026-12-0${i + 1}T10:00:00Z`, "usuarios"));
    const { pedidos, vistas } = cargarTodo(soloViejas, nuevas, 2);
    // Las de ms-auth son todas más nuevas: hasta agotarlas no hace falta pedir más a ms-subscription.
    expect(pedidos.slice(0, 2)).toEqual([["usuarios"], ["usuarios"]]);
    expect(vistas.at(-1)).toHaveLength(11);
  });
});
