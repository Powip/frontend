import {
  addressChars,
  addressMissing,
  type BulkRow,
  type BulkShared,
  buildBulkRows,
  localProblems,
  resultFromError,
} from "@/components/dinsides/dinsidesBulk";
import { isGenericLima, matchDinsidesDistrict } from "@/components/dinsides/dinsidesGuide";
import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import type { DinsidesDistrict, DinsidesUiError } from "@/services/dinsidesService";

const names = [
  "Ate",
  "Barranco",
  "Breña",
  "Chorrillos",
  "Comas",
  "Jesús María",
  "La Molina",
  "La Victoria",
  "Lince",
  "Magdalena del Mar",
  "Miraflores",
  "Rímac",
  "San Borja",
  "San Isidro",
  "San Juan de Lurigancho",
  "San Juan de Miraflores",
  "San Martín de Porres",
  "Santiago de Surco",
  "Villa El Salvador",
  "Villa María del Triunfo",
];
const districts: DinsidesDistrict[] = names.map((name) => ({ name, hasCoverage: true }));

const shared: BulkShared = {
  servicio: "entrega",
  tamano: "estandar",
  fechaEnvio: "2026-12-21",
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
  distrito: "Miraflores",
  linea: "Av. Larco 345, frente al parque",
  saldo: 0,
  envioEnVenta: 0,
  pagaEnvio: "tienda",
  envio: "",
  motivo: "",
  metodoCobro: "no_cobrar",
  montoCobro: "",
  ventaLinea: "Av. Larco 345, frente al parque",
  ventaProvincia: "Lima",
  autoAddress: false,
  ...patch,
});

describe("dirección del pedido", () => {
  it("cuenta solo letras y números", () => {
    expect(addressChars("Jr. Sol 1")).toBe(6);
    expect(addressChars("  - . , ")).toBe(0);
    expect(addressChars("Av. Ñandú 123")).toBe(10);
  });

  it("menos de 10 letras o números es «incompleta»", () => {
    expect(addressMissing("")).toBe(true);
    expect(addressMissing("   ")).toBe(true);
    expect(addressMissing("Jr. Sol 1")).toBe(true);
    expect(addressMissing("Av. Larco 345")).toBe(false);
  });

  it("un pedido sin dirección no pasa la revisión local y el error queda en la columna «linea»", () => {
    const problems = localProblems(row({ linea: "" }), shared, districts, "2026-12-19");
    expect(problems.linea).toMatch(/dirección está incompleta/);
    expect(problems.linea).toMatch(/mínimo 10 letras o números/);
  });

  it("con dirección completa no hay problema de dirección", () => {
    expect(localProblems(row(), shared, districts, "2026-12-19").linea).toBeUndefined();
  });

  it("la venta sin dirección sale con la dirección automática del distrito; sin distrito, vacía", () => {
    const order = (district: string) =>
      ({
        id: `o-${district}`,
        orderNumber: "P-1",
        customer: { fullName: "Ana", phoneNumber: "987654321", district, address: null },
        payments: [],
        grandTotal: 0,
      }) as unknown as OrderDetail;
    const [withDistrict, withoutDistrict] = buildBulkRows([order("Miraflores"), order("Lima")], districts);
    expect(withDistrict).toMatchObject({ linea: "Miraflores, Lima, Perú", autoAddress: true });
    expect(withoutDistrict).toMatchObject({ linea: "", autoAddress: false });
  });
});

