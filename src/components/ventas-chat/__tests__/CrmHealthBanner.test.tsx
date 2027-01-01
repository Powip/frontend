import React from "react";
import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import CrmHealthBanner, { healthHeader } from "@/components/ventas-chat/CrmHealthBanner";
import * as team from "@/services/crmTeamService";
import * as numbers from "@/features/whatsapp/api/notification-number.api";

const me = { isAdmin: true };
jest.mock("@/hooks/useCrmMe", () => ({
  useCrmMe: () => ({
    level: me.isAdmin ? "admin" : "agent",
    isAdmin: me.isAdmin,
    isSupervisor: me.isAdmin,
    stores: [
      { id: "st1", name: "Tienda Centro" },
      { id: "st2", name: "Tienda Norte" },
    ],
    fromServer: true,
  }),
}));
jest.mock("@/services/crmTeamService", () => ({ getCrmHealth: jest.fn() }));
jest.mock("@/features/whatsapp/api/notification-number.api", () => ({ getWhatsAppNotificationNumber: jest.fn() }));
const t = team as jest.Mocked<typeof team>;
const n = numbers as jest.Mocked<typeof numbers>;

const NOBODY = {
  key: "nobody_receives",
  title: "Nadie recibe chats",
  text: "Marca al menos una persona en Equipo y colas › Quién atiende qué. Sin eso, los chats se quedan esperando.",
  fixHref: "/comercial/ventas-chat/colas",
};

function renderBanner(collapsed = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <CrmHealthBanner collapsed={collapsed} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.resetAllMocks();
  me.isAdmin = true;
  n.getWhatsAppNotificationNumber.mockImplementation(async (storeId: string) => ({
    hasOwnNumber: storeId === "st1",
    current: storeId === "st1" ? { id: "c1", phone: "51999", storeId: "st1" } : null,
    chosenId: null,
    options: [],
  }));
});

describe("lo que impide vender bien (v19, cap. 45)", () => {
  it("abierto en Equipo y colas: título, cada aviso y botón Resolver", async () => {
    t.getCrmHealth.mockResolvedValue({ items: [NOBODY] });
    renderBanner();
    expect(await screen.findByText("2 cosas impiden vender bien")).toBeInTheDocument();
    const items = await screen.findAllByTestId("crm-health-item");
    expect(items[0]).toHaveTextContent("Nadie recibe chats");
    expect(within(items[0]).getByRole("link", { name: "Resolver" })).toHaveAttribute("href", "/comercial/ventas-chat/colas");
    expect(items[1]).toHaveTextContent("Una tienda no tiene número para los avisos");
    expect(items[1]).toHaveTextContent("Tienda: Tienda Norte");
    expect(within(items[1]).getByRole("link", { name: "Resolver" })).toHaveAttribute("href", "/configuracion/whatsapp");
  });

  it("en la Bandeja sale cerrado: «N ajustes por revisar»", async () => {
    t.getCrmHealth.mockResolvedValue({ items: [NOBODY] });
    renderBanner(true);
    const box = await screen.findByTestId("crm-health");
    expect(box.tagName).toBe("DETAILS");
    expect(box).not.toHaveAttribute("open");
    expect(await screen.findByText("2 ajustes por revisar")).toBeInTheDocument();
  });

  it("la vendedora no ve el aviso en la Bandeja", async () => {
    me.isAdmin = false;
    t.getCrmHealth.mockResolvedValue({ items: [NOBODY] });
    renderBanner(true);
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByTestId("crm-health")).not.toBeInTheDocument();
    expect(t.getCrmHealth).not.toHaveBeenCalled();
  });

  it("todo bien: no se muestra nada", async () => {
    t.getCrmHealth.mockResolvedValue({ items: [] });
    n.getWhatsAppNotificationNumber.mockResolvedValue({ hasOwnNumber: true, current: { id: "c", phone: "1", storeId: null }, chosenId: null, options: [] });
    renderBanner();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByTestId("crm-health")).not.toBeInTheDocument();
  });

  it("título en singular y plural", () => {
    expect(healthHeader(1)).toBe("1 cosa impide vender bien");
    expect(healthHeader(3)).toBe("3 cosas impiden vender bien");
  });
});
