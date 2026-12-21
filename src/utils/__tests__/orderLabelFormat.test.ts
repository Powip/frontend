import { formatLabelLocation, labelInitials, orderLabelStatus } from "@/utils/orderLabelFormat";

describe("labelInitials", () => {
  it.each([
    ["Kunca COD - web", "KC"],
    ["KUNCA", "K"],
    ["  livii   store ", "LS"],
    ["🌸 Flora Shop", "🌸F"],
    ["", "?"],
    [null, "?"],
  ])("%p → %p", (name, expected) => {
    expect(labelInitials(name as string | null)).toBe(expected);
  });
});

describe("formatLabelLocation", () => {
  it("ordena Distrito · Provincia · Departamento y quita repetidos", () => {
    expect(formatLabelLocation({ district: "Marcona", province: "Nazca", department: "Ica" })).toBe("Marcona · Nazca · Ica");
    expect(formatLabelLocation({ district: "Arequipa", province: "Arequipa", department: "Arequipa" })).toBe("Arequipa");
    expect(formatLabelLocation({ district: "Lima", province: "LIMA ", department: "Lima" })).toBe("Lima");
    expect(formatLabelLocation({ district: "Surco", province: "", department: "Lima" })).toBe("Surco · Lima");
    expect(formatLabelLocation({})).toBe("");
  });
});

describe("orderLabelStatus", () => {
  it.each([["PENDIENTE", "POR DESPACHAR"], ["PREPARADO", "POR DESPACHAR"], ["ASIGNADO_A_GUIA", "ASIGNADO A GUÍA"], ["EN_ENVIO", "EN ENVÍO"], ["RARO", "RARO"], [null, ""]])(
    "orderLabelStatus(%p) → %p", (code, label) => expect(orderLabelStatus(code)).toBe(label));

  it("conserva el resto del vocabulario de despacho y no confunde un código con una propiedad de Object", () => {
    expect(["LLAMADO", "DESPACHADO", "ENTREGADO", "ANULADO"].map(orderLabelStatus)).toEqual([
      "POR DESPACHAR", "DESPACHADO", "ENTREGADO", "ANULADO",
    ]);
    expect(orderLabelStatus(undefined)).toBe("");
    expect(orderLabelStatus("")).toBe("");
    expect(orderLabelStatus("constructor")).toBe("constructor");
  });
});
