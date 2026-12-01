import {
  duplicatePhoneOf,
  duplicatePhoneTag,
  getClientDataIssues,
  isValidMobilePhone,
} from "../clientForm";

const complete = {
  phoneNumber: "987654321",
  reference: "",
  documentType: "DNI" as const,
  documentNumber: "45678912",
  department: "Lima",
  province: "Lima",
  district: "Miraflores",
  address: "Av. Larco 123",
};

describe("getClientDataIssues", () => {
  it("sin problemas para un cliente completo", () => {
    expect(getClientDataIssues(complete)).toEqual({
      duplicatePhone: null,
      invalidPhone: false,
      invalidDocument: false,
      incompleteFields: [],
    });
  });

  it("celular repetido: cliente sin celular con marcador bloquea y da el número del dueño", () => {
    const issues = getClientDataIssues({
      ...complete,
      phoneNumber: "",
      reference: duplicatePhoneTag("912345678"),
    });
    expect(issues.duplicatePhone).toBe("912345678");
  });

  it("celular repetido deja de bloquear cuando el usuario escribe un celular", () => {
    const issues = getClientDataIssues({
      ...complete,
      phoneNumber: "988111222",
      reference: duplicatePhoneTag("912345678"),
    });
    expect(issues.duplicatePhone).toBeNull();
    expect(issues.invalidPhone).toBe(false);
  });

  it("celular no válido: 8 dígitos, dos números o no empieza con 9", () => {
    expect(getClientDataIssues({ ...complete, phoneNumber: "99709855" }).invalidPhone).toBe(true);
    expect(getClientDataIssues({ ...complete, phoneNumber: "923513266/987654321" }).invalidPhone).toBe(true);
    expect(getClientDataIssues({ ...complete, phoneNumber: "07290672" }).invalidPhone).toBe(true);
  });

  it("documento inválido: DNI basura o con formato malo", () => {
    expect(getClientDataIssues({ ...complete, documentNumber: "00000000" }).invalidDocument).toBe(true);
    expect(getClientDataIssues({ ...complete, documentNumber: "1234" }).invalidDocument).toBe(true);
    expect(getClientDataIssues({ ...complete, documentType: undefined, documentNumber: "" }).invalidDocument).toBe(false);
  });

  it("ubicación con POR COMPLETAR se marca como incompleta", () => {
    const issues = getClientDataIssues({ ...complete, district: "POR COMPLETAR", address: "por completar" });
    expect(issues.incompleteFields).toEqual(["district", "address"]);
  });
});

describe("helpers de celular", () => {
  it("acepta celular de 9 dígitos que empieza con 9, con o sin +51", () => {
    expect(isValidMobilePhone("987654321")).toBe(true);
    expect(isValidMobilePhone("+51 987654321")).toBe(true);
    expect(isValidMobilePhone("12345678")).toBe(false);
  });

  it("lee el marcador de celular repetido de la referencia", () => {
    expect(duplicatePhoneOf("[celular-repetido:912345678]")).toBe("912345678");
    expect(duplicatePhoneOf("Av. Larco 123")).toBeNull();
    expect(duplicatePhoneOf(null)).toBeNull();
  });
});
