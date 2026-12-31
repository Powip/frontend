import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError } from "axios";
import DinsidesBulkRegister from "@/components/dinsides/DinsidesBulkRegister";
import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import {
  createDinsidesShipment,
  type DinsidesAccount,
  type DinsidesShipmentRow,
  getDinsidesLabel,
  getDinsidesLabels,
  validateDinsidesShipment,
} from "@/services/dinsidesService";

jest.mock("@/services/dinsidesService", () => ({
  ...jest.requireActual("@/services/dinsidesService"),
  createDinsidesShipment: jest.fn(),
  validateDinsidesShipment: jest.fn(),
  getDinsidesLabel: jest.fn(),
  getDinsidesLabels: jest.fn(),
}));
jest.mock("@/app/configuracion/integraciones/dinsides/_components/dinsidesUi", () => ({
  ...jest.requireActual("@/app/configuracion/integraciones/dinsides/_components/dinsidesUi"),
  openPdf: jest.fn(),
}));

const create = createDinsidesShipment as jest.Mock;
const validate = validateDinsidesShipment as jest.Mock;
const label = getDinsidesLabel as jest.Mock;
const labels = getDinsidesLabels as jest.Mock;

const account = {
  mode: "test",
  clientName: "Hannies",
  brands: [{ alias: "M-1", name: "Hannies", canWrite: true, pickupAddresses: [], shifts: [] }],
  services: [
    { value: "entrega", label: "Entrega" },
    { value: "agencia", label: "Agencia" },
  ],
  sizes: [{ value: "estandar", label: "Estándar" }, { value: "grande", label: "Grande" }],
  paymentMethods: [
    { value: "no_cobrar", label: "No cobrar" },
    { value: "efectivo", label: "Efectivo" },
  ],
  hasAgency: true,
} as DinsidesAccount;
const districts = [
  { name: "Miraflores", hasCoverage: true },
  { name: "Surco", hasCoverage: true },
];

const order = (id: string, customer: Record<string, unknown> = {}, grandTotal = 0) =>
  ({
    id,
    orderNumber: `P-${id}`,
    customer: {
      fullName: `Cliente ${id}`,
      phoneNumber: "987654321",
      district: "Miraflores",
      address: "Jr. Sol 123, frente al parque",
      ...customer,
    },
    payments: [],
    grandTotal,
  }) as unknown as OrderDetail;

const http = (status: number, data: Record<string, unknown>) =>
  new AxiosError("fail", "ERR", undefined, undefined, {
    status,
    data,
    headers: {},
    statusText: "",
    config: {} as never,
  } as never);

const renderBulk = (
  orders: OrderDetail[],
  shipments?: Map<string, DinsidesShipmentRow>,
  refetch: () => Promise<Map<string, DinsidesShipmentRow> | undefined> = async () => shipments,
  payer = true,
) => {
  const onChanged = jest.fn();
  const view = render(
    <DinsidesBulkRegister
      orders={orders}
      account={account}
      districts={districts}
      brand="M-1"
      shipments={shipments}
      refetchShipments={refetch}
      onChanged={onChanged}
    />,
  );
  // Quién paga el envío se elige siempre; estas pruebas usan «el negocio» salvo que digan otra cosa.
  if (payer && screen.queryByTestId("dins-bulk-payer-tienda"))
    fireEvent.click(screen.getByTestId("dins-bulk-payer-tienda"));
  return { ...view, onChanged };
};

const stateOf = (orderId: string) =>
  screen.getByTestId(`dins-bulk-row-${orderId}`).getAttribute("data-state");

beforeEach(() => {
  jest.clearAllMocks();
  validate.mockResolvedValue({ dryRun: true, replayed: false, shipment: { precio: { monto: 7 } } });
  let n = 0;
  create.mockImplementation(async () => ({
    dryRun: false,
    replayed: false,
    shipment: { codigo: `TEST-${++n}` },
  }));
});

