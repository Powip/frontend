/**
 * Tests: buscarEnPanel (FEAT-37 T6-1) — la búsqueda global de la barra superior: empresas, usuarios y leads, sin
 * distinguir mayúsculas ni tildes, con un máximo de 8 resultados y el total de lo que coincidió. Datos inventados.
 */
import type { InsightsRow, UserSummary } from "../types";
import { buscarEnPanel } from "../buscador";

const fila = (key: string, name: string, cuit: string | null = null): InsightsRow =>
  ({ key, name, company: cuit === undefined ? null : { id: key, name, userId: null, cuit, createdAt: null } }) as unknown as InsightsRow;

const usuario = (id: string, name: string | null, surname: string | null, email: string): UserSummary => ({
  id,
  name,
  surname,
  email,
  phoneNumber: null,
  companyId: null,
  roleName: "VENTAS",
  status: true,
  createdAt: null,
  lastSignInAt: null,
});

const filas = [fila("c1", "Kunca", "20601234567"), fila("c2", "Livii", null), fila("c3", "José Store", "20609999999")];
const usuarios = [usuario("u1", "Ana", "Pérez", "ana@ejemplo.pe"), usuario("u2", null, null, "sin.nombre@ejemplo.pe")];
const leads = [
  { id: "l1", nombre: "Marta Quispe", empresa: "Quispe SAC", email: "marta@quispe.pe" },
  { id: "l2", nombre: "Pedro Soto", empresa: null, email: "pedro@soto.pe" },
];

