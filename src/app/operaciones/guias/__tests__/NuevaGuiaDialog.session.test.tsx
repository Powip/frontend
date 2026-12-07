import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * Operaciones › Guías › «Nueva guía»: la guía (y agregar pedidos a una existente) se pide a
 * ms-courier con el cliente que lleva la sesión y la renueva ante un 401.
 */

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn(), info: jest.fn() } }));
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), patch: jest.fn() } }));
jest.mock("axios", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), patch: jest.fn() } }));
jest.mock("@/hooks/useBusinessOrders", () => ({ useBusinessOrders: jest.fn() }));
jest.mock("@/hooks/useInvalidateBusinessData", () => ({ useInvalidateBusinessData: () => jest.fn() }));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { user: { id: "user-1" }, company: { id: "company-1", stores: [] } }, selectedStoreId: "store-1" }),
}));
jest.mock("@/contexts/OperationsRoleContext", () => ({
  ...jest.requireActual("@/contexts/OperationsRoleContext"),
  useOperationsRole: () => ({ can: () => true }),
}));
jest.mock("@/components/modals/CreateGuideModal", () => ({
  __esModule: true,
  default: ({ onConfirm }: { onConfirm: (guides: unknown[]) => void }) => (
    <button
      type="button"
      onClick={() =>
        onConfirm([
          {
            storeId: "store-1",
            orderIds: ["o-1"],
            deliveryZones: ["LIMA_NORTE"],
            deliveryType: "COURIER",
            courierId: "courier-1",
            courierName: "Courier uno",
          },
        ])
      }
    >
      confirmar-creacion
    </button>
  ),
}));
jest.mock("@/components/modals/AddToExistingGuideModal", () => ({
  __esModule: true,
  default: ({ onConfirm }: { onConfirm: (id: string, number: string, status: string) => void }) => (
    <button type="button" onClick={() => onConfirm("guide-9", "G-0009", "CREADA")}>
      confirmar-agregado
    </button>
  ),
}));
jest.mock("@/components/modals/GuideDetailsModal", () => ({ __esModule: true, default: () => null }));

import axiosAuth from "@/lib/axiosAuth";
import axios from "axios";
import { useBusinessOrders } from "@/hooks/useBusinessOrders";
import type { OrderHeader } from "@/interfaces/IOrder";
import NuevaGuiaDialog from "../_components/NuevaGuiaDialog";

const client = jest.mocked(axiosAuth);
const plain = jest.mocked(axios);

function pedido(id: string, orderNumber: string) {
  return {
    id,
    orderNumber,
    status: "LLAMADO",
    deliveryType: "DOMICILIO",
    grandTotal: "100.00",
    payments: [],
    items: [],
    created_at: "2026-09-25T15:00:00.000Z",
    updated_at: "2026-09-25T15:00:00.000Z",
    customer: { fullName: `Cliente ${orderNumber}`, district: "Miraflores", zone: "ZONA_1" },
  } as unknown as OrderHeader;
}

describe("NuevaGuiaDialog — llamadas con sesión", () => {
  const previousCourier = process.env.NEXT_PUBLIC_API_COURIER;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.NEXT_PUBLIC_API_COURIER = "https://courier.example.test";
    jest.mocked(useBusinessOrders).mockReturnValue({
      orders: [pedido("o-1", "ORD-001")],
      loading: false,
      error: false,
      retry: jest.fn(),
      refetch: jest.fn().mockResolvedValue(undefined),
    } as unknown as ReturnType<typeof useBusinessOrders>);
  });

  afterAll(() => {
    if (previousCourier === undefined) delete process.env.NEXT_PUBLIC_API_COURIER;
    else process.env.NEXT_PUBLIC_API_COURIER = previousCourier;
  });

  it("crea la guía con axiosAuth.post y nunca con axios directo", async () => {
    client.post.mockResolvedValue({ data: { id: "guide-1", guideNumber: "G-0001" } });
    client.patch.mockResolvedValue({ data: {} });
    render(<NuevaGuiaDialog open onOpenChange={jest.fn()} />);

    fireEvent.click(screen.getByText("confirmar-creacion"));

    await waitFor(() => expect(client.post).toHaveBeenCalledTimes(1));
    expect(client.post).toHaveBeenCalledWith(
      "https://courier.example.test/shipping-guides",
      expect.objectContaining({ orderIds: ["o-1"], courierId: "courier-1" }),
    );
    expect(plain.post).not.toHaveBeenCalled();
    expect(plain.patch).not.toHaveBeenCalled();
  });

  it("agrega pedidos a una guía existente con axiosAuth.post y nunca con axios directo", async () => {
    client.post.mockResolvedValue({ data: {} });
    client.patch.mockResolvedValue({ data: {} });
    render(<NuevaGuiaDialog open onOpenChange={jest.fn()} />);

    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    fireEvent.click(screen.getByText("confirmar-agregado"));

    await waitFor(() => expect(client.post).toHaveBeenCalledTimes(1));
    expect(client.post).toHaveBeenCalledWith(
      "https://courier.example.test/shipping-guides/guide-9/orders",
      { orderIds: ["o-1"] },
    );
    expect(plain.post).not.toHaveBeenCalled();
    expect(plain.patch).not.toHaveBeenCalled();
  });
});
