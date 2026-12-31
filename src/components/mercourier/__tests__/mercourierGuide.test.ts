import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import {
  buildMercourierDraft,
  draftProblem,
  limaDay,
  matchMercourierDistrict,
  mercourierPhone,
  registrableOrderIds,
  shipmentsByOrder,
  toMercourierInput,
} from "@/components/mercourier/mercourierGuide";
import type { MercourierCatalog, MercourierShipmentRow } from "@/services/mercourierService";
import { isMercourierCourier } from "@/utils/courierNormalizer";

const catalog = {
  services: [
    { value: "express", label: "MERC Express" },
    { value: "normal", label: "MERC Emprendedor" },
  ],
  branches: [],
  districts: [
    { name: "San Juan de Lurigancho", rates: { normal: 10 } },
    { name: "Miraflores", rates: { normal: 10 } },
  ],
} as unknown as MercourierCatalog;

const order = (over: Partial<OrderDetail> = {}): OrderDetail =>
  ({
    id: "8f9b5f4e-2a6c-4c39-9a5e-0d1e2f3a4b5c",
    orderNumber: "V-0101",
    status: "ASIGNADO_A_GUIA",
    grandTotal: 89.9,
    customer: { fullName: " Lucía Quispe ", phoneNumber: "+51 987 654 321", district: "san juan de LURIGANCHO", address: "Jr. Las Begonias 145" },
    totals: { grandTotal: 89.9, totalPaid: 0, pendingAmount: 89.9 },
    ...over,
  }) as unknown as OrderDetail;

describe("isMercourierCourier", () => {
  it.each(["MERCourier", "mercourier", "MER Courier", "mer-courier", " Mercourier "])("reconoce %s", (name) => {
    expect(isMercourierCourier(name)).toBe(true);
  });
  it.each(["Mercurio Express", "Mercado Courier", "Olva Courier", "", null, undefined])("no confunde %s", (name) => {
    expect(isMercourierCourier(name)).toBe(false);
  });
});

describe("datos de MERCourier desde la venta", () => {
  it("encuentra el distrito sin tildes ni mayúsculas", () => {
    expect(matchMercourierDistrict(catalog, "MIRAFLORES")).toBe("Miraflores");
    expect(matchMercourierDistrict(catalog, "Lima")).toBe("");
    expect(matchMercourierDistrict(null, "Miraflores")).toBe("");
  });

  it.each(["Lurigancho", "Lurigancho Chosica", "Lurigancho-Chosica", "Chosica"])("«%s» es el mismo distrito, lo llame como lo llame MERCourier", (district) => {
    for (const name of ["Lurigancho", "Chosica", "Lurigancho - Chosica"]) {
      const conChosica = { ...catalog, districts: [...catalog.districts, { name, rates: { normal: 22 } }] } as unknown as MercourierCatalog;
      expect(matchMercourierDistrict(conChosica, district)).toBe(name);
      expect(matchMercourierDistrict(conChosica, "San Juan de Lurigancho")).toBe("San Juan de Lurigancho");
    }
    expect(matchMercourierDistrict(catalog, district)).toBe("");
  });

  it("deja el celular en 9 dígitos", () => {
    expect(mercourierPhone("+51 987 654 321")).toBe("987654321");
    expect(mercourierPhone("987-654-321")).toBe("987654321");
  });

  it("con saldo pendiente: cobra en efectivo lo que falta", () => {
    const draft = buildMercourierDraft(order(), catalog);
    expect(draft).toMatchObject({
      recipientName: "Lucía Quispe",
      recipientPhone: "987654321",
      recipientDistrict: "San Juan de Lurigancho",
      serviceType: "normal",
      paymentMode: "EFECTIVO",
      operationAmount: "89.90",
    });
    expect(draftProblem(draft)).toBeNull();
  });

  it("pagada: no cobra", () => {
    const draft = buildMercourierDraft(order({ totals: { grandTotal: 89.9, totalPaid: 89.9, pendingAmount: 0 } } as Partial<OrderDetail>), catalog);
    expect(draft.paymentMode).toBe("NO_COBRAR");
    expect(draft.operationAmount).toBe("");
  });

  it("sin datos de pago: efectivo sin monto, la tienda debe escribirlo", () => {
    const draft = buildMercourierDraft(order({ totals: undefined, payments: undefined } as Partial<OrderDetail>), catalog);
    expect(draft.paymentMode).toBe("EFECTIVO");
    expect(draft.operationAmount).toBe("");
    expect(draftProblem(draft)).toBe("Escribe cuánto debe cobrar MERCourier.");
  });

  it("envía la venta (orderId) y su número como referencia", () => {
    const input = toMercourierInput(order(), buildMercourierDraft(order(), catalog));
    expect(input).toMatchObject({ orderId: order().id, externalReference: "V-0101", operationAmount: 89.9, paymentMode: "EFECTIVO" });
    const paid = toMercourierInput(order(), { ...buildMercourierDraft(order(), catalog), paymentMode: "NO_COBRAR" });
    expect(paid).not.toHaveProperty("operationAmount");
  });

  it("pide distrito y celular válidos", () => {
    const draft = buildMercourierDraft(order(), catalog);
    expect(draftProblem({ ...draft, recipientDistrict: "" })).toBe("Elige el distrito de entrega.");
    expect(draftProblem({ ...draft, recipientPhone: "12345" })).toBe("El celular debe tener 9 dígitos y empezar con 9.");
  });
});

