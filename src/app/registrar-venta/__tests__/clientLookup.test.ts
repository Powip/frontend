import type { Client } from "@/interfaces/ICliente";
import { lookupModeFor, matchClientsByNameOrDocument } from "../clientLookup";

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
  client({
    id: "1",
    fullName: "María Pérez Quispe",
    phoneNumber: null,
    documentNumber: "45678912",
  }),
  client({ id: "2", fullName: "Juan Pérez", phoneNumber: "912345678", documentNumber: "11223344" }),
  client({ id: "3", fullName: "José Ramírez", phoneNumber: null, documentNumber: "77665544" }),
];

describe("lookupModeFor", () => {
  it("usa celular para números de celular", () => {
    expect(lookupModeFor("912345678")).toBe("phone");
    expect(lookupModeFor("+51 912 345 678")).toBe("phone");
  });

  it("usa nombre o documento cuando hay letras o DNI de 8 dígitos", () => {
    expect(lookupModeFor("María")).toBe("nameOrDocument");
    expect(lookupModeFor("45678912")).toBe("nameOrDocument");
  });
});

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
