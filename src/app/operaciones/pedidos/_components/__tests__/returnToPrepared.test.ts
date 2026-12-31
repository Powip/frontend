import {
  needsServerCheck,
  previewReturnToPrepared,
  releaseSalesToPrepared,
  returnToPreparedBlockReason,
  serverReason,
  splitReturnToPrepared,
  type ReturnToPreparedSale,
} from "../returnToPrepared";
import { guessFailureReason, isMissingDataOnly, missingDataReason } from "../shared";

const sale = (overrides: Partial<ReturnToPreparedSale> = {}): ReturnToPreparedSale => ({
  id: "o1",
  orderNumber: "ORD-1",
  status: "EN_ENVIO",
  stockState: "reserved",
  shalomStatus: null,
  externalTrackingNumber: null,
  guideNumber: "G-1",
  ...overrides,
});

describe("returnToPreparedBlockReason", () => {
  it.each(["EN_ENVIO", "ASIGNADO_A_GUIA"] as const)("deja intentar un pedido %s sin Shalom", (status) => {
    expect(returnToPreparedBlockReason(sale({ status }))).toBeNull();
  });

  it("un registro FALLIDO en Shalom no cuenta como registrado", () => {
    expect(returnToPreparedBlockReason(sale({ shalomStatus: "FALLIDO" }))).toBeNull();
  });

  it("DESPACHADO con el stock salido lo decide ms-ventas (Shalom registrado/origen, sin Dinsides vivo)", () => {
    const despachado = sale({ status: "DESPACHADO", stockState: "dispatched", shalomStatus: "PENDIENTE" });
    expect(needsServerCheck(despachado)).toBe(true);
    expect(returnToPreparedBlockReason(despachado)).toBeNull();
  });

  it("DESPACHADO sin stock por versiones sigue bloqueado: el stock ya se descontó", () => {
    expect(needsServerCheck(sale({ status: "DESPACHADO", stockState: null }))).toBe(false);
    expect(returnToPreparedBlockReason(sale({ status: "DESPACHADO", stockState: null }))).toMatch(
      /Ya salió del almacén \(Despachado\) y su stock ya se descontó/,
    );
  });

  it("DESPACHADO ya en la agencia de destino de Shalom sigue bloqueado sin preguntar", () => {
    const enDestino = sale({ status: "DESPACHADO", stockState: "dispatched", shalomStatus: "EN_DESTINO" });
    expect(needsServerCheck(enDestino)).toBe(false);
    expect(returnToPreparedBlockReason(enDestino)).toMatch(/agencia de destino de Shalom/);
  });

  it("bloquea ENTREGADO y pedidos que no están en una guía", () => {
    expect(returnToPreparedBlockReason(sale({ status: "ENTREGADO" }))).toMatch(/Ya fue entregado/);
    expect(returnToPreparedBlockReason(sale({ status: "PREPARADO" }))).toMatch(/No está en una guía/);
  });

  it("EN_ENVIO con el stock ya salido vuelve a Preparado; con el stock entregado, no", () => {
    expect(returnToPreparedBlockReason(sale({ stockState: "dispatched" }))).toBeNull();
    expect(returnToPreparedBlockReason(sale({ stockState: "delivered" }))).toMatch(/stock ya salió del almacén/);
  });

  it("avisa aparte cuando el paquete ya está en la agencia de destino de Shalom", () => {
    expect(returnToPreparedBlockReason(sale({ shalomStatus: "EN_DESTINO", externalTrackingNumber: "S-9" }))).toMatch(
      /ya está en la agencia de destino de Shalom: el cliente todavía puede recogerlo/,
    );
  });

  it("bloquea un pedido registrado en Shalom y nombra la guía", () => {
    expect(returnToPreparedBlockReason(sale({ shalomStatus: "PENDIENTE", externalTrackingNumber: "S-77" }))).toBe(
      "Ya está registrado en Shalom (guía S-77): el envío existe en Shalom y se cobraría dos veces. Anúlalo primero en Shalom.",
    );
    expect(returnToPreparedBlockReason(sale({ shalomSerie: "B001" }))).toMatch(/Ya está registrado en Shalom/);
  });

  it("separa elegibles, bloqueados y los Despachados que hay que preguntar", () => {
    const { eligible, blocked, toCheck } = splitReturnToPrepared([
      sale({ id: "a" }),
      sale({ id: "b", status: "DESPACHADO" }),
      sale({ id: "c", status: "ASIGNADO_A_GUIA" }),
      sale({ id: "d", status: "DESPACHADO", stockState: "dispatched" }),
    ]);
    expect(eligible.map((s) => s.id)).toEqual(["a", "c"]);
    expect(blocked.map((b) => b.sale.id)).toEqual(["b"]);
    expect(toCheck.map((s) => s.id)).toEqual(["d"]);
  });
});

