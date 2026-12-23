import { tokenStore } from "@/lib/tokenStore";

describe("tokenStore.companyId", () => {
  afterEach(() => tokenStore.set(null));

  it("companyId sale del alcance [usuario, empresa] de la sesión", () => {
    tokenStore.set("tok", JSON.stringify(["u-1", "co-1"]));
    expect(tokenStore.companyId()).toBe("co-1");
    tokenStore.set("tok", JSON.stringify(["u-1", null]));
    expect(tokenStore.companyId()).toBeNull();
    tokenStore.set(null);
    expect(tokenStore.companyId()).toBeNull();
    tokenStore.set("tok", "no-es-json");
    expect(tokenStore.companyId()).toBeNull();
  });

  it("un alcance con forma inesperada no da empresa", () => {
    tokenStore.set("tok", JSON.stringify(["u-1", ""]));
    expect(tokenStore.companyId()).toBeNull();
    tokenStore.set("tok", JSON.stringify(["u-1", 42]));
    expect(tokenStore.companyId()).toBeNull();
    tokenStore.set("tok", JSON.stringify(["u-1"]));
    expect(tokenStore.companyId()).toBeNull();
    tokenStore.set("tok", JSON.stringify({ 1: "co-1" }));
    expect(tokenStore.companyId()).toBeNull();
    tokenStore.set("tok", "null");
    expect(tokenStore.companyId()).toBeNull();
    tokenStore.set("tok");
    expect(tokenStore.companyId()).toBeNull();
  });
});
