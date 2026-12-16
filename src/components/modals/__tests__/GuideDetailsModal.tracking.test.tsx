import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import axios from "@/lib/axiosAuth";
import { generateQR } from "@/utils/printOrderLabel";
import { printShippingGuide } from "@/utils/printShippingGuide";
import GuideDetailsModal, { type OrderDetail, type ShippingGuide } from "../GuideDetailsModal";

jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), patch: jest.fn(), post: jest.fn() },
}));
jest.mock("sonner", () => ({
  toast: { error: jest.fn(), warning: jest.fn(), success: jest.fn() },
}));
jest.mock("@/hooks/useInvalidateBusinessData", () => ({
  useInvalidateBusinessData: () => jest.fn(),
}));
jest.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div>{children}</div> : null,
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  DialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock("@/components/modals/PaymentVerificationModal", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/components/shalom/SendToShalomModal", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/components/olva/send-to-olva/SendToOlvaModal", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/components/olva/OlvaOrderShipmentCell", () => ({
  OlvaOrderShipmentCell: ({ guideId, orderId }: { guideId: string; orderId: string }) => (
    <span data-testid="olva-order-shipment">{`${guideId}:${orderId}`}</span>
  ),
}));
jest.mock("@/components/aliclik/SendToAliclikGuideModal", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/components/eva/SendToEvaGuideModal", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/components/modals/ShalomShippingLabelsModal", () => ({
  __esModule: true,
  default: ({ open, orders }: { open: boolean; orders: unknown[] }) =>
    open ? <div data-testid="shalom-label-orders">{JSON.stringify(orders)}</div> : null,
}));
jest.mock("@/utils/printOrderLabel", () => ({
  generateQR: jest.fn().mockResolvedValue("data:image/png;base64,qr"),
  generateBarcode: () => "",
}));
jest.mock("@/utils/printShippingGuide", () => ({
  printShippingGuide: jest.fn().mockResolvedValue(undefined),
}));

