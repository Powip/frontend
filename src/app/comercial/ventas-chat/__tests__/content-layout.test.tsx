import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import VentasChatLayout from "@/app/comercial/ventas-chat/layout";
import GuionView from "@/components/ventas-chat/GuionView";
import GuionMaterialList from "@/components/ventas-chat/GuionMaterialList";
import ObjecionesView from "@/components/ventas-chat/ObjecionesView";
import * as content from "@/services/crmContentService";
import * as plan from "@/services/crmPlanService";

let mockRole = "ADMIN";
let mockPath = "/comercial/ventas-chat/bandeja";
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: { accessToken: "t", user: { id: "u1", name: "Jairo", role: mockRole }, company: { id: "co1" } },
  }),
}));
jest.mock("@/config/permissions.config", () => ({
  hasAdminAccess: (role?: string) => role === "ADMIN",
}));
const mockPush = jest.fn();
jest.mock("next/navigation", () => ({
  usePathname: () => mockPath,
  useRouter: () => ({ push: mockPush }),
}));
jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.mock("@/services/crmContentService", () => ({
  ...jest.requireActual("@/services/crmContentService"),
  getScript: jest.fn(),
  getScriptReads: jest.fn(),
  listMaterials: jest.fn(),
  listSheets: jest.fn(),
  listObjections: jest.fn(),
  getObjectionStats: jest.fn(),
}));
jest.mock("@/services/crmPlanService", () => ({
  ...jest.requireActual("@/services/crmPlanService"),
  getCrmAccess: jest.fn(),
}));
const c = content as jest.Mocked<typeof content>;
const p = plan as jest.Mocked<typeof plan>;
const allowed = (over: Partial<plan.CrmAccess> = {}): plan.CrmAccess => ({
  allowed: true, level: "admin", crm: true, pau: true, until: "2026-12-23", source: "subscription", ...over,
});

const wrap = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {ui}
    </QueryClientProvider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockRole = "ADMIN";
  mockPath = "/comercial/ventas-chat/bandeja";
  p.getCrmAccess.mockResolvedValue(allowed());
});

// Las pantallas van en el menú lateral de Powip y, desde la v19 (cap. 5), también en el menú propio
// del CRM a la izquierda; no hay fila de pestañas. En celular (≤900 px, por CSS) queda el selector «Pantalla».
const opciones = async () => {
  const select = await screen.findByRole("combobox", { name: "Pantalla de Ventas por chat" });
  return Array.from((select as HTMLSelectElement).options).map((o) => o.textContent);
};