describe("emparejar el distrito de la venta con la lista de Dinsides", () => {
  it.each([
    ["Miraflores", "Miraflores"],
    ["  miraflores. ", "Miraflores"],
    ["BREÑA", "Breña"],
    ["Brena", "Breña"],
    ["Rimac", "Rímac"],
    ["Surco", "Santiago de Surco"],
    ["Santiago de Surco", "Santiago de Surco"],
    ["Distrito de Surco", "Santiago de Surco"],
    ["SMP", "San Martín de Porres"],
    ["San Martin Porres", "San Martín de Porres"],
    ["S.J.L.", ""],
    ["SJL", "San Juan de Lurigancho"],
    ["sjm", "San Juan de Miraflores"],
    ["VES", "Villa El Salvador"],
    ["Villa Maria del Triunfo", "Villa María del Triunfo"],
    ["Magdalena", "Magdalena del Mar"],
    ["Jesus Maria", "Jesús María"],
    ["Miraflores, Lima", "Miraflores"],
    ["San Isidro - Lima", "San Isidro"],
    ["Miraflores Lima Perú", "Miraflores"],
    ["Ate Vitarte", "Ate"],
    ["Chorrillos 2da etapa", "Chorrillos"],
  ])("«%s» → «%s»", (wanted, expected) => {
    expect(matchDinsidesDistrict(districts, wanted)).toBe(expected);
  });

  it.each(["Lurigancho", "Lurigancho Chosica", "LURIGANCHO - CHOSICA", "Chosica"])(
    "«%s» es Lurigancho Chosica, y no San Juan de Lurigancho",
    (wanted) => {
      const conChosica = [
        { name: "San Juan de Lurigancho", hasCoverage: true },
        { name: "Lurigancho Chosica", hasCoverage: true },
      ] as Parameters<typeof matchDinsidesDistrict>[0];
      expect(matchDinsidesDistrict(conChosica, wanted)).toBe("Lurigancho Chosica");
      expect(matchDinsidesDistrict(conChosica, "San Juan de Lurigancho")).toBe("San Juan de Lurigancho");
      // Si el courier no llega a Chosica, no se manda a otro distrito.
      expect(matchDinsidesDistrict(conChosica.slice(0, 1), wanted)).toBe("");
    },
  );

  it("no adivina cuando hay dos posibles", () => {
    expect(matchDinsidesDistrict(districts, "San Juan")).toBe("");
    expect(matchDinsidesDistrict(districts, "San")).toBe("");
    expect(matchDinsidesDistrict(districts, "Villa")).toBe("");
  });

  it("«Lima» sola no se adivina y se reconoce como genérica", () => {
    expect(matchDinsidesDistrict(districts, "Lima")).toBe("");
    expect(matchDinsidesDistrict(districts, "Lima, Lima")).toBe("");
    expect(isGenericLima("Lima")).toBe(true);
    expect(isGenericLima(" LIMA ")).toBe(true);
    expect(isGenericLima("Lima Norte")).toBe(false);
  });

  it("si Dinsides tiene un distrito llamado «Lima», sí lo usa", () => {
    expect(matchDinsidesDistrict([{ name: "Lima", hasCoverage: true }], "Lima")).toBe("Lima");
  });

  it("vacío, nulo o distrito que no existe devuelven vacío", () => {
    expect(matchDinsidesDistrict(districts, "")).toBe("");
    expect(matchDinsidesDistrict(districts, null)).toBe("");
    expect(matchDinsidesDistrict(districts, "Arequipa")).toBe("");
    expect(matchDinsidesDistrict([], "Miraflores")).toBe("");
  });

  it("«Lima» sola da un mensaje que lo explica", () => {
    const problems = localProblems(
      row({ distrito: "", ventaDistrito: "Lima" }),
      shared,
      districts,
      "2026-12-19",
    );
    expect(problems.distrito).toMatch(/solo «Lima»/);
  });
});

describe("«El distrito no tiene cobertura» de Dinsides", () => {
  const coverageError: DinsidesUiError = {
    code: "VALIDACION",
    message: "Hay datos que corregir.",
    fields: { "direccion.distrito": ["El distrito no tiene cobertura."] },
    retryAfterSeconds: null,
    existingTrackingCode: null,
  } as unknown as DinsidesUiError;

  it("explica que depende de la dirección y marca la columna Distrito", () => {
    const result = resultFromError(coverageError, "error", "Rímac");
    expect(result.message).toMatch(/Dinsides no entrega en Rímac para esta dirección/);
    expect(result.fields?.distrito).toBe(result.message);
  });

  it("un error de dirección de Dinsides se marca en la columna Dirección", () => {
    const error = {
      ...coverageError,
      fields: {
        "direccion.linea": [
          "La dirección está incompleta: escribe calle, número y una referencia (mínimo 10 letras o números) en direccion.linea",
        ],
      },
    } as unknown as DinsidesUiError;
    const result = resultFromError(error, "error", "Rímac");
    expect(result.fields?.linea).toMatch(/dirección está incompleta/);
    expect(result.fields?.distrito).toBeUndefined();
  });
});