describe("previewReturnToPrepared", () => {
  const warning = "La orden sigue viva en Shalom (OSE 111250371, flete S/ 8). Anúlala a mano en Shalom Pro o se cobrará.";

  it("pregunta a ms-ventas por cada pedido y trae el aviso de Shalom", async () => {
    const get = jest.fn(async (url: string) =>
      url.includes("/d1/")
        ? { data: { allowed: true, reason: null, undoDispatch: true, warning } }
        : { data: { data: { allowed: false, reason: "Shalom ya movió el paquete (guía 9) (estado transito): no se puede devolver a Preparado." } } },
    );
    const out = await previewReturnToPrepared([sale({ id: "d1" }), sale({ id: "d2" })], { get }, "http://ventas/");
    expect(get.mock.calls.map(([url]) => url)).toEqual([
      "http://ventas/order-header/d1/return-to-prepared-preview",
      "http://ventas/order-header/d2/return-to-prepared-preview",
    ]);
    expect(out.d1).toEqual({ allowed: true, reason: null, warning });
    expect(out.d2).toEqual({ allowed: false, reason: expect.stringContaining("Shalom ya movió el paquete"), warning: null });
  });

  it("si ms-ventas aún no tiene la ruta (404 Cannot GET) mantiene la regla de antes; otros errores se dicen tal cual", async () => {
    const get = jest
      .fn()
      .mockRejectedValueOnce({ response: { status: 404, data: { message: "Cannot GET /order-header/d1/return-to-prepared-preview" } } })
      .mockRejectedValueOnce({ response: { status: 404, data: { message: "Orden no encontrada" } } })
      .mockRejectedValueOnce(new Error("Network Error"));
    const out = await previewReturnToPrepared([sale({ id: "d1" }), sale({ id: "d2" }), sale({ id: "d3" })], { get }, "http://ventas");
    expect(out.d1.reason).toMatch(/Ya salió del almacén \(Despachado\)/);
    expect(out.d2.reason).toBe("Orden no encontrada");
    expect(out.d3.reason).toMatch(/No hubo respuesta del servidor/);
    expect(Object.values(out).every((p) => !p.allowed)).toBe(true);
  });
});

describe("serverReason", () => {
  it("quita el prefijo técnico de ms-courier y deja el motivo de ms-ventas", () => {
    const error = {
      response: {
        status: 409,
        data: {
          message:
            "No se pudo quitar de la guía: ORD-1. El pedido tiene el envío de Dinsides DIN-1 registrado y no se puede liberar de la guía.",
        },
      },
    };
    expect(serverReason(error, "x")).toBe(
      "El pedido tiene el envío de Dinsides DIN-1 registrado y no se puede liberar de la guía.",
    );
  });

  it("sin respuesta del servidor lo dice en simple", () => {
    expect(serverReason(new Error("Network Error"), "x")).toMatch(/No hubo respuesta del servidor/);
  });

  it("usa el texto de respaldo si el servidor no manda mensaje", () => {
    expect(serverReason({ response: { status: 500, data: {} } }, "No se pudo quitar de la guía.")).toBe(
      "No se pudo quitar de la guía.",
    );
  });
});

