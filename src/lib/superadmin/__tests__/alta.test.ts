/**
 * Tests: lógica pura del alta completa del superadmin (FEAT-37 E2, F2). Cinco líneas (cuenta, plan, empresa,
 * almacén, link), cuatro pasos que se pueden repetir, un solo requestId.
 */
import type { AdminAction } from "../types";
import {
  aplicarResultado,
  altaInicial,
  linkPendienteSegunHistorial,
  LINEAS_ALTA,
  mandarLinkPorDefecto,
  PASOS_ALTA,
  pasoActual,
  saltearPaso,
  type Alta,
  type PasoAlta,
  type ResultadoDe,
} from "../alta";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const OK: ResultadoDe = {
  cuenta: { userId: "u-1", created: true, role: "ADMINISTRADOR" },
  plan: { subscription: { id: "s-1" }, payment: null } as unknown as ResultadoDe["plan"],
  empresa: { id: "c-1", name: "Tienda de prueba", store_id: "t-1", ownerSync: "ok", warehouse: "ok" },
  link: { sentTo: "ana@ejemplo.test", expiresAt: "2026-12-15T00:00:00Z" },
};

/** Aplica como exitosos los pasos de `PASOS_ALTA` antes de `hasta` (sin incluirlo). */
function conPasosOkAntesDe(alta: Alta, hasta: PasoAlta): Alta {
  let actual = alta;
  for (const paso of PASOS_ALTA) {
    if (paso === hasta) break;
    actual = aplicarResultado(actual, paso, OK[paso]);
  }
  return actual;
}

describe("altaInicial", () => {
  it("una cuenta nueva arranca con todo pendiente y un requestId uuid", () => {
    const alta = altaInicial({ tipo: "nueva" });
    expect(alta.requestId).toMatch(UUID);
    expect(alta.userId).toBeUndefined();
    expect(alta.empresaId).toBeUndefined();
    for (const linea of LINEAS_ALTA) expect(alta.pasos[linea]).toEqual({ estado: "pendiente" });
    expect(pasoActual(alta)).toBe("cuenta");
  });

  it("cada alta nace con su propio requestId", () => {
    expect(altaInicial({ tipo: "nueva" }).requestId).not.toBe(altaInicial({ tipo: "nueva" }).requestId);
  });

  it("una cuenta existente guarda el userId pero el paso de cuenta sigue pendiente (hay que volverla dueña)", () => {
    const alta = altaInicial({ tipo: "cuenta", userId: "u-9" });
    expect(alta.userId).toBe("u-9");
    expect(alta.pasos.cuenta).toEqual({ estado: "pendiente" });
    expect(pasoActual(alta)).toBe("cuenta");
  });
});

describe("pasoActual", () => {
  it("es el primer paso que no está en ok ni en salteado, y null al terminar", () => {
    let alta = altaInicial({ tipo: "nueva" });
    const recorrido: (PasoAlta | null)[] = [pasoActual(alta)];
    for (const paso of PASOS_ALTA) {
      alta = aplicarResultado(alta, paso, OK[paso]);
      recorrido.push(pasoActual(alta));
    }
    expect(recorrido).toEqual(["cuenta", "plan", "empresa", "link", null]);
  });

  it("un paso en fallo sigue siendo el actual", () => {
    const alta = aplicarResultado(altaInicial({ tipo: "nueva" }), "cuenta", { error: "No se pudo guardar" });
    expect(pasoActual(alta)).toBe("cuenta");
  });
});

