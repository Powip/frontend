import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import IntegracionesHubPage from "@/app/configuracion/integraciones/page";
import { getAdvertisingSnapshot } from "@/services/advertisingService";
import { getFlujosConnection } from "@/services/flujosService";
import {
  getMerchantMercadoPagoAvailability,
  getMerchantMercadoPagoConnection,
} from "@/services/merchantMercadoPagoService";

jest.mock("@/components/couriers/CourierAddonNotice", () => ({
  CourierAddonNotice: () => null,
  CourierAddonReminder: () => null,
  useCourierLocked: () => false,
}));

const STORE_A = "22222222-2222-4222-8222-222222222222";
const STORE_B = "33333333-3333-4333-8333-333333333333";

const mockAuth = {
  auth: {
    accessToken: "token",
    user: { id: "user-1", permissions: ["VIEW_FINANCES"] },
    company: { id: "company-1", stores: [{ id: STORE_A }, { id: STORE_B }] },
  },
};

jest.mock("axios");
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => mockAuth }));
jest.mock("@/components/header/HeaderConfig", () => ({
  HeaderConfig: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock("@/features/olva/olva-sender-profile/services/olva-sender-profile.service", () => ({
  getOlvaSenderProfiles: jest.fn().mockResolvedValue([]),
}));
jest.mock("@/services/aliclikService", () => ({
  getAliclikCredentials: jest.fn().mockResolvedValue(null),
}));
jest.mock("@/services/evaService", () => ({
  getEvaCredentials: jest.fn().mockResolvedValue(null),
}));
jest.mock("@/services/shalomService", () => ({
  getShalomConfig: jest.fn().mockResolvedValue(null),
}));
jest.mock("@/services/yavendioService", () => ({
  getYavendioConfig: jest.fn().mockResolvedValue(null),
}));
jest.mock("@/services/flujosService", () => ({
  getFlujosConnection: jest.fn(),
}));
jest.mock("@/services/advertisingService", () => ({
  ...jest.requireActual("@/services/advertisingService"),
  getAdvertisingSnapshot: jest.fn(),
}));
jest.mock("@/services/mercourierService", () => ({
  getMercourierConnection: jest.fn().mockResolvedValue({ connected: false }),
}));
jest.mock("@/services/dinsidesService", () => ({
  getDinsidesConnection: jest.fn().mockResolvedValue({ connected: false }),
}));
jest.mock("@/services/merchantMercadoPagoService", () => ({
  getMerchantMercadoPagoAvailability: jest.fn(),
  getMerchantMercadoPagoConnection: jest.fn(),
}));

const availability = getMerchantMercadoPagoAvailability as jest.Mock;
const connection = getMerchantMercadoPagoConnection as jest.Mock;
const snapshot = getAdvertisingSnapshot as jest.Mock;
const flujos = getFlujosConnection as jest.Mock;

function ads(status: string, available = true) {
  return {
    accounts: [],
    providers: {
      meta: { available, status },
      tiktok: { available: false, status: "disconnected" },
    },
  };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <IntegracionesHubPage />
    </QueryClientProvider>,
  );
}

function card(title: string): HTMLElement {
  return screen
    .getByRole("heading", { name: title })
    .closest('[data-slot="card"]') as HTMLElement;
}

function counter(label: string): string | null {
  return screen.getByText(label).previousElementSibling?.textContent ?? null;
}

beforeEach(() => {
  jest.clearAllMocks();
  (axios.get as jest.Mock).mockResolvedValue({ data: [] });
  availability.mockResolvedValue(true);
  connection.mockResolvedValue({ connected: false });
  snapshot.mockResolvedValue(ads("disconnected"));
  flujos.mockResolvedValue({
    enabled: true,
    connected: false,
    isActive: false,
    status: "NEEDS_SETUP",
  });
});

describe("Centro de Integraciones: Mercado Pago", () => {
  it("shows the logo and Disponible when no store is connected", async () => {
    renderPage();
    await screen.findByRole("heading", { name: "Mercado Pago" });
    await waitFor(() => expect(connection).toHaveBeenCalledTimes(2));

    expect(card("Mercado Pago").querySelector("img")).toHaveAttribute(
      "src",
      "/integrations/mercadopago.png",
    );
    expect(card("Mercado Pago")).toHaveTextContent("Disponible");
    expect(card("Mercado Pago")).not.toHaveTextContent("Conectado");
    await waitFor(() => expect(counter("Conectadas")).toBe("0"));
  });

  it("shows Conectado and counts it when at least one store is connected", async () => {
    connection.mockImplementation(async (storeId: string) => ({
      connected: storeId === STORE_B,
    }));
    renderPage();

    await waitFor(() => expect(card("Mercado Pago")).toHaveTextContent("Conectado"));
    expect(card("Mercado Pago")).not.toHaveTextContent("Disponible");
    await waitFor(() => expect(counter("Conectadas")).toBe("1"));
  });

  it("never shows Conectado when the queries fail", async () => {
    connection.mockRejectedValue(new Error("network"));
    renderPage();
    await waitFor(() => expect(connection).toHaveBeenCalledTimes(2));

    await waitFor(() => expect(counter("Conectadas")).toBe("0"));
    expect(card("Mercado Pago")).toHaveTextContent("Disponible");
    expect(card("Mercado Pago")).not.toHaveTextContent("Conectado");
  });

  it("asks again on every visit, so a disconnect shows without signing out", async () => {
    const client = new QueryClient();
    const page = (
      <QueryClientProvider client={client}>
        <IntegracionesHubPage />
      </QueryClientProvider>
    );
    connection.mockResolvedValue({ connected: true });
    const first = render(page);
    await waitFor(() => expect(card("Mercado Pago")).toHaveTextContent("Conectado"));
    first.unmount();

    connection.mockResolvedValue({ connected: false });
    render(page);
    await waitFor(() => expect(connection).toHaveBeenCalledTimes(4));
    await waitFor(() => expect(card("Mercado Pago")).toHaveTextContent("Disponible"));
  });
});

describe("Centro de Integraciones: publicidad", () => {
  it("shows Conectado and counts Meta Ads when it is connected", async () => {
    snapshot.mockResolvedValue(ads("connected"));
    renderPage();

    await waitFor(() => expect(card("Meta Ads")).toHaveTextContent("Conectado"));
    await waitFor(() => expect(counter("Conectadas")).toBe("1"));
    // 14 integrations (MERCourier, Dinsides, Flujos Inteligentes and Wizybot included) plus Meta Ads; TikTok is not offered yet.
    expect(counter("Partners")).toBe("15");
    expect(card("TikTok Ads")).toHaveTextContent("Próximamente");
  });

  it.each([
    ["disconnected", "Disponible"],
    ["needs-auth", "Reconectar"],
    ["paused", "Pausada"],
  ])("shows %s as %s, without counting it", async (status, label) => {
    snapshot.mockResolvedValue(ads(status));
    renderPage();

    await waitFor(() => expect(card("Meta Ads")).toHaveTextContent(label));
    expect(card("Meta Ads")).not.toHaveTextContent("Conectado");
    expect(counter("Conectadas")).toBe("0");
  });

  it("never shows Conectado when the snapshot fails", async () => {
    snapshot.mockRejectedValue(new Error("network"));
    renderPage();

    await waitFor(() => expect(snapshot).toHaveBeenCalled());
    await waitFor(() => expect(card("Meta Ads")).toHaveTextContent("Consultar disponibilidad"));
    expect(card("Meta Ads")).not.toHaveTextContent("Conectado");
  });
});

describe("Centro de Integraciones: MERCourier", () => {
  it("shows the official logo on the card", async () => {
    renderPage();
    await screen.findByRole("heading", { name: "MERCourier" });

    expect(card("MERCourier").querySelector("img")).toHaveAttribute(
      "src",
      "/integrations/mercourier.png",
    );
  });
});

describe("Centro de Integraciones: Dinsides", () => {
  it("shows the card with OAuth and links to its page", async () => {
    renderPage();
    await screen.findByRole("heading", { name: "Dinsides" });

    expect(card("Dinsides")).toHaveTextContent("OAuth");
    expect(card("Dinsides").querySelector("img")).toHaveAttribute("src", "/integrations/dinsides.svg");
  });
});

describe("Centro de Integraciones: Flujos Inteligentes", () => {
  it("shows the card in Canales de venta, with API Key and a link to its page", async () => {
    renderPage();
    await screen.findByRole("heading", { name: "Flujos Inteligentes" });

    expect(card("Flujos Inteligentes")).toHaveTextContent(
      "Trae solos a Powip los pedidos que recibes en Flujos.",
    );
    expect(card("Flujos Inteligentes")).toHaveTextContent("Canal de venta · Pedidos por chat");
    expect(card("Flujos Inteligentes")).toHaveTextContent("API Key");
    expect(card("Flujos Inteligentes").closest("a")).toHaveAttribute(
      "href",
      "/configuracion/integraciones/flujos",
    );
  });

  it("shows Conectado and counts it when the connection is active and the token works", async () => {
    flujos.mockResolvedValue({
      enabled: true,
      connected: true,
      isActive: true,
      status: "OK",
    });
    renderPage();

    await waitFor(() => expect(card("Flujos Inteligentes")).toHaveTextContent("Conectado"));
    await waitFor(() => expect(counter("Conectadas")).toBe("1"));
  });

  it("does not show Conectado when the token expired (TOKEN_INVALID)", async () => {
    flujos.mockResolvedValue({
      enabled: true,
      connected: true,
      isActive: true,
      status: "TOKEN_INVALID",
    });
    renderPage();

    await waitFor(() => expect(flujos).toHaveBeenCalled());
    await waitFor(() => expect(counter("Conectadas")).toBe("0"));
    expect(card("Flujos Inteligentes")).not.toHaveTextContent("Conectado");
    expect(card("Flujos Inteligentes")).toHaveTextContent("Disponible");
  });

  it("does not show Conectado when Flujos rejected the connection (IP_NOT_ALLOWED)", async () => {
    flujos.mockResolvedValue({
      enabled: true,
      connected: true,
      isActive: true,
      status: "IP_NOT_ALLOWED",
    });
    renderPage();

    await waitFor(() => expect(flujos).toHaveBeenCalled());
    await waitFor(() => expect(counter("Conectadas")).toBe("0"));
    expect(card("Flujos Inteligentes")).not.toHaveTextContent("Conectado");
  });

  it("does not show Conectado when the connection is paused", async () => {
    flujos.mockResolvedValue({
      enabled: true,
      connected: true,
      isActive: false,
      status: "OK",
    });
    renderPage();

    await waitFor(() => expect(flujos).toHaveBeenCalled());
    await waitFor(() => expect(counter("Conectadas")).toBe("0"));
    expect(card("Flujos Inteligentes")).not.toHaveTextContent("Conectado");
  });

  it("hides the card and does not count it when Flujos is not enabled for the company", async () => {
    flujos.mockResolvedValue({
      enabled: false,
      connected: false,
      isActive: false,
      status: "NEEDS_SETUP",
    });
    renderPage();

    await waitFor(() => expect(flujos).toHaveBeenCalled());
    await waitFor(() => expect(counter("Conectadas")).toBe("0"));
    await screen.findByRole("heading", { name: "Meta Ads" });
    expect(screen.queryByRole("heading", { name: "Flujos Inteligentes" })).not.toBeInTheDocument();
    // 13 integrations without Flujos (Wizybot included) plus Meta Ads.
    expect(counter("Partners")).toBe("14");
  });

  it("hides the card even if a connection was saved before the company was disabled", async () => {
    flujos.mockResolvedValue({
      enabled: false,
      connected: true,
      isActive: true,
      status: "OK",
    });
    renderPage();

    await waitFor(() => expect(flujos).toHaveBeenCalled());
    await waitFor(() => expect(counter("Conectadas")).toBe("0"));
    expect(screen.queryByRole("heading", { name: "Flujos Inteligentes" })).not.toBeInTheDocument();
  });

  it("hides the card when the query fails (e.g. a user who is not an admin)", async () => {
    flujos.mockRejectedValue({ response: { status: 403 } });
    renderPage();

    await waitFor(() => expect(flujos).toHaveBeenCalled());
    await waitFor(() => expect(counter("Conectadas")).toBe("0"));
    await screen.findByRole("heading", { name: "Meta Ads" });
    expect(screen.queryByRole("heading", { name: "Flujos Inteligentes" })).not.toBeInTheDocument();
  });

  it("does not show the card while the hub is still loading", async () => {
    let resolveFlujos: (value: unknown) => void = () => {};
    flujos.mockReturnValue(
      new Promise((resolve) => {
        resolveFlujos = resolve;
      }),
    );
    renderPage();

    await screen.findByRole("heading", { name: "Dinsides" });
    expect(counter("Conectadas")).toBe("–");
    expect(screen.queryByRole("heading", { name: "Flujos Inteligentes" })).not.toBeInTheDocument();

    resolveFlujos({ enabled: true, connected: false, isActive: false, status: "NEEDS_SETUP" });
    expect(await screen.findByRole("heading", { name: "Flujos Inteligentes" })).toBeInTheDocument();
  });
});

describe("Centro de Integraciones: Wizybot", () => {
  it("lists the Wizybot card, linking to its page", async () => {
    renderPage();
    await screen.findByRole("heading", { name: "Wizybot" });

    expect(card("Wizybot")).toHaveTextContent("Chatbot de ventas por WhatsApp");
    expect(card("Wizybot").closest("a")).toHaveAttribute("href", "/configuracion/integraciones/wizybot");
  });
});
