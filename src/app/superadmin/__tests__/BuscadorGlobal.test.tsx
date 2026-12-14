/**
 * Tests: BuscadorGlobal (FEAT-37 T6-1) — la caja de la barra superior: busca empresas, usuarios y leads, ⌘K / Ctrl+K la
 * enfoca, Escape la cierra y limpia, y con fuentes caídas o sin llegar no rompe. Datos inventados.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { InsightsRow, UserSummary } from "@/lib/superadmin/types";
import { BuscadorGlobal } from "../_components/armazon/BuscadorGlobal";

const mockPush = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { accessToken: "token-de-prueba" } }) }));

const mockHooks: Record<string, unknown> = {};
jest.mock("@/hooks/useSuperadminData", () => ({
  useAdminInsights: () => mockHooks.insights,
  useUsersSummary: () => mockHooks.usuarios,
}));
/** Lo que `useLeads` recibió en cada render: `undefined` mientras la caja no tuvo foco. */
const mockTokensDeLeads: (string | undefined)[] = [];
jest.mock("@/hooks/useLeads", () => ({
  useLeads: (token?: string) => {
    mockTokensDeLeads.push(token);
    return { data: token ? mockHooks.leads : undefined, isError: !!token && !!mockHooks.leadsError };
  },
}));

const fila = (key: string, name: string, cuit: string | null): InsightsRow =>
  ({ key, name, company: { id: key, name, userId: null, cuit, createdAt: null } }) as unknown as InsightsRow;
