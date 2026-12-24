/** FEAT-43 T3 — clave de recojo, fletes de Shalom y Excel solo del administrador en Liquidaciones. */
import { randomUUID } from "node:crypto";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { LiquidationOrder } from "@/services/courierLiquidationsService";
import { LiquidacionesCourierView } from "../LiquidacionesCourierView";
import { detail, guide, order, overview } from "./fixtures";

const service = { getLiquidationOverview: jest.fn(), getLiquidationDetail: jest.fn(), logWhatsapp: jest.fn() };
const post = jest.fn();
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { post: (...a: unknown[]) => post(...a), get: jest.fn() } }));
jest.mock("@/services/courierLiquidationsService", () => ({
  ...jest.requireActual("@/services/courierLiquidationsService"),
  getLiquidationOverview: (...a: unknown[]) => service.getLiquidationOverview(...a),
  getLiquidationDetail: (...a: unknown[]) => service.getLiquidationDetail(...a),
  logWhatsapp: (...a: unknown[]) => service.logWhatsapp(...a),
}));
let v23 = true;
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => v23 }));
let role = "ADMINISTRADOR";
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { company: { id: "company-1", name: "Mi Tienda" }, user: { id: "u1", role } } }),
}));
jest.mock("@/hooks/usePdfDownload", () => ({ usePdfDownload: () => jest.fn(), useReportAuthor: () => "Tester" }));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }), useSearchParams: () => new URLSearchParams() }));
const toast = { success: jest.fn(), error: jest.fn(), warning: jest.fn() };
jest.mock("sonner", () => ({
  toast: { success: (...a: unknown[]) => toast.success(...a), error: (...a: unknown[]) => toast.error(...a), warning: (...a: unknown[]) => toast.warning(...a) },
}));

beforeAll(() => {
  if (typeof globalThis.crypto.randomUUID !== "function") Object.defineProperty(globalThis.crypto, "randomUUID", { value: randomUUID, configurable: true });
  Element.prototype.scrollIntoView = jest.fn();
});
const pickup = (estado: string, label: string, extra: Partial<LiquidationOrder> = {}): Partial<LiquidationOrder> => ({
  bucket: "en_envio",
  clave: { estado: estado as "lista", label, enviar: estado === "lista" || estado === "enviada" },
  debeCliente: 0,
  flete: { paga: "negocio", momento: "saldo", costo: 8, listo: false, pagado: false, texto: "Negocio", detalle: "Se paga al validar el saldo" },
  ...extra,
});
const G = {
  guideId: "g1",
  courierName: "Shalom",
  chargeType: "B" as const,
  saldo: -16,
  neto: -16,
  clientesDeben: 50,
  fletesListos: { cantidad: 1, monto: 8, orderIds: ["o2"] },
};
const ORDERS = [
  order({ orderId: "o1", orderNumber: "ORD-1", customerName: "Ana Paz", shippingKey: "1234", ...pickup("lista", "Lista para enviar", { costoOrigen: "API", flete: { paga: "cliente", momento: null, costo: null, listo: false, pagado: false, texto: "Cliente, al recibir", detalle: "No es costo tuyo" } }) }),
  order({ orderId: "o2", orderNumber: "ORD-2", customerName: "Beto Ríos", shippingKey: null, ...pickup("falta_flete", "Falta pagar el flete", { flete: { paga: "negocio", momento: "saldo", costo: 8, listo: true, pagado: false, texto: "Negocio", detalle: null } }) }),
  order({ orderId: "o3", orderNumber: "ORD-3", customerName: "Caro Luna", shippingKey: null, ...pickup("debe_saldo", "Debe su saldo", { debeCliente: 50 }) }),
];
function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LiquidacionesCourierView companyId="company-1" canSeeShippingCosts canEditShippingCosts />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  jest.clearAllMocks();
  v23 = true;
  role = "ADMINISTRADOR";
  service.getLiquidationOverview.mockResolvedValue({
    ...overview([guide(G)]),
    clavesYFletes: { clientesDeben: 50, fletesListos: G.fletesListos },
  });
  service.getLiquidationDetail.mockResolvedValue(detail(guide(G), { orders: ORDERS }));
  post.mockResolvedValue({ data: { marcados: 1, omitidos: [] } });
});

describe("Liquidaciones v2.3", () => {
  it("la franja marca los fletes como pagados y vuelve a leer", async () => {
    show();
    const bar = await screen.findByTestId("fletes-listos");
    expect(bar).toHaveTextContent("Tus clientes te deben S/ 50.00 y tienes 1 flete listo para pagar: S/ 8.00");
    expect(screen.getByRole("columnheader", { name: "Te deben tus clientes" })).toBeInTheDocument();
    await userEvent.click(within(bar).getByRole("button", { name: "Ya pagué (1)" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringContaining("/freight-paid"), { orderIds: ["o2"] }));
    expect(toast.success).toHaveBeenCalledWith("1 flete marcado como pagado. Ya puedes enviar la clave.");
    await waitFor(() => expect(service.getLiquidationOverview).toHaveBeenCalledTimes(2));
  });

  it("el Excel es solo del administrador", async () => {
    role = "VENTAS";
    show();
    await screen.findByTestId("fletes-listos");
    expect(screen.queryByRole("button", { name: /Exportar Excel/ })).not.toBeInTheDocument();
  });

  it("sin la versión 2.3 no aparece nada nuevo", async () => {
    v23 = false;
    role = "VENTAS";
    service.getLiquidationOverview.mockResolvedValue(overview([guide({ ...G, clientesDeben: undefined, fletesListos: undefined })]));
    show();
    expect(await screen.findByRole("button", { name: /Exportar Excel/ })).toBeInTheDocument();
    expect(screen.queryByTestId("fletes-listos")).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Te deben tus clientes" })).not.toBeInTheDocument();
  });

  it("el modal dice a quién se le envía la clave y qué falta en los demás", async () => {
    show();
    await screen.findByTestId("fletes-listos");
    await userEvent.click(screen.getByRole("button", { name: /Gestionar/ }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText(/2 todavía no: falta pagar el flete, debe su saldo/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Enviar clave al cliente" })).toBeEnabled();
    expect(within(within(dialog).getByRole("group", { name: "ORD-1" })).getByRole("button", { name: "🔑 Clave" })).toBeEnabled();
    const row3 = within(dialog).getByRole("group", { name: "ORD-3" });
    expect(within(row3).getByRole("button", { name: "🔑 Clave" })).toBeDisabled();
    expect(row3).toHaveTextContent("Debe S/ 50.00");
    expect(within(dialog).getByText("Cliente, al recibir")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Ya pagué el flete de ORD-2" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringContaining("/freight-paid"), { orderIds: ["o2"] }));
  });
});
