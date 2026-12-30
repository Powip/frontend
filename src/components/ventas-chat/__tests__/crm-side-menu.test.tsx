import { fireEvent, render, screen, within } from "@testing-library/react";
import { CrmSideMenu, groupCrmTabs } from "../CrmSideMenu";
import { VENTAS_CHAT_TABS, visibleCrmTabs, type VentasChatTab } from "@/app/comercial/ventas-chat/tabs";

jest.mock("../CrmNavCounts", () => ({
  CrmNavCount: ({ href }: { href: string }) =>
    href.endsWith("/bandeja") ? <span aria-label="7 sin responder">7</span> : null,
}));

const BANDEJA = "/comercial/ventas-chat/bandeja";

describe("menú propio del CRM (v19 cap. 5)", () => {
  it("vista completa: título, 5 grupos en orden y todas las pantallas del administrador", () => {
    const tabs = visibleCrmTabs({ isAdmin: true, pauPaid: true });
    render(<CrmSideMenu tabs={tabs} pathname={BANDEJA} focused={false} />);
    const nav = screen.getByRole("navigation", { name: "Ventas por chat" });
    expect(within(nav).getByText("Add-on")).toBeInTheDocument();
    const groups = within(nav).getAllByRole("group").map((g) => g.getAttribute("aria-label"));
    expect(groups).toEqual(["Hoy", "Qué vendemos", "Automático", "Resultados", "Ajustes"]);
    const links = within(nav).getAllByRole("link");
    expect(links).toHaveLength(VENTAS_CHAT_TABS.length);
    expect(links.map((l) => l.getAttribute("href"))).toEqual(VENTAS_CHAT_TABS.map((t) => t.href));
    expect(screen.getByTestId("crm-side-menu").className).toContain("w-[212px]");
    expect(screen.getByTestId("crm-side-menu").className).toContain("max-[900px]:hidden");
  });

  it("marca la pantalla activa (también en subrutas) con aria-current", () => {
    const tabs = visibleCrmTabs({ isAdmin: true, pauPaid: true });
    render(<CrmSideMenu tabs={tabs} pathname={`${BANDEJA}/abc`} focused={false} />);
    const active = screen.getByRole("link", { current: "page" });
    expect(active).toHaveAttribute("href", BANDEJA);
    expect(active.className).toContain("text-primary");
    expect(screen.getAllByRole("link", { current: "page" })).toHaveLength(1);
  });

  it("muestra el contador de Bandeja y la etiqueta Nuevo", () => {
    jest.useFakeTimers().setSystemTime(new Date("2027-01-02T12:00:00-05:00"));
    const tabs = visibleCrmTabs({ isAdmin: true, pauPaid: true });
    render(<CrmSideMenu tabs={tabs} pathname={BANDEJA} focused={false} />);
    expect(screen.getByLabelText("7 sin responder")).toBeInTheDocument();
    expect(within(screen.getByRole("link", { name: /Productos en venta/ })).getByText("Nuevo")).toBeInTheDocument();
    jest.useRealTimers();
  });

  it("vista enfocada: 60 px, solo íconos con el nombre en title, sin título ni pie", () => {
    const tabs = visibleCrmTabs({ isAdmin: true, pauPaid: true });
    render(<CrmSideMenu tabs={tabs} pathname={BANDEJA} focused />);
    expect(screen.getByTestId("crm-side-menu").className).toContain("w-[60px]");
    const link = screen.getByRole("link", { name: "Llamadas" });
    expect(link).toHaveAttribute("title", "Llamadas");
    expect(link).not.toHaveTextContent("Llamadas");
    expect(screen.queryByText("Add-on")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Qué cambió/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(VENTAS_CHAT_TABS.length);
  });

  it("la vendedora no ve las pantallas de administración", () => {
    const tabs = visibleCrmTabs({ isAdmin: false, pauPaid: false });
    render(<CrmSideMenu tabs={tabs} pathname={BANDEJA} focused={false} />);
    expect(screen.queryByRole("link", { name: /Auditoría/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Pau$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Resultados" })).not.toBeInTheDocument();
  });

  it("«Qué cambió y dónde quedó» abre la tabla de cambios", () => {
    render(<CrmSideMenu tabs={visibleCrmTabs({ isAdmin: true, pauPaid: true })} pathname={BANDEJA} focused={false} />);
    fireEvent.click(screen.getByRole("button", { name: /Qué cambió y dónde quedó/ }));
    expect(screen.getByRole("dialog")).toHaveTextContent("no se quitó ni se renombró nada");
  });

  it("una pantalla sin grupo conocido va al final, nunca se pierde", () => {
    const extra = { ...VENTAS_CHAT_TABS[0], label: "Otra", href: "/comercial/ventas-chat/otra", group: "X" } as unknown as VentasChatTab;
    const g = groupCrmTabs([extra, ...VENTAS_CHAT_TABS]);
    expect(g[g.length - 1]).toEqual({ group: "Más", tabs: [extra] });
  });
});
