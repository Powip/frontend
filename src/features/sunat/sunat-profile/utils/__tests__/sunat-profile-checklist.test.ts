import type { SunatDocumentSequence } from "../../../sunat-document-sequence/models/sunat-document-sequence";
import type { SunatProfile } from "../../models/sunat-profile";
import {
  buildSunatProfileChecklist,
  requiredSeriesFor,
  seriesLabel,
} from "../sunat-profile-checklist";

const DAY = 24 * 60 * 60 * 1000;

function profile(overrides: Partial<SunatProfile> = {}): SunatProfile {
  return {
    id: "p1",
    ruc: "20123456789",
    taxRegime: "GENERAL",
    certificateValidUntil: new Date(Date.now() + 200 * DAY),
    ...overrides,
  } as SunatProfile;
}

function sequence(taxDocumentType: string, series: string, isDefault: boolean) {
  return { taxDocumentType, series, isDefault } as SunatDocumentSequence;
}

function itemOf(items: ReturnType<typeof buildSunatProfileChecklist>, key: string) {
  return items.find((item) => item.key === key);
}

describe("buildSunatProfileChecklist", () => {
  it("is all green with a valid certificate, verified SOL and default F001/B001", () => {
    const items = buildSunatProfileChecklist(
      profile(),
      { status: "VALID", sunatCode: "0127", detail: "ok" },
      [sequence("01", "F001", true), sequence("03", "B001", true)],
    );

    expect(items.map((item) => item.state)).toEqual(["ok", "ok", "ok", "ok"]);
  });

  it("asks for F001 and B001 when there are no series", () => {
    const items = buildSunatProfileChecklist(profile(), null, []);

    expect(itemOf(items, "series")).toMatchObject({
      state: "bad",
      detail: "Falta crear F001 y B001.",
    });
    expect(itemOf(items, "defaults")?.state).toBe("bad");
  });

  it("flags a series that exists but isn't the default", () => {
    const items = buildSunatProfileChecklist(profile(), null, [
      sequence("01", "F001", true),
      sequence("03", "B001", false),
    ]);

    expect(itemOf(items, "series")?.state).toBe("ok");
    expect(itemOf(items, "defaults")).toMatchObject({
      state: "bad",
      detail: "Falta serie predeterminada para boletas.",
    });
  });

  it("shows SOL as not verified when the check didn't run in this session or was skipped", () => {
    expect(itemOf(buildSunatProfileChecklist(profile(), undefined, []), "sol")).toMatchObject({
      state: "pending",
      detail: expect.stringMatching(/no verificada/i),
    });
    expect(
      itemOf(
        buildSunatProfileChecklist(
          profile(),
          { status: "SKIPPED", sunatCode: null, detail: "" },
          [],
        ),
        "sol",
      )?.state,
    ).toBe("pending");
  });

  it("warns when the certificate expires within 30 days and fails when expired", () => {
    const soon = profile({ certificateValidUntil: new Date(Date.now() + 10 * DAY) });
    const expired = profile({ certificateValidUntil: new Date(Date.now() - DAY) });

    expect(itemOf(buildSunatProfileChecklist(soon, null, []), "certificate")).toMatchObject({
      state: "warn",
      detail: expect.stringMatching(/vence en 10 días/i),
    });
    expect(itemOf(buildSunatProfileChecklist(expired, null, []), "certificate")?.state).toBe("bad");
  });

  it("keeps series pending while they load", () => {
    expect(itemOf(buildSunatProfileChecklist(profile(), null, undefined), "series")?.state).toBe(
      "pending",
    );
  });
});

describe("requiredSeriesFor", () => {
  it("needs F001 and B001 in the general regimes", () => {
    expect(seriesLabel(profile())).toBe("F001/B001");
  });

  it("needs only B001 in Nuevo RUS (it can't issue facturas)", () => {
    expect(
      requiredSeriesFor(profile({ taxRegime: "NUEVO_RUS" })).map((definition) => definition.series),
    ).toEqual(["B001"]);
  });
});
