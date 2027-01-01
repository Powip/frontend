import { catalogRedirectTarget, liveLinks } from "../liveLinks";

// FEAT-33 A12: un solo formato de link para el negocio y para cada asesora o creadora.
const storeId = "1042cd44-14dd-47e3-9503-ce24f6090853";

describe("liveLinks", () => {
  test("without the subdomain DNS: …/live/{tienda} and …/live/{tienda}?a=CÓDIGO", () => {
    const links = liveLinks({ origin: "https://www.powip.tech", slug: "kunca", storeId });
    expect(links.publicUrl).toBe("https://www.powip.tech/live/kunca");
    expect(links.advisorUrl("ana-111111")).toBe("https://www.powip.tech/live/kunca?a=ana-111111");
    expect(links.sellerUrl("ana-111111")).toBe("https://www.powip.tech/live/kunca?v=ana-111111");
    expect(links.displayUrl).toBe("www.powip.tech/live/kunca");
  });

  test("with the subdomain configured: {tienda}.powip.lat/live and ?a=CÓDIGO", () => {
    const links = liveLinks({ origin: "https://www.powip.tech", slug: "kunca", storeId, subdomainBase: "powip.lat" });
    expect(links.publicUrl).toBe("https://kunca.powip.lat/live");
    expect(links.advisorUrl("ana-111111")).toBe("https://kunca.powip.lat/live?a=ana-111111");
    expect(links.displayUrl).toBe("kunca.powip.lat/live");
  });

  test("an app served from powip.lat already uses the subdomain", () => {
    expect(liveLinks({ origin: "https://app.powip.lat", slug: "kunca", storeId }).publicUrl).toBe(
      "https://kunca.powip.lat/live",
    );
  });

  test("a store without a catalog name falls back to its id on the app domain", () => {
    const links = liveLinks({ origin: "https://www.powip.tech", slug: "", storeId, subdomainBase: "powip.lat" });
    expect(links.publicUrl).toBe(`https://www.powip.tech/live/${storeId}`);
  });

  test("codes are escaped and nothing is built without an origin", () => {
    const links = liveLinks({ origin: "https://www.powip.tech", slug: "kunca", storeId });
    expect(links.advisorUrl("a b&c")).toBe("https://www.powip.tech/live/kunca?a=a%20b%26c");
    expect(liveLinks({ origin: "", slug: "kunca", storeId }).publicUrl).toBe("");
  });
  test("L5b: the creators portal and its one-use access link (token in the fragment, never sent to the server)", () => {
    const app = liveLinks({ origin: "https://www.powip.tech", slug: "kunca", storeId });
    expect(app.portalUrl).toBe("https://www.powip.tech/vendedor/kunca");
    expect(app.portalAccessUrl("A".repeat(43))).toBe(`https://www.powip.tech/vendedor/kunca#t=${"A".repeat(43)}`);
    const sub = liveLinks({ origin: "https://www.powip.tech", slug: "kunca", storeId, subdomainBase: "powip.lat" });
    expect(sub.portalUrl).toBe("https://kunca.powip.lat/vendedor");
    expect(liveLinks({ origin: "https://www.powip.tech", slug: "", storeId }).portalUrl).toBe("");
  });
});

// Punto 21: /catalogo/{tienda} ya compartido sigue abriendo: pasa al formato único sin cambiar canal ni precio.
describe("catalogRedirectTarget", () => {
  test("without a code: /live/{tienda}?canal=link (POWIP Link, normal price)", () => {
    expect(catalogRedirectTarget({ slug: "kunca", query: {} })).toBe("/live/kunca?canal=link");
  });
  test("with a code: /live/{tienda}?a=CÓDIGO, no extra marker", () => {
    expect(catalogRedirectTarget({ slug: "kunca", query: { a: "ana-111111" } })).toBe("/live/kunca?a=ana-111111");
  });
  test("an empty code counts as no code", () => {
    expect(catalogRedirectTarget({ slug: "kunca", query: { a: "" } })).toBe("/live/kunca?canal=link");
  });
  test("keeps the other params (utm, repeated values)", () => {
    expect(catalogRedirectTarget({ slug: "kunca", query: { utm_source: "ig", x: ["1", "2"] } })).toBe(
      "/live/kunca?utm_source=ig&x=1&x=2&canal=link",
    );
  });
  test("on the store subdomain the path is /live", () => {
    expect(catalogRedirectTarget({ slug: "kunca", query: { a: "ana-111111" }, onStoreSubdomain: true })).toBe(
      "/live?a=ana-111111",
    );
    expect(catalogRedirectTarget({ slug: "kunca", query: {}, onStoreSubdomain: true })).toBe("/live?canal=link");
  });
  test("the slug is encoded", () => {
    expect(catalogRedirectTarget({ slug: "a b", query: {} })).toBe("/live/a%20b?canal=link");
  });
});

// Punto 21: ninguna pantalla del módulo arma enlaces `/catalogo/...`; todo sale de liveLinks.
test("no live screen builds a /catalogo/ link", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require("fs") as typeof import("fs");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const path = require("path") as typeof import("path");
  const root = path.join(__dirname, "..");
  const offenders = fs
    .readdirSync(root)
    .filter((f) => /\.tsx?$/.test(f))
    .filter((f) =>
      fs
        .readFileSync(path.join(root, f), "utf8")
        .split("\n")
        .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
        .some((line) => /\/catalogo\/\$\{|["'`]\/catalogo\//.test(line)),
    );
  expect(offenders).toEqual([]);
});
