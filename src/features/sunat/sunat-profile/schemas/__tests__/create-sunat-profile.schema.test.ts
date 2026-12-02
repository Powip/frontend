import {
  createSunatProfileSchema,
  updateSunatProfileSolSchema,
} from "../create-sunat-profile.schema";

function validValues(overrides: Record<string, unknown> = {}) {
  return {
    name: "Perfil principal",
    ruc: "20123456789",
    razonSocial: "ACME S.A.C.",
    countryCode: "PE",
    ubigeo: "150101",
    address: "Av. Siempre Viva 123",
    establishmentCode: "0000",
    taxRegime: "GENERAL",
    solUser: "MODDATOS",
    solPassword: "clave",
    certificatePassword: "1234",
    certificate: new File(["x"], "cert.p12"),
    ...overrides,
  };
}

function messageFor(field: string, overrides: Record<string, unknown>) {
  const result = createSunatProfileSchema.safeParse(validValues(overrides));

  expect(result.success).toBe(false);

  return result.error?.issues.find((issue) => issue.path[0] === field)?.message;
}

describe("createSunatProfileSchema", () => {
  it("accepts a complete configuration", () => {
    expect(createSunatProfileSchema.safeParse(validValues()).success).toBe(true);
  });

  it.each([
    ["solUser", { solUser: "" }, "El usuario SOL es obligatorio"],
    ["solUser", { solUser: "   " }, "El usuario SOL es obligatorio"],
    ["solPassword", { solPassword: "" }, "La clave SOL es obligatoria"],
    ["ubigeo", { ubigeo: "" }, "El ubigeo es obligatorio"],
    ["ubigeo", { ubigeo: "1501" }, "El ubigeo debe tener 6 dígitos"],
    ["address", { address: " " }, "La dirección fiscal es obligatoria"],
    ["certificatePassword", { certificatePassword: "" }, "La clave del certificado es obligatoria"],
    ["ruc", { ruc: "2012345678" }, "El RUC debe tener 11 dígitos"],
    ["certificate", { certificate: undefined }, "Sube el certificado digital (.p12 o .pfx)"],
    [
      "certificate",
      { certificate: new File(["x"], "cert.pdf") },
      "El certificado debe ser un archivo .p12 o .pfx",
    ],
  ])("%s: %j shows its own message", (field, overrides, message) => {
    expect(messageFor(field, overrides)).toBe(message);
  });

  it("keeps spaces inside the SOL password", () => {
    const result = createSunatProfileSchema.safeParse(validValues({ solPassword: " a b " }));

    expect(result.success && result.data.solPassword).toBe(" a b ");
  });
});

describe("updateSunatProfileSolSchema", () => {
  it("requires both SOL user and password", () => {
    const result = updateSunatProfileSolSchema.safeParse({ solUser: "", solPassword: "" });

    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      "El usuario SOL es obligatorio",
      "La clave SOL es obligatoria",
    ]);
  });
});
