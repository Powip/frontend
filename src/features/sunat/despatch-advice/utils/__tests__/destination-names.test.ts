import { greDestinationNames } from "../destination-names";

const found = (department: string, province: string, district: string) => ({ department, province, district, fromText: true });

describe("greDestinationNames", () => {
  it("leaves a Powip address as written", () => {
    expect(greDestinationNames("Lima", "Lima", "Miraflores")).toEqual({ department: "Lima", province: "Lima", district: "Miraflores" });
    expect(greDestinationNames("Lima", "Lima", "Lima")).toEqual({ department: "Lima", province: "Lima", district: "Lima" });
  });

  it.each([
    ["Lima", "Lima (provincia)", "Casa Santa Anita Santa Anita", found("Lima", "Lima", "Santa Anita")],
    ["Lima", "Lima (provincia)", "Dpto 302, Miraflores", found("Lima", "Lima", "Miraflores")],
    ["Lima", "Lima (provincia)", "surco", found("Lima", "Lima", "Santiago De Surco")],
    ["Lima", "Lima (provincia)", "Dpto 5 San Juan de Lurigancho", found("Lima", "Lima", "San Juan De Lurigancho")],
    ["Miraflores", "Lima (provincia)", "Dpto 301", found("Lima", "Lima", "Miraflores")],
    ["Amarilis", "Huánuco", "frente a la plaza", { department: "Huanuco", province: "Huanuco", district: "Amarilis", fromText: true }],
    ["Arequipa", "Arequipa", "Cayma", { department: "Arequipa", province: "Arequipa", district: "Cayma" }],
  ])("reads %s / %s / %s", (city, province, district, expected) => {
    expect(greDestinationNames(city, province, district)).toEqual(expected);
  });

  it.each([
    ["Av. San Luis"], // a street, not the district
    ["Frente al parque de San Isidro"],
    ["Calle Los Olivos, San Borja"], // two districts named
    ["San Borja cruce con Surco"],
    ["San Luis 2do piso"], // the district is not at the end
    ["Casa blanca"],
    ["Lima"], // repeats the city
    [""],
  ])("does not pick a district from «%s»", (district) => {
    expect(greDestinationNames("Lima", "Lima (provincia)", district)).toEqual({ department: "Lima", province: "Lima", district });
  });

  it("does not guess the province of Lima region", () => {
    expect(greDestinationNames("Lima", "Lima (departamento)", "San Luis 2")).toEqual({ department: "Lima", province: "", district: "San Luis 2" });
  });

  it("does not pick another province for a district that also exists in Lima Metropolitana", () => {
    expect(greDestinationNames("Lima", "Lima (departamento)", "Miraflores")).toEqual({ department: "Lima", province: "", district: "Miraflores" });
  });

  // Pedidos importados después de ordenar la dirección en ms-ventas: lo que no se supo queda vacío.
  it.each([
    ["Lima", "Lima", ""],
    ["Lima", "", ""],
    ["Huanuco", "Huanuco", "Amarilis"],
    ["Callao", "Callao", "Bellavista"],
    ["", "", ""],
  ])("leaves the stored shape %s / %s / %s as written", (department, province, district) => {
    expect(greDestinationNames(department, province, district)).toEqual({ department, province, district });
  });

  it("sends Chosica to SUNAT as its district, Lurigancho", () => {
    expect(greDestinationNames("Lima", "Lima", "Chosica")).toMatchObject({
      department: "Lima",
      province: "Lima",
      district: "Lurigancho",
    });
  });

  it("keeps an unknown address as written", () => {
    expect(greDestinationNames("Springfield", "Ohio", "Centro")).toEqual({ department: "Springfield", province: "Ohio", district: "Centro" });
  });
});
