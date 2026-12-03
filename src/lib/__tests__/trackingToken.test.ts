import { buildTrackingUrl, rememberTrackingTokens, resetTrackingTokens, trackingTokenFor } from "../trackingToken";

describe("trackingToken", () => {
  beforeEach(() => resetTrackingTokens());

  it("guarda el token de cada pedido de una respuesta y lo agrega al link", () => {
    rememberTrackingTokens({ data: [{ orderNumber: "ORD-1", status: "PENDIENTE", trackingToken: "tok1" }, { orderNumber: "ORD-2" }] });
    expect(trackingTokenFor("ORD-1")).toBe("tok1");
    expect(trackingTokenFor("ORD-2")).toBeNull();
    expect(buildTrackingUrl("ORD-1", "https://www.powip.lat")).toBe("https://www.powip.lat/rastreo/ORD-1?t=tok1");
    expect(buildTrackingUrl("ORD-2", "https://www.powip.lat")).toBe("https://www.powip.lat/rastreo/ORD-2");
  });

  it("un token explícito manda sobre el guardado y las respuestas raras no rompen", () => {
    rememberTrackingTokens(null);
    rememberTrackingTokens("texto");
    rememberTrackingTokens({ orderNumber: "ORD-3", trackingToken: "a" });
    expect(buildTrackingUrl("ORD-3", "https://x.test", "b")).toBe("https://x.test/rastreo/ORD-3?t=b");
  });
});
