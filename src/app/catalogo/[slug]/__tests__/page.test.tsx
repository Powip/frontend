import { redirect } from "next/navigation";
import Page from "../page";

// Punto 21: el link viejo /catalogo/{tienda} pasa siempre al enlace único /live/{tienda}; sin código de asesora conserva el canal POWIP Link.
jest.mock("next/navigation", () => ({ redirect: jest.fn(() => { throw new Error("NEXT_REDIRECT"); }) }));
let host = "www.powip.lat";
jest.mock("next/headers", () => ({ headers: async () => ({ get: () => host }) }));

beforeEach(() => { jest.clearAllMocks(); host = "www.powip.lat"; });

const call = (slug: string, query: Record<string, string | string[]>) =>
  Page({ params: Promise.resolve({ slug }), searchParams: Promise.resolve(query) });

test("an advisor link moves to /live/{tienda}?a=CÓDIGO keeping the rest of the query", async () => {
  await expect(call("kunca", { a: "ana-111111", utm_source: "tiktok" })).rejects.toThrow("NEXT_REDIRECT");
  expect(redirect).toHaveBeenCalledWith("/live/kunca?a=ana-111111&utm_source=tiktok");
});

test("an old link without a code moves to /live/{tienda}?canal=link: same POWIP Link channel and normal price", async () => {
  await expect(call("kunca", {})).rejects.toThrow("NEXT_REDIRECT");
  expect(redirect).toHaveBeenCalledWith("/live/kunca?canal=link");
});

test("on the store's own subdomain the target is /live (the middleware adds the store)", async () => {
  host = "kunca.powip.lat";
  await expect(call("kunca", {})).rejects.toThrow("NEXT_REDIRECT");
  expect(redirect).toHaveBeenCalledWith("/live?canal=link");
});
