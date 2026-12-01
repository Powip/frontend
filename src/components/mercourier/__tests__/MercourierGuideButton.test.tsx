import { fireEvent, render, screen } from "@testing-library/react";
import { MercourierGuideButton } from "@/components/mercourier/MercourierGuideButton";
import { useMercourierGuideShipments } from "@/components/mercourier/MercourierOrderShipmentCell";
import { shipmentsByOrder } from "@/components/mercourier/mercourierGuide";
import type { MercourierShipmentRow } from "@/services/mercourierService";

jest.mock("@/components/mercourier/MercourierOrderShipmentCell", () => ({ useMercourierGuideShipments: jest.fn() }));

const mockShipments = useMercourierGuideShipments as jest.Mock;
const row = (orderId: string, trackingCode: string, status: string) => ({ orderId, trackingCode, status }) as MercourierShipmentRow;
// Como la guía GE-202611-00009: A y B entregadas, C con su pedido anulado.
const guide = shipmentsByOrder([row("a", "MERC-9000006", "ENTREGADO"), row("b", "MERC-9000004", "ENTREGADO"), row("c", "MERC-9000005", "ANULADO")]);

describe("botón de MERCourier en la guía", () => {
  it("cuenta solo las ventas que se pueden registrar, no las entregadas", () => {
    mockShipments.mockReturnValue({ data: guide });
    const onOpen = jest.fn();
    render(<MercourierGuideButton guideOrderIds={["a", "b", "c"]} orderIds={["a", "b", "c"]} hasSelection={false} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("button", { name: "Registrar en MERCourier (1)" }));
    expect(onOpen).toHaveBeenCalled();
  });

  it("si no queda ninguna por registrar no invita a registrar, solo deja ver los pedidos", () => {
    mockShipments.mockReturnValue({ data: guide });
    render(<MercourierGuideButton guideOrderIds={["a", "b", "c"]} orderIds={["a", "b"]} hasSelection onOpen={jest.fn()} />);
    expect(screen.getByRole("button", { name: "Ver seleccionados en MERCourier" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Registrar|Enviar/ })).not.toBeInTheDocument();
  });

  it("mientras no llega la lista de MERCourier no muestra un número", () => {
    mockShipments.mockReturnValue({ data: undefined });
    render(<MercourierGuideButton guideOrderIds={["a"]} orderIds={["a"]} hasSelection={false} onOpen={jest.fn()} />);
    expect(screen.getByRole("button", { name: "Registrar en MERCourier" })).toBeInTheDocument();
  });
});
