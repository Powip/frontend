import { getIncompleteClientFields } from "../clientForm";

const complete = {
  documentType: "DNI" as const,
  documentNumber: "45678912",
  department: "Lima",
  province: "Lima",
  district: "Miraflores",
  address: "Av. Larco 123",
};

describe("getIncompleteClientFields", () => {
  it("returns nothing for a complete client", () => {
    expect(getIncompleteClientFields(complete)).toEqual([]);
  });

  it("flags placeholder location and address", () => {
    expect(
      getIncompleteClientFields({ ...complete, district: "POR COMPLETAR", address: "por completar" }),
    ).toEqual(["district", "address"]);
  });

  it("flags a missing or junk document once", () => {
    expect(getIncompleteClientFields({ ...complete, documentType: undefined, documentNumber: "" })).toEqual([
      "documentNumber",
    ]);
    expect(getIncompleteClientFields({ ...complete, documentNumber: "11111111" })).toEqual(["documentNumber"]);
  });
});
