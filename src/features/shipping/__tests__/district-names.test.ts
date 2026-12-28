import { isChosicaName } from "../district-names";

describe("Chosica = distrito de Lurigancho", () => {
  it("reconoce sus nombres y no confunde San Juan de Lurigancho", () => {
    for (const name of ["Lurigancho", "CHOSICA", " Lurigancho - Chosica ", "Lurigancho (Chosica)"]) expect(isChosicaName(name)).toBe(true);
    for (const name of ["San Juan de Lurigancho", "SJL", "", null]) expect(isChosicaName(name)).toBe(false);
  });
});
