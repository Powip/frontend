import type { Client } from "@/interfaces/ICliente";
import { documentFromSearchQuery, matchClientsByNameOrDocument } from "../clientLookup";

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
