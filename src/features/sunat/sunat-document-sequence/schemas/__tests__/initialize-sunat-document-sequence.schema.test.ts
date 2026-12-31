import { initializeSunatDocumentSequenceSchema } from "../initialize-sunat-document-sequence.schema";

describe("initializeSunatDocumentSequenceSchema — letra de la serie", () => {
  it.each([
    ["03", "B001"],
    ["01", "F001"],
    ["07", "BC01"],
  ])("acepta %s con la serie %s", (taxDocumentType, series) => {
    const result = initializeSunatDocumentSequenceSchema.safeParse({
      taxDocumentType,
      series,
      lastCorrelative: 0,
    });

    expect(result.success).toBe(true);
  });

  it.each([
    ["03", "EB01", "debe empezar con B"],
    ["01", "B001", "debe empezar con F"],
  ])("rechaza %s con la serie %s y dice por qué", (taxDocumentType, series, reason) => {
    const result = initializeSunatDocumentSequenceSchema.safeParse({
      taxDocumentType,
      series,
      lastCorrelative: 0,
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({ path: ["series"] });
    expect(result.error?.issues[0].message).toContain(reason);
  });
});