describe("alta completa en pasos repetibles", () => {
  it("cortarEnCadaPasoYReintentarSigueDesdeAhi", () => {
    for (const [i, corte] of PASOS_ALTA.entries()) {
      const requestId = "00000000-0000-4000-8000-000000000001";
      let alta: Alta = { ...altaInicial({ tipo: "nueva" }), requestId };
      alta = conPasosOkAntesDe(alta, corte);

      // Se corta en `corte`: el servicio falla sin dar un resultado.
      alta = aplicarResultado(alta, corte, { error: "Sin respuesta del servidor" });
      expect(alta.pasos[corte]).toEqual({ estado: "fallo", detalle: "Sin respuesta del servidor" });
      expect(pasoActual(alta)).toBe(corte);
      expect(alta.requestId).toBe(requestId);
      // Los pasos de antes siguen ok y los de después, pendientes.
      for (const antes of PASOS_ALTA.slice(0, i)) expect(alta.pasos[antes].estado).toBe("ok");
      for (const despues of PASOS_ALTA.slice(i + 1)) expect(alta.pasos[despues].estado).toBe("pendiente");

      // Reintentar: sale bien y sigue desde el paso siguiente, con el mismo requestId y sin el error de antes.
      alta = aplicarResultado(alta, corte, OK[corte]);
      expect(alta.pasos[corte]).toEqual({ estado: "ok" });
      expect(pasoActual(alta)).toBe(PASOS_ALTA[i + 1] ?? null);
      expect(alta.requestId).toBe(requestId);
    }
  });

  it("un fallo repetido cambia el motivo y el requestId no cambia", () => {
    let alta = altaInicial({ tipo: "nueva" });
    const requestId = alta.requestId;
    alta = aplicarResultado(alta, "cuenta", { error: "Primer motivo" });
    alta = aplicarResultado(alta, "cuenta", { error: "Segundo motivo" });
    expect(alta.pasos.cuenta).toEqual({ estado: "fallo", detalle: "Segundo motivo" });
    expect(alta.requestId).toBe(requestId);
  });

  it("la cuenta guarda el userId del servidor y si era nueva; el plan y el link no tocan los ids", () => {
    let alta = altaInicial({ tipo: "nueva" });
    alta = aplicarResultado(alta, "cuenta", { userId: "u-7", created: false, role: "ADMINISTRADOR" });
    expect(alta.userId).toBe("u-7");
    expect(alta.cuentaCreada).toBe(false);
    alta = aplicarResultado(alta, "plan", OK.plan);
    alta = aplicarResultado(alta, "link", OK.link);
    expect(alta.userId).toBe("u-7");
    expect(alta.empresaId).toBeUndefined();
  });

  it("no modifica el alta que recibe", () => {
    const alta = altaInicial({ tipo: "nueva" });
    const copia = JSON.parse(JSON.stringify(alta));
    aplicarResultado(alta, "cuenta", OK.cuenta);
    expect(alta).toEqual(copia);
  });
});

describe("paso de empresa y almacén", () => {
  const MOTIVO_DUEÑO = "La empresa quedó creada, pero no se pudo vincular al dueño";
  const MOTIVO_ALMACEN = "La empresa quedó creada, pero no se pudo crear el almacén";

  it("empresaConAlmacenFallidoQuedaEnFallo", () => {
    let alta = conPasosOkAntesDe(altaInicial({ tipo: "nueva" }), "empresa");
    alta = aplicarResultado(alta, "empresa", { ...OK.empresa, warehouse: "failed" });
    expect(alta.pasos.empresa).toEqual({ estado: "fallo", detalle: MOTIVO_ALMACEN });
    expect(alta.pasos.almacen.estado).toBe("fallo");
    // La empresa ya existe: se recuerda su id y «Reintentar» repite el paso 3, no el link.
    expect(alta.empresaId).toBe("c-1");
    expect(pasoActual(alta)).toBe("empresa");
  });

  it("con el dueño sin vincular, la empresa queda en fallo y el almacén en ok", () => {
    let alta = conPasosOkAntesDe(altaInicial({ tipo: "nueva" }), "empresa");
    alta = aplicarResultado(alta, "empresa", { ...OK.empresa, ownerSync: "failed" });
    expect(alta.pasos.empresa).toEqual({ estado: "fallo", detalle: MOTIVO_DUEÑO });
    expect(alta.pasos.almacen.estado).toBe("ok");
    expect(alta.empresaId).toBe("c-1");
    expect(pasoActual(alta)).toBe("empresa");
  });

  it("si fallan las dos comprobaciones se muestran los dos motivos", () => {
    let alta = conPasosOkAntesDe(altaInicial({ tipo: "nueva" }), "empresa");
    alta = aplicarResultado(alta, "empresa", { ...OK.empresa, ownerSync: "failed", warehouse: "failed" });
    expect(alta.pasos.empresa.estado).toBe("fallo");
    expect(alta.pasos.empresa.detalle).toContain("no se pudo vincular al dueño");
    expect(alta.pasos.empresa.detalle).toContain("no se pudo crear el almacén");
    expect(alta.pasos.almacen.estado).toBe("fallo");
    expect(pasoActual(alta)).toBe("empresa");
  });

  it("al reintentar el paso 3 y salir bien, empresa y almacén quedan en ok sin motivo", () => {
    let alta = conPasosOkAntesDe(altaInicial({ tipo: "nueva" }), "empresa");
    alta = aplicarResultado(alta, "empresa", { ...OK.empresa, ownerSync: "failed", warehouse: "failed" });
    alta = aplicarResultado(alta, "empresa", OK.empresa);
    expect(alta.pasos.empresa).toEqual({ estado: "ok" });
    expect(alta.pasos.almacen).toEqual({ estado: "ok" });
    expect(pasoActual(alta)).toBe("link");
  });

  it("si la llamada de la empresa falla del todo, el almacén sigue pendiente y no hay empresaId", () => {
    let alta = conPasosOkAntesDe(altaInicial({ tipo: "nueva" }), "empresa");
    alta = aplicarResultado(alta, "empresa", { error: "El RUC ya está en uso" });
    expect(alta.pasos.empresa).toEqual({ estado: "fallo", detalle: "El RUC ya está en uso" });
    expect(alta.pasos.almacen).toEqual({ estado: "pendiente" });
    expect(alta.empresaId).toBeUndefined();
  });
});

