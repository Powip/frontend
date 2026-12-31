import {
  type BulkRow,
  type BulkShared,
  buildBulkInput,
  bulkFieldFor,
  commonErrorOf,
  localProblems,
  resultFromError,
} from "@/components/dinsides/dinsidesBulk";
import {
  defaultPickup,
  firstShippingDay,
  isAgencyDistrict,
  isSunday,
  pickupProblem,
  shipmentNotices,
} from "@/components/dinsides/dinsidesRules";
import type { DinsidesUiError } from "@/services/dinsidesService";

const shared: BulkShared = {
  servicio: "entrega",
  tamano: "estandar",
  fechaEnvio: "2026-12-22",
  recojoDireccion: "",
  recojoTurno: "",
};
const row = (patch: Partial<BulkRow> = {}): BulkRow => ({
  orderId: "o1",
  contenido: "Pedido de la tienda",
  orderNumber: "P-1",
  ventaDistrito: "Miraflores",
  nombre: "Ana",
  telefono: "987654321",
  documento: "12345678",
  distrito: "Miraflores",
  linea: "Jr. Sol 123, frente al parque",
  saldo: 0,
  envioEnVenta: 0,
  pagaEnvio: "tienda",
  envio: "",
  motivo: "",
  metodoCobro: "no_cobrar",
  montoCobro: "",
  ventaLinea: "",
  ventaProvincia: "Lima",
  autoAddress: false,
  ...patch,
});
const districts = [
  { name: "Miraflores", hasCoverage: true },
  { name: "Shalom - La Victoria", hasCoverage: true },
];
const agency = { distrito: "Shalom - La Victoria" };
const TODAY = "2026-12-19";
const uiError = (fields: Record<string, string[]>, code = "VALIDACION"): DinsidesUiError => ({
  code,
  message: "Hay 1 campo con error.",
  fields,
  retryAfterSeconds: null,
  existingTrackingCode: null,
});
const pickup = (alias: string, isDefault: boolean, hasCoverage: boolean) => ({
  alias,
  name: `Local ${alias}`,
  detail: null,
  isDefault,
  hasCoverage,
});

describe("fecha de envío", () => {
  it("el domingo no vale y por defecto pasa al lunes", () => {
    expect(isSunday("2026-12-27")).toBe(true);
    expect(isSunday("2026-12-26")).toBe(false);
    expect(isSunday("")).toBe(false);
    expect(firstShippingDay("2026-12-27")).toBe("2026-12-28");
    expect(firstShippingDay("2026-12-22")).toBe("2026-12-22");
    expect(
      localProblems(row(), { ...shared, fechaEnvio: "2026-12-27" }, districts, TODAY).fecha,
    ).toMatch(/domingos/);
  });
});

describe("dirección de recojo", () => {
  it("elige sola una con cobertura y explica cuando la elegida no la tiene", () => {
    const list = [pickup("D-1", true, false), pickup("D-2", false, true)];
    expect(defaultPickup(list)).toBe("D-2");
    expect(pickupProblem(list, "D-2", "entrega")).toBeNull();
    expect(pickupProblem(list, "", "entrega")).toMatch(/«Local D-1».*Elige otra/);
    expect(pickupProblem(list, "", "recojo")).toBeNull();
    expect(pickupProblem([pickup("D-1", true, false)], "", "entrega")).toMatch(/portal/);
    expect(pickupProblem([], "", "entrega")).toBeNull();
  });
});

describe("distritos que son agencias", () => {
  it("piden documento y no dejan cobrar al entregar", () => {
    expect(isAgencyDistrict("OLVA - Lima")).toBe(true);
    expect(isAgencyDistrict("Miraflores")).toBe(false);
    const problems = localProblems(
      row({ ...agency, documento: "", metodoCobro: "efectivo", montoCobro: "50" }),
      shared,
      districts,
      TODAY,
    );
    expect(problems.documento).toMatch(/DNI/);
    expect(problems.monto).toMatch(/no cobra al entregar/);
    expect(localProblems(row(agency), shared, districts, TODAY)).toEqual({});
  });

  it("el documento de la venta solo se manda a una agencia", () => {
    expect(buildBulkInput(row(agency), shared, null).documento).toBe("12345678");
    expect(buildBulkInput(row(), shared, null).documento).toBeUndefined();
  });
});

describe("errores que valen para todos", () => {
  it("lo de «recojo» no se confunde con la dirección del cliente", () => {
    expect(bulkFieldFor("recojo.direccion")).toBe("recojo");
    expect(bulkFieldFor("recojo.turno")).toBe("turno");
    expect(bulkFieldFor("direccion.linea")).toBe("linea");
    expect(bulkFieldFor("destinatario.documento")).toBe("documento");
  });

  it("un dato de arriba o la cuenta es común; un dato del cliente no", () => {
    const date = resultFromError(uiError({ fecha_envio: ["Fecha no válida."] }), "error");
    const phone = resultFromError(uiError({ "destinatario.telefono": ["Mal."] }), "error");
    const both = resultFromError(
      uiError({ fecha_envio: ["Fecha no válida."], "destinatario.telefono": ["Mal."] }),
      "error",
    );
    const debt = resultFromError(uiError({}, "CLIENTE_BLOQUEADO_MORA"), "error");
    expect([date.common, phone.common, both.common, debt.common]).toEqual([
      true,
      undefined,
      undefined,
      true,
    ]);
    expect(commonErrorOf([date, phone, date, undefined])).toMatchObject({
      count: 2,
      message: "Hay 1 campo con error. Fecha no válida.",
      fields: { fecha: "Fecha no válida." },
    });
    expect(commonErrorOf([phone, undefined])).toBeNull();
  });

  it("«envío duplicado» se puede confirmar", () => {
    const result = resultFromError(
      { ...uiError({}, "ENVIO_DUPLICADO"), existingTrackingCode: "AAA111" },
      "error",
    );
    expect(result).toMatchObject({ duplicate: true, trackingCode: "AAA111" });
    expect(buildBulkInput(row({ permitirDuplicado: true }), shared, null).permitirDuplicado).toBe(
      true,
    );
    expect(buildBulkInput(row(), shared, null).permitirDuplicado).toBeUndefined();
  });
});

it("avisos: acepta textos u objetos y no repite", () => {
  expect(
    shipmentNotices({
      avisos: ["Sale el 23.", { mensaje: "Flete por confirmar." }, "Sale el 23.", 5],
    }),
  ).toEqual(["Sale el 23.", "Flete por confirmar."]);
  expect(shipmentNotices({})).toEqual([]);
});
