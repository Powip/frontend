import axiosAuth from "@/lib/axiosAuth";
import { linkShopifyApp } from "../shopifyService";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { post: jest.fn() } }));

const CODE = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCdE";

describe("linkShopifyApp", () => {
  it("manda con la sesión solo code, storeId e inventoryId y devuelve lo vinculado", async () => {
    const linked = { shopUrl: "uno.myshopify.com", storeId: "store-a", inventoryId: "wh-1" };
    jest.mocked(axiosAuth.post).mockResolvedValue({ data: linked });

    // Un campo de más no debe viajar: el backend lo rechazaría.
    const input = { code: CODE, storeId: "store-a", inventoryId: "wh-1", extra: "no" } as Parameters<typeof linkShopifyApp>[0];
    await expect(linkShopifyApp(input)).resolves.toEqual(linked);

    expect(axiosAuth.post).toHaveBeenCalledTimes(1);
    const [url, body] = jest.mocked(axiosAuth.post).mock.calls[0];
    expect(url).toMatch(/\/shopify\/app\/link$/);
    expect(body).toStrictEqual({ code: CODE, storeId: "store-a", inventoryId: "wh-1" });
  });
});
