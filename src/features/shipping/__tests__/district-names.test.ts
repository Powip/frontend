import { allDistricts } from "../ubigeo";
import { districtLabel, isChosicaName } from "../district-names";

describe("Chosica = distrito de Lurigancho", () => {
  it("se muestra con los dos nombres; los demás quedan igual", () => {
    expect(districtLabel("Lurigancho")).toBe("Lurigancho (Chosica)");
    expect(districtLabel("San Juan De Lurigancho")).toBe("San Juan De Lurigancho");
  });

  it("el catálogo tiene un solo Lurigancho, el de Lima", () => {
    expect(allDistricts().filter((d) => districtLabel(d.district) !== d.district)).toEqual([
      expect.objectContaining({ department: "Lima", province: "Lima", district: "Lurigancho" }),
    ]);
  });

  it("reconoce sus nombres y no confunde San Juan de Lurigancho", () => {
    for (const name of ["Lurigancho", "CHOSICA", " Lurigancho - Chosica ", "Lurigancho (Chosica)"]) expect(isChosicaName(name)).toBe(true);
    for (const name of ["San Juan de Lurigancho", "SJL", "", null]) expect(isChosicaName(name)).toBe(false);
  });
});
