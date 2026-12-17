import type { ComponentProps } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Sidebar } from "../Sidebar";

let mockEmail = "joel@aranni.com.pe";
let mockCrmAllowed = false;
const mockCompanyOwner = "otro-dueno";
let mockRole = "ADMINISTRADOR";
let mockApprovalRequired = false;
jest.mock("@/features/sunat/credit-note-request/use-credit-note-requests", () => ({
  useCreditNoteApprovalSettings: (enabled = true) => ({
    data: enabled ? { approvalRequired: mockApprovalRequired, isOwner: false } : undefined,
  }),
}));
jest.mock("@/lib/liveAvailability", () => ({
  getLiveAvailability: async () => ({ available: false }),
}));
jest.mock("@/services/commercialLeadsService", () => ({
  getCommercialLeadCapabilities: async () => ({ enabled: false }),
}));
jest.mock("@/services/advertisingV22Service", () => ({
  adsGet: async () => ({ capabilities: { view: false } }),
}));
jest.mock("@/services/crmPlanService", () => ({ getCrmAccess: async () => ({ allowed: mockCrmAllowed }) }));
jest.mock("@/components/whatsapp/WhatsAppNotificationsBell", () => ({
  WhatsAppNotificationsBell: () => <div data-testid="wa-bell" />,
}));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: {
      accessToken: "fixture",
      company: { id: "company", userId: mockCompanyOwner },
      user: { id: "user", email: mockEmail, role: mockRole, permissions: [] },
    },
    selectedStoreId: "store",
    logout: jest.fn(),
    hasPermission: () => false,
  }),
}));
jest.mock("next/navigation", () => ({
  usePathname: () => "/configuracion",
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock("next-themes", () => ({ useTheme: () => ({ theme: "light", setTheme: jest.fn() }) }));
jest.mock("next/link", () => ({
  __esModule: true,
  default: (props: ComponentProps<"a">) => <a {...props} />,
}));

function mount(email: string) {
  mockEmail = email;
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Sidebar />
    </QueryClientProvider>,
  );
  // El submenú «Configuración» ya viene abierto por la ruta actual.
  if (!screen.queryByRole("link", { name: "Usuarios y roles" })) {
    fireEvent.click(screen.getByRole("button", { name: /Configuración/ }));
  }
}

const whatsappLinks = () =>
  screen
    .queryAllByRole("link")
    .filter((link) => link.getAttribute("href")?.startsWith("/configuracion/whatsapp"));

it("quien entra al CRM ve el enlace de WhatsApp y la campanita, sin importar el correo", async () => {
  mockCrmAllowed = true;
  try {
    mount("demo@tienda.pe");
    await waitFor(() => expect(whatsappLinks()).toHaveLength(1));
    expect(screen.getByTestId("wa-bell")).toBeInTheDocument();
  } finally {
    mockCrmAllowed = false;
  }
});

it.each(["joel@aranni.com.pe", "demo@tienda.pe"])("%s sin CRM no ve enlace, pero sí la campanita", (email) => {
  mount(email);
  expect(screen.getByRole("link", { name: "Usuarios y roles" })).toBeInTheDocument();
  expect(whatsappLinks()).toHaveLength(0);
  expect(screen.getByTestId("wa-bell")).toBeInTheDocument();
});

it("un no administrador no ve la campanita ni el enlace de WhatsApp", () => {
  mockRole = "VENDEDOR";
  try {
    mount("vendedor@tienda.pe");
    expect(whatsappLinks()).toHaveLength(0);
    expect(screen.queryByTestId("wa-bell")).not.toBeInTheDocument();
  } finally {
    mockRole = "ADMINISTRADOR";
  }
});

it("un no administrador ve la campanita si su empresa pide aprobar notas de crédito", () => {
  mockRole = "VENDEDOR";
  mockApprovalRequired = true;
  try {
    mount("vendedor@tienda.pe");
    expect(whatsappLinks()).toHaveLength(0);
    expect(screen.getByTestId("wa-bell")).toBeInTheDocument();
  } finally {
    mockRole = "ADMINISTRADOR";
    mockApprovalRequired = false;
  }
});


