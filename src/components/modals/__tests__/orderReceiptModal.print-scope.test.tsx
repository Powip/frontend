import type { ReactNode } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { OrderLabelPrintRequest } from "@/components/order-labels/types";

// FEAT-40 F5: el modal nuevo de etiquetas. Con `mockLabelsEnabled = false` (cada beforeEach) los tests de hoy cubren
// la ruta vieja sin cambios.
let mockLabelsEnabled = false;
let mockLabelsDialog: ReactNode = null;
const mockOpenLabels = jest.fn();
const mockCloseLabels = jest.fn();
jest.mock("@/components/order-labels/useOrderLabelPrint", () => ({
  useOrderLabelPrint: () => ({ enabled: mockLabelsEnabled, open: mockOpenLabels, close: mockCloseLabels, dialog: mockLabelsDialog }),
}));
const lastLabelsRequest = () => mockOpenLabels.mock.calls.at(-1)![0] as OrderLabelPrintRequest;

import { useAuth } from "@/contexts/AuthContext";
import axios from "@/lib/axiosAuth";
import { downloadNotaVentaPdf } from "@/utils/downloadNotaVentaPdf";
import { buildOrderLabelDocument } from "@/utils/printOrderLabel";
import { toast } from "sonner";
import OrderReceiptModal from "../orderReceiptModal";

jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), patch: jest.fn() },
}));
jest.mock("@/utils/downloadNotaVentaPdf", () => ({
  downloadNotaVentaPdf: jest.fn(),
}));
jest.mock("@/utils/printOrderLabel", () => ({ buildOrderLabelDocument: jest.fn() }));
jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() },
}));
jest.mock("@/components/registrar-venta/SaleTrackingRecovery", () => ({
  SaleAssignmentStatus: () => null,
}));
jest.mock("@/components/registrar-venta/SaleUnitLifecycleActions", () => ({
  __esModule: true,
  default: ({ order, onUpdated }: any) => (
    <button
      onClick={() =>
        onUpdated({ ...order, status: "ANULADO", stockVersion: 3 })
      }
    >
      Simular devolución
    </button>
  ),
}));
jest.mock("../PaymentProofUploadModal", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("../orderReceiptView", () => ({
  __esModule: true,
  default: ({ data }: any) => <p>{data.orderNumber}</p>,
}));
jest.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }: any) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: any) => <div>{children}</div>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
  DialogDescription: ({ children }: any) => <p>{children}</p>,
  DialogFooter: ({ children }: any) => <div>{children}</div>,
}));
const LABEL_DOC = "<!DOCTYPE html><html><body>ETIQUETA</body></html>";
const auth = {
  company: { id: "company-a" },
  user: { id: "user-a" },
  accessToken: "fixture",
};
const receipt = {
  orderId: "order-1",
  orderNumber: "NV-001",
  status: "PREPARADO",
  customer: {},
  items: [],
};
const props = { open: true, orderId: "order-1", onClose: jest.fn() };
beforeEach(() => {
  jest.clearAllMocks();
  mockLabelsEnabled = false;
  mockLabelsDialog = null;
  jest.mocked(buildOrderLabelDocument).mockReset().mockResolvedValue(LABEL_DOC);
  jest.mocked(downloadNotaVentaPdf).mockReset().mockResolvedValue(undefined);
  jest.mocked(axios.patch).mockReset().mockResolvedValue({ data: {} });
  jest.mocked(useAuth).mockReturnValue({ auth } as any);
  process.env.NEXT_PUBLIC_API_VENTAS = "https://ventas.test";
  jest.mocked(axios.get).mockImplementation(async (url: any) => ({
    data: String(url).endsWith("/receipt")
      ? receipt
      : { id: "order-1", unitAssignmentStatus: "NONE" },
  }));
});
afterEach(() => jest.restoreAllMocks());

function loadOrder(status: string, tracked = false) {
  const header = {
    id: "order-1",
    status,
    unitAssignmentStatus: tracked ? "CONFIRMED" : "NONE",
    ...(tracked && {
      hasTrackedUnits: true,
      stockVersion: 1,
      confirmedStockVersion: 1,
    }),
  };
  jest.mocked(axios.get).mockImplementation(async (url: any) => ({
    data: String(url).endsWith("/receipt") ? { ...receipt, status } : header,
  }));
  return header;
}