describe("buscarEnPanel", () => {
  it("encuentra una empresa por una parte de su nombre", () => {
    const { total, resultados } = buscarEnPanel("kun", { filas });

    expect(total).toBe(1);
    expect(resultados).toEqual([
      { id: "empresa:c1", tipo: "Empresa", titulo: "Kunca", detalle: "20601234567", href: "/superadmin/clientes?ficha=c1" },
    ]);
  });

  it("encuentra una empresa por su RUC", () => {
    const { resultados } = buscarEnPanel("2060", { filas });

    expect(resultados.map((r) => r.titulo)).toEqual(["Kunca", "José Store"]);
  });

  it("una empresa sin RUC dice «Sin RUC»", () => {
    const { resultados } = buscarEnPanel("livii", { filas });

    expect(resultados[0].detalle).toBe("Sin RUC");
  });

  it("no distingue tildes ni mayúsculas", () => {
    expect(buscarEnPanel("jose", { filas }).resultados.map((r) => r.titulo)).toEqual(["José Store"]);
    expect(buscarEnPanel("JOSÉ", { filas }).resultados.map((r) => r.titulo)).toEqual(["José Store"]);
    expect(buscarEnPanel("perez", { usuarios }).resultados.map((r) => r.detalle)).toEqual(["ana@ejemplo.pe"]);
  });

  it("el enlace de una empresa escapa su clave (las filas sin empresa son «user:<id>»)", () => {
    const { resultados } = buscarEnPanel("dueño", { filas: [fila("user:9/x", "Dueño solo")] });

    expect(resultados[0].href).toBe("/superadmin/clientes?ficha=user%3A9%2Fx");
  });

  it("encuentra un usuario por nombre o por correo y lo lleva a Usuarios con el correo", () => {
    expect(buscarEnPanel("ana p", { usuarios }).resultados).toEqual([
      {
        id: "usuario:u1",
        tipo: "Usuario",
        titulo: "Ana Pérez",
        detalle: "ana@ejemplo.pe",
        href: "/superadmin/usuarios?buscar=ana%40ejemplo.pe",
      },
    ]);
    expect(buscarEnPanel("sin.nombre", { usuarios }).resultados).toEqual([
      {
        id: "usuario:u2",
        tipo: "Usuario",
        titulo: "sin.nombre@ejemplo.pe",
        detalle: "sin.nombre@ejemplo.pe",
        href: "/superadmin/usuarios?buscar=sin.nombre%40ejemplo.pe",
      },
    ]);
  });

  it("encuentra un lead por nombre, empresa o correo y lo lleva al CRM con su nombre", () => {
    expect(buscarEnPanel("marta", { leads }).resultados).toEqual([
      { id: "lead:l1", tipo: "Lead", titulo: "Marta Quispe", detalle: "Quispe SAC", href: "/superadmin/crm?buscar=Marta%20Quispe" },
    ]);
    expect(buscarEnPanel("quispe sac", { leads }).resultados.map((r) => r.titulo)).toEqual(["Marta Quispe"]);
    // Sin empresa, el detalle es el correo.
    expect(buscarEnPanel("soto.pe", { leads }).resultados).toEqual([
      { id: "lead:l2", tipo: "Lead", titulo: "Pedro Soto", detalle: "pedro@soto.pe", href: "/superadmin/crm?buscar=Pedro%20Soto" },
    ]);
  });

  // T6-1 (fix 5): la tabla comercial del CRM no muestra los leads en `pago_recibido` (pasan a Activación).
  it("un lead en pago_recibido lleva a Altas (Activación) y sigue siendo un «Lead»", () => {
    const { resultados } = buscarEnPanel("marta", { leads: [{ ...leads[0], etapa: "pago_recibido" }] });

    expect(resultados).toEqual([
      { id: "lead:l1", tipo: "Lead", titulo: "Marta Quispe", detalle: "Quispe SAC", href: "/superadmin/altas" },
    ]);
  });

  it("un lead en cualquier otra etapa (o sin etapa) sigue yendo al CRM", () => {
    const { resultados } = buscarEnPanel("quispe", { leads: [{ ...leads[0], etapa: "demo_realizada" }, { ...leads[0], id: "l3" }] });

    expect(resultados.map((r) => r.href)).toEqual(["/superadmin/crm?buscar=Marta%20Quispe", "/superadmin/crm?buscar=Marta%20Quispe"]);
  });

  it("cada resultado trae un id propio: dos leads con el mismo nombre no chocan", () => {
    const { resultados } = buscarEnPanel("marta", {
      leads: [leads[0], { ...leads[0], id: "l9" }],
      filas: [fila("c5", "Marta SAC")],
      usuarios: [usuario("l1", "Marta", null, "marta@ejemplo.pe")],
    });

    const ids = resultados.map((r) => r.id);
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
  });

  it("junta empresas, usuarios y leads en ese orden", () => {
    const { resultados } = buscarEnPanel("pe", {
      filas: [fila("c9", "Pepe SAC")],
      usuarios,
      leads,
    });

    expect(resultados.map((r) => r.tipo)).toEqual(["Empresa", "Usuario", "Usuario", "Lead", "Lead"]);
  });

  it("corta en 8 resultados y el total cuenta todos", () => {
    const muchas = Array.from({ length: 12 }, (_, i) => fila(`c${i}`, `Tienda ${i}`));

    const { total, resultados } = buscarEnPanel("tienda", { filas: muchas });

    expect(total).toBe(12);
    expect(resultados).toHaveLength(8);
    expect(resultados[0].titulo).toBe("Tienda 0");
  });

  it("una búsqueda vacía o de solo espacios no trae nada", () => {
    expect(buscarEnPanel("", { filas })).toEqual({ total: 0, resultados: [] });
    expect(buscarEnPanel("  ", { filas, usuarios, leads })).toEqual({ total: 0, resultados: [] });
  });

  it("recorta los espacios de la búsqueda", () => {
    expect(buscarEnPanel("  kun  ", { filas }).total).toBe(1);
  });

  it("fuentes que no llegaron (undefined) no rompen: busca en lo que haya", () => {
    expect(buscarEnPanel("x", {})).toEqual({ total: 0, resultados: [] });
    expect(buscarEnPanel("x", { filas: undefined, usuarios: undefined, leads: undefined })).toEqual({ total: 0, resultados: [] });
    expect(buscarEnPanel("kun", { filas, usuarios: undefined, leads: undefined }).total).toBe(1);
  });

  it("tolera campos nulos en los datos", () => {
    const rara = { key: "c0", name: null, company: null } as unknown as InsightsRow;

    expect(() => buscarEnPanel("a", { filas: [rara], leads: [{ id: "l", nombre: "A", empresa: undefined, email: null }] })).not.toThrow();
  });
});
