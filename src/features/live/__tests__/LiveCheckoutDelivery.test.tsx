import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import LiveCheckoutDelivery from "../LiveCheckoutDelivery";
import { quoteLivePurchase, checkoutLivePurchase, liveShippingOptions } from "../liveService";
import type { LiveDelivery, LiveReservation, StoreDeliveryOption } from "../types";
jest.mock("../liveService", () => ({
  ...jest.requireActual("../liveService"),
  quoteLivePurchase: jest.fn(),
  checkoutLivePurchase: jest.fn(),
  liveShippingOptions: jest.fn(),
}));
beforeEach(() => {
  jest.resetAllMocks();
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: jest.fn(() => "00000000-0000-4000-8000-000000000001"),
  });
});
test("shipping that brings a saved-address boleta to S/700 reveals DNI and requotes automatically", async () => {
  (quoteLivePurchase as jest.Mock)
    .mockRejectedValueOnce({
      response: {
        data: {
          code: "RECEIPT_DNI_REQUIRED",
          total: 710,
          message: "Para una boleta desde S/ 700, escribe tu DNI de 8 dígitos.",
        },
      },
    })
    .mockResolvedValueOnce({ quoteId: "accepted", subtotal: 690, shipping: 20, total: 710 });
  render(
    <LiveCheckoutDelivery
      storeId="store"
      visitor="visitor"
      customer={{
        name: "Rosa",
        phone: "912345678",
        savedDelivery: {
          type: "HOME",
          courier: "MOTORIZADO",
          department: "Lima",
          province: "Lima",
          district: "Lima",
          address: "Calle de prueba 123",
        },
        savedReceipt: { type: "BOLETA" },
      }}
      reservations={[{ id: "hold", quantity: 1, unitPrice: 690 } as LiveReservation]}
      options={[]}
      methods={["yape"]}
      onClose={jest.fn()}
      onYape={jest.fn()}
    />,
  );
  const dni = await screen.findByLabelText("DNI para boleta");
  expect(screen.getByRole("button", { name: /^Continuar/ })).toBeDisabled();
  fireEvent.change(dni, { target: { value: "45678901" } });
  await waitFor(() => expect(quoteLivePurchase).toHaveBeenCalledTimes(2));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: /^Continuar/ })).toBeEnabled(),
  );
  expect((quoteLivePurchase as jest.Mock).mock.calls[1][2].receipt.dni).toBe("45678901");
  expect(checkoutLivePurchase).not.toHaveBeenCalled();
});

const agency: StoreDeliveryOption = {
  id: "shalom-247",
  enabled: true,
  type: "AGENCY",
  courier: "SHALOM",
  department: "Cajamarca",
  province: "Cajamarca",
  district: "Los Baños Del Inca",
  agencyId: "247",
  agency: "Baños del Inca",
  price: 10,
};
const delivery: LiveDelivery = {
  type: "AGENCY",
  courier: "SHALOM",
  department: "Cajamarca",
  province: "Cajamarca",
  district: "Los Baños Del Inca",
  agencyId: "247",
  agency: "Baños del Inca",
  dni: "45678901",
};
const shippingError = {
  isAxiosError: true,
  response: {
    status: 503,
    data: {
      code: "SHIPPING_NOT_CONFIGURED",
      message: "La tienda no tiene un envío habilitado para este destino. Elige otra cobertura.",
    },
  },
};
function SavedCheckout({
  savedDelivery = delivery,
  options = [agency],
}: {
  savedDelivery?: LiveDelivery;
  options?: StoreDeliveryOption[];
}) {
  return (
    <LiveCheckoutDelivery
      storeId="store"
      visitor="visitor"
      customer={{ name: "Comprador de prueba", phone: "912345678", savedDelivery }}
      reservations={[{ id: "hold", quantity: 1, unitPrice: 234 } as LiveReservation]}
      options={options}
      methods={["yape"]}
      onClose={jest.fn()}
      onYape={jest.fn()}
    />
  );
}

test("a rejected saved agency reveals delivery fields and recovers with the matching district", async () => {
  (quoteLivePurchase as jest.Mock)
    .mockRejectedValueOnce(shippingError)
    .mockResolvedValueOnce({ quoteId: "valid-agency", subtotal: 234, shipping: 10, total: 244 });
  render(<SavedCheckout savedDelivery={{ ...delivery, district: "Cajamarca" }} />);
  const district = await screen.findByLabelText("Distrito");
  expect(screen.getByRole("alert")).toHaveTextContent(shippingError.response.data.message);
  expect(screen.getByLabelText("Agencia")).toHaveValue("");
  expect(screen.getByRole("button", { name: /^Continuar/ })).toBeDisabled();
  fireEvent.change(district, { target: { value: "Los Baños" } });
  fireEvent.click(screen.getByRole("option", { name: "Los Baños Del Inca" }));
  expect(screen.getByLabelText("Agencia")).toHaveValue("");
  fireEvent.change(screen.getByLabelText("Agencia"), { target: { value: "247" } });
  await waitFor(() =>
    expect(screen.getByRole("button", { name: /^Continuar/ })).toBeEnabled(),
  );
  expect(quoteLivePurchase).toHaveBeenCalledTimes(2);
  expect((quoteLivePurchase as jest.Mock).mock.calls[1][2].delivery).toEqual(delivery);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByText(/Envío S\/\s10\.00/)).toBeInTheDocument();
});