describe("Ventas por chat · pantallas por rol", () => {
  it("ya no dibuja la fila de pestañas dentro del CRM", async () => {
    wrap(<VentasChatLayout>x</VentasChatLayout>);
    await screen.findByRole("combobox", { name: "Pantalla de Ventas por chat" });
    expect(screen.queryByRole("navigation", { name: "Secciones de Ventas por chat" })).not.toBeInTheDocument();
  });

  it("v19 cap. 5: dibuja el menú propio «Ventas por chat» con la pantalla activa", async () => {
    wrap(<VentasChatLayout>x</VentasChatLayout>);
    const nav = await screen.findByRole("navigation", { name: "Ventas por chat" });
    expect(nav.querySelector('[aria-current="page"]')).toHaveAttribute("href", "/comercial/ventas-chat/bandeja");
  });

  describe("Revisión 3: menú en íconos bajo 1440 px", () => {
    const original = window.matchMedia;
    const setWidth = (narrow: boolean) => {
      window.matchMedia = ((q: string) => ({
        matches: narrow && q.includes("max-width: 1439px"),
        media: q,
        addEventListener: () => {},
        removeEventListener: () => {},
      })) as unknown as typeof window.matchMedia;
    };
    // Vista completa elegida: sin esto, sobre 900 px se abre la enfocada.
    beforeEach(() => localStorage.setItem("crm_mode", "full"));
    afterEach(() => {
      window.matchMedia = original;
      localStorage.removeItem("crm_mode");
    });

    it("en la bandeja, con ventana angosta, el menú va en íconos aunque la vista sea completa", async () => {
      setWidth(true);
      wrap(<VentasChatLayout>x</VentasChatLayout>);
      await screen.findByRole("navigation", { name: "Ventas por chat" });
      expect(screen.getByTestId("crm-side-menu")).toHaveAttribute("data-mode", "focus");
    });

    it("en la bandeja con ventana ancha, o fuera de la bandeja, el menú sigue con texto", async () => {
      setWidth(false);
      const { unmount } = wrap(<VentasChatLayout>x</VentasChatLayout>);
      await screen.findByRole("navigation", { name: "Ventas por chat" });
      expect(screen.getByTestId("crm-side-menu")).toHaveAttribute("data-mode", "full");
      unmount();
      setWidth(true);
      mockPath = "/comercial/ventas-chat/agenda";
      wrap(<VentasChatLayout>x</VentasChatLayout>);
      await screen.findByRole("navigation", { name: "Ventas por chat" });
      expect(screen.getByTestId("crm-side-menu")).toHaveAttribute("data-mode", "full");
    });
  });

  it("el administrador ve todas las pantallas en el selector, como «Grupo · Pantalla»", async () => {
    wrap(<VentasChatLayout>x</VentasChatLayout>);
    expect(await opciones()).toEqual([
      "Hoy · Bandeja",
      "Hoy · Llamadas",
      "Hoy · Agenda",
      "Hoy · Embudo",
      "Hoy · Rompe vistos",
      "Qué vendemos · Productos en venta",
      "Qué vendemos · Guion y material",
      "Qué vendemos · Objeciones y respuestas",
      "Qué vendemos · Ficha de venta",
      "Automático · Seguimientos",
      "Automático · Difusiones",
      "Automático · Pau",
      "Resultados · Equipo",
      "Resultados · Auditoría",
      "Ajustes · Equipo y colas",
      "Ajustes · Ajustes",
    ]);
    expect(screen.getByRole("combobox", { name: "Pantalla de Ventas por chat" })).toHaveValue("/comercial/ventas-chat/bandeja");
  });

  it("quien no es administrador no ve las pantallas adminOnly, pero sí las demás", async () => {
    mockRole = "VENTAS";
    wrap(<VentasChatLayout>x</VentasChatLayout>);
    const labels = await opciones();
    expect(labels).toContain("Hoy · Bandeja");
    expect(labels).toContain("Qué vendemos · Ficha de venta");
    // «Productos en venta» la ve todo el equipo; solo la cambia supervisora o administradora.
    expect(labels).toContain("Qué vendemos · Productos en venta");
    // La vendedora entra a «Guion y material» para ver y agregar material de venta.
    expect(labels).toContain("Qué vendemos · Guion y material");
    for (const label of ["Objeciones y respuestas", "Equipo", "Auditoría", "Equipo y colas", "Ajustes"]) {
      expect(labels.some((l) => l?.endsWith(` · ${label}`))).toBe(false);
    }
  });

  it("elegir una pantalla navega a su ruta", async () => {
    wrap(<VentasChatLayout>x</VentasChatLayout>);
    const select = await screen.findByRole("combobox", { name: "Pantalla de Ventas por chat" });
    fireEvent.change(select, { target: { value: "/comercial/ventas-chat/agenda" } });
    expect(mockPush).toHaveBeenCalledWith("/comercial/ventas-chat/agenda");
  });
});

