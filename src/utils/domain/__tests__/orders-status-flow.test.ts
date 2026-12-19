import {
  ORDER_STATUS_FLOW,
  getAvailableStatuses,
  getStatusChainSteps,
} from "../orders-status-flow";

/**
 * Tests de las funciones puras del flujo de estados de pedidos.
 *
 * Contexto (bug corregido): un pedido en `PAGADO` ("PENDIENTE + cobrado al
 * 100%") no se podía asignar a guía desde /operaciones/pedidos. La corrección
 * vive en dos piezas puras:
 *
 *  - `getStatusChainSteps` normaliza `PAGADO`→`PENDIENTE` para poder encadenar
 *    los PATCH intermedios (PREPARADO→LLAMADO→…) que el backend exige de a un
 *    paso, sin exponerle la mecánica al usuario.
 *  - `ORDER_STATUS_FLOW.PAGADO` queda espejado al backend: solo el salto
 *    directo `PAGADO`→`PREPARADO` (+`ANULADO`). Este archivo lo fija como
 *    guardia anti-regresión.
 */

describe("getStatusChainSteps", () => {
  describe("desde PAGADO (se normaliza a PENDIENTE para calcular la cadena)", () => {
    it("PAGADO → LLAMADO encadena PREPARADO y LLAMADO", () => {
      expect(getStatusChainSteps("PAGADO", "LLAMADO")).toEqual([
        "PREPARADO",
        "LLAMADO",
      ]);
    });

    it("PAGADO → EN_ENVIO encadena PREPARADO, LLAMADO y EN_ENVIO", () => {
      expect(getStatusChainSteps("PAGADO", "EN_ENVIO")).toEqual([
        "PREPARADO",
        "LLAMADO",
        "EN_ENVIO",
      ]);
    });

    it("PAGADO → ASIGNADO_A_GUIA devuelve un único paso directo (ASIGNADO_A_GUIA no está en la progresión lineal)", () => {
      expect(getStatusChainSteps("PAGADO", "ASIGNADO_A_GUIA")).toEqual([
        "ASIGNADO_A_GUIA",
      ]);
    });
  });

  describe("reimprimir etiquetas (Operaciones → Preparados / En camino) no cambia el estado", () => {
    it.each(["PREPARADO", "LLAMADO", "ASIGNADO_A_GUIA", "EN_ENVIO", "DESPACHADO"] as const)(
      "%s → PREPARADO no genera ningún PATCH",
      (status) => {
        expect(getStatusChainSteps(status, "PREPARADO")).toEqual([]);
      },
    );
    it("un pedido PENDIENTE sí avanza a PREPARADO al imprimir por primera vez", () => {
      expect(getStatusChainSteps("PENDIENTE", "PREPARADO")).toEqual(["PREPARADO"]);
    });
  });

  describe("sin regresión: mismo comportamiento para PREPARADO / PENDIENTE", () => {
    it("PREPARADO → LLAMADO es un solo paso", () => {
      expect(getStatusChainSteps("PREPARADO", "LLAMADO")).toEqual(["LLAMADO"]);
    });

    it("PENDIENTE → EN_ENVIO encadena PREPARADO, LLAMADO y EN_ENVIO", () => {
      expect(getStatusChainSteps("PENDIENTE", "EN_ENVIO")).toEqual([
        "PREPARADO",
        "LLAMADO",
        "EN_ENVIO",
      ]);
    });

    it("PREPARADO → ENTREGADO encadena LLAMADO, EN_ENVIO y ENTREGADO", () => {
      expect(getStatusChainSteps("PREPARADO", "ENTREGADO")).toEqual([
        "LLAMADO",
        "EN_ENVIO",
        "ENTREGADO",
      ]);
    });
  });

  describe("guardas: no se retrocede ni se repite estado", () => {
    it("LLAMADO → LLAMADO devuelve [] (target ya alcanzado)", () => {
      expect(getStatusChainSteps("LLAMADO", "LLAMADO")).toEqual([]);
    });

    it("ASIGNADO_A_GUIA → LLAMADO devuelve [] (target quedó atrás en el flujo — no hay PATCH hacia atrás)", () => {
      expect(getStatusChainSteps("ASIGNADO_A_GUIA", "LLAMADO")).toEqual([]);
    });
  });

  it("LLAMADO → ANULADO devuelve ['ANULADO'] (ANULADO no tiene rank, la guarda de retroceso no aplica)", () => {
    expect(getStatusChainSteps("LLAMADO", "ANULADO")).toEqual(["ANULADO"]);
  });
});

describe("ORDER_STATUS_FLOW.PAGADO (guardia anti-regresión — fiel al backend)", () => {
  it("solo permite el salto directo a PREPARADO o ANULADO", () => {
    expect(ORDER_STATUS_FLOW.PAGADO).toEqual(["PREPARADO", "ANULADO"]);
  });
});

describe("getAvailableStatuses", () => {
  it("normaliza PAGADO a la etapa PENDIENTE sin ofrecer un estado financiero", () => {
    expect(getAvailableStatuses("PAGADO")).toEqual([
      "PENDIENTE",
      "PREPARADO",
      "LLAMADO",
      "EN_ENVIO",
      "ANULADO",
    ]);
  });

  it("nunca incluye INCOMPLETE aunque sea el estado actual", () => {
    expect(getAvailableStatuses("INCOMPLETE")).toEqual([
      "PREVENTA",
      "PENDIENTE",
      "ANULADO",
    ]);
  });

  it("para un estado terminal (ANULADO) devuelve solo el estado actual", () => {
    expect(getAvailableStatuses("ANULADO")).toEqual(["ANULADO"]);
  });
});


describe("Joel dispatch and delivery stages", () => {
  it("offers both dispatch and delivery after guide approval", () => {
    expect(getAvailableStatuses("EN_ENVIO")).toEqual(["EN_ENVIO", "DESPACHADO", "ENTREGADO", "ANULADO"]);
    expect(getAvailableStatuses("DESPACHADO")).toEqual(["DESPACHADO", "ENTREGADO", "ANULADO"]);
  });
  it("confirms physical handoff separately and never invents it for direct delivery", () => {
    expect(getStatusChainSteps("EN_ENVIO", "DESPACHADO")).toEqual(["DESPACHADO"]);
    expect(getStatusChainSteps("EN_ENVIO", "ENTREGADO")).toEqual(["ENTREGADO"]);
    expect(getStatusChainSteps("DESPACHADO", "ENTREGADO")).toEqual(["ENTREGADO"]);
    expect(getStatusChainSteps("DESPACHADO", "EN_ENVIO")).toEqual([]);
  });
});
