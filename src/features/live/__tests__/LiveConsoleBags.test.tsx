import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import LiveConsolePage from "../LiveConsolePage";
import { closeLiveBag, getLiveBags, getLiveConsole, liveBagPaymentLink } from "../liveService";
import type { LiveAdminBag, LiveConsoleData } from "../types";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: jest.fn() }),
  useSearchParams: () => new URLSearchParams("tab=reservations"),
}));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: {
      user: { id: "admin", role: "ADMINISTRADOR", permissions: [] },
      company: { id: "company", stores: [{ id: "store-a", name: "Tienda A" }] },
    },
    selectedStoreId: "store-a",
    setSelectedStore: jest.fn(),
  }),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("../liveService", () => ({
  ...jest.requireActual("../liveService"),
  getLiveConsole: jest.fn(),
  getLiveBags: jest.fn(),
  closeLiveBag: jest.fn(),
  liveBagPaymentLink: jest.fn(),
}));

const consoleData = (operate = true): LiveConsoleData =>
  ({
    config: {
      enabled: true,
      allowAccumulation: false,
      closePolicy: "MANUAL",
      liveUrl: "",
      bag: {
        enabled: true,
        payEach: true,
        deposit: true,
        depositPct: 30,
        depositFor: "ALL",
        days: 7,
        shipping: "FIRST",
        surcharge: false,
        surchargeFrom: 10,
        surchargeAmount: 5,
      },
    },
    session: null,
    products: [],
    reservations: [],
    trustedCustomers: [],
    customers: [],
    metrics: { totalSales: 0, orderCount: 0, instantOrderCount: 0, activeReservations: 0, visits: 0 },
    paymentMethods: ["yape"],
    capabilities: { readConsole: true, read: true, manage: true, operate, reviewPayments: true },
    readiness: { ready: true, checks: [] },
    serverNow: "2026-12-28T15:00:00Z",
  }) as unknown as LiveConsoleData;
const bag: LiveAdminBag = {
  id: "bag-1",
  orderId: "order-1",
  status: "OPEN",
  orderNumber: "V-0042",
  openedAt: "2026-12-24T15:00:00Z",
  expiresAt: "2026-12-31T15:00:00Z",
  closedAt: null,
  units: 2,
  total: 100,
  paid: 30,
  review: 0,
  due: 70,
  shipping: { amount: 0, when: "NONE" },
  surcharge: 0,
  canShip: true,
  customer: { name: "Ana Torres", phone: "955000001" },
  purchases: [],
};
async function flush() {
  await act(async () => {
    for (let index = 0; index < 10; index += 1) await Promise.resolve();
  });
}
beforeEach(() => {
  jest.clearAllMocks();
  (getLiveConsole as jest.Mock).mockResolvedValue(consoleData());
  (getLiveBags as jest.Mock).mockResolvedValue({ bags: [bag], serverNow: "2026-12-28T15:00:00Z" });
  (closeLiveBag as jest.Mock).mockResolvedValue({ bag: { ...bag, status: "CLOSING" } });
  (liveBagPaymentLink as jest.Mock).mockResolvedValue({ url: "https://app.example.invalid/p/token", due: 70 });
});
afterEach(() => cleanup());

const openBags = async () => {
  render(<LiveConsolePage />);
  await flush();
  fireEvent.click(await screen.findByRole("tab", { name: /Bolsas abiertas/ }));
  await flush();
};

describe("Consola Live: Bolsas abiertas (punto 18)", () => {
  test("pide las bolsas del negocio y las lista", async () => {
    await openBags();
    expect(getLiveBags).toHaveBeenCalledWith("store-a", expect.anything());
    expect(screen.getByText("V-0042")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Bolsas abiertas/ })).toHaveTextContent("1");
  });

  test("el link para pagar lo que falta se pide por bolsa y se muestra para copiar", async () => {
    await openBags();
    fireEvent.click(screen.getByRole("button", { name: "Link para pagar lo que falta" }));
    await waitFor(() => expect(liveBagPaymentLink).toHaveBeenCalledWith("store-a", "bag-1"));
    expect(await screen.findByLabelText("Enlace privado de pago")).toHaveValue("https://app.example.invalid/p/token");
  });

  test("cerrar la bolsa llama al servidor con su id y vuelve a leer la lista", async () => {
    await openBags();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar bolsa y pasar a despacho" }));
    fireEvent.click(screen.getByRole("button", { name: "Sí, cerrar" }));
    await waitFor(() => expect(closeLiveBag).toHaveBeenCalledWith("store-a", "bag-1"));
    await waitFor(() => expect((getLiveBags as jest.Mock).mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  test("sin permiso de operar no pide las bolsas ni muestra la pestaña", async () => {
    (getLiveConsole as jest.Mock).mockResolvedValue(consoleData(false));
    render(<LiveConsolePage />);
    await flush();
    expect(screen.queryByRole("tab", { name: /Bolsas abiertas/ })).not.toBeInTheDocument();
    expect(getLiveBags).not.toHaveBeenCalled();
  });
});
