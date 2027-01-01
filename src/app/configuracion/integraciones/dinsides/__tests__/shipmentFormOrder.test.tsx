import { fireEvent, render, screen } from "@testing-library/react";
import {
  createDinsidesShipment,
  type DinsidesAccount,
  validateDinsidesShipment,
} from "@/services/dinsidesService";
import { type DinsidesDraft, DinsidesShipmentForm } from "../_components/DinsidesShipmentForm";

jest.mock("@/services/dinsidesService", () => ({
  ...jest.requireActual("@/services/dinsidesService"),
  createDinsidesShipment: jest.fn(),
  validateDinsidesShipment: jest.fn(),
  getDinsidesAgencies: jest.fn().mockResolvedValue([]),
}));

const create = createDinsidesShipment as jest.Mock;
const validate = validateDinsidesShipment as jest.Mock;
const account = {
  mode: "test",
  clientName: "Tienda",
  brands: [{ alias: "M-1", name: "Tienda", canWrite: true, pickupAddresses: [], shifts: [] }],
  services: [
    { value: "entrega", label: "Entrega" },
    { value: "agencia", label: "Agencia" },
  ],
  sizes: [{ value: "estandar", label: "Estándar" }],
  paymentMethods: [
    { value: "no_cobrar", label: "No cobrar" },
    { value: "efectivo", label: "Efectivo" },
  ],
  hasAgency: true,
} as DinsidesAccount;

const renderForm = (draft: DinsidesDraft = {}) =>
  render(
    <DinsidesShipmentForm
      account={account}
      districts={[{ name: "Cercado de Lima", hasCoverage: true }]}
      brand="M-1"
      draft={{
        orderId: "o1",
        nombre: "Ana Díaz",
        telefono: "987654321",
        distrito: "Cercado de Lima",
        linea: "Jr. Sol 123, frente al parque",
        contenido: "Polo",
        saldo: 80,
        envioEnVenta: 0,
        ...draft,
      }}
      onCreated={jest.fn()}
    />,
  );
const review = () => screen.getByRole("button", { name: "Revisar envío" });

beforeEach(() => {
  jest.clearAllMocks();
  validate.mockResolvedValue({ dryRun: true, replayed: false, shipment: { precio: { monto: 12 } } });
  create.mockResolvedValue({ dryRun: false, replayed: false, shipment: { codigo: "TEST-1" } });
});

it("pide quién paga el envío, suma la tarifa y muestra los montos antes de registrar", async () => {
  renderForm();
  expect(review()).toBeDisabled();
  fireEvent.change(screen.getByLabelText("¿Quién paga el envío?"), { target: { value: "comprador" } });
  fireEvent.click(review());
  expect(await screen.findByTestId("dins-review-charge")).toHaveTextContent(
    "Dinsides le cobra a Ana Díaz S/ 92.00 (Saldo S/ 80.00 + envío S/ 12.00).",
  );
  expect(create).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Registrar envío" }));
  await screen.findByTestId("dins-created");
  expect(create.mock.calls[0][0]).toMatchObject({ montoCobro: 92, cobroEnvio: 12, pagaEnvio: "comprador" });
});

it("no cobrar una venta con saldo pide el motivo", () => {
  renderForm();
  fireEvent.change(screen.getByLabelText("¿Quién paga el envío?"), { target: { value: "tienda" } });
  expect(review()).toBeEnabled();
  fireEvent.change(screen.getByLabelText("¿Se cobra al entregar?"), { target: { value: "no_cobrar" } });
  expect(review()).toBeDisabled();
  expect(screen.getByTestId("dins-charge-problem")).toHaveTextContent("Faltan cobrar S/ 80.00");
  fireEvent.change(screen.getByLabelText("¿Por qué se cobra distinto?"), { target: { value: "Pagó por Yape" } });
  expect(review()).toBeEnabled();
});

it("no deja una fecha pasada", () => {
  renderForm({ saldo: 0 });
  fireEvent.change(screen.getByLabelText("¿Quién paga el envío?"), { target: { value: "tienda" } });
  expect(review()).toBeEnabled();
  fireEvent.change(screen.getByLabelText("Fecha de envío"), { target: { value: "2026-01-05" } });
  expect(review()).toBeDisabled();
  expect(screen.getByText(/ya pasó/)).toBeInTheDocument();
});

it("«Lima» se completa con un clic", () => {
  renderForm({ distrito: "", esLima: true });
  fireEvent.click(screen.getByTestId("dins-lima"));
  expect(screen.getByLabelText("Distrito de entrega")).toHaveValue("Cercado de Lima");
});

it("con agencia avisa que falta pagar y que no se entregue la clave", () => {
  renderForm();
  fireEvent.change(screen.getByLabelText("Servicio"), { target: { value: "agencia" } });
  expect(screen.getByTestId("dins-agency-debt")).toHaveTextContent("Faltan pagar S/ 80.00");
});
