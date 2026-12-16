import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ReviewDialog } from "../LiveYapeReviews";
import { getLiveYapeReviewProof, reviewLiveYapePayment } from "../liveService";
import { getSaleUnits } from "@/services/inventoryTrackingService";
import type { LiveYapeReview } from "../types";

jest.mock("../liveService", () => ({
  ...jest.requireActual("../liveService"),
  getLiveYapeReviewProof: jest.fn(),
  reviewLiveYapePayment: jest.fn(),
}));
jest.mock("@/services/inventoryTrackingService", () => ({
  ...jest.requireActual("@/services/inventoryTrackingService"),
  getSaleUnits: jest.fn(),
}));

const lineId = "7a1f3c2e-0d5b-4c11-9f0e-2b8f6c1d4e01";
const variantId = "b280e9e4-3ed5-4662-87d7-600b9e7b0481";
const inventoryId = "6e4cf213-6684-4d4e-9e21-ea647fef00bb";
const orderId = "0c9d5f8e-71a2-4b3c-8d4e-5f6a7b8c9d01";
const base: LiveYapeReview = {
  checkoutId: "1042cd44-14dd-47e3-9503-ce24f6090853",
  status: "PENDING",
  method: "yape",
  quote: { subtotal: 900, shipping: 0, total: 900 },
  customer: { name: "Cliente IMEI", phone: "987654321" },
  createdAt: "2026-12-15T12:00:00Z",
  manualPayment: {
    phone: "912345678",
    holder: "Negocio",
    proofDeadlineAt: null,
    status: "UNDER_REVIEW",
    operationNumber: "01234567",
    reviewDeadlineAt: null,
    hasProof: false,
  },
};
const units = (over: Partial<NonNullable<LiveYapeReview["units"]>> = {}) => ({
  orderId,
  inventoryId,
  assignmentStatus: "PENDING_SELECTION",
  assignmentError: null,
  ready: true,
  lines: [
    {
      orderItemId: lineId,
      variantId,
      sku: "CEL-IMEI",
      productName: "Celular",
      attributes: {},
      quantity: 1,
      trackingMode: "IMEI" as const,
      unitIds: [],
    },
  ],
  ...over,
});
const unit = { id: "11111111-2222-4333-8444-555555555607", code: "356000000000607", status: "AVAILABLE" as const };

function renderDialog(review: LiveYapeReview) {
  const onComplete = jest.fn();
  render(
    <ReviewDialog
      storeId="22222222-2222-4222-8222-222222222222"
      review={review}
      decision="approve"
      onClose={jest.fn()}
      onComplete={onComplete}
    />,
  );
  return onComplete;
}
const submit = () => screen.getByRole("button", { name: "Validar pago y confirmar pedido" });

beforeEach(() => {
  jest.mocked(getLiveYapeReviewProof).mockResolvedValue({ url: "", expiresAt: "" });
  jest.mocked(getSaleUnits).mockResolvedValue({
    variantId,
    inventoryId,
    data: [unit],
    meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
  } as never);
  jest.mocked(reviewLiveYapePayment).mockResolvedValue({ ...base, status: "PAID" });
});
afterEach(() => jest.clearAllMocks());

test("Live sin IMEI: se valida igual que siempre, sin unidades", async () => {
  renderDialog({ ...base, units: null });
  fireEvent.click(screen.getByLabelText(/Verifiqué el ingreso/));
  expect(submit()).toBeEnabled();
  fireEvent.click(submit());
  await waitFor(() => expect(reviewLiveYapePayment).toHaveBeenCalled());
  expect(jest.mocked(reviewLiveYapePayment).mock.calls[0][3]).not.toHaveProperty("unitSelections");
  expect(getSaleUnits).not.toHaveBeenCalled();
});

test("sin IMEI elegido no se puede validar; al elegirlo se envía la unidad", async () => {
  renderDialog({ ...base, units: units() });
  fireEvent.click(screen.getByLabelText(/Verifiqué el ingreso/));
  expect(submit()).toBeDisabled();
  const option = await screen.findByText(unit.code);
  fireEvent.click(option.closest("label")?.querySelector("input") ?? option);
  await waitFor(() => expect(submit()).toBeEnabled());
  fireEvent.click(submit());
  await waitFor(() => expect(reviewLiveYapePayment).toHaveBeenCalled());
  expect(jest.mocked(reviewLiveYapePayment).mock.calls[0][3]).toMatchObject({
    unitSelections: [{ orderItemId: lineId, unitIds: [unit.id] }],
  });
});

test("reserva aún sin confirmar: avisa y no deja validar", () => {
  renderDialog({ ...base, units: units({ ready: false }) });
  fireEvent.click(screen.getByLabelText(/Verifiqué el ingreso/));
  expect(screen.getByText(/se está confirmando con inventario/)).toBeInTheDocument();
  expect(submit()).toBeDisabled();
  expect(getSaleUnits).not.toHaveBeenCalled();
});

test("unidades ya elegidas: no pide de nuevo ni las envía", async () => {
  renderDialog({ ...base, units: units({ assignmentStatus: "CONFIRMED" }) });
  fireEvent.click(screen.getByLabelText(/Verifiqué el ingreso/));
  expect(screen.getByText(/ya se eligieron/)).toBeInTheDocument();
  fireEvent.click(submit());
  await waitFor(() => expect(reviewLiveYapePayment).toHaveBeenCalled());
  expect(jest.mocked(reviewLiveYapePayment).mock.calls[0][3]).not.toHaveProperty("unitSelections");
});