describe("«Pagó sin empresa»", () => {
  it("pagoSinEmpresaArrancaEnElPaso3", () => {
    const alta = altaInicial({ tipo: "empresa", userId: "u-5" });
    expect(alta.userId).toBe("u-5");
    expect(alta.pasos.cuenta).toEqual({ estado: "salteado", detalle: "ya tiene cuenta y plan" });
    expect(alta.pasos.plan).toEqual({ estado: "salteado", detalle: "ya tiene cuenta y plan" });
    expect(alta.pasos.empresa).toEqual({ estado: "pendiente" });
    expect(alta.pasos.almacen).toEqual({ estado: "pendiente" });
    expect(alta.pasos.link).toEqual({ estado: "pendiente" });
    expect(pasoActual(alta)).toBe("empresa");
  });

  it("al terminar la empresa sigue el link y luego no queda nada", () => {
    let alta = altaInicial({ tipo: "empresa", userId: "u-5" });
    alta = aplicarResultado(alta, "empresa", OK.empresa);
    expect(pasoActual(alta)).toBe("link");
    alta = aplicarResultado(alta, "link", OK.link);
    expect(pasoActual(alta)).toBeNull();
  });
});

describe("mandarLinkPorDefecto", () => {
  it("linkPorDefectoSoloParaCuentasNuevas", () => {
    expect(mandarLinkPorDefecto(true)).toBe(true);
    expect(mandarLinkPorDefecto(false)).toBe(false);
  });
});

describe("saltearPaso", () => {
  it("el link sin tildar queda salteado con su motivo y ya no queda ningún paso", () => {
    let alta = conPasosOkAntesDe(altaInicial({ tipo: "nueva" }), "link");
    expect(pasoActual(alta)).toBe("link");
    alta = saltearPaso(alta, "link", "no se mandó el link");
    expect(alta.pasos.link).toEqual({ estado: "salteado", detalle: "no se mandó el link" });
    expect(pasoActual(alta)).toBeNull();
  });

  it("no modifica el alta que recibe y conserva el requestId", () => {
    const antes = altaInicial({ tipo: "nueva" });
    const despues = saltearPaso(antes, "link", "no se mandó el link");
    expect(antes.pasos.link).toEqual({ estado: "pendiente" });
    expect(despues).not.toBe(antes);
    expect(despues.requestId).toBe(antes.requestId);
  });
});

describe("linkPendienteSegunHistorial", () => {
  const accion = (action: string, targetUserId: string | null): AdminAction => ({
    id: `${action}-${targetUserId}`,
    createdAt: "2026-12-10T15:00:00Z",
    actorUserId: "admin-1",
    action,
    targetUserId,
    companyId: null,
    subscriptionId: null,
    reason: null,
    detail: null,
    source: "usuarios",
  });

  it("una cuenta dada de alta que nunca recibió el link lo tiene pendiente", () => {
    expect(linkPendienteSegunHistorial([accion("OWNER_CREATED", "u-1")], "u-1")).toBe(true);
  });

  it("si ya se mandó el link no queda pendiente", () => {
    expect(
      linkPendienteSegunHistorial([accion("OWNER_CREATED", "u-1"), accion("INVITE_SENT", "u-1")], "u-1"),
    ).toBe(false);
  });

  it("una cuenta que se registró sola (sin OWNER_CREATED) no lo tiene pendiente", () => {
    expect(linkPendienteSegunHistorial([accion("OWNER_PROMOTED", "u-1")], "u-1")).toBe(false);
    expect(linkPendienteSegunHistorial([], "u-1")).toBe(false);
  });

  it("solo cuentan las acciones de ese usuario", () => {
    const filas = [accion("OWNER_CREATED", "u-2"), accion("OWNER_CREATED", "u-1"), accion("INVITE_SENT", "u-2")];
    expect(linkPendienteSegunHistorial(filas, "u-1")).toBe(true);
    expect(linkPendienteSegunHistorial(filas, "u-2")).toBe(false);
  });
});
