import { fireEvent, render, screen } from "@testing-library/react";
import { DinsidesGuideButton } from "@/components/dinsides/DinsidesGuideButton";
import { useDinsidesGuideShipments } from "@/components/dinsides/DinsidesOrderShipmentCell";
import {
  buildDinsidesDraft,
  dinsidesPhone,
  matchDinsidesDistrict,
  registrableOrderIds,
  shipmentsByOrder,
} from "@/components/dinsides/dinsidesGuide";
import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import type { DinsidesShipmentRow } from "@/services/dinsidesService";
import { isDinsidesCourier } from "@/utils/courierNormalizer";

jest.mock("@/components/dinsides/DinsidesOrderShipmentCell", () => ({
  useDinsidesGuideShipments: jest.fn(),
}));

const mockShipments = useDinsidesGuideShipments as jest.Mock;
const row = (orderId: string, trackingCode: string, status: string) =>
  ({ orderId, trackingCode, status }) as DinsidesShipmentRow;
const guide = shipmentsByOrder([
  row("a", "TEST-1", "entregado"),
  row("b", "TEST-2", "registrado"),
  row("c", "TEST-3", "anulado"),
]);

describe("Dinsides en la guía", () => {
  it("reconoce el courier por su nombre y variantes escritas a mano", () => {
    expect(isDinsidesCourier("Dinsides")).toBe(true);
    expect(isDinsidesCourier(" DIN SIDES ")).toBe(true);
    expect(isDinsidesCourier("din-sides")).toBe(true);
    expect(isDinsidesCourier("Dinsides Express")).toBe(false);
    expect(isDinsidesCourier("MERCourier")).toBe(false);
    expect(isDinsidesCourier(null)).toBe(false);
  });

  it("el envío anulado no cuenta si hay otro vigente; la venta anulada se puede volver a registrar", () => {
    const rows = shipmentsByOrder([row("x", "TEST-9", "anulado"), row("x", "TEST-10", "en_ruta")]);
    expect(rows.get("x")?.trackingCode).toBe("TEST-10");
    expect(registrableOrderIds(["a", "b", "c", "d"], guide)).toEqual(["c", "d"]);
    expect(registrableOrderIds(["a"], undefined)).toBeNull();
  });

  it("arma el borrador desde la venta: distrito sin tildes, celular de 9 dígitos y lo pendiente por cobrar", () => {
    const order = {
      id: "o1",
      orderNumber: "P-77",
      customer: {
        fullName: " Ana Díaz ",
        phoneNumber: "+51 987 654 321",
        district: "ANCON",
        address: "Jr. Sol 1",
        dni: "12345678",
      },
      payments: [],
      grandTotal: 100,
    } as unknown as OrderDetail;
    const draft = buildDinsidesDraft(order, [{ name: "Ancón", hasCoverage: true }]);
    expect(draft).toMatchObject({
      orderId: "o1",
      referenciaExterna: "P-77",
      nombre: "Ana Díaz",
      telefono: "987654321",
      documento: "12345678",
      linea: "Jr. Sol 1",
      distrito: "Ancón",
    });
    expect(dinsidesPhone("51987654321")).toBe("987654321");
    expect(matchDinsidesDistrict([{ name: "Surco", hasCoverage: true }], "Lince")).toBe("");
  });

  it("el botón cuenta solo las ventas que se pueden registrar", () => {
    mockShipments.mockReturnValue({ data: guide });
    const onOpen = jest.fn();
    render(
      <DinsidesGuideButton
        guideOrderIds={["a", "b", "c"]}
        orderIds={["a", "b", "c"]}
        hasSelection={false}
        onOpen={onOpen}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Registrar en Dinsides (1)" }));
    expect(onOpen).toHaveBeenCalled();
  });

  it("si no queda ninguna por registrar, solo deja ver los envíos", () => {
    mockShipments.mockReturnValue({ data: guide });
    render(
      <DinsidesGuideButton
        guideOrderIds={["a", "b"]}
        orderIds={["a", "b"]}
        hasSelection
        onOpen={jest.fn()}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Ver seleccionados en Dinsides" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Registrar|Enviar/ })).not.toBeInTheDocument();
  });
});
