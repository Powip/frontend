import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { AdvertisingModuleShell } from "../../AdvertisingModuleShell";
import { useAdvertisingStoreFilter } from "../../AdvertisingStoreFilterContext";

let mockPath = "/publicidad";
let mockCanView = true;
let mockLoading = false;
let mockError: unknown = null;
const mockCompany = {
  id: "company",
  stores: [
    { id: "store", name: "Tienda" },
    { id: "other", name: "Otra tienda" },
  ],
};
let mockAuth: { user: { id: string }; accessToken: string; company: typeof mockCompany } | null = {
  user: { id: "actor" },
  accessToken: "token",
  company: mockCompany,
};
const mockReplace = jest.fn();
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
}));
jest.mock("next/navigation", () => ({
  usePathname: () => mockPath,
  useRouter: () => ({ replace: mockReplace }),
}));
jest.mock("@/components/header/Header", () => ({
  __esModule: true,
  default: () => (
    <header>
      <select aria-label="Tienda global" />
      <button>Administrar Tiendas</button>
    </header>
  ),
}));
jest.mock("@/components/dashboard/PeriodSelector", () => ({
  PeriodSelector: () => <button>Calendario POWIP</button>,
}));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: mockAuth,
    selectedStoreId: "store",
    loading: false,
  }),
}));
jest.mock("../context", () => ({
  useAdsQuery: () => ({ data: { accounts: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "Cuenta local" }] } }),
  AdvertisingV22Provider: ({ children }: { children: React.ReactNode }) => children,
  useAdsV22: () => ({
    settings: { capabilities: { view: mockCanView } },
    loading: mockLoading,
    error: mockError,
    reload: jest.fn(),
  }),
}));
describe("Publicidad navigation and access", () => {
  beforeEach(() => {
    mockCanView = true;
    mockLoading = false;
    mockError = null;
    mockAuth = { user: { id: "actor" }, accessToken: "token", company: mockCompany };
    mockPath = "/publicidad";
    window.history.replaceState({}, "", "/publicidad?from=2026-10-01&to=2026-10-31");
  });
  it("defaults to the whole business without inheriting the global Sales store", () => {
    render(
      <AdvertisingModuleShell>
        <p>Números</p>
      </AdvertisingModuleShell>,
    );
    expect(
      screen.getByRole("navigation", { name: "Secciones de publicidad" }).querySelectorAll("a"),
    ).toHaveLength(4);
    for (const name of ["Mis números", "Anuncios", "Pruebas", "Configuración"])
      expect(screen.getByRole("link", { name })).toBeInTheDocument();
    expect(screen.getByText("Números")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Tienda global" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Tienda" })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Negocio" })).toHaveValue("all");
    expect(screen.getByRole("link", { name: "Anuncios" })).toHaveAttribute(
      "href",
      "/publicidad/anuncios?from=2026-10-01&to=2026-10-31&storeId=all",
    );
    expect(new URLSearchParams(window.location.search).get("storeId")).toBe("all");
  });
  it("keeps the open view when access is re-verified in the background", () => {
    mockPath = "/publicidad/anuncios";
    function Filters() {
      const [level, setLevel] = useState("ad");
      return (
        <select aria-label="Ver por" value={level} onChange={(event) => setLevel(event.target.value)}>
          <option value="ad">Anuncio</option>
          <option value="adset">Conjunto</option>
        </select>
      );
    }
    const tree = () => (
      <AdvertisingModuleShell>
        <Filters />
      </AdvertisingModuleShell>
    );
    const ui = render(tree());
    fireEvent.change(screen.getByRole("combobox", { name: "Ver por" }), { target: { value: "adset" } });
    mockLoading = true;
    ui.rerender(tree());
    expect(screen.getByLabelText("Cargando acceso a publicidad")).toBeInTheDocument();
    mockLoading = false;
    ui.rerender(tree());
    expect(screen.getByRole("combobox", { name: "Ver por" })).toHaveValue("adset");
  });
  describe("background re-verification never shows more than the verified access", () => {
    function Filters() {
      const [level, setLevel] = useState("ad");
      return (
        <select aria-label="Ver por" value={level} onChange={(event) => setLevel(event.target.value)}>
          <option value="ad">Anuncio</option>
          <option value="adset">Conjunto</option>
        </select>
      );
    }
    const tree = () => (
      <AdvertisingModuleShell>
        <Filters />
        <p>Ganancia confidencial</p>
      </AdvertisingModuleShell>
    );
    function openThenRecheck() {
      mockPath = "/publicidad/anuncios";
      const ui = render(tree());
      fireEvent.change(screen.getByRole("combobox", { name: "Ver por" }), { target: { value: "adset" } });
      mockLoading = true;
      ui.rerender(tree());
      expect(screen.getByText("Ganancia confidencial")).not.toBeVisible();
      return ui;
    }
    it("removes the protected content when the re-check withdraws the permission", () => {
      const ui = openThenRecheck();
      mockLoading = false;
      mockCanView = false;
      ui.rerender(tree());
      expect(screen.queryByText("Ganancia confidencial")).not.toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent("Tu rol no tiene acceso a Publicidad");
    });
    it("removes the protected content when the re-check fails", () => {
      const ui = openThenRecheck();
      mockLoading = false;
      mockError = new Error("La sesión ya no es válida");
      ui.rerender(tree());
      expect(screen.queryByText("Ganancia confidencial")).not.toBeInTheDocument();
      expect(screen.queryByRole("combobox", { name: "Ver por" })).not.toBeInTheDocument();
    });
    it.each([
      ["another user", () => ({ ...mockAuth!, user: { id: "other-actor" }, accessToken: "token-2" })],
      ["another company", () => ({ ...mockAuth!, company: { ...mockCompany, id: "company-2" }, accessToken: "token-2" })],
    ])("does not carry the open view over to %s", (_label, next) => {
      const ui = openThenRecheck();
      mockAuth = next();
      ui.rerender(tree());
      expect(screen.queryByText("Ganancia confidencial")).not.toBeInTheDocument();
      mockLoading = false;
      ui.rerender(tree());
      expect(screen.getByRole("combobox", { name: "Ver por" })).toHaveValue("ad");
    });
    it("unmounts everything and goes to login when the session ends during the re-check", () => {
      const ui = openThenRecheck();
      mockAuth = null;
      ui.rerender(tree());
      expect(screen.queryByText("Ganancia confidencial")).not.toBeInTheDocument();
      expect(mockReplace).toHaveBeenCalledWith("/login");
    });
  });
  it("hides the period on tests and never renders protected children without view permission", async () => {
    mockPath = "/publicidad/pruebas";
    mockCanView = false;
    render(
      <AdvertisingModuleShell>
        <p>Ganancia confidencial</p>
      </AdvertisingModuleShell>,
    );
    expect(screen.queryByRole("button", { name: "Calendario POWIP" })).not.toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Tu rol no tiene acceso a Publicidad",
    );
    expect(screen.queryByText("Ganancia confidencial")).not.toBeInTheDocument();
  });
  it.each(["/publicidad", "/publicidad/anuncios", "/publicidad/configuracion"])(
    "uses the explicit business selection and preserves period and section on %s",
    (path) => {
      mockPath = path;
      render(
        <AdvertisingModuleShell>
          <p>Contenido</p>
        </AdvertisingModuleShell>,
      );
      expect(screen.queryByRole("button", { name: "Administrar Tiendas" })).not.toBeInTheDocument();
      expect(screen.queryByRole("combobox", { name: "Tienda global" })).not.toBeInTheDocument();
      expect(screen.getAllByRole("combobox")).toHaveLength(2);
      expect(screen.getByRole("combobox", { name: "Negocio" })).toHaveValue("all");
      fireEvent.change(screen.getByRole("combobox", { name: "Negocio" }), { target: { value: "store" } });
      expect(screen.getByRole("link", { name: "Anuncios" })).toHaveAttribute(
        "href", "/publicidad/anuncios?from=2026-10-01&to=2026-10-31&storeId=store",
      );
      act(() => {
        window.history.replaceState({}, "", `${path}?storeId=other&from=2026-10-01&to=2026-10-31&section=sales-costs`);
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      expect(new URLSearchParams(window.location.search).get("storeId")).toBe("other");
      expect(new URLSearchParams(window.location.search).get("section")).toBe("sales-costs");
      expect(screen.getByRole("link", { name: "Configuración" })).toHaveAttribute(
        "href",
        "/publicidad/configuracion?from=2026-10-01&to=2026-10-31&storeId=other",
      );
    },
  );
  it("shows the selected period control in Configuration", () => {
    mockPath = "/publicidad/configuracion";
    render(<AdvertisingModuleShell><p>Configuración</p></AdvertisingModuleShell>);
    expect(screen.getByRole("button", { name: "Calendario POWIP" })).toBeInTheDocument();
    expect(screen.getByText(/Datos al/)).toHaveTextContent(/oct/);
  });
  it("clears a selected review when the business changes while preserving the section and dates", () => {
    mockPath = "/publicidad/configuracion";
    window.history.replaceState({}, "", "/publicidad/configuracion?section=sales-costs&from=2026-10-01&to=2026-10-31");
    render(<AdvertisingModuleShell><ReviewSelection /></AdvertisingModuleShell>);
    fireEvent.click(screen.getByRole("button", { name: "Abrir pedido" }));
    expect(screen.getByText("Pedido seleccionado")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Negocio" }), { target: { value: "other" } });
    expect(screen.queryByText("Pedido seleccionado")).not.toBeInTheDocument();
    expect(Object.fromEntries(new URLSearchParams(window.location.search))).toEqual({
      section: "sales-costs", from: "2026-10-01", to: "2026-10-31", storeId: "other",
    });
  });
  it("preserves ad view filters when a saved view changes the business", () => {
    mockPath = "/publicidad/anuncios";
    render(<AdvertisingModuleShell><SavedViewFilters /></AdvertisingModuleShell>);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar vista de otra tienda" }));
    expect(screen.getByText("Vista por campañas" )).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Negocio" })).toHaveValue("other");
  });
  it.each(["foreign", "none"])("rejects an unavailable store URL %s instead of selecting the first store", (value) => {
    window.history.replaceState({}, "", `/publicidad?storeId=${value}&from=2026-10-01&to=2026-10-31`);
    render(<AdvertisingModuleShell><p>Números</p></AdvertisingModuleShell>);
    expect(screen.getByRole("combobox", { name: "Negocio" })).toHaveValue("all");
    expect(new URLSearchParams(window.location.search).get("storeId")).toBe("all");
  });
  it("keeps the global account and business filters in all four tab links", () => {
    window.history.replaceState(
      {},
      "",
      "/publicidad?storeId=store&from=2026-10-01&to=2026-10-31&adAccountId=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    );
    render(
      <AdvertisingModuleShell>
        <p>Números</p>
      </AdvertisingModuleShell>,
    );
    expect(screen.getByRole("combobox", { name: "Cuenta publicitaria" })).toHaveValue(
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    );
    for (const name of ["Mis números", "Anuncios", "Pruebas", "Configuración"]) {
      const href = screen.getByRole("link", { name }).getAttribute("href")!;
      const params = new URL(href, window.location.origin).searchParams;
      expect(params.get("adAccountId")).toBe("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
      expect(params.get("storeId")).toBe("store");
      expect(params.get("from")).toBe("2026-10-01");
    }
  });
});

function ReviewSelection() {
  const [selected, setSelected] = useState(false);
  return <><button onClick={() => setSelected(true)}>Abrir pedido</button>{selected && <p>Pedido seleccionado</p>}</>;
}
function SavedViewFilters() {
  const [filter, setFilter] = useState("Vista por anuncios");
  const { setStoreId } = useAdvertisingStoreFilter();
  return <><button onClick={() => { setFilter("Vista por campañas"); setStoreId("other"); }}>Aplicar vista de otra tienda</button><p>{filter}</p></>;
}

describe("account selector wording", () => {
  it("uses the singular for one connected account", () => {
    mockPath = "/publicidad";
    render(<AdvertisingModuleShell><div /></AdvertisingModuleShell>);
    expect(screen.getByRole("option", { name: "1 cuenta publicitaria conectada" })).toBeInTheDocument();
  });
});
