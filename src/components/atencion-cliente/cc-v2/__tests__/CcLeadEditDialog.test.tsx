import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { OrderHeader } from "@/interfaces/IOrder";
import { updateDatosClienteCC } from "@/services/atencionClienteService";
import type { OrderReceipt } from "@/utils/printOrderLabel";
import { CcLeadEditDialog } from "../CcLeadEditDialog";

jest.mock("@/services/atencionClienteService", () => ({ updateDatosClienteCC: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const order = (overrides: Partial<OrderHeader> = {}) =>
  ({
    id: "order-1",
    orderNumber: "ORD-001",
    dniCliente: "45678912",
    payments: [],
    customer: {
      phoneNumber: "999111222",
      city: "Lima",
      province: "Lima",
      district: "Miraflores",
      address: "Av. Flores 123",
      documentNumber: "45678912",
    },
    ...overrides,
  }) as OrderHeader;

const detail = {
  orderId: "order-1",
  customer: { fullName: "María Pérez" },
  items: [{ sku: "A", productName: "Polo", quantity: 1, unitPrice: 49, subtotal: 49 }],
  totals: {
    productsTotal: 49,
    taxTotal: 0,
    shippingTotal: 10,
    discountTotal: 0,
    grandTotal: 59,
    totalPaid: 0,
    pendingAmount: 59,
  },
} as unknown as OrderReceipt;

function renderDialog(current: OrderHeader) {
  const confirmation = jest.fn((dirty: boolean) => <p>{dirty ? "sin guardar" : "al día"}</p>);
  const onSaved = jest.fn();
  render(
    <CcLeadEditDialog
      orderId="order-1"
      order={current}
      detail={detail}
      canEditData
      canEditProducts={false}
      money={(value) => `S/ ${value}`}
      onClose={jest.fn()}
      onSaved={onSaved}
      onUploadProof={jest.fn()}
      confirmation={confirmation}
    />,
  );
  return { onSaved };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(updateDatosClienteCC).mockResolvedValue(undefined as never);
});

it("guarda solo lo que cambió y marca la confirmación como pendiente de guardar", async () => {
  const { onSaved } = renderDialog(order());
  const user = userEvent.setup();
  expect(screen.getByText("al día")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Guardar datos" })).toBeDisabled();

  await user.type(screen.getByLabelText("Referencia"), "Frente al parque");
  expect(screen.getByText("sin guardar")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Guardar datos" }));

  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(updateDatosClienteCC).toHaveBeenCalledWith("order-1", {
    referenciaEntrega: "Frente al parque",
  });
});

it("permite copiar al pedido el DNI que solo está en la ficha del cliente", async () => {
  renderDialog(order({ dniCliente: null }));
  const user = userEvent.setup();
  expect(screen.getByLabelText("DNI")).toHaveValue("45678912");
  // No bloquea la confirmación: el usuario no escribió nada.
  expect(screen.getByText("al día")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Guardar datos" }));

  await waitFor(() =>
    expect(updateDatosClienteCC).toHaveBeenCalledWith("order-1", { dniCliente: "45678912" }),
  );
});

it("no deja guardar un DNI incompleto", async () => {
  renderDialog(order());
  const user = userEvent.setup();
  await user.clear(screen.getByLabelText("DNI"));
  await user.type(screen.getByLabelText("DNI"), "123");
  expect(screen.getByText("Ingresa 8 dígitos.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Guardar datos" })).toBeDisabled();
});
