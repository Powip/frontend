import axios from "axios";
import {
  buildTrackingUrl,
  installTrackingTokenCapture,
  rememberTrackingTokens,
  resetTrackingTokens,
  trackingTokenFor,
} from "../trackingToken";

describe("trackingToken", () => {
  beforeEach(() => resetTrackingTokens());

  it("el axios global guarda el token de las respuestas (una sola vez por instancia)", async () => {
    const instance = axios.create({
      adapter: async (config) => ({
        data: [{ orderNumber: "ORD-9", status: "PENDIENTE", trackingToken: "tok9" }],
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      }),
    });
    installTrackingTokenCapture(instance);
    installTrackingTokenCapture(instance);
    expect((instance.interceptors.response as unknown as { handlers: unknown[] }).handlers).toHaveLength(1);
    await instance.get("http://x.test/orders");
    expect(buildTrackingUrl("ORD-9", "https://www.powip.lat")).toBe("https://www.powip.lat/rastreo/ORD-9?t=tok9");
  });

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
