import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import type { DeliveryReviewDetail } from "@/services/deliveryReviewService";
import * as service from "@/services/deliveryReviewService";
import { DeliveryReviewDialog } from "../DeliveryReviewDialog";

jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() },
}));
jest.mock("@/services/deliveryReviewService", () => ({
  ...jest.requireActual("@/services/deliveryReviewService"),
  getDeliveryReview: jest.fn(),
  approveDeliveryReview: jest.fn(),
  rejectDeliveryReview: jest.fn(),
  approveCashDeposit: jest.fn(),
  rejectCashDeposit: jest.fn(),
}));

const getReview = jest.mocked(service.getDeliveryReview);
const approve = jest.mocked(service.approveDeliveryReview);
const reject = jest.mocked(service.rejectDeliveryReview);
const approveDeposit = jest.mocked(service.approveCashDeposit);

const detail = (overrides: Partial<DeliveryReviewDetail> = {}): DeliveryReviewDetail => ({
  order: {
    orderId: "o-1",
    orderNumber: "ORD-164742",
    orderStatus: "EN_ENVIO",
    total: 115,
    balance: 0,
    pendingDriver: 0,
    clientName: "Lucía",
    clientPhone: "999888777",
    address: "Av. Test 123",
    reference: "Puerta verde",
    mapsUrl: "https://maps.google.com/?q=-12,-77",
  },
  link: {
    id: "l-1",
    label: "MOT-07DIC",
    status: "ACTIVE",
    driverName: "Ana Torres",
    driverPhone: "987654321",
    courierName: "Moto propia",
    reviewMode: "DOUBLE_CHECK",
  },
  delivery: {
    status: "DELIVERED",
    deliveredAt: "2026-12-07T19:32:00.000Z",
    deliveredVia: "CODE",
    failedAt: null,
    failureReason: null,
    failureNote: null,
    reviewStatus: "PENDING",
    reviewedAt: null,
    reviewedByEmail: null,
    reviewReason: null,
  },
  code: {
    status: "VALIDATED",
    releaseStatus: null,
    releasedAt: null,
    releaseReason: null,
    validatedAt: "2026-12-07T19:32:00.000Z",
    failedAttempts: 1,
  },
  clientConfirmation: { via: "KEY", createdAt: "2026-12-07T19:40:00.000Z" },
  photos: [
    {
      type: "DELIVERY",
      createdAt: "2026-12-07T19:32:00.000Z",
      fromThisLink: true,
      url: "https://storage.test/foto.jpg",
    },
  ],
  payments: [],
  uploadChecks: [
    {
      kind: "DELIVERY",
      serverAt: "2026-12-07T19:32:00.000Z",
      phoneTakenAt: "2026-12-07T17:00:00.000Z",
      latitude: -12,
      longitude: -77,
      accuracyM: 15,
      mapsUrl: "https://maps.google.com/?q=-12,-77",
      timeMismatch: true,
    },
  ],
  deposits: { cashExpected: 0, deposited: 0, approved: 0, missing: 0, deposits: [] },
  history: [
    {
      actor: "DRIVER",
      action: "DELIVER_CODE",
      createdAt: "2026-12-07T19:32:00.000Z",
      reason: null,
      via: null,
    },
  ],
  canApprove: true,
  canReject: true,
  blockers: [],
  ...overrides,
});

function withQuery(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{ui}</QueryClientProvider>;
}

beforeEach(() => jest.clearAllMocks());

describe("DeliveryReviewDialog", () => {
  it("muestra foto, hora del celular distinta, ubicación, «Recibí» del cliente e historial; aprueba una sola vez", async () => {
    getReview.mockResolvedValue(detail());
    let finish: (value: DeliveryReviewDetail) => void = () => undefined;
    approve.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const onClose = jest.fn();
    render(withQuery(<DeliveryReviewDialog orderId="o-1" onClose={onClose} />));
    expect(await screen.findByAltText("Foto de entrega")).toHaveAttribute(
      "src",
      "https://storage.test/foto.jpg",
    );
    expect(screen.getByText(/La hora del celular no coincide/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Ver dónde estaba/ })).toHaveAttribute(
      "href",
      "https://maps.google.com/?q=-12,-77",
    );
    expect(screen.getByText(/Sí · .*\(con su link\)/)).toBeInTheDocument();
    expect(screen.getByText("Entregó con el código del cliente")).toBeInTheDocument();
    expect(screen.getByText("Puerta verde")).toBeInTheDocument();
    const button = screen.getByRole("button", { name: /Entrega conforme/ });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(approve).toHaveBeenCalledTimes(1));
    finish(detail({ delivery: { ...detail().delivery, reviewStatus: "APPROVED" } }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("con efectivo sin comprobante no deja aprobar y lo dice", async () => {
    getReview.mockResolvedValue(
      detail({
        canApprove: false,
        blockers: ["El efectivo de este pedido aún no tiene comprobante de depósito aprobado."],
        deposits: { cashExpected: 115, deposited: 0, approved: 0, missing: 115, deposits: [] },
      }),
    );
    render(withQuery(<DeliveryReviewDialog orderId="o-1" onClose={jest.fn()} />));
    expect(
      await screen.findByText(/aún no tiene comprobante de depósito aprobado/),
    ).toBeInTheDocument();
    expect(
      screen.getByText("El repartidor todavía no subió el comprobante del depósito."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Entrega conforme/ })).toBeDisabled();
  });

  it("aprueba el comprobante del depósito desde la misma ventana", async () => {
    getReview.mockResolvedValue(
      detail({
        canApprove: false,
        blockers: ["El efectivo de este pedido aún no tiene comprobante de depósito aprobado."],
        deposits: {
          cashExpected: 115,
          deposited: 115,
          approved: 0,
          missing: 0,
          deposits: [
            {
              id: "d-1",
              amount: 115,
              method: "YAPE",
              proofUrl: "https://storage.test/deposito.jpg",
              status: "PENDING",
              createdAt: "2026-12-07T20:00:00.000Z",
              reviewedAt: null,
              reviewedByEmail: null,
              reviewReason: null,
            },
          ],
        },
      }),
    );
    approveDeposit.mockResolvedValue({});
    render(withQuery(<DeliveryReviewDialog orderId="o-1" onClose={jest.fn()} />));
    expect(await screen.findByAltText("Comprobante del depósito")).toHaveAttribute(
      "src",
      "https://storage.test/deposito.jpg",
    );
    fireEvent.click(screen.getByRole("button", { name: /Aprobar depósito/ }));
    await waitFor(() => expect(approveDeposit).toHaveBeenCalledWith("d-1"));
  });

  it("no conforme exige un motivo y lo envía", async () => {
    getReview.mockResolvedValue(detail());
    reject.mockResolvedValue(
      detail({
        delivery: { ...detail().delivery, reviewStatus: "REJECTED", reviewReason: "No es la casa" },
      }),
    );
    render(withQuery(<DeliveryReviewDialog orderId="o-1" onClose={jest.fn()} />));
    fireEvent.click(await screen.findByRole("button", { name: /No conforme/ }));
    const submit = screen.getByRole("button", { name: /Marcar no conforme/ });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Motivo de no conforme"), {
      target: { value: "No es la casa" },
    });
    fireEvent.click(submit);
    await waitFor(() => expect(reject).toHaveBeenCalledWith("o-1", "No es la casa"));
  });
});