const usuario = (id: string, name: string, surname: string, email: string): UserSummary => ({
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

beforeEach(() => {
  mockPush.mockClear();
  mockTokensDeLeads.length = 0;
  mockHooks.insights = { data: { rows: [fila("c1", "Kunca", "20601234567"), fila("c2", "Livii", null)] }, isError: false };
  mockHooks.usuarios = { data: [usuario("u1", "Ana", "Pérez", "ana@ejemplo.pe")] };
  mockHooks.leads = [{ id: "l1", contact_name: "Marta Quispe", business_name: "Quispe SAC", email: "marta@quispe.pe" }];
  delete mockHooks.leadsError;
});

const caja = () => screen.getByLabelText("Buscar en el panel") as HTMLInputElement;
const escribir = (texto: string) => {
  fireEvent.focus(caja());
  fireEvent.change(caja(), { target: { value: texto } });
};

it("escribir «kun» muestra «Kunca · Empresa» y elegirlo navega a su ficha y cierra", () => {
  render(<BuscadorGlobal />);

  escribir("kun");

  const lista = screen.getByRole("listbox");
  expect(within(lista).getByText("Resultados (1)")).toBeInTheDocument();
  const opcion = within(lista).getByRole("option", { name: /Kunca · Empresa/ });
  expect(opcion).toHaveTextContent("20601234567");
  expect(opcion).toHaveAttribute("href", "/superadmin/clientes?ficha=c1");

  fireEvent.click(opcion);

  expect(mockPush).toHaveBeenCalledWith("/superadmin/clientes?ficha=c1");
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  expect(caja().value).toBe("");
});

it("busca también usuarios y leads, y los lleva a su lista con la búsqueda puesta", () => {
  render(<BuscadorGlobal />);

  escribir("pe");
  fireEvent.click(screen.getByRole("option", { name: /Ana Pérez · Usuario/ }));
  expect(mockPush).toHaveBeenLastCalledWith("/superadmin/usuarios?buscar=ana%40ejemplo.pe");

  escribir("marta");
  fireEvent.click(screen.getByRole("option", { name: /Marta Quispe · Lead/ }));
  expect(mockPush).toHaveBeenLastCalledWith("/superadmin/crm?buscar=Marta%20Quispe");
});

it("los leads se piden recién cuando la caja tuvo foco", () => {
  render(<BuscadorGlobal />);
  expect(mockTokensDeLeads.every((t) => t === undefined)).toBe(true);

  fireEvent.focus(caja());

  expect(mockTokensDeLeads.at(-1)).toBe("token-de-prueba");
});

it("el contador cuenta todo lo que coincidió aunque se vean 8", () => {
  mockHooks.insights = { data: { rows: Array.from({ length: 12 }, (_, i) => fila(`c${i}`, `Tienda ${i}`, null)) } };
  render(<BuscadorGlobal />);

  escribir("tienda");

  expect(screen.getByText("Resultados (12)")).toBeInTheDocument();
  expect(screen.getAllByRole("option")).toHaveLength(8);
});

it("Ctrl+K enfoca la caja, también con ⌘K", () => {
  render(<BuscadorGlobal />);
  expect(caja()).not.toHaveFocus();

  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  expect(caja()).toHaveFocus();

  caja().blur();
  expect(caja()).not.toHaveFocus();
  fireEvent.keyDown(window, { key: "K", metaKey: true });
  expect(caja()).toHaveFocus();
});

it("una «k» sola no enfoca la caja", () => {
  render(<BuscadorGlobal />);

  fireEvent.keyDown(window, { key: "k" });

  expect(caja()).not.toHaveFocus();
});

it("Escape cierra el desplegable y limpia la caja", () => {
  render(<BuscadorGlobal />);
  escribir("kun");
  expect(screen.getByRole("listbox")).toBeInTheDocument();

  fireEvent.keyDown(caja(), { key: "Escape" });

  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  expect(caja().value).toBe("");
});

it("un clic afuera cierra el desplegable sin borrar lo escrito", () => {
  render(<BuscadorGlobal />);
  escribir("kun");

  fireEvent.mouseDown(document.body);

  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  expect(caja().value).toBe("kun");
});

it("con las flechas se recorren los resultados y Enter abre el elegido", () => {
  render(<BuscadorGlobal />);
  escribir("pe");

  fireEvent.keyDown(caja(), { key: "ArrowDown" });
  fireEvent.keyDown(caja(), { key: "ArrowDown" });
  const elegido = screen.getAllByRole("option")[1];
  expect(elegido).toHaveAttribute("aria-selected", "true");
  expect(caja()).toHaveAttribute("aria-activedescendant", elegido.id);
  fireEvent.keyDown(caja(), { key: "Enter" });

  expect(mockPush).toHaveBeenCalledWith(elegido.getAttribute("href"));
});

it("Enter sin elegir abre el primer resultado", () => {
  render(<BuscadorGlobal />);
  escribir("kun");

  fireEvent.keyDown(caja(), { key: "Enter" });

  expect(mockPush).toHaveBeenCalledWith("/superadmin/clientes?ficha=c1");
});

it("sin coincidencias dice «Sin resultados para» con lo escrito", () => {
  render(<BuscadorGlobal />);

  escribir("zzz");

  expect(screen.getByText('Sin resultados para "zzz"')).toBeInTheDocument();
  expect(screen.queryByRole("option")).not.toBeInTheDocument();
});

it("con insights caído y usuarios sin llegar no rompe: «Sin resultados»", () => {
  mockHooks.insights = { data: undefined, isError: true };
  mockHooks.usuarios = { data: undefined };
  mockHooks.leads = undefined;
  render(<BuscadorGlobal />);

  escribir("x");

  expect(screen.getByText('Sin resultados para "x"')).toBeInTheDocument();
});

// T6-1 (fix 3): «Sin resultados» no puede esconder que una fuente no se pudo leer.
describe("«Sin resultados» dice qué fuentes no se leyeron", () => {
  it("lista las que fallaron y las que todavía cargan, sin cambiar el texto de «Sin resultados»", () => {
    mockHooks.insights = { data: undefined, isError: true };
    mockHooks.usuarios = { data: undefined, isError: false };
    mockHooks.leads = undefined;
    render(<BuscadorGlobal />);

    escribir("x");

    expect(screen.getByText('Sin resultados para "x"')).toBeInTheDocument();
    expect(screen.getByText("No se pudieron leer: Empresas")).toBeInTheDocument();
    expect(screen.getByText("Todavía cargando: Usuarios, Leads")).toBeInTheDocument();
  });

  it("junta varias caídas en el orden Empresas, Usuarios, Leads", () => {
    mockHooks.insights = { data: undefined, isError: true };
    mockHooks.usuarios = { data: undefined, isError: true };
    mockHooks.leadsError = true;
    render(<BuscadorGlobal />);

    escribir("x");

    expect(screen.getByText("No se pudieron leer: Empresas, Usuarios, Leads")).toBeInTheDocument();
    expect(screen.queryByText(/Todavía cargando/)).not.toBeInTheDocument();
  });

  it("con todo leído y sin coincidencias no agrega nada", () => {
    render(<BuscadorGlobal />);

    escribir("zzz");

    expect(screen.getByText('Sin resultados para "zzz"')).toBeInTheDocument();
    expect(screen.queryByText(/No se pudieron leer/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Todavía cargando/)).not.toBeInTheDocument();
  });
});

it("busca en lo que haya cuando una fuente no llegó", () => {
  mockHooks.usuarios = { data: undefined };
  render(<BuscadorGlobal />);

  escribir("kun");

  expect(screen.getByRole("option", { name: /Kunca/ })).toBeInTheDocument();
});

it("una caja vacía o con espacios no abre nada", () => {
  render(<BuscadorGlobal />);

  escribir("   ");

  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  expect(screen.queryByText(/Sin resultados/)).not.toBeInTheDocument();
});

// T6-1 (fix 4): el autocompletado del navegador puede mandar un keydown sin `key`.
it("un keydown sin `key` no rompe el atajo", () => {
  const errores = jest.fn();
  window.addEventListener("error", errores);
  render(<BuscadorGlobal />);

  window.dispatchEvent(new Event("keydown"));

  window.removeEventListener("error", errores);
  expect(errores).not.toHaveBeenCalled();
  expect(caja()).not.toHaveFocus();
});

// T6-1 (fix 5): los leads en pago_recibido ya no están en el CRM comercial; y dos leads con el mismo nombre no chocan.
describe("leads", () => {
  it("un lead en pago_recibido lleva a Altas y sigue marcado como Lead", () => {
    mockHooks.leads = [{ id: "l7", contact_name: "Rosa Pagó", business_name: "Pagó SAC", email: "rosa@pago.pe", pipeline_stage: "pago_recibido" }];
    render(<BuscadorGlobal />);

    escribir("rosa");
    const opcion = screen.getByRole("option", { name: /Rosa Pagó · Lead/ });
    expect(opcion).toHaveAttribute("href", "/superadmin/altas");
    fireEvent.click(opcion);

    expect(mockPush).toHaveBeenCalledWith("/superadmin/altas");
  });

  it("dos leads con el mismo nombre se ven como dos opciones, sin avisos de claves repetidas", () => {
    const errores = jest.spyOn(console, "error").mockImplementation(() => undefined);
    mockHooks.leads = [
      { id: "l1", contact_name: "Marta Quispe", business_name: "Quispe SAC", email: "marta@quispe.pe", pipeline_stage: "nuevo" },
      { id: "l2", contact_name: "Marta Quispe", business_name: "Quispe SAC", email: "marta2@quispe.pe", pipeline_stage: "nuevo" },
    ];
    render(<BuscadorGlobal />);

    escribir("marta");

    expect(screen.getAllByRole("option", { name: /Marta Quispe · Lead/ })).toHaveLength(2);
    expect(errores).not.toHaveBeenCalled();
    errores.mockRestore();
  });
});
