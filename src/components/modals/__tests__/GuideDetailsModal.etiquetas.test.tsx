import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import axios from "@/lib/axiosAuth";
import GuideDetailsModal from "../GuideDetailsModal";

jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), patch: jest.fn(), post: jest.fn() },
}));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), warning: jest.fn(), success: jest.fn() } }));
jest.mock("@/hooks/useInvalidateBusinessData", () => ({ useInvalidateBusinessData: () => jest.fn() }));
jest.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div>{children}</div> : null,
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  DialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock("@/components/modals/PaymentVerificationModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/shalom/SendToShalomModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/olva/send-to-olva/SendToOlvaModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/aliclik/SendToAliclikGuideModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/eva/SendToEvaGuideModal", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/modals/ShalomShippingLabelsModal", () => ({ __esModule: true, default: () => null }));
jest.mock("qrcode", () => ({ toDataURL: jest.fn().mockResolvedValue("data:image/png;base64,qr") }));
jest.mock("jsbarcode", () => jest.fn());

const guide = {
  id: "guide-1",
  companyId: "company-1",
  guideNumber: "GE-1",
  storeId: "store-1",
  courierName: "COURIER MIKE",
  orderIds: ["order-1", "order-2"],
  status: "APROBADA",
  created_at: "2026-12-07T12:00:00Z",
  updated_at: "2026-12-07T12:00:00Z",
};
const receipt = (id: string, orderNumber: string) => ({
  id,
  orderId: id,
  companyId: "company-1",
  orderNumber,
  status: "EN_ENVIO",
  createdAt: "2026-12-06T12:00:00Z",
  salesChannel: "WEB",
  deliveryType: "DOMICILIO",
  customer: { fullName: `Cliente ${orderNumber}`, phoneNumber: "999999999", address: "Jr Uno 1" },
  payments: [],
  items: [{ productName: "Panetón", sku: "P1", quantity: 2, unitPrice: 20, subtotal: 40, discountAmount: 0 }],
  totals: {
    productsTotal: 40, taxTotal: 0, shippingTotal: 10, discountTotal: 0,
    grandTotal: 50, totalPaid: 0, pendingAmount: 50,
  },
});

function setup() {
  jest.mocked(axios.get).mockImplementation(async (url) => {
    const u = String(url);
    if (u.includes("shipping-guides")) return { data: guide };
    const id = u.includes("order-2") ? "order-2" : "order-1";
    if (u.endsWith("/receipt")) return { data: receipt(id, id === "order-1" ? "ORD-1" : "ORD-2") };
    return { data: { id, storeId: "store-1", courier: null, status: "EN_ENVIO", callbackAt: null } };
  });
  return render(<GuideDetailsModal open guideId="guide-1" onClose={jest.fn()} />);
}
function popup() {
  const html: string[] = [];
  const win = {
    document: {
      write: jest.fn((v: string) => html.push(v)),
      open: jest.fn(),
      close: jest.fn(),
      createElement: jest.fn(() => ({ textContent: "" })),
      head: { appendChild: jest.fn((node: { textContent: string }) => html.push(node.textContent)) },
      querySelectorAll: jest.fn(() => []),
    },
    onload: null as null | (() => void),
    focus: jest.fn(),
    print: jest.fn(),
    close: jest.fn(),
    closed: false,
  };
  const open = jest.spyOn(window, "open").mockReturnValue(win as unknown as Window);
  return { html, win, open };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useAuth).mockReturnValue({
    auth: {
      accessToken: "token",
      user: { id: "user-1" },
      company: { id: "company-1", name: "AMA SAC", cuit: "20600000000", stores: [{ id: "store-1", name: "Central" }] },
    },
  } as unknown as ReturnType<typeof useAuth>);
});
afterEach(() => jest.restoreAllMocks());

const button = () => screen.findByRole("button", { name: "Imprimir etiquetas" });

test("el botón va justo antes de «Exportar Excel»", async () => {
  setup();
  const names = [...(await button()).parentElement!.querySelectorAll("button")].map((b) => b.textContent);
  expect(names.indexOf("Imprimir etiquetas")).toBe(names.indexOf("Exportar Excel") - 1);
});

test("sin pedidos marcados avisa y no abre ventana", async () => {
  setup();
  const { open } = popup();
  fireEvent.click(await button());
  expect(toast.warning).toHaveBeenCalledWith("Selecciona al menos un pedido para imprimir");
  expect(open).not.toHaveBeenCalled();
});

test("una etiqueta por pedido marcado, con courier de la guía y «-» en lo que falta", async () => {
  setup();
  const { html, win } = popup();
  await button();
  fireEvent.click(screen.getByText("Seleccionar todos").previousElementSibling!);
  fireEvent.click(await button());
  await waitFor(() => expect(win.onload).not.toBeNull());
  win.onload!();
  const out = html.join("");
    expect(out.match(/class="tracking-value">-</g)).toHaveLength(2);
    expect(html[html.length - 1]).toContain("size: 100mm 150mm");
  expect(out.match(/class="label-page"/g)).toHaveLength(2);
  expect(out.match(/page-break-after: always/g)).toHaveLength(1);
  // FEAT-40 F0: el encabezado es la marca de la tienda del pedido, sin razón social ni RUC.
  expect(out.match(/<div class="company-name">Central<\/div>/g)).toHaveLength(2);
  expect(out).not.toContain("AMA SAC");
  expect(out).not.toContain("RUC ");
  for (const text of ["ORD-1", "ORD-2", "COURIER MIKE", "Almacén<br/><b>Central</b>", "Entrega: <b>-</b>", "<b>Ref:</b> -"]) {
    expect(out).toContain(text);
  }
  expect(win.print).toHaveBeenCalledTimes(1);
});
