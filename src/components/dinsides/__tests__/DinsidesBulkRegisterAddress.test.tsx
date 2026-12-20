import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError } from "axios";
import DinsidesBulkRegister from "@/components/dinsides/DinsidesBulkRegister";
import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import {
  createDinsidesShipment,
  type DinsidesAccount,
  validateDinsidesShipment,
} from "@/services/dinsidesService";

jest.mock("@/services/dinsidesService", () => ({
  ...jest.requireActual("@/services/dinsidesService"),
  createDinsidesShipment: jest.fn(),
  validateDinsidesShipment: jest.fn(),
  getDinsidesLabel: jest.fn(),
}));

const create = createDinsidesShipment as jest.Mock;
const validate = validateDinsidesShipment as jest.Mock;

const account = {
  mode: "test",
  clientName: "Hannies",
  brands: [{ alias: "M-1", name: "Hannies", canWrite: true, pickupAddresses: [], shifts: [] }],
  services: [{ value: "entrega", label: "Entrega" }],
  sizes: [{ value: "estandar", label: "Estándar" }],
  paymentMethods: [
    { value: "no_cobrar", label: "No cobrar" },
    { value: "efectivo", label: "Efectivo" },
  ],
  hasAgency: false,
} as DinsidesAccount;
const districts = [
  { name: "Miraflores", hasCoverage: true },
  { name: "Rímac", hasCoverage: true },
  { name: "Santiago de Surco", hasCoverage: true },
];

const order = (id: string, customer: Record<string, unknown> = {}) =>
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
    grandTotal: 0,
  }) as unknown as OrderDetail;

const renderBulk = (orders: OrderDetail[]) =>
  render(
    <DinsidesBulkRegister
      orders={orders}
      account={account}
      districts={districts}
      brand="M-1"
      shipments={undefined}
      refetchShipments={async () => undefined}
      onChanged={jest.fn()}
    />,
  );

const stateOf = (orderId: string) =>
  screen.getByTestId(`dins-bulk-row-${orderId}`).getAttribute("data-state");

beforeEach(() => {
  jest.clearAllMocks();
  validate.mockResolvedValue({ dryRun: true, replayed: false, shipment: { precio: { monto: 7 } } });
  create.mockImplementation(async () => ({
    dryRun: false,
    replayed: false,
    shipment: { codigo: "TEST-1" },
  }));
});

describe("Registrar todos: dirección por fila", () => {
  it("la venta sin dirección muestra la columna, avisa, se escribe a mano y se registra", async () => {
    renderBulk([order("a"), order("sin", { address: null })]);

    expect(screen.getByRole("columnheader", { name: "Dirección" })).toBeInTheDocument();
    expect(screen.getByTestId("dins-bulk-no-address")).toHaveTextContent("1 pedido");
    const box = screen.getByLabelText("Dirección del pedido P-sin");
    expect(box).toHaveValue("");
    expect(screen.getByLabelText("Dirección del pedido P-a")).toHaveValue(
      "Jr. Sol 123, frente al parque",
    );

    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    await waitFor(() => expect(stateOf("sin")).toBe("error"));
    expect(stateOf("a")).toBe("listo");
    expect(screen.getByTestId("dins-bulk-error-sin")).toHaveTextContent("dirección está incompleta");
    expect(box).toHaveAttribute("aria-invalid", "true");
    // La venta sin dirección no llegó a Dinsides.
    expect(validate).toHaveBeenCalledTimes(1);

    fireEvent.change(box, { target: { value: "Av. Larco 345, piso 2" } });
    expect(stateOf("sin")).toBe("sin-revisar");
    expect(screen.queryByTestId("dins-bulk-no-address")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    await waitFor(() => expect(stateOf("sin")).toBe("listo"));
    fireEvent.click(screen.getByTestId("dins-bulk-register"));
    fireEvent.click(screen.getByTestId("dins-bulk-confirm-yes"));
    await waitFor(() => expect(stateOf("sin")).toBe("registrado"));
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: "sin",
        direccion: { distrito: "Miraflores", linea: "Av. Larco 345, piso 2" },
      }),
      expect.anything(),
    );
  });

  it("«Surco» de la venta queda elegido como «Santiago de Surco»", () => {
    renderBulk([order("s", { district: "Surco" })]);
    expect(screen.getByLabelText("Distrito del pedido P-s")).toHaveValue("Santiago de Surco");
  });

  it("si Dinsides responde «sin cobertura» muestra el motivo en la fila y en el distrito", async () => {
    validate.mockRejectedValueOnce(
      new AxiosError("fail", "ERR", undefined, undefined, {
        status: 422,
        data: {
          code: "VALIDACION",
          message: "Hay datos que corregir.",
          fields: [{ campo: "direccion.distrito", codigo: "DISTRITO_SIN_COBERTURA", mensaje: "El distrito no tiene cobertura." }],
        },
        headers: {},
        statusText: "",
        config: {} as never,
      } as never),
    );
    renderBulk([order("r", { district: "Rímac" })]);
    fireEvent.click(screen.getByTestId("dins-bulk-review"));
    await waitFor(() => expect(stateOf("r")).toBe("error"));
    expect(screen.getByTestId("dins-bulk-error-r")).toHaveTextContent(
      "Dinsides no entrega en Rímac para esta dirección",
    );
  });

  it("con 120 pedidos sin dirección cuenta los 120 y ninguno llega a Dinsides", async () => {
    jest.useFakeTimers();
    try {
      renderBulk(Array.from({ length: 120 }, (_, i) => order(String(i), { address: "" })));
      expect(screen.getByTestId("dins-bulk-no-address")).toHaveTextContent("120 pedidos");
      fireEvent.click(screen.getByTestId("dins-bulk-review"));
      await waitFor(
        () => expect(screen.getAllByText("Con error").length).toBeGreaterThanOrEqual(120),
        { timeout: 20000 },
      );
      expect(validate).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  }, 60000);
});
