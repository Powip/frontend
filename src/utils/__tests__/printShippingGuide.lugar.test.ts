import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import { placeLine, printShippingGuide } from "../printShippingGuide";

/**
 * Guía de salida — junto a la dirección van distrito, provincia y departamento
 * (reporte de Amagreen, 29-dic: las agencias de provincia leen el papel).
 */
jest.mock("../printCodes", () => ({ generateBarcode: () => "" }));
jest.mock("sonner", () => ({ toast: { error: jest.fn() } }));

function order(customer: Partial<OrderDetail["customer"]>): OrderDetail {
  return {
    id: "o-1",
    orderNumber: "PED-001",
    status: "EN_ENVIO",
    grandTotal: 50,
    customer: { fullName: "Pepito", phoneNumber: "999111222", address: "Ernesto 250", ...customer },
    payments: [],
    items: [],
  } as unknown as OrderDetail;
}

function addrCell(o: OrderDetail): string {
  let html = "";
  const fakeWindow = { document: { write: (c: string) => (html = c), close: jest.fn() }, focus: jest.fn(), print: jest.fn() };
  jest.spyOn(window, "open").mockReturnValue(fakeWindow as unknown as Window);
  printShippingGuide(
    { guideNumber: "G-1", courierName: "Shalom", deliveryZones: [], status: "CREADA", created_at: "2026-12-29T15:00:00.000Z" },
    [o],
  );
  const doc = new DOMParser().parseFromString(html, "text/html");
  return doc.querySelector("td.addr .dist")?.textContent ?? "";
}

describe("Guía de salida — distrito, provincia y departamento", () => {
  afterEach(() => jest.restoreAllMocks());

  it("imprime distrito · provincia · departamento junto a la dirección", () => {
    expect(addrCell(order({ district: "Calana", province: "Tacna", city: "Tacna" }))).toBe("Calana · Tacna · Tacna");
  });

  it("sin provincia ni departamento queda el distrito, como antes", () => {
    expect(addrCell(order({ district: "Lince" }))).toBe("Lince");
  });

  it("no imprime los rellenos de los sistemas de origen", () => {
    expect(placeLine({ district: "Comas", province: "por completar", city: "lima_norte" })).toBe("Comas");
  });

  it("sin ningún dato pone un guion", () => {
    expect(placeLine({ district: " ", province: undefined, city: "" })).toBe("-");
  });
});