describe("releaseSalesToPrepared", () => {
  it("quita cada pedido de SU guía, uno por uno, y devuelve el resultado de cada uno", async () => {
    const calls: string[] = [];
    const guides: Record<string, string> = { a: "g1", b: "g1", c: "g2" };
    const http = {
      get: jest.fn(async (url: string) => {
        calls.push(`GET ${url}`);
        const id = url.split("/").pop() as string;
        if (id === "d") throw { response: { status: 404, data: { message: "Not Found" } } };
        return { data: { id: guides[id] } };
      }),
      patch: jest.fn(async (url: string, body: unknown) => {
        calls.push(`PATCH ${url} ${JSON.stringify(body)}`);
        if (url.includes("g2")) {
          throw {
            response: {
              status: 409,
              data: { message: "No se pudo quitar de la guía: ORD-C. MERCourier ya tiene el pedido MERC-1 (estado RECOGIDO)." },
            },
          };
        }
        return {};
      }),
    };
    const results = await releaseSalesToPrepared(
      [sale({ id: "a", orderNumber: "ORD-A" }), sale({ id: "b", orderNumber: "ORD-B" }), sale({ id: "c", orderNumber: "ORD-C" }), sale({ id: "d", orderNumber: "ORD-D" })],
      http,
      "http://courier/api/",
    );
    expect(results).toEqual([
      { id: "a", orderNumber: "ORD-A", ok: true, reason: "" },
      { id: "b", orderNumber: "ORD-B", ok: true, reason: "" },
      { id: "c", orderNumber: "ORD-C", ok: false, reason: "MERCourier ya tiene el pedido MERC-1 (estado RECOGIDO)." },
      { id: "d", orderNumber: "ORD-D", ok: false, reason: "No encontramos la guía de este pedido en Envíos." },
    ]);
    expect(calls).toEqual([
      "GET http://courier/api/shipping-guides/order/a",
      'PATCH http://courier/api/shipping-guides/g1/orders/remove {"orderIds":["a"]}',
      "GET http://courier/api/shipping-guides/order/b",
      'PATCH http://courier/api/shipping-guides/g1/orders/remove {"orderIds":["b"]}',
      "GET http://courier/api/shipping-guides/order/c",
      'PATCH http://courier/api/shipping-guides/g2/orders/remove {"orderIds":["c"]}',
      "GET http://courier/api/shipping-guides/order/d",
    ]);
  });

  it("si la guía viene vacía (pedido sin guía en Envíos) no llama a quitar", async () => {
    const http = { get: jest.fn(async () => ({ data: null })), patch: jest.fn() };
    const [result] = await releaseSalesToPrepared([sale()], http, "http://courier");
    expect(result).toEqual({ id: "o1", orderNumber: "ORD-1", ok: false, reason: "No encontramos la guía de este pedido en Envíos." });
    expect(http.patch).not.toHaveBeenCalled();
  });
});

describe("motivo de los pedidos que solo tienen un dato pendiente", () => {
  const phone = { phoneNumber: "Pedido sin teléfono — completar antes de despachar" };

  it("un aviso de teléfono sin error del courier no es una entrega fallida", () => {
    expect(isMissingDataOnly({ syncErrors: phone })).toBe(true);
    expect(guessFailureReason({ syncErrors: phone })).toBe("Falta el teléfono del cliente");
  });

  it("con error del courier o devolución sigue siendo entrega fallida", () => {
    expect(isMissingDataOnly({ syncErrors: phone, shalomError: "Cliente no recoge" })).toBe(false);
    expect(isMissingDataOnly({ syncErrors: phone, shalomStatus: "DEVUELTO" })).toBe(false);
    expect(guessFailureReason({ syncErrors: phone, shalomError: "Cliente no recoge" })).toBe("Cliente no recoge en agencia");
  });

  it("nombra el dato que falta en simple", () => {
    expect(missingDataReason({ phoneNumber: "El teléfono 999 que llegó desde Shopify ya pertenece a otro cliente" })).toBe(
      "El teléfono ya es de otro cliente",
    );
    expect(missingDataReason({ inventoryId: "Selecciona un almacén para confirmar el pedido." })).toBe("Falta elegir el almacén");
    expect(missingDataReason({ lineItems: "Falta un producto" })).toBe("Falta un producto");
    expect(isMissingDataOnly({ syncErrors: {} })).toBe(false);
  });
});
