import { buildUsersCsv, formatLastAccess } from "../usersCsv";

const base = {
  id: "1",
  name: "Ana",
  surname: "Pérez",
  email: "ana@example.com",
  identityDocument: "12345678",
  status: true,
  role: null,
};

test("formatLastAccess muestra Nunca sin fecha o con fecha inválida", () => {
  expect(formatLastAccess(null)).toBe("Nunca");
  expect(formatLastAccess(undefined)).toBe("Nunca");
  expect(formatLastAccess("no-es-fecha")).toBe("Nunca");
  expect(formatLastAccess("2026-12-02T15:30:00Z")).toMatch(/2026/);
});

test("el CSV lleva BOM, cabecera, estado, rol y último acceso", () => {
  const csv = buildUsersCsv(
    [
      { ...base, lastSignInAt: "2026-12-02T15:30:00Z", phoneNumber: "999" },
      { ...base, id: "2", name: "Luis", status: false },
    ],
    (u) => (u.id === "1" ? "Ventas" : "Sin rol"),
  );
  expect(csv.startsWith("\uFEFFNombre,Apellido,Correo")).toBe(true);
  const lines = csv.slice(1).split("\r\n");
  expect(lines).toHaveLength(3);
  expect(lines[1]).toContain("Activo");
  expect(lines[1]).toContain("Ventas");
  expect(lines[2]).toContain("Inactivo");
  expect(lines[2].endsWith("Nunca")).toBe(true);
});

test("el CSV escapa comillas y comas, y neutraliza fórmulas", () => {
  const csv = buildUsersCsv(
    [{ ...base, name: '=HYPERLINK("x")', surname: "Pérez, Jr" }],
    () => "Rol",
  );
  const row = csv.split("\r\n")[1];
  expect(row).toContain(`"'=HYPERLINK(""x"")"`);
  expect(row).toContain('"Pérez, Jr"');
});
