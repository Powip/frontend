import type { Client } from "@/interfaces/ICliente";
import { classifyClientQuery, cleanDocumentInput, cleanDocumentNumber, cleanDocumentOnTypeChange, documentFromSearchQuery, matchClientsByNameOrDocument, mergeClients } from "../clientLookup";

const client = (over: Partial<Client>): Client =>
  ({
    id: "c",
    companyId: "co",
    fullName: "",
    phoneNumber: null,
    documentType: "DNI",
    documentNumber: "",
    ...over,
  }) as Client;

const clients = [
  client({ id: "1", fullName: "María Pérez Quispe", phoneNumber: null, documentNumber: "45678912" }),
  client({ id: "2", fullName: "Juan Pérez", phoneNumber: "912345678", documentNumber: "11223344" }),
  client({ id: "3", fullName: "José Ramírez", phoneNumber: null, documentNumber: "77665544" }),
];

describe("matchClientsByNameOrDocument", () => {
  it("encuentra por DNI exacto", () => {
    expect(matchClientsByNameOrDocument(clients, "45678912").map((c) => c.id)).toEqual(["1"]);
  });

  it("encuentra por nombre sin importar mayúsculas ni tildes", () => {
    expect(matchClientsByNameOrDocument(clients, "maria perez").map((c) => c.id)).toEqual(["1"]);
    expect(matchClientsByNameOrDocument(clients, "JOSÉ").map((c) => c.id)).toEqual(["3"]);
  });

  it("devuelve varios si el nombre coincide con más de uno", () => {
    expect(matchClientsByNameOrDocument(clients, "Pérez").map((c) => c.id)).toEqual(["1", "2"]);
  });

  it("no encuentra nada con texto vacío o sin coincidencias", () => {
    expect(matchClientsByNameOrDocument(clients, "   ")).toEqual([]);
    expect(matchClientsByNameOrDocument(clients, "Zapata")).toEqual([]);
  });

  it("no toma un DNI parcial como coincidencia exacta", () => {
    expect(matchClientsByNameOrDocument(clients, "4567")).toEqual([]);
  });
});

describe("documentFromSearchQuery", () => {
  it("DNI de 8 dígitos", () => {
    expect(documentFromSearchQuery("45678912")).toEqual({ documentType: "DNI", documentNumber: "45678912" });
  });

  it("RUC de 11 dígitos", () => {
    expect(documentFromSearchQuery(" 20123456789 ")).toEqual({ documentType: "RUC", documentNumber: "20123456789" });
  });

  it("un nombre o un número corto no es documento", () => {
    expect(documentFromSearchQuery("Maria Perez")).toBeNull();
    expect(documentFromSearchQuery("12345")).toBeNull();
  });
});

describe("classifyClientQuery", () => {
  it("vacío y espacios piden escribir algo", () => {
    expect(classifyClientQuery("").kind).toBe("empty");
    expect(classifyClientQuery("   ").kind).toBe("empty");
  });

  it("9 dígitos que empiezan con 9 son celular", () => {
    expect(classifyClientQuery("987 654 321")).toEqual({ kind: "search", text: null, phone: "987654321", prefill: { phoneNumber: "987654321" } });
  });

  it("8 dígitos: DNI y también teléfono", () => {
    expect(classifyClientQuery("45678912")).toEqual({
      kind: "search", text: "45678912", phone: "45678912", prefill: { documentType: "DNI", documentNumber: "45678912" },
    });
  });

  it("11 dígitos: RUC; con 519 también celular", () => {
    expect(classifyClientQuery("20123456789")).toMatchObject({ phone: null, prefill: { documentType: "RUC", documentNumber: "20123456789" } });
    expect(classifyClientQuery("51987654321")).toMatchObject({ phone: "987654321", prefill: { documentType: "RUC" } });
  });

  it("con + es teléfono de otro país, sin separadores", () => {
    expect(classifyClientQuery("+54 911-2233 4455")).toMatchObject({ phone: "+5491122334455", text: null, prefill: { phoneNumber: "+5491122334455" } });
    expect(classifyClientQuery("+12").kind).toBe("invalid");
  });

  it("un nombre con letras busca por nombre y lo precarga", () => {
    expect(classifyClientQuery("  María   Quispe ")).toEqual({ kind: "search", text: "María Quispe", phone: null, prefill: { fullName: "María Quispe" } });
  });

  it("números de largo raro solo buscan documento exacto y no abren cliente nuevo", () => {
    expect(classifyClientQuery("1234567890")).toMatchObject({ kind: "search", phone: null, prefill: {} });
    expect(classifyClientQuery("1234").kind).toBe("invalid");
  });

  it("símbolos o una sola letra son texto no válido", () => {
    expect(classifyClientQuery("@@## !!").kind).toBe("invalid");
    expect(classifyClientQuery("a").kind).toBe("invalid");
  });
});

describe("cleanDocumentNumber", () => {
  it("en DNI y RUC deja solo los números; en otros documentos no toca nada", () => {
    expect(cleanDocumentNumber("DNI", " 6101-6778. ")).toBe("61016778");
    expect(cleanDocumentNumber("RUC", "20 100070970")).toBe("20100070970");
    expect(cleanDocumentNumber("CE", "AB-123456")).toBe("AB-123456");
    expect(cleanDocumentNumber(undefined, "AB 1")).toBe("AB 1");
  });
});

describe("cleanDocumentInput", () => {
  const input = (value: string, caret: number) => {
    const el = document.createElement("input");
    el.value = value;
    el.setSelectionRange(caret, caret);
    return el;
  };

  it("deja el cursor después de los números que tenía delante", () => {
    const el = input("6101x778", 5);
    expect(cleanDocumentInput("DNI", el)).toBe("6101778");
    expect(el.value).toBe("6101778");
    expect(el.selectionStart).toBe(4);
  });

  it("no toca el input si no hay nada que limpiar", () => {
    const el = input("AB-12345", 2);
    expect(cleanDocumentInput("CARNET", el)).toBe("AB-12345");
    expect(el.selectionStart).toBe(2);
  });
});

describe("cleanDocumentOnTypeChange", () => {
  it("limpia separadores al pasar a DNI o RUC y respeta un valor con letras", () => {
    expect(cleanDocumentOnTypeChange("DNI", "6101-6778")).toBe("61016778");
    expect(cleanDocumentOnTypeChange("RUC", "\u200b20 100070970")).toBe("20100070970");
    expect(cleanDocumentOnTypeChange("DNI", "AB-12345")).toBe("AB-12345");
    expect(cleanDocumentOnTypeChange("PASAPORTE", "6101-6778")).toBe("6101-6778");
  });
});

describe("mergeClients", () => {
  it("no repite al mismo cliente", () => {
    expect(mergeClients([clients[0], clients[1]], [clients[0]]).map((c) => c.id)).toEqual(["1", "2"]);
  });
});