test("a combined shipment authorized by the server still works when its old coverage was removed", async () => {
  (quoteLivePurchase as jest.Mock).mockResolvedValue({
    quoteId: "combined",
    subtotal: 234,
    shipping: 0,
    total: 234,
    combinedOrderNumber: "PED-TEST",
  });
  render(<SavedCheckout options={[]} />);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: /^Continuar/ })).toBeEnabled(),
  );
  expect(screen.getByText(/No pagas envío otra vez/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Cambiar entrega" })).toBeInTheDocument();
  expect(quoteLivePurchase).toHaveBeenCalledTimes(1);
  expect((quoteLivePurchase as jest.Mock).mock.calls[0][2].delivery).toEqual(delivery);
});

test("coverage rejected during checkout reveals the saved delivery and invalidates its quote", async () => {
  (quoteLivePurchase as jest.Mock).mockResolvedValue({
    quoteId: "expired-coverage",
    subtotal: 234,
    shipping: 10,
    total: 244,
  });
  (checkoutLivePurchase as jest.Mock).mockRejectedValue(shippingError);
  render(<SavedCheckout />);
  const pay = screen.getByRole("button", { name: /^Continuar/ });
  await waitFor(() => expect(pay).toBeEnabled());
  fireEvent.click(pay);
  expect(await screen.findByLabelText("Distrito")).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent(shippingError.response.data.message);
  expect(pay).toBeDisabled();
  expect(screen.getByText("Envío según entrega")).toBeInTheDocument();
  expect(checkoutLivePurchase).toHaveBeenCalledTimes(1);
});

describe("FEAT-39 T3c: con la regla de la tienda", () => {
  const savedHome: LiveDelivery = {
    type: "HOME",
    courier: "MOTORIZADO",
    department: "Lima",
    province: "Lima",
    district: "Miraflores",
    address: "Calle de prueba 123",
  };
  const props = {
    storeId: "store",
    visitor: "visitor",
    reservations: [{ id: "hold", quantity: 1, unitPrice: 50 } as LiveReservation],
    options: [] as StoreDeliveryOption[],
    methods: ["yape" as const],
    onClose: jest.fn(),
    onYape: jest.fn(),
  };
  test("asks the rule for the destination options and shows «Envío por coordinar» without charging it", async () => {
    (liveShippingOptions as jest.Mock).mockResolvedValue({
      rules: true,
      home: { status: "POR_COORDINAR", charged: null, label: "Envío por coordinar" },
      agencies: [],
    });
    (quoteLivePurchase as jest.Mock).mockResolvedValue({
      quoteId: "q",
      subtotal: 50,
      shipping: 0,
      total: 50,
      shippingStatus: "POR_COORDINAR",
      shippingLabel: "Envío por coordinar",
    });
    render(
      <LiveCheckoutDelivery
        {...props}
        shippingRules
        customer={{ name: "Rosa", phone: "912345678", savedDelivery: savedHome, savedReceipt: { type: "BOLETA" } }}
      />,
    );
    await waitFor(() =>
      expect(liveShippingOptions).toHaveBeenCalledWith(
        "store",
        "visitor",
        { department: "Lima", province: "Lima", district: "Miraflores" },
        50,
      ),
    );
    expect(await screen.findByText(/No lo pagas ahora/)).toBeInTheDocument();
    expect(screen.getByText("Envío por coordinar · domicilio")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: /^Continuar/ })).toBeEnabled());
  });
  test("a saved destination the rule no longer serves goes back to the form", async () => {
    (liveShippingOptions as jest.Mock).mockResolvedValue({ rules: true, home: null, agencies: [] });
    (quoteLivePurchase as jest.Mock).mockRejectedValue({
      response: { data: { code: "SHIPPING_NOT_AVAILABLE", message: "No hacemos envíos a ese destino. Elige otro." } },
    });
    render(
      <LiveCheckoutDelivery
        {...props}
        shippingRules
        customer={{ name: "Rosa", phone: "912345678", savedDelivery: savedHome, savedReceipt: { type: "BOLETA" } }}
      />,
    );
    expect(screen.getByTestId("saved-delivery")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId("saved-delivery")).toBeNull());
    expect(await screen.findByText(/No hacemos envíos a domicilio a este distrito/)).toBeInTheDocument();
  });
  test("without the rule it never asks for options", async () => {
    (quoteLivePurchase as jest.Mock).mockResolvedValue({ quoteId: "q", subtotal: 50, shipping: 7.5, total: 57.5 });
    render(
      <LiveCheckoutDelivery
        {...props}
        customer={{ name: "Rosa", phone: "912345678", savedDelivery: savedHome, savedReceipt: { type: "BOLETA" } }}
      />,
    );
    await waitFor(() => expect(quoteLivePurchase).toHaveBeenCalled());
    expect(liveShippingOptions).not.toHaveBeenCalled();
  });
});