const unitId = "00000000-0000-4000-8000-000000000001";
const code = "0" + "X".repeat(99);
const guide: ShippingGuide = {
  id: "guide-1",
  companyId: "company-1",
  guideNumber: "GUIA-001",
  storeId: "store-1",
  orderIds: ["order-1"],
  status: "CREADA",
  created_at: "2026-10-17T12:00:00Z",
  updated_at: "2026-10-17T12:00:00Z",
};
const receipt = (): OrderDetail => ({
  id: "order-1",
  orderId: "order-1",
  companyId: "company-1",
  orderNumber: "PED-001",
  status: "EN_ENVIO",
  grandTotal: 100,
  customer: { fullName: "Cliente privado", phoneNumber: "999999999", address: "Dirección" },
  payments: [],
  unitCatalogValidated: true,
  unitAssignmentStatus: "CONFIRMED",
  stockVersion: 2,
  confirmedStockVersion: 2,
  items: [
    {
      productName: "Equipo serial",
      sku: "E",
      quantity: 1,
      unitPrice: 100,
      trackingMode: "SERIAL",
      unitIds: [unitId],
      units: [{ id: unitId, code, status: "RESERVED" }],
    },
  ],
});
const session = (company = "company-1", user = "user-1") => ({
  accessToken: "token",
  company: { id: company, name: "Empresa", stores: [] },
  user: { id: user },
});
function setAuth(auth: ReturnType<typeof session> | null) {
  jest.mocked(useAuth).mockReturnValue({ auth } as ReturnType<typeof useAuth>);
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
function setup(data = receipt(), guideData = guide) {
  jest.mocked(axios.get).mockImplementation(async (url) => ({
    data: String(url).includes("shipping-guides") ? guideData : data,
  }));
  return render(<GuideDetailsModal open guideId="guide-1" onClose={jest.fn()} />);
}
function popup() {
  const html: string[] = [];
  const win = {
    document: {
      open: jest.fn(),
      write: jest.fn((value: string) => html.push(value)),
      close: jest.fn(),
    },
    focus: jest.fn(),
    print: jest.fn(),
    close: jest.fn(),
    closed: false,
    onload: null as null | (() => void),
  };
  win.document.open.mockImplementation(() => {
    win.onload = null;
  });
  jest.spyOn(window, "open").mockReturnValue(win as unknown as Window);
  return { html, win };
}
beforeEach(() => {
  jest.clearAllMocks();
  setAuth(session());
  process.env.NEXT_PUBLIC_API_VENTAS = "https://ventas.test";
  process.env.NEXT_PUBLIC_API_COURIER = "https://courier.test";
  jest.mocked(generateQR).mockResolvedValue("data:image/png;base64,qr");
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("GuideDetailsModal: lectura e impresión con IMEI/series", () => {
  it("keeps a one-cent debt key hidden while allowing new metadata to be saved without clearing the hidden key", async () => {
    const data = {
      ...receipt(),
      shippingKey: "SECRET-EXISTING",
      payments: [{ status: "PAID", amount: 99.99 }],
      totals: { grandTotal: 100, totalPaid: 99.99, pendingAmount: 0.01 },
    };
    jest.mocked(axios.patch).mockResolvedValue({ data: {} });
    setup(data);
    fireEvent.click(await screen.findByText("PED-001"));
    const keyInput = await screen.findByPlaceholderText("Registrar nueva clave (oculta)");
    expect(keyInput).toHaveAttribute("type", "password");
    expect(keyInput).toHaveValue("");
    expect(keyInput).toBeEnabled();
    expect(screen.queryByDisplayValue("SECRET-EXISTING")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Guardar Tracking" }));
    await waitFor(() => expect(axios.patch).toHaveBeenCalledTimes(1));
    expect(jest.mocked(axios.patch).mock.calls[0][1]).not.toHaveProperty("shippingKey");
    fireEvent.change(keyInput, { target: { value: "NEW-SECRET" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar Tracking" }));
    await waitFor(() => expect(axios.patch).toHaveBeenCalledTimes(2));
    expect(jest.mocked(axios.patch).mock.calls[1][1]).toMatchObject({ shippingKey: "NEW-SECRET" });
  });
  it("lee comprobantes autenticados exactos y pasa snapshots confirmados a la guía", async () => {
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Imprimir Guía" }));
    expect(axios.get).toHaveBeenCalledWith(
      "https://ventas.test/order-header/manual/order-1/receipt",
      expect.objectContaining({
        headers: { Authorization: "Bearer token" },
        signal: expect.any(AbortSignal),
      }),
    );
    expect(printShippingGuide).toHaveBeenCalledWith(
      guide,
      [receipt()],
      expect.objectContaining({ id: "company-1" }),
      expect.objectContaining({ isCurrent: expect.any(Function), signal: expect.any(AbortSignal) }),
    );
  });
  it.each(["order", "company"])(
    "descarta un comprobante con %s ajeno sin fallback público",
    async (field) => {
      setup({
        ...receipt(),
        ...(field === "order" ? { orderId: "other-order" } : { companyId: "other-company" }),
      });
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith("No se pudo cargar la información de la guía"),
      );
      expect(screen.queryByRole("button", { name: "Imprimir Guía" })).not.toBeInTheDocument();
      expect(
        jest
          .mocked(axios.get)
          .mock.calls.some(([url]) => String(url).includes("/order-header/order-1/receipt")),
      ).toBe(false);
    },
  );
  it("un error de autorización no reintenta el comprobante público", async () => {
    jest.mocked(axios.get).mockImplementation(async (url) => {
      if (String(url).includes("shipping-guides")) return { data: guide };
      throw { response: { status: 403 } };
    });
    render(<GuideDetailsModal open guideId="guide-1" onClose={jest.fn()} />);
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(printShippingGuide).not.toHaveBeenCalled();
  });
  it.each(["company", "user", "guide", "close"])(
    "descarta una lectura tardía al cambiar %s",
    async (change) => {
      const pending = deferred<{ data: OrderDetail }>();
      jest
        .mocked(axios.get)
        .mockImplementation(async (url) =>
          String(url).includes("shipping-guides") ? { data: guide } : pending.promise,
        );
      const view = render(<GuideDetailsModal open guideId="guide-1" onClose={jest.fn()} />);
      await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(2));
      if (change === "company") setAuth(session("company-2"));
      if (change === "user") setAuth(session("company-1", "user-2"));
      jest.mocked(axios.get).mockImplementation(() => new Promise(() => undefined));
      view.rerender(
        <GuideDetailsModal
          open={change !== "close"}
          guideId={change === "guide" ? "guide-2" : "guide-1"}
          onClose={jest.fn()}
        />,
      );
      await act(async () => pending.resolve({ data: receipt() }));
      expect(screen.queryByText("Cliente privado")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Imprimir Guía" })).not.toBeInTheDocument();
    },
  );
  it("una vista pública conserva NONE y nunca imprime identidades privadas inyectadas", async () => {
    setAuth(null);
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Imprimir Guía" }));
    expect(axios.get).toHaveBeenCalledWith(
      "https://ventas.test/order-header/order-1/receipt",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    const data = jest.mocked(printShippingGuide).mock.calls[0][1][0];
    expect(data.items[0].units).toBeUndefined();
    expect(data.items[0].unitIds).toBeUndefined();
  });
  it("la etiqueta de bulto incluye códigos completos por producto y escapa el texto", async () => {
    const data = receipt();
    data.items[0].productName = '<script>alert("producto")</script>';
    data.customer.fullName = '<img src=x onerror="alert(1)">';
    const print = popup();
    setup(data);
    fireEvent.click(await screen.findByRole("button", { name: "Imprimir etiqueta de envío" }));
    await waitFor(() => expect(print.html).toHaveLength(2));
    const doc = new DOMParser().parseFromString(print.html[1], "text/html");
    expect(doc.querySelector(".unit-code")?.textContent).toBe(`Serie: ${code}`);
    expect(doc.querySelector(".lc-unit-item")?.textContent).toContain(data.items[0].productName);
    expect(doc.querySelector("script,[onerror]")).toBeNull();
    expect(print.win.print).not.toHaveBeenCalled();
    await act(async () => print.win.onload?.());
    expect(print.win.print).toHaveBeenCalledTimes(1);
  });
  it("la etiqueta NONE conserva el diseño sin agregar un bloque de productos", async () => {
    const data = receipt();
    data.items = [
      { productName: "Accesorio", sku: "A", quantity: 1, unitPrice: 100, trackingMode: "NONE" },
    ];
    const print = popup();
    setup(data);
    fireEvent.click(await screen.findByRole("button", { name: "Imprimir etiqueta de envío" }));
    await waitFor(() => expect(print.html).toHaveLength(2));
    expect(print.html[1]).not.toContain('class="lc-row lc-unit-item"');
    expect(print.html[1]).not.toContain('class="unit-codes"');
    expect(print.html[1]).toContain("1 ítem");
    await act(async () => print.win.onload?.());
  });
  it("la etiqueta de guía usa la entrega aceptada del comprobante en vez de la oficina anterior", async () => {
    const data = {
      ...receipt(),
      shippingOffice: "Oficina anterior",
      delivery: {
        type: "AGENCY",
        department: "Ancash",
        province: "Huaraz",
        district: "Huaraz",
        address: "Av. Nueva 456",
        agency: "Shalom Huaraz",
      },
    };
    const print = popup();
    setup(data);
    fireEvent.click(await screen.findByRole("button", { name: "Imprimir etiqueta de envío" }));
    await waitFor(() => expect(print.html).toHaveLength(2));
    const doc = new DOMParser().parseFromString(print.html[1], "text/html");
    // FEAT-40 F0 (doc §7.7): en recojo en agencia se imprime la agencia, no la dirección del cliente.
    expect(doc.body.textContent).toContain("Agencia: Shalom Huaraz");
    expect(doc.body.textContent).not.toContain("Av. Nueva 456");
    expect(doc.body.textContent).not.toContain("Oficina anterior");
    await act(async () => print.win.onload?.());
  });
  it("conserva el lote completo en orden y el aviso del pedido aún no confirmado", async () => {
    const second = {
      ...receipt(),
      id: "order-2",
      orderId: "order-2",
      orderNumber: "PED-002",
      unitAssignmentStatus: "PENDING",
    };
    jest.mocked(axios.get).mockImplementation(async (url) => ({
      data: String(url).includes("shipping-guides")
        ? { ...guide, orderIds: ["order-1", "order-2"] }
        : String(url).includes("order-2")
          ? second
          : receipt(),
    }));
    const print = popup();
    render(<GuideDetailsModal open guideId="guide-1" onClose={jest.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Imprimir etiqueta de envío" }));
    await waitFor(() => expect(print.html).toHaveLength(2));
    const doc = new DOMParser().parseFromString(print.html[1], "text/html");
    const labels = [...doc.querySelectorAll(".label-page")];
    expect(labels).toHaveLength(2);
    expect(labels[0].querySelector(".lc-order-number")?.textContent).toBe("PED-001");
    expect(labels[0].querySelector(".unit-code")?.textContent).toBe(`Serie: ${code}`);
    expect(labels[1].querySelector(".lc-order-number")?.textContent).toBe("PED-002");
    expect(labels[1].querySelector(".unit-code")).toBeNull();
    expect(labels[1].textContent).toContain("Códigos pendientes de confirmación");
    await act(async () => print.win.onload?.());
  });
  it("cierra la etiqueta mientras genera QR si cambia la sesión", async () => {
    const qr = deferred<string>();
    jest.mocked(generateQR).mockReturnValue(qr.promise);
    const print = popup(),
      view = setup();
    fireEvent.click(await screen.findByRole("button", { name: "Imprimir etiqueta de envío" }));
    setAuth(session("company-1", "user-2"));
    view.rerender(<GuideDetailsModal open guideId="guide-1" onClose={jest.fn()} />);
    expect(print.win.close).toHaveBeenCalled();
    await act(async () => qr.resolve("data:image/png;base64,qr"));
    expect(print.html).toHaveLength(1);
    expect(print.win.print).not.toHaveBeenCalled();
  });
  it("cierra la ventana ya cargada al cerrar el modal antes de imprimir", async () => {
    const print = popup(),
      view = setup();
    fireEvent.click(await screen.findByRole("button", { name: "Imprimir etiqueta de envío" }));
    await waitFor(() => expect(print.html).toHaveLength(2));
    const lateLoad = print.win.onload;
    view.rerender(<GuideDetailsModal open={false} guideId="guide-1" onClose={jest.fn()} />);
    await act(async () => lateLoad?.());
    expect(print.win.close).toHaveBeenCalled();
    expect(print.win.print).not.toHaveBeenCalled();
  });
});

describe("GuideDetailsModal: etiqueta oficial de envío Shalom", () => {
  it.each(["Shalom", " shalom ", "SHALOM"])(
    "abre el documento oficial para courier %s y conserva la etiqueta de despacho",
    async (courierName) => {
      setup(
        { ...receipt(), externalTrackingNumber: "101818469", shippingCode: "WJPH" },
        { ...guide, courierName },
      );
      fireEvent.click(await screen.findByRole("button", { name: "Etiqueta de envío Shalom" }));
      expect(JSON.parse(screen.getByTestId("shalom-label-orders").textContent!)).toEqual([
        expect.objectContaining({
          id: "order-1",
          courier: "Shalom",
          externalTrackingNumber: "101818469",
          shippingCode: "WJPH",
        }),
      ]);
      expect(
        screen.getByRole("button", { name: "Imprimir etiqueta de despacho" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Imprimir etiqueta de envío" }),
      ).not.toBeInTheDocument();
      expect(generateQR).not.toHaveBeenCalled();
      expect(printShippingGuide).not.toHaveBeenCalled();
    },
  );

  it("pasa ambos pedidos por ID y normaliza tracking camelCase y snake_case", async () => {
    const first = { ...receipt(), externalTrackingNumber: "101818469", shippingCode: "ABCD" };
    const second = {
      ...receipt(),
      id: "order-2",
      orderId: "order-2",
      orderNumber: "PED-002",
      external_tracking_number: "202828579",
      shipping_code: "EFGH",
    };
    jest.mocked(axios.get).mockImplementation(async (url) => ({
      data: String(url).includes("shipping-guides")
        ? { ...guide, courierName: "Shalom", orderIds: ["order-1", "order-2"] }
        : String(url).includes("order-2")
          ? second
          : first,
    }));
    render(<GuideDetailsModal open guideId="guide-1" onClose={jest.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Etiqueta de envío Shalom" }));
    expect(JSON.parse(screen.getByTestId("shalom-label-orders").textContent!)).toEqual([
      expect.objectContaining({
        id: "order-1",
        externalTrackingNumber: "101818469",
        shippingCode: "ABCD",
      }),
      expect.objectContaining({
        id: "order-2",
        externalTrackingNumber: "202828579",
        shippingCode: "EFGH",
      }),
    ]);
  });

  it("muestra el envío Olva de cada pedido solo en una guía de Olva", async () => {
    const view = setup(receipt(), { ...guide, courierName: "Olva Courier" });

    expect(await screen.findByTestId("olva-order-shipment")).toHaveTextContent("guide-1:order-1");

    view.unmount();
    setup(receipt(), { ...guide, courierName: "EVA" });

    expect(
      await screen.findByRole("button", { name: "Imprimir etiqueta de envío" }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("olva-order-shipment")).not.toBeInTheDocument();
  });

  it.each(["Olva Courier", "EVA", null])(
    "mantiene la impresión actual sin ofrecer Shalom para %s",
    async (courierName) => {
      setup(receipt(), { ...guide, courierName });
      expect(
        await screen.findByRole("button", { name: "Imprimir etiqueta de envío" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Etiqueta de envío Shalom" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByTestId("shalom-label-orders")).not.toBeInTheDocument();
    },
  );

  it.each(["company", "user", "close"])(
    "cierra el rótulo y descarta sus pedidos al cambiar %s",
    async (change) => {
      const view = setup(
        { ...receipt(), externalTrackingNumber: "101818469", shippingCode: "WJPH" },
        { ...guide, courierName: "Shalom" },
      );
      fireEvent.click(await screen.findByRole("button", { name: "Etiqueta de envío Shalom" }));
      expect(screen.getByTestId("shalom-label-orders")).toBeInTheDocument();
      if (change === "company") setAuth(session("company-2"));
      if (change === "user") setAuth(session("company-1", "user-2"));
      jest.mocked(axios.get).mockImplementation(() => new Promise(() => undefined));
      view.rerender(
        <GuideDetailsModal open={change !== "close"} guideId="guide-1" onClose={jest.fn()} />,
      );
      expect(screen.queryByTestId("shalom-label-orders")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Etiqueta de envío Shalom" }),
      ).not.toBeInTheDocument();
    },
  );
});


it("approves the guide without claiming physical dispatch or payment", async () => {
  jest.mocked(axios.patch).mockResolvedValue({ data: {} });
  setup(receipt(), { ...guide, courierName: "Shalom" });
  fireEvent.click(await screen.findByRole("button", { name: /Aprobar Guía/ }));
  await waitFor(() => expect(axios.patch).toHaveBeenCalledWith("https://ventas.test/order-header/order-1", { status: "EN_ENVIO", courier: "Shalom" }));
  expect(axios.patch).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: "DESPACHADO" }));
  expect(axios.patch).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: "PAID" }));
});

describe("GuideDetailsModal: N.º y código de seguimiento", () => {
  const withTracking = () => ({ ...receipt(), externalTrackingNumber: "101818469", shippingCode: "WJPH" });
  const trash = () => screen.queryByTitle("Desvincular pedido de esta guía");

  it("el basurero aparece al guardar sin N.º ni código, sin cerrar y abrir la guía; con solo el N.º borrado no aparece", async () => {
    jest.mocked(axios.patch).mockResolvedValue({ data: {} });
    setup(withTracking(), { ...guide, courierName: "Shalom" });
    fireEvent.click(await screen.findByText("PED-001"));
    expect(trash()).not.toBeInTheDocument();

    fireEvent.change(await screen.findByPlaceholderText("Ej: OLV-123456"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar Tracking" }));
    await waitFor(() => expect(axios.patch).toHaveBeenCalledTimes(1));
    // El código sigue puesto: no se puede desvincular y perderlo sin querer.
    expect(trash()).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Ej: COD-001"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar Tracking" }));
    await waitFor(() => expect(axios.patch).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(trash()).toBeInTheDocument());
  });

  it("manda lo que la pantalla creía tener; el segundo guardado ya parte del valor nuevo", async () => {
    jest.mocked(axios.patch).mockResolvedValue({ data: {} });
    setup(withTracking(), { ...guide, courierName: "Shalom" });
    fireEvent.click(await screen.findByText("PED-001"));
    fireEvent.change(await screen.findByPlaceholderText("Ej: OLV-123456"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar Tracking" }));
    await waitFor(() => expect(axios.patch).toHaveBeenCalledTimes(1));
    expect(jest.mocked(axios.patch).mock.calls[0][1]).toMatchObject({
      externalTrackingNumber: null,
      expectedExternalTrackingNumber: "101818469",
      expectedShippingCode: "WJPH",
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar Tracking" }));
    await waitFor(() => expect(axios.patch).toHaveBeenCalledTimes(2));
    expect(jest.mocked(axios.patch).mock.calls[1][1]).toMatchObject({ expectedExternalTrackingNumber: null, expectedShippingCode: "WJPH" });
  });

  it("con un 409 muestra el motivo del servidor y recarga la guía", async () => {
    jest.mocked(axios.patch).mockRejectedValue({
      response: { status: 409, data: { message: "El pedido PED-001 ya está registrado en Shalom: no se puede borrar el N.º de seguimiento." } },
    });
    setup(withTracking(), { ...guide, courierName: "Shalom" });
    fireEvent.click(await screen.findByText("PED-001"));
    fireEvent.change(await screen.findByPlaceholderText("Ej: OLV-123456"), { target: { value: "" } });
    const reads = jest.mocked(axios.get).mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Guardar Tracking" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("ya está registrado en Shalom")));
    await waitFor(() => expect(jest.mocked(axios.get).mock.calls.length).toBeGreaterThan(reads));
  });
});