async function openLabelPreview() {
  fireEvent.click(screen.getByRole("button", { name: "Imprimir" }));
  const frame = (await screen.findByTitle("Vista previa de la etiqueta")) as HTMLIFrameElement;
  fireEvent.load(frame);
  const frameWindow = frame.contentWindow as Window;
  jest.spyOn(frameWindow, "focus").mockImplementation(() => {});
  const print = jest.spyOn(frameWindow, "print").mockImplementation(() => {});
  const button = screen.getByRole("button", { name: "Imprimir etiqueta" });
  await waitFor(() => expect(button).toBeEnabled());
  return { frame, print, button };
}

describe("preparing an order when printing its label (FEAT-40 F0: vista previa)", () => {
  it.each(["PENDIENTE", "PAGADO"])(
    "abrir la vista previa no cambia %s; Imprimir etiqueta pasa a PREPARADO y después imprime",
    async (status) => {
      loadOrder(status);
      let finishPatch!: () => void;
      jest.mocked(axios.patch).mockImplementationOnce(
        () => new Promise((resolve) => { finishPatch = () => resolve({ data: {} }); }),
      );
      const onStatusChange = jest.fn();
      render(<OrderReceiptModal {...props} onStatusChange={onStatusChange} />);
      await screen.findByText("NV-001");
      const { frame, print, button } = await openLabelPreview();
      expect(frame.getAttribute("srcdoc")).toBe(LABEL_DOC);
      expect(buildOrderLabelDocument).toHaveBeenCalledWith(
        [{ receipt: expect.objectContaining({ orderId: "order-1" }), context: expect.objectContaining({ id: "order-1" }) }],
        auth.company,
      );
      expect(axios.patch).not.toHaveBeenCalled();
      fireEvent.click(button);
      expect(axios.patch).toHaveBeenCalledWith(
        "https://ventas.test/order-header/order-1",
        { status: "PREPARADO" },
      );
      expect(print).not.toHaveBeenCalled();
      expect(onStatusChange).not.toHaveBeenCalled();
      await act(async () => finishPatch());
      expect(print).toHaveBeenCalledTimes(1);
      expect(onStatusChange).toHaveBeenCalledTimes(1);
      expect(toast.success).toHaveBeenCalledWith("Estado actualizado a PREPARADO");
    },
  );

  it("reimprimir desde la misma vista previa no vuelve a pedir PREPARADO", async () => {
    loadOrder("PENDIENTE");
    render(<OrderReceiptModal {...props} />);
    await screen.findByText("NV-001");
    const { print, button } = await openLabelPreview();
    await act(async () => { fireEvent.click(button); });
    await act(async () => { fireEvent.click(button); });
    expect(axios.patch).toHaveBeenCalledTimes(1);
    expect(print).toHaveBeenCalledTimes(2);
  });

  it("pedido pagado con series reservadas usa el endpoint autenticado", async () => {
    loadOrder("PAGADO", true);
    render(<OrderReceiptModal {...props} />);
    await screen.findByText("NV-001");
    const { print, button } = await openLabelPreview();
    await act(async () => { fireEvent.click(button); });
    expect(axios.patch).toHaveBeenCalledWith(
      "https://ventas.test/order-header/manual/order-1/status",
      { status: "PREPARADO" },
    );
    expect(print).toHaveBeenCalledTimes(1);
  });

  it.each(["PREPARADO", "LLAMADO", "ASIGNADO_A_GUIA", "EN_ENVIO", "ENTREGADO", "ANULADO"])(
    "imprime %s sin volver a PREPARADO",
    async (status) => {
      loadOrder(status);
      render(<OrderReceiptModal {...props} />);
      await screen.findByText("NV-001");
      const { print, button } = await openLabelPreview();
      await act(async () => { fireEvent.click(button); });
      expect(print).toHaveBeenCalledTimes(1);
      expect(axios.patch).not.toHaveBeenCalled();
    },
  );

  it("si pasar a PREPARADO falla, no imprime y muestra el error del backend", async () => {
    loadOrder("PAGADO");
    jest.mocked(axios.patch).mockRejectedValueOnce({
      response: { data: { message: "Stock insuficiente para preparar el pedido" } },
    });
    const onStatusChange = jest.fn();
    render(<OrderReceiptModal {...props} onStatusChange={onStatusChange} />);
    await screen.findByText("NV-001");
    const { print, button } = await openLabelPreview();
    await act(async () => { fireEvent.click(button); });
    expect(toast.error).toHaveBeenCalledWith(
      "Stock insuficiente para preparar el pedido", { duration: 8000 },
    );
    expect(print).not.toHaveBeenCalled();
    expect(onStatusChange).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("la guarda de series pendientes bloquea antes de abrir la vista previa", async () => {
    jest.mocked(axios.get).mockImplementation(async (url: any) => ({
      data: String(url).endsWith("/receipt")
        ? { ...receipt, status: "PAGADO" }
        : { id: "order-1", status: "PAGADO", unitAssignmentStatus: "PENDING", hasTrackedUnits: true },
    }));
    render(<OrderReceiptModal {...props} />);
    await screen.findByText("NV-001");
    fireEvent.click(screen.getByRole("button", { name: "Imprimir" }));
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("pendiente"));
    expect(screen.queryByTitle("Vista previa de la etiqueta")).not.toBeInTheDocument();
    expect(buildOrderLabelDocument).not.toHaveBeenCalled();
    expect(axios.patch).not.toHaveBeenCalled();
  });

  it("cerrar el modal mientras PREPARADO está en curso no imprime", async () => {
    loadOrder("PENDIENTE");
    let finishPatch!: () => void;
    jest.mocked(axios.patch).mockImplementationOnce(
      () => new Promise((resolve) => { finishPatch = () => resolve({ data: {} }); }),
    );
    const onStatusChange = jest.fn();
    const view = render(<OrderReceiptModal {...props} onStatusChange={onStatusChange} />);
    await screen.findByText("NV-001");
    const { print, button } = await openLabelPreview();
    fireEvent.click(button);
    view.rerender(<OrderReceiptModal {...props} onStatusChange={onStatusChange} open={false} />);
    await act(async () => finishPatch());
    expect(print).not.toHaveBeenCalled();
    expect(onStatusChange).not.toHaveBeenCalled();
  });
});
it.each(["company", "order", "close"])(
  "cancels private PDF work on %s change and immediately hides the old receipt",
  async (change) => {
    let finish!: () => void;
    jest.mocked(downloadNotaVentaPdf).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const view = render(<OrderReceiptModal {...props} />);
    await screen.findByText("NV-001");
    fireEvent.click(screen.getByRole("button", { name: "Nota de venta" }));
    await waitFor(() => expect(downloadNotaVentaPdf).toHaveBeenCalledTimes(1));
    const options = jest.mocked(downloadNotaVentaPdf).mock.calls[0][3]!;
    expect(options.isCurrent?.()).toBe(true);
    jest.mocked(axios.get).mockImplementation(() => new Promise(() => {}));
    if (change === "company")
      jest.mocked(useAuth).mockReturnValue({
        auth: { ...auth, company: { id: "company-b" } },
      } as any);
    view.rerender(
      <OrderReceiptModal
        {...props}
        orderId={change === "order" ? "order-2" : "order-1"}
        open={change !== "close"}
      />,
    );
    expect(options.signal?.aborted).toBe(true);
    expect(options.isCurrent?.()).toBe(false);
    expect(screen.queryByText("NV-001")).not.toBeInTheDocument();
    await act(async () => finish());
  },
);
it("cerrar el modal mientras la vista previa espera no imprime", async () => {
  let finish!: (html: string) => void;
  jest.mocked(buildOrderLabelDocument).mockImplementation(
    () => new Promise((resolve) => { finish = resolve; }),
  );
  const print = jest.spyOn(window, "print").mockImplementation(() => {});
  const view = render(<OrderReceiptModal {...props} />);
  await screen.findByText("NV-001");
  fireEvent.click(screen.getByRole("button", { name: "Imprimir" }));
  await waitFor(() => expect(buildOrderLabelDocument).toHaveBeenCalledTimes(1));
  view.unmount();
  await act(async () => finish(LABEL_DOC));
  expect(print).not.toHaveBeenCalled();
  expect(axios.patch).not.toHaveBeenCalled();
  print.mockRestore();
});
it("does not offer printing when the authenticated response belongs to another order", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest
    .mocked(axios.get)
    .mockImplementation(async (url: any) => ({
      data: String(url).endsWith("/receipt")
        ? { ...receipt, orderId: "foreign-order" }
        : { id: "order-1", unitAssignmentStatus: "NONE" },
    }));
  render(<OrderReceiptModal {...props} />);
  await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(2));
  expect(screen.queryByText("NV-001")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Imprimir" })).toBeDisabled();
  expect(buildOrderLabelDocument).not.toHaveBeenCalled();
  jest.restoreAllMocks();
});

