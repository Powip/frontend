import { buildPeopleIndex, personLabel } from "../useCrmPeople";

describe("CRM v19 U.10: nombre de la persona", () => {
  const index = buildPeopleIndex([
    { id: "u1", name: "Anthuane", surname: "Diaz", email: "anthuane@kunca.pe" },
    { id: "u2", name: "Lesly", surname: null, email: "Lesly@Kunca.pe" },
    { id: "u3", name: null, surname: null, email: "sin@nombre.pe" },
  ]);

  it("usa el nombre de Usuarios y roles por id", () => {
    expect(personLabel(index, "u1", "anthuane@kunca.pe")).toBe("Anthuane Diaz");
  });

  it("si solo hay correo guardado, lo busca por correo", () => {
    expect(personLabel(index, "otro", "lesly@kunca.pe")).toBe("Lesly");
  });

  it("sin nombre conocido: la parte antes de la @, o lo guardado", () => {
    expect(personLabel(index, "u3", "sin@nombre.pe")).toBe("sin");
    expect(personLabel(index, null, "Rosa")).toBe("Rosa");
    expect(personLabel(null, null, null)).toBe("");
  });
});