describe("Ventas por chat · acceso y pago", () => {
  it("sin pago: muestra la pantalla de pago con enlace a Mi plan y no el contenido", async () => {
    p.getCrmAccess.mockResolvedValue(allowed({ allowed: false, reason: "not_paid", crm: false, pau: false, level: null }));
    wrap(<VentasChatLayout>contenido</VentasChatLayout>);
    const wall = await screen.findByTestId("crm-paywall");
    expect(wall).toHaveAttribute("data-reason", "not_paid");
    expect(screen.getByRole("link", { name: "Ver planes y pagar" })).toHaveAttribute("href", "/configuracion/plan");
    expect(screen.queryByText("contenido")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Pantalla de Ventas por chat" })).not.toBeInTheDocument();
  });

  it("correo no permitido: bloqueado sin ofrecer pago", async () => {
    p.getCrmAccess.mockResolvedValue(allowed({ allowed: false, reason: "email", crm: false, pau: false }));
    wrap(<VentasChatLayout>contenido</VentasChatLayout>);
    expect(await screen.findByTestId("crm-paywall")).toHaveAttribute("data-reason", "email");
    expect(screen.queryByRole("link", { name: "Ver planes y pagar" })).not.toBeInTheDocument();
    expect(screen.queryByText("contenido")).not.toBeInTheDocument();
  });

  it("si la consulta falla, el CRM queda cerrado", async () => {
    p.getCrmAccess.mockRejectedValue(new Error("down"));
    wrap(<VentasChatLayout>contenido</VentasChatLayout>);
    expect(await screen.findByText("No pudimos confirmar tu plan")).toBeInTheDocument();
    expect(screen.queryByText("contenido")).not.toBeInTheDocument();
  });

  it("solo CRM: sin pestaña Pau y la ruta de Pau enseña cómo agregarlo", async () => {
    p.getCrmAccess.mockResolvedValue(allowed({ pau: false }));
    mockPath = "/comercial/ventas-chat/pau";
    wrap(<VentasChatLayout>pantalla de pau</VentasChatLayout>);
    expect(await screen.findByTestId("pau-paywall")).toBeInTheDocument();
    const select = screen.getByRole("combobox", { name: "Pantalla de Ventas por chat" });
    expect(Array.from((select as HTMLSelectElement).options).map((o) => o.textContent)).not.toContain("Automático · Pau");
    expect(screen.queryByText("pantalla de pau")).not.toBeInTheDocument();
  });
});

describe("Páginas adminOnly por URL", () => {
  it("Guion: la vendedora ve el material de venta, sin editar el guion ni leer sus datos", async () => {
    mockRole = "VENTAS";
    c.listSheets.mockResolvedValue([{ id: "s1", name: "Polo Aura", storeId: null, materials: [] }] as never);
    wrap(<GuionView />);
    expect(screen.getByRole("note")).toHaveTextContent(/El guion lo edita la administradora/);
    expect(await screen.findByRole("combobox", { name: "Producto del material" })).toBeInTheDocument();
    expect(screen.queryByText(/Solo un administrador puede ver esta sección/)).not.toBeInTheDocument();
    expect(c.getScript).not.toHaveBeenCalled();
    expect(c.getScriptReads).not.toHaveBeenCalled();
  });

  it("Objeciones: un no administrador ve el aviso y no se llama a la API", () => {
    mockRole = "VENTAS";
    wrap(<ObjecionesView />);
    expect(screen.getByText(/Solo un administrador puede ver esta sección/)).toBeInTheDocument();
    expect(c.listObjections).not.toHaveBeenCalled();
    expect(c.getObjectionStats).not.toHaveBeenCalled();
  });
});

describe("Material de la vendedora", () => {
  const item = (id: string, addedById: string | null) => ({
    id, sheetId: "s1", kind: "photo" as const, title: `Foto ${id}`, url: `https://x.pe/${id}.jpg`, position: 0, addedById,
  });

  it("agrega a un producto y solo edita o quita lo que ella agregó; no reordena", () => {
    mockRole = "VENTAS";
    wrap(<GuionMaterialList sheetId="s1" label="Material" items={[item("a", "u1"), item("b", "u9"), item("c", null)]} />);
    expect(screen.getByRole("button", { name: "Subir desde la PC" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Editar Foto a" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Eliminar Foto a" })).toBeInTheDocument();
    expect(screen.getByText("Agregado por ti")).toBeInTheDocument();
    for (const t of ["Foto b", "Foto c"]) {
      expect(screen.queryByRole("button", { name: `Editar ${t}` })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: `Eliminar ${t}` })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("button", { name: /^Subir Foto/ })).not.toBeInTheDocument();
  });

  it("no agrega métodos de pago ni material general", () => {
    mockRole = "VENTAS";
    wrap(<GuionMaterialList payment label="Métodos de pago" items={[]} />);
    expect(screen.queryByRole("button", { name: "Subir desde la PC" })).not.toBeInTheDocument();
    expect(screen.queryByText(/O pega un enlace/)).not.toBeInTheDocument();
  });

  it("la administradora edita, quita y reordena todo", () => {
    wrap(<GuionMaterialList sheetId="s1" label="Material" items={[item("a", "u9"), item("b", null)]} />);
    expect(screen.getByRole("button", { name: "Editar Foto a" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Eliminar Foto b" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bajar Foto a" })).toBeInTheDocument();
  });
});
