import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PauView, { type PauTab } from "@/components/ventas-chat/PauView";
import { resetCrmMeCache } from "@/hooks/useCrmMe";
import * as svc from "@/services/crmService";
import type { PauConfig, PauProvider, PauSettings, PauUsage } from "@/types/crm";

let mockRole = "ADMIN";
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: { accessToken: "t", user: { id: "u1", name: "Jairo", role: mockRole }, company: { id: "co1" } },
  }),
}));
jest.mock("@/config/permissions.config", () => ({
  hasAdminAccess: (role?: string) => role === "ADMIN",
}));
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => "/comercial/ventas-chat/pau",
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.mock("@/services/crmService", () => ({
  ...jest.requireActual("@/services/crmService"),
  getCrmMe: jest.fn(),
  getPauSettings: jest.fn(),
  updatePauSettings: jest.fn(),
  listPauProviders: jest.fn(),
  getPauUsage: jest.fn(),
  getSoloPauStores: jest.fn(),
}));
const s = svc as jest.Mocked<typeof svc>;

beforeAll(() => {
  global.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

const CONFIG: PauConfig = {
  phases: { st1: 2 },
  phase: 3,
  channels: { whatsapp: true, instagram: true, messenger: true, comments: false },
  offHours: "answer",
  personality: {
    treatment: "tu",
    warmth: "cercano",
    emojis: "pocos",
    firmness: "estandar",
    greeting: "Hola",
    farewell: "Gracias",
    brandWords: "",
    avoidWords: "",
    forbiddenTopics: "política",
    collectionDays: "LS",
    collectionFrom: "08:00",
    collectionTo: "20:00",
  },
  capabilities: {
    createOrder: true,
    powipLink: true,
    deposit: true,
    collectBalance: true,
    documents: true,
    catalog: true,
    material: true,
    discounts: false,
  },
  reminders: [{ after: "+1 h", text: "Recordatorio amable con el link" }],
  handoff: { asksPerson: true, complaint: true, afterFailedAttempts: 2, amountOver: 600, codRisk: true, wholesale: true },
  providers: { order: [], timeoutSeconds: 8, allFail: "handoff", monthlyCapSoles: null, capAction: "copilot", modelByTask: {} },
};
const settings: PauSettings = {
  mode: "copilot",
  instructions: "",
  knowledge: "",
  monthlyTokenCap: null,
  hasProvider: true,
  config: CONFIG,
};
const provider = (id: string, label: string): PauProvider => ({
  id,
  provider: "anthropic",
  label,
  keyHint: "**a1b2",
  model: "claude-sonnet-5-5",
  isDefault: id === "p1",
  lastTestOk: true,
  lastTestAt: null,
  lastTestError: null,
  createdAt: new Date().toISOString(),
});
const USAGE: PauUsage = {
  since: "2026-11-01T00:00:00.000Z",
  calls: 3,
  inputTokens: 100,
  outputTokens: 50,
  totalTokens: 150,
  monthlyTokenCap: null,
  byProvider: [{ providerId: "p1", label: "Principal", model: "claude-sonnet-5-5", tasks: 3, messages: 2, tokens: 150 }],
  byKind: [],
};

function setup(tab: PauTab) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <PauView defaultTab={tab} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRole = "ADMIN";
  resetCrmMeCache();
  s.getCrmMe.mockImplementation(
    async () =>
      ({
        level: mockRole === "ADMIN" ? "admin" : "agent",
        stores: [
          { id: "st1", name: "KUNCA" },
          { id: "st2", name: "LIVII" },
        ],
        phoneMasked: false,
      }) as Awaited<ReturnType<typeof svc.getCrmMe>>,
  );
  s.getPauSettings.mockResolvedValue(settings);
  s.updatePauSettings.mockResolvedValue(settings);
  s.listPauProviders.mockResolvedValue([provider("p1", "Principal"), provider("p2", "Respaldo")]);
  s.getPauUsage.mockResolvedValue(USAGE);
  s.getSoloPauStores.mockResolvedValue({ storeIds: [] });
});

describe("Pau · ofertas y tienda solo con Pau (17.5)", () => {
  it("muestra los 6 permisos de ofertas con los valores del mockup si el servidor no los envía", async () => {
    setup("perm");
    const card = await screen.findByTestId("pau-offer-capabilities");
    const sw = (name: string) => within(card).getByRole("switch", { name });
    expect(sw("Enviar los rompe vistos de cada producto")).toHaveAttribute("aria-checked", "true");
    expect(sw("Cerrar la venta con el descuento")).toHaveAttribute("aria-checked", "true");
    expect(sw("Negociar hasta el precio mínimo del descuento")).toHaveAttribute("aria-checked", "false");
    expect(sw("Ofrecer packs y upsell")).toHaveAttribute("aria-checked", "true");
    expect(sw("Usar las respuestas rápidas del negocio con su adjunto")).toHaveAttribute("aria-checked", "true");
    expect(sw("Confirmar pedidos COD sola")).toHaveAttribute("aria-checked", "false");
    fireEvent.click(sw("Confirmar pedidos COD sola"));
    await waitFor(() =>
      expect(s.updatePauSettings).toHaveBeenCalledWith({ config: { capabilities: { codConfirm: true } } }),
    );
  });

  it("«Si la tienda vende solo con Pau» guarda solo el campo tocado", async () => {
    setup("perm");
    const card = await screen.findByTestId("pau-solo-card");
    expect(within(card).getByText("Lo envía Pau")).toBeInTheDocument();
    const cod = within(card).getByRole("combobox", { name: "Recordatorios COD" });
    expect(cod).toHaveValue("3");
    fireEvent.change(cod, { target: { value: "5" } });
    await waitFor(() => expect(s.updatePauSettings).toHaveBeenCalledWith({ config: { soloPau: { codReminders: 5 } } }));
    fireEvent.change(within(card).getByRole("combobox", { name: "Si el COD no responde a los recordatorios" }), {
      target: { value: "anular" },
    });
    await waitFor(() =>
      expect(s.updatePauSettings).toHaveBeenCalledWith({ config: { soloPau: { codNoAnswer: "anular" } } }),
    );
  });

  it("el aviso nombra las tiendas que venden solo con Pau y abre «Qué puede hacer»", async () => {
    s.getSoloPauStores.mockResolvedValue({ storeIds: ["st2"] });
    setup("modo");
    expect(await screen.findByTestId("pau-solo-stores")).toHaveTextContent("LIVII vende solo con Pau");
    expect(s.getSoloPauStores).toHaveBeenCalledWith(["st1", "st2"]);
    fireEvent.click(screen.getByRole("button", { name: "Qué puede hacer" }));
    expect(await screen.findByTestId("pau-offer-capabilities")).toBeInTheDocument();
  });

  it("sin tiendas solo con Pau, el aviso remite a «Qué puede hacer»; la vendedora no ve el botón", async () => {
    mockRole = "SELLER";
    setup("modo");
    const banner = await screen.findByTestId("pau-offers-banner");
    expect(banner).toHaveTextContent("Lo que Pau no puede hacer sola se configura en «Qué puede hacer».");
    expect(within(banner).queryByRole("button")).not.toBeInTheDocument();
  });
});