it("reloads the confirmed receipt and cancels old document work after returning its units", async () => {
  let finish!: () => void;
  jest.mocked(downloadNotaVentaPdf).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const delivered = {
    ...receipt,
    status: "ENTREGADO",
    stockVersion: 2,
    confirmedStockVersion: 2,
  };
  jest
    .mocked(axios.get)
    .mockImplementation(async (url: any) => ({
      data: String(url).endsWith("/receipt")
        ? delivered
        : { id: "order-1", status: "ENTREGADO", stockVersion: 2 },
    }));
  render(<OrderReceiptModal {...props} />);
  await screen.findByText("NV-001");
  fireEvent.click(screen.getByRole("button", { name: "Nota de venta" }));
  const oldOperation = jest.mocked(downloadNotaVentaPdf).mock.calls[0][3]!;
  let respond!: (value: any) => void;
  const returned = {
    ...delivered,
    status: "ANULADO",
    stockVersion: 3,
    confirmedStockVersion: 3,
  };
  jest.mocked(axios.get).mockImplementation((url: any) =>
    String(url).endsWith("/receipt")
      ? new Promise((resolve) => {
          respond = resolve;
        })
      : Promise.resolve({
          data: { id: "order-1", status: "ANULADO", stockVersion: 3 },
        }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Simular devolución" }));
  expect(screen.getByRole("button", { name: "Nota de venta" })).toBeDisabled();
  expect(oldOperation.signal?.aborted).toBe(true);
  await waitFor(() => expect(respond).toBeDefined());
  await act(async () => {
    respond({ data: returned });
    finish();
  });
  await screen.findByText("NV-001");
  fireEvent.click(screen.getByRole("button", { name: "Nota de venta" }));
  expect(jest.mocked(downloadNotaVentaPdf).mock.calls[1][0]).toMatchObject({
    status: "ANULADO",
    stockVersion: 3,
  });
});

describe("Lead link for a confirmed sale with deferred stock", () => {
  const deferred = (status: string) => ({
    id: "order-1",
    status,
    unitAssignmentStatus: "NONE",
    externalSource: "shopify",
    commercialStage: "SALE",
    commercialStockState: "DEFERRED",
    commercialLeadId: "lead-1",
  });
  function loadDeferred(status: string) {
    const header = deferred(status);
    jest.mocked(axios.get).mockImplementation(async (url: any) => ({
      data: String(url).endsWith("/receipt") ? { ...receipt, status } : header,
    }));
  }

  it.each(["PENDIENTE", "PAGADO"])(
    "does not ask to prepare the reservation from the Lead when %s: marking it Preparado registers it",
    async (status) => {
      loadDeferred(status);
      render(<OrderReceiptModal {...props} />);
      await screen.findByText("NV-001");
      expect(screen.queryByRole("link", { name: /Preparar reserva de stock/ })).not.toBeInTheDocument();
    },
  );

  it("keeps the Lead link for a deferred sale that cannot be prepared by marking Preparado", async () => {
    loadDeferred("PREVENTA");
    render(<OrderReceiptModal {...props} />);
    await screen.findByText("NV-001");
    expect(screen.getByRole("link", { name: /Preparar reserva de stock/ })).toBeInTheDocument();
  });
});

describe("FEAT-40 F5 · modal nuevo", () => {
  beforeEach(() => {
    mockLabelsEnabled = true;
  });

  async function openReceipt(status: string, onStatusChange?: () => void) {
    loadOrder(status);
    const view = render(<OrderReceiptModal {...props} onStatusChange={onStatusChange} />);
    await screen.findByText("NV-001");
    return view;
  }
  const clickPrint = () => fireEvent.click(screen.getByRole("button", { name: "Imprimir" }));

  const guards: [string, Record<string, unknown>, unknown][] = [
    [
      "series pendientes",
      { status: "PAGADO", unitAssignmentStatus: "PENDING", hasTrackedUnits: true },
      expect.stringContaining("pendiente"),
    ],
    [
      "reserva de stock diferida",
      { status: "PREVENTA", unitAssignmentStatus: "NONE", commercialStage: "SALE", commercialStockState: "DEFERRED", commercialLeadId: "lead-1" },
      "Compra confirmada. Prepara la reserva de stock desde el Lead antes de preparar o despachar el pedido.",
    ],
  ];
  it.each(guards)("la guarda de %s sigue frenando antes de abrir el modal", async (_name, header, message) => {
    jest.mocked(axios.get).mockImplementation(async (url: any) => ({
      data: String(url).endsWith("/receipt") ? { ...receipt, status: header.status } : { id: "order-1", ...header },
    }));
    render(<OrderReceiptModal {...props} />);
    await screen.findByText("NV-001");
    clickPrint();
    expect(toast.error).toHaveBeenCalledWith(message);
    expect(mockOpenLabels).not.toHaveBeenCalled();
    expect(buildOrderLabelDocument).not.toHaveBeenCalled();
    expect(axios.patch).not.toHaveBeenCalled();
  });

  it.each(["PENDIENTE", "PAGADO"])(
    "«Imprimir» abre el modal en Picking sin PATCH; beforePrint hace el PATCH de hoy y deja imprimir (%s)",
    async (status) => {
      const onStatusChange = jest.fn();
      await openReceipt(status, onStatusChange);
      clickPrint();
      expect(mockOpenLabels).toHaveBeenCalledTimes(1);
      expect(axios.patch).not.toHaveBeenCalled();
      expect(buildOrderLabelDocument).not.toHaveBeenCalled();
      expect(screen.queryByTitle("Vista previa de la etiqueta")).not.toBeInTheDocument();
      const req = lastLabelsRequest();
      expect(req).toMatchObject({ initialTab: "picking", orders: [{ id: "order-1" }] });
      expect(req.isCurrent!()).toBe(true);
      await expect(req.beforePrint!(["order-1"])).resolves.toBe(true);
      expect(axios.patch).toHaveBeenCalledWith("https://ventas.test/order-header/order-1", { status: "PREPARADO" });
      expect(toast.success).toHaveBeenCalledWith("Estado actualizado a PREPARADO");
      expect(onStatusChange).toHaveBeenCalledTimes(1);
    },
  );

  it("beforePrint repetido en la misma apertura no repite el PATCH", async () => {
    await openReceipt("PENDIENTE");
    clickPrint();
    const req = lastLabelsRequest();
    await expect(req.beforePrint!(["order-1"])).resolves.toBe(true);
    await expect(req.beforePrint!(["order-1"])).resolves.toBe(true);
    expect(axios.patch).toHaveBeenCalledTimes(1);
  });

  it("pedido pagado con series reservadas: beforePrint usa el endpoint autenticado de hoy", async () => {
    loadOrder("PAGADO", true);
    render(<OrderReceiptModal {...props} />);
    await screen.findByText("NV-001");
    clickPrint();
    await expect(lastLabelsRequest().beforePrint!(["order-1"])).resolves.toBe(true);
    expect(axios.patch).toHaveBeenCalledWith(
      "https://ventas.test/order-header/manual/order-1/status",
      { status: "PREPARADO" },
    );
  });

  it("si el PATCH falla, beforePrint da false y muestra el mensaje del backend", async () => {
    jest.mocked(axios.patch).mockRejectedValueOnce({ response: { data: { message: "Sin stock reservado" } } });
    const onStatusChange = jest.fn();
    await openReceipt("PAGADO", onStatusChange);
    clickPrint();
    await expect(lastLabelsRequest().beforePrint!(["order-1"])).resolves.toBe(false);
    expect(toast.error).toHaveBeenCalledWith("Sin stock reservado", { duration: 8000 });
    expect(toast.success).not.toHaveBeenCalled();
    expect(onStatusChange).not.toHaveBeenCalled();
  });

  it("sin mensaje del backend, beforePrint da false con el aviso de hoy y se puede reintentar", async () => {
    jest.mocked(axios.patch).mockRejectedValueOnce(new Error("Network Error"));
    await openReceipt("PENDIENTE");
    clickPrint();
    const req = lastLabelsRequest();
    await expect(req.beforePrint!(["order-1"])).resolves.toBe(false);
    expect(toast.error).toHaveBeenCalledWith("No se pudo actualizar el estado");
    await expect(req.beforePrint!(["order-1"])).resolves.toBe(true);
    expect(axios.patch).toHaveBeenCalledTimes(2);
  });

  it("ya PREPARADO: beforePrint da true sin PATCH", async () => {
    await openReceipt("PREPARADO");
    clickPrint();
    await expect(lastLabelsRequest().beforePrint!(["order-1"])).resolves.toBe(true);
    expect(axios.patch).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("onClose libera la operación (release): cerrar después el comprobante ya no la cancela", async () => {
    // `release` saca la operación del alcance del comprobante: el cierre cancela solo las que siguen en él.
    const created: AbortController[] = [];
    const RealAbortController = globalThis.AbortController;
    globalThis.AbortController = class extends RealAbortController {
      constructor() {
        super();
        created.push(this);
      }
    };
    try {
      const view = await openReceipt("PREPARADO");
      const before = created.length;
      clickPrint();
      const released = lastLabelsRequest();
      clickPrint();
      const kept = lastLabelsRequest();
      expect(created).toHaveLength(before + 2);
      const [releasedOperation, keptOperation] = created.slice(before);
      act(() => released.onClose!());
      view.rerender(<OrderReceiptModal {...props} open={false} />);
      expect(keptOperation.signal.aborted).toBe(true);
      expect(releasedOperation.signal.aborted).toBe(false);
      // Igual ninguna imprime: el comprobante ya no es el de la apertura.
      expect(released.isCurrent!()).toBe(false);
      expect(kept.isCurrent!()).toBe(false);
    } finally {
      globalThis.AbortController = RealAbortController;
    }
  });

  it.each([
    ["cerrar el comprobante", { open: false }],
    ["cambiar de pedido", { orderId: "order-2" }],
  ])("%s → close llamado; el gancho viejo ya no hace PATCH", async (_name, change) => {
    const view = await openReceipt("PENDIENTE");
    clickPrint();
    const req = lastLabelsRequest();
    mockCloseLabels.mockClear();
    // Un re-render sin cambios no lo cierra.
    view.rerender(<OrderReceiptModal {...props} />);
    expect(mockCloseLabels).not.toHaveBeenCalled();
    jest.mocked(axios.get).mockImplementation(() => new Promise(() => {}));
    view.rerender(<OrderReceiptModal {...props} {...change} />);
    expect(mockCloseLabels).toHaveBeenCalledTimes(1);
    expect(req.isCurrent!()).toBe(false);
    await expect(req.beforePrint!(["order-1"])).resolves.toBe(false);
    expect(axios.patch).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("recargar el comprobante (devolución) cierra el modal de etiquetas: su operación ya no imprimiría", async () => {
    await openReceipt("PENDIENTE");
    clickPrint();
    const req = lastLabelsRequest();
    mockCloseLabels.mockClear();
    jest.mocked(axios.get).mockImplementation(() => new Promise(() => {}));
    fireEvent.click(screen.getByRole("button", { name: "Simular devolución" }));
    expect(mockCloseLabels).toHaveBeenCalledTimes(1);
    expect(req.isCurrent!()).toBe(false);
  });

  it("cerrar el comprobante mientras beforePrint espera el PATCH: da false sin avisos (m4: queda PREPARADO, aceptado)", async () => {
    let finishPatch!: () => void;
    jest.mocked(axios.patch).mockImplementationOnce(
      () => new Promise((resolve) => { finishPatch = () => resolve({ data: {} }); }),
    );
    const onStatusChange = jest.fn();
    const view = await openReceipt("PENDIENTE", onStatusChange);
    clickPrint();
    const pending = lastLabelsRequest().beforePrint!(["order-1"]);
    expect(axios.patch).toHaveBeenCalledTimes(1);
    view.rerender(<OrderReceiptModal {...props} onStatusChange={onStatusChange} open={false} />);
    finishPatch();
    await expect(pending).resolves.toBe(false);
    expect(toast.success).not.toHaveBeenCalled();
    expect(onStatusChange).not.toHaveBeenCalled();
  });

  it("el modal de etiquetas sigue montado mientras el comprobante recarga o falla", async () => {
    mockLabelsDialog = <div data-testid="labels-dialog" />;
    await openReceipt("PENDIENTE");
    const node = screen.getByTestId("labels-dialog");
    let fail!: (reason: unknown) => void;
    jest.mocked(axios.get).mockImplementation(() => new Promise((_, reject) => { fail = reject; }));
    jest.spyOn(console, "error").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "Simular devolución" }));
    expect(screen.getByText("Cargando comprobante...")).toBeInTheDocument();
    expect(screen.getByTestId("labels-dialog")).toBe(node);
    await act(async () => fail(new Error("Network Error")));
    expect(screen.queryByText("Cargando comprobante...")).not.toBeInTheDocument();
    expect(screen.queryByText("NV-001")).not.toBeInTheDocument();
    expect(screen.getByTestId("labels-dialog")).toBe(node);
  });
});
