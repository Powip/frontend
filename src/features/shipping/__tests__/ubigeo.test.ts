import { allDistricts, districtKey, districtLocalities, LIMA_GROUPS, regionOf } from "../ubigeo";

describe("catálogo de distritos (igual que ms-courier)", () => {
  it("normaliza tildes, mayúsculas y espacios en la clave del distrito", () => {
    expect(districtKey("Lima", "Lima", "Breña")).toBe("LIMA|LIMA|BRENA");
    expect(districtKey("LIMA", " lima ", "BRENA")).toBe("LIMA|LIMA|BRENA");
  });

  it("ofrece Chosica en Lima y la cuenta como Lurigancho para zonas y tarifas", () => {
    expect(districtLocalities("Lima", "Lima")).toEqual(["Chosica"]);
    expect(districtLocalities("Junín", "Huancayo")).toEqual([]);
    expect(districtKey("Lima", "Lima", "Chosica")).toBe("LIMA|LIMA|LURIGANCHO");
    expect(districtKey("Lima", "Lima", "Lurigancho-Chosica")).toBe("LIMA|LIMA|LURIGANCHO");
    expect(districtKey("Junín", "Huancayo", "Chosica")).toBe("JUNIN|HUANCAYO|CHOSICA");
  });

  it("trata la Provincia Constitucional del Callao como Callao", () => {
    expect(districtKey("Prov. Const. del Callao", "Callao", "Bellavista")).toBe("CALLAO|CALLAO|BELLAVISTA");
    expect(districtKey("Callao", "Prov. Const. del Callao", "Bellavista")).toBe("CALLAO|CALLAO|BELLAVISTA");
  });

  it("separa Lima Metropolitana, Callao y Provincia", () => {
    expect(regionOf("Lima", "Lima")).toBe("LIMA");
    expect(regionOf("Lima", "Huaral")).toBe("PROVINCIA");
    expect(regionOf("Callao", "Callao")).toBe("CALLAO");
    expect(regionOf("Prov. Const. del Callao", "Callao")).toBe("CALLAO");
    expect(regionOf("Arequipa", "Arequipa")).toBe("PROVINCIA");
  });

  it("lista los 1892 distritos con sus nombres originales", () => {
    const all = allDistricts();
    expect(all).toHaveLength(1892);
    expect(all).toContainEqual({ key: "AMAZONAS|LUYA|LUYA", department: "Amazonas", province: "Luya", district: "Luya" });
  });

  it("cada distrito de los grupos de Lima está en el catálogo, sin repetir", () => {
    const keys = new Set(allDistricts().map((d) => d.key));
    const grouped = Object.values(LIMA_GROUPS).flat();
    for (const key of grouped) expect(keys.has(key)).toBe(true);
    expect(LIMA_GROUPS.LIMA_NORTE).toContain("LIMA|LIMA|COMAS");
    expect(LIMA_GROUPS.CALLAO).toContain("CALLAO|CALLAO|BELLAVISTA");
    expect(new Set(grouped).size).toBe(grouped.length);
  });
});
