import axiosAuth from "@/lib/axiosAuth";
import { claimShopifyBilling } from "../shopifyService";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { post: jest.fn() } }));

const CODE = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCdE";

describe("claimShopifyBilling", () => {
  it("manda solo el código, con un tiempo de espera de 60 s, y devuelve la respuesta", async () => {
    const claim = { required: true, active: false, pricingUrl: "https://admin.shopify.com/store/tienda-uno/charges/powip/pricing_plans" };
    jest.mocked(axiosAuth.post).mockResolvedValue({ data: claim });

    await expect(claimShopifyBilling(CODE)).resolves.toEqual(claim);

    expect(axiosAuth.post).toHaveBeenCalledTimes(1);
    const [url, body, config] = jest.mocked(axiosAuth.post).mock.calls[0];
    expect(url).toMatch(/\/shopify\/app\/billing\/claim$/);
    expect(body).toStrictEqual({ code: CODE });
    // El reclamo consulta a Shopify antes de responder: necesita más margen que el valor por defecto.
    expect(config).toStrictEqual({ timeout: 60_000 });
  });
});