describe("Registrar todos en Dinsides", () => {
  it("la columna del cobro se llama «Cobro contra entrega» y explica qué suma", () => {
    renderBulk([order("a")]);
    expect(screen.getByRole("columnheader", { name: "Cobro contra entrega" })).toHaveAttribute(
      "title",
      "Lo que Dinsides le cobra al cliente al entregar: lo que falta pagar del pedido y, si lo paga el cliente, el envío.",
    );
  });

  it("revisa todos, marca los que tienen error con su motivo y no los registra", async () => {
    renderBulk([
      order("ok"),
      order("tel", { phoneNumber: "98765" }),
      order("dis", { district: "Miraflorez" }),
      order("cod", {}, 80),
    ]);
    // El pedido «cod» debe cobrar 80: se pone en 0 para probar el error de monto.
    const amount = screen.getByLabelText("Monto a cobrar del pedido P-cod");
    fireEvent.change(amount, { target: { value: "0" } });

    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    await waitFor(() => expect(stateOf("ok")).toBe("listo"));
    expect(stateOf("tel")).toBe("error");
    expect(stateOf("dis")).toBe("error");
    expect(stateOf("cod")).toBe("error");
    expect(screen.getByTestId("dins-bulk-error-tel")).toHaveTextContent("9 números");
    expect(screen.getByTestId("dins-bulk-error-dis")).toHaveTextContent("«Miraflorez»");
    expect(screen.getByTestId("dins-bulk-error-cod")).toHaveTextContent("monto es 0");
    // Solo el pedido sin errores locales llegó a Dinsides.
    expect(validate).toHaveBeenCalledTimes(1);
    expect(create).not.toHaveBeenCalled();
    expect(screen.getByTestId("dins-bulk-register")).toHaveTextContent("Registrar todos (1)");
  });

  it("pide confirmar, registra solo los listos y no duplica si se vuelve a hacer clic", async () => {
    const { onChanged } = renderBulk([order("a"), order("b"), order("bad", { phoneNumber: "1" })]);
    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    await waitFor(() => expect(stateOf("a")).toBe("listo"));

    fireEvent.click(screen.getByTestId("dins-bulk-register"));
    expect(create).not.toHaveBeenCalled();
    expect(screen.getByTestId("dins-bulk-confirm")).toHaveTextContent("Vas a registrar 2");
    fireEvent.click(screen.getByTestId("dins-bulk-confirm-yes"));

    await waitFor(() => expect(stateOf("a")).toBe("registrado"));
    await waitFor(() => expect(stateOf("b")).toBe("registrado"));
    expect(create).toHaveBeenCalledTimes(2);
    expect(stateOf("bad")).toBe("error");
    expect(screen.getByTestId("dins-bulk-summary")).toHaveTextContent("Registrados: 2");
    expect(onChanged).toHaveBeenCalled();

    // Ya no hay «listos»: el botón queda apagado y un clic no crea nada más.
    expect(screen.getByTestId("dins-bulk-register")).toBeDisabled();
    fireEvent.click(screen.getByTestId("dins-bulk-register"));
    expect(create).toHaveBeenCalledTimes(2);

    // Cada pedido usó su propia llave y mandó su orderId.
    const keys = create.mock.calls.map((call) => call[1]);
    expect(new Set(keys).size).toBe(2);
    expect(create.mock.calls.map((call) => call[0].orderId).sort()).toEqual(["a", "b"]);
  });

  it("corregir un error en la misma fila lo deja listo al revisar de nuevo", async () => {
    renderBulk([order("tel", { phoneNumber: "98765" })]);
    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    await waitFor(() => expect(stateOf("tel")).toBe("error"));

    fireEvent.change(screen.getByLabelText("Celular del pedido P-tel"), {
      target: { value: "+51 987 654 321" },
    });
    expect(stateOf("tel")).toBe("sin-revisar");
    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    await waitFor(() => expect(stateOf("tel")).toBe("listo"));
    expect(validate.mock.calls[0][0].telefono).toBe("987654321");
  });

  it("pedidos que ya tienen envío en Dinsides no se vuelven a crear (cerrar y reabrir)", async () => {
    const existing = new Map<string, DinsidesShipmentRow>([
      ["a", { orderId: "a", trackingCode: "DIN-1", status: "registrado" } as DinsidesShipmentRow],
    ]);
    renderBulk([order("a"), order("b")], existing);
    expect(stateOf("a")).toBe("registrado");
    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    await waitFor(() => expect(stateOf("b")).toBe("listo"));
    expect(validate).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("dins-bulk-register"));
    fireEvent.click(screen.getByTestId("dins-bulk-confirm-yes"));
    await waitFor(() => expect(stateOf("b")).toBe("registrado"));
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].orderId).toBe("b");
  });

  it("si otra pestaña ya registró el pedido justo antes, no lo crea otra vez", async () => {
    const other = new Map<string, DinsidesShipmentRow>([
      ["a", { orderId: "a", trackingCode: "DIN-9", status: "registrado" } as DinsidesShipmentRow],
    ]);
    renderBulk([order("a"), order("b")], new Map(), async () => other);
    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    await waitFor(() => expect(stateOf("b")).toBe("listo"));
    fireEvent.click(screen.getByTestId("dins-bulk-register"));
    fireEvent.click(screen.getByTestId("dins-bulk-confirm-yes"));
    await waitFor(() => expect(screen.getByTestId("dins-bulk-summary")).toBeInTheDocument());
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].orderId).toBe("b");
    expect(screen.getByTestId("dins-bulk-summary")).toHaveTextContent("Ya estaban registrados: 1");
  });

  it("si Dinsides responde que ya existe (replayed) lo cuenta como ya registrado, no como nuevo", async () => {
    create.mockResolvedValueOnce({ dryRun: false, replayed: true, shipment: { codigo: "DIN-5" } });
    renderBulk([order("a")]);
    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    await waitFor(() => expect(stateOf("a")).toBe("listo"));
    fireEvent.click(screen.getByTestId("dins-bulk-register"));
    fireEvent.click(screen.getByTestId("dins-bulk-confirm-yes"));
    await waitFor(() => expect(stateOf("a")).toBe("registrado"));
    expect(screen.getByTestId("dins-bulk-summary")).toHaveTextContent("Registrados: 0");
    expect(screen.getByTestId("dins-bulk-summary")).toHaveTextContent("Ya estaban registrados: 1");
  });

  it("un fallo al registrar muestra el motivo y «Reintentar los que fallaron» lo registra", async () => {
    create.mockRejectedValueOnce(
      http(422, { code: "VALIDACION", message: "Dinsides no aceptó el envío.", fields: [{ campo: "destinatario.telefono", mensaje: "Teléfono inválido." }] }),
    );
    renderBulk([order("a"), order("b")]);
    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    await waitFor(() => expect(stateOf("a")).toBe("listo"));
    fireEvent.click(screen.getByTestId("dins-bulk-register"));
    fireEvent.click(screen.getByTestId("dins-bulk-confirm-yes"));

    await waitFor(() => expect(screen.getByTestId("dins-bulk-retry")).toBeInTheDocument());
    // Al terminar con fallos la tabla enseña primero los que fallaron.
    expect(stateOf("a")).toBe("fallo");
    expect(screen.queryByTestId("dins-bulk-row-b")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("dins-bulk-filter-todos"));
    expect(stateOf("b")).toBe("registrado");
    expect(screen.getByTestId("dins-bulk-summary")).toHaveTextContent("Teléfono inválido.");

    fireEvent.click(screen.getByTestId("dins-bulk-retry"));
    await waitFor(() => expect(stateOf("a")).toBe("registrado"));
    // 3 llamadas: a (falló), b, y a otra vez; b nunca se repite.
    expect(create).toHaveBeenCalledTimes(3);
    expect(create.mock.calls.filter((call) => call[0].orderId === "b")).toHaveLength(1);
  });

  it("no cobrar un pedido con saldo exige el motivo", async () => {
    renderBulk([order("a", {}, 50)]);
    const method = screen.getByLabelText("Cobro del pedido P-a");
    expect(method).toHaveValue("efectivo");
    expect(method).not.toHaveTextContent("Ya pagado");
    fireEvent.change(method, { target: { value: "no_cobrar" } });
    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    await waitFor(() => expect(stateOf("a")).toBe("error"));
    expect(screen.getByTestId("dins-bulk-error-a")).toHaveTextContent("Faltan cobrar S/ 50.00");
    expect(validate).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Motivo del cobro del pedido P-a"), {
      target: { value: "Pagó por Yape" },
    });
    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    await waitFor(() => expect(stateOf("a")).toBe("listo"));
    expect(validate.mock.calls[0][0]).toMatchObject({
      metodoCobro: "no_cobrar",
      montoCobro: 0,
      pagaEnvio: "tienda",
      motivoCobro: "Pagó por Yape",
    });
    fireEvent.click(screen.getByTestId("dins-bulk-register"));
    expect(screen.getByTestId("dins-bulk-confirm-amounts")).toHaveTextContent("P-a («Pagó por Yape»)");
  });

  it("sin elegir quién paga el envío no se revisa ni se registra", async () => {
    renderBulk([order("a", {}, 50)], undefined, undefined, false);
    expect(screen.getByTestId("dins-bulk-payer-missing")).toHaveTextContent("1 pedido");
    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    await waitFor(() => expect(stateOf("a")).toBe("error"));
    expect(screen.getByTestId("dins-bulk-error-a")).toHaveTextContent("Elige quién paga el envío.");
    expect(validate).not.toHaveBeenCalled();
  });

  it("si el envío lo paga el cliente suma la tarifa al saldo y lo confirma con montos", async () => {
    renderBulk([order("a", {}, 80), order("b", {}, 0), order("c", {}, 20)], undefined, undefined, false);
    fireEvent.click(screen.getByTestId("dins-bulk-payer-comprador"));
    fireEvent.change(screen.getByLabelText("Quién paga el envío del pedido P-c"), {
      target: { value: "tienda" },
    });
    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    await waitFor(() => expect(stateOf("a")).toBe("listo"));
    await waitFor(() => expect(stateOf("b")).toBe("listo"));
    await waitFor(() => expect(stateOf("c")).toBe("listo"));
    fireEvent.click(screen.getByTestId("dins-bulk-register"));
    const box = screen.getByTestId("dins-bulk-confirm-amounts");
    expect(box).toHaveTextContent("Dinsides les cobra a 3 clientes: S/ 114.00");
    expect(box).toHaveTextContent("P-a · Cliente a: S/ 87.00 (Saldo S/ 80.00 + envío S/ 7.00)");
    expect(box).toHaveTextContent("Tu negocio paga 1 envío: S/ 7.00");
    fireEvent.click(screen.getByTestId("dins-bulk-confirm-yes"));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(3));
    const sent = Object.fromEntries(create.mock.calls.map(([input]) => [input.orderId, input]));
    expect(sent.a).toMatchObject({ montoCobro: 87, cobroEnvio: 7, pagaEnvio: "comprador" });
    expect(sent.b).toMatchObject({ montoCobro: 7, cobroEnvio: 7, metodoCobro: "efectivo" });
    expect(sent.c).toMatchObject({ montoCobro: 20, pagaEnvio: "tienda" });
    expect(sent.c.cobroEnvio).toBeUndefined();
  });

  it("si Dinsides no da la tarifa pide escribirla y no registra", async () => {
    validate.mockResolvedValue({ dryRun: true, replayed: false, shipment: {} });
    renderBulk([order("a", {}, 80)], undefined, undefined, false);
    fireEvent.click(screen.getByTestId("dins-bulk-payer-comprador"));
    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    await waitFor(() => expect(stateOf("a")).toBe("error"));
    expect(screen.getByTestId("dins-bulk-error-a")).toHaveTextContent("no dio la tarifa");
    fireEvent.change(screen.getByLabelText("Envío que paga el cliente del pedido P-a"), {
      target: { value: "10" },
    });
    expect(screen.getByLabelText("Monto a cobrar del pedido P-a")).toHaveValue(90);
    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    await waitFor(() => expect(stateOf("a")).toBe("listo"));
  });

  it("junta todas las etiquetas de los registrados con un botón", async () => {
    const { PDFDocument } = await import("pdf-lib");
    const doc = await PDFDocument.create();
    doc.addPage();
    const bytes = await doc.save();
    labels.mockImplementation(async () => new Blob([new Uint8Array(bytes)], { type: "application/pdf" }));
    const existing = new Map<string, DinsidesShipmentRow>([
      ["a", { orderId: "a", trackingCode: "DIN-1", status: "registrado" } as DinsidesShipmentRow],
      ["b", { orderId: "b", trackingCode: "DIN-2", status: "en_ruta" } as DinsidesShipmentRow],
    ]);
    renderBulk([order("a"), order("b"), order("c")], existing);
    const button = screen.getByTestId("dins-bulk-labels");
    expect(button).toHaveTextContent("Descargar todas las etiquetas (2)");
    fireEvent.click(button);
    await waitFor(() =>
      expect(screen.getByTestId("dins-bulk-label-note")).toHaveTextContent("2 etiquetas"),
    );
    expect(labels).toHaveBeenCalledWith(["DIN-1", "DIN-2"], "a4_6");
    expect(label).not.toHaveBeenCalled();
  });

  it("con 120 pedidos revisa y registra todos, sin pasar de 2 llamadas a la vez", async () => {
    jest.useFakeTimers();
    try {
      let active = 0;
      let peak = 0;
      create.mockImplementation(async (input: { orderId: string }) => {
        active++;
        peak = Math.max(peak, active);
        await Promise.resolve();
        active--;
        return { dryRun: false, replayed: false, shipment: { codigo: `T-${input.orderId}` } };
      });
      const orders = Array.from({ length: 120 }, (_, i) => order(String(i)));
      renderBulk(orders);
      fireEvent.click(screen.getByTestId("dins-bulk-review"));
      await waitFor(
        () => expect(screen.getByTestId("dins-bulk-register")).toHaveTextContent("(120)"),
        { timeout: 20000 },
      );
      fireEvent.click(screen.getByTestId("dins-bulk-register"));
      fireEvent.click(screen.getByTestId("dins-bulk-confirm-yes"));
      await waitFor(
        () => expect(screen.getByTestId("dins-bulk-summary")).toHaveTextContent("Registrados: 120"),
        { timeout: 60000 },
      );
      expect(create).toHaveBeenCalledTimes(120);
      expect(peak).toBeLessThanOrEqual(2);
    } finally {
      jest.useRealTimers();
    }
  }, 90000);

  it("si falla un dato que vale para todos lo dice una vez arriba y deja de preguntar", async () => {
    validate.mockRejectedValue(
      http(422, {
        code: "VALIDACION",
        message: "Hay 1 campo con error.",
        fields: [{ campo: "tamano", codigo: "X", mensaje: "El tamaño no es válido." }],
      }),
    );
    renderBulk(Array.from({ length: 30 }, (_, i) => order(`o${i}`)));
    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    const banner = await screen.findByTestId("dins-bulk-common-error");
    expect(banner).toHaveTextContent("El tamaño no es válido.");
    expect(validate.mock.calls.length).toBeLessThan(10);
    expect(screen.getByLabelText("Tamaño")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getAllByText(/El tamaño no es válido/)).toHaveLength(1);

    fireEvent.change(screen.getByLabelText("Tamaño"), {
      target: { value: "grande" },
    });
    expect(screen.queryByTestId("dins-bulk-common-error")).not.toBeInTheDocument();
  });

  it("cada pedido lleva sus productos; se corrige uno o se pone lo mismo en todos", async () => {
    const withItems = (id: string, productName: string) =>
      ({ ...order(id), items: [{ productName, sku: "", quantity: 1, unitPrice: 1 }] }) as unknown as OrderDetail;
    renderBulk([withItems("a", "Polo"), withItems("b", "Gorra")]);
    expect(screen.getByLabelText("Qué lleva el pedido P-a")).toHaveValue("Polo x1");
    fireEvent.change(screen.getByLabelText("Qué lleva el pedido P-b"), { target: { value: "Gorra roja" } });
    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    await waitFor(() => expect(validate).toHaveBeenCalledTimes(2));
    expect(validate.mock.calls.map(([input]) => input.contenido).sort()).toEqual(["Gorra roja", "Polo x1"]);
    await waitFor(() => expect(stateOf("a")).toBe("listo"));

    fireEvent.change(screen.getByLabelText("Poner lo mismo en «Qué lleva»"), { target: { value: "Ropa" } });
    fireEvent.click(screen.getByTestId("dins-bulk-content-all"));
    expect(screen.getByLabelText("Qué lleva el pedido P-a")).toHaveValue("Ropa");
    expect(screen.getByLabelText("Qué lleva el pedido P-b")).toHaveValue("Ropa");
    expect(stateOf("a")).toBe("sin-revisar");
  });

  it("muestra la fecha, el turno y los avisos de Dinsides, y confirma con la fecha real", async () => {
    validate.mockResolvedValue({
      dryRun: true,
      replayed: false,
      shipment: {
        precio: { monto: 7 },
        fecha_envio: "2027-01-05",
        turno: "tarde",
        avisos: ["El envío pasa al 05/01/2027."],
      },
    });
    renderBulk([order("a")]);
    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    await waitFor(() => expect(stateOf("a")).toBe("listo"));
    expect(screen.getByTestId("dins-bulk-row-a")).toHaveTextContent(
      "Sale el 05/01/2027 por la tarde",
    );
    expect(screen.getByTestId("dins-bulk-notice-a")).toHaveTextContent("pasa al 05/01/2027");
    fireEvent.click(screen.getByTestId("dins-bulk-register"));
    expect(screen.getByTestId("dins-bulk-confirm")).toHaveTextContent("05/01/2027");
  });

  it("envío repetido: solo se manda «permitir» si la persona lo confirma", async () => {
    validate.mockRejectedValueOnce(
      http(409, { code: "ENVIO_DUPLICADO", message: "Hay uno igual.", existingTrackingCode: "AAA1" }),
    );
    renderBulk([order("a")]);
    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    const button = await screen.findByTestId("dins-bulk-duplicate-a");
    expect(screen.getByTestId("dins-bulk-error-a")).toHaveTextContent("AAA1");
    expect(validate.mock.calls[0][0].permitirDuplicado).toBeUndefined();
    fireEvent.click(button);
    await waitFor(() => expect(stateOf("a")).toBe("listo"));
    expect(validate.mock.calls[1][0].permitirDuplicado).toBe(true);
  });
});
