import { duplicatePhoneOf, duplicatePhoneTag, getClientDataIssues } from "../clientForm";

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

  it("celular no válido: solo si el loader dejó la marca; cliente existente con 8 o 10 dígitos no bloquea", () => {
    expect(getClientDataIssues({ ...complete, phoneNumber: "", reference: "[celular-invalido:99709855]" }).invalidPhone).toBe(true);
    expect(getClientDataIssues({ ...complete, phoneNumber: "99709855" }).invalidPhone).toBe(false);
    expect(getClientDataIssues({ ...complete, phoneNumber: "1234567890" }).invalidPhone).toBe(false);
  });

  it("celular no válido deja de bloquear cuando el usuario escribe un celular", () => {
    const issues = getClientDataIssues({
      ...complete,
      phoneNumber: "988111222",
      reference: "[celular-invalido:923513266/987654321]",
    });
    expect(issues.invalidPhone).toBe(false);
  });

  it("documento: DNI basura no se marca; formato malo sí (el formulario ya lo bloquea)", () => {
    expect(getClientDataIssues({ ...complete, documentNumber: "00000000" }).invalidDocument).toBe(false);
    expect(getClientDataIssues({ ...complete, documentNumber: "11111111" }).invalidDocument).toBe(false);
    expect(getClientDataIssues({ ...complete, documentNumber: "1234" }).invalidDocument).toBe(true);
    expect(getClientDataIssues({ ...complete, documentType: undefined, documentNumber: "" }).invalidDocument).toBe(false);
  });

  it("ubicación con POR COMPLETAR se marca como incompleta", () => {
    const issues = getClientDataIssues({ ...complete, district: "POR COMPLETAR", address: "por completar" });
    expect(issues.incompleteFields).toEqual(["district", "address"]);
  });
});

describe("helpers de celular", () => {
  it("lee el marcador de celular repetido de la referencia", () => {
    expect(duplicatePhoneOf("[celular-repetido:912345678]")).toBe("912345678");
    expect(duplicatePhoneOf("Av. Larco 123")).toBeNull();
    expect(duplicatePhoneOf(null)).toBeNull();
  });

  it("el marcador tapado (chat que oculta el teléfono) sigue bloqueando la ficha sin celular", () => {
    expect(duplicatePhoneOf("Casa [celular-repetido:912 *** 678]")).toBe("912 *** 678");
    expect(getClientDataIssues({ ...complete, phoneNumber: "", reference: "[celular-repetido:912 *** 678]" }).duplicatePhone).toBe(
      "912 *** 678",
    );
  });
});