describe("fecha de entrega", () => {
  // Lunes 7-dic-2026, 21:00 en Lima (en UTC ya es el día 8).
  const now = new Date("2026-12-08T02:00:00.000Z");

  it("usa el día de Perú", () => {
    expect(limaDay(now)).toBe("2026-12-07");
    expect(limaDay("2026-12-10T17:00:00.000Z")).toBe("2026-12-10");
    expect(limaDay(null)).toBe("");
    expect(limaDay("no es fecha")).toBe("");
  });

  it("precarga la entrega programada de la venta, incluido hoy", () => {
    expect(buildMercourierDraft(order({ callbackAt: "2026-12-10T17:00:00.000Z" }), catalog, now).scheduledDeliveryDate).toBe("2026-12-10");
    expect(buildMercourierDraft(order({ callbackAt: "2026-12-07T17:00:00.000Z" }), catalog, now).scheduledDeliveryDate).toBe("2026-12-07");
  });

  it("queda vacía si la venta no está programada o el día ya pasó", () => {
    expect(buildMercourierDraft(order(), catalog, now).scheduledDeliveryDate).toBe("");
    expect(buildMercourierDraft(order({ callbackAt: "2026-12-06T17:00:00.000Z" }), catalog, now).scheduledDeliveryDate).toBe("");
  });

  it("solo la envía cuando hay fecha", () => {
    const draft = buildMercourierDraft(order(), catalog, now);
    expect(toMercourierInput(order(), draft)).not.toHaveProperty("scheduledDeliveryDate");
    expect(toMercourierInput(order(), { ...draft, scheduledDeliveryDate: "2026-12-10" }).scheduledDeliveryDate).toBe("2026-12-10");
  });

  it("no deja revisar una fecha pasada", () => {
    const draft = buildMercourierDraft(order(), catalog, now);
    expect(draftProblem({ ...draft, scheduledDeliveryDate: "2026-12-06" }, now)).toBe("La fecha de entrega no puede ser anterior a hoy.");
    expect(draftProblem({ ...draft, scheduledDeliveryDate: "2026-12-07" }, now)).toBeNull();
  });
});

describe("pedido vigente por venta", () => {
  const row = (orderId: string | null, trackingCode: string, status: string) => ({ orderId, trackingCode, status }) as MercourierShipmentRow;
  it("prefiere el vigente sobre el anulado e ignora los que no tienen venta", () => {
    const map = shipmentsByOrder([row("a", "MERC-1", "ANULADO"), row("a", "MERC-2", "PENDIENTE"), row(null, "MERC-3", "PENDIENTE"), row("b", "MERC-4", "ANULADO")]);
    expect(map.get("a")?.trackingCode).toBe("MERC-2");
    expect(map.get("b")?.trackingCode).toBe("MERC-4");
    expect(map.size).toBe(2);
  });
});

describe("ventas que se pueden registrar en MERCourier", () => {
  const row = (orderId: string, trackingCode: string, status: string) => ({ orderId, trackingCode, status }) as MercourierShipmentRow;
  it("solo cuenta las que no tienen pedido o cuyo pedido se anuló (no las entregadas ni las vigentes)", () => {
    const map = shipmentsByOrder([
      row("a", "MERC-3", "ANULADO"),
      row("a", "MERC-6", "ENTREGADO"),
      row("b", "MERC-4", "ENTREGADO"),
      row("c", "MERC-5", "ANULADO"),
      row("d", "MERC-7", "PENDIENTE"),
      row("e", "MERC-8", "EN_RUTA"),
    ]);
    expect(registrableOrderIds(["a", "b", "c", "d", "e", "f"], map)).toEqual(["c", "f"]);
  });
  it("con todo entregado no queda nada por registrar", () => {
    const map = shipmentsByOrder([row("a", "MERC-1", "ENTREGADO"), row("b", "MERC-2", "ENTREGADO")]);
    expect(registrableOrderIds(["a", "b"], map)).toEqual([]);
  });
  it("devuelve null mientras no llega la lista de MERCourier", () => {
    expect(registrableOrderIds(["a"], undefined)).toBeNull();
  });
});
