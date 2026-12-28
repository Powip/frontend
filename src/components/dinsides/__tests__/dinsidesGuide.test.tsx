import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DinsidesGuideButton } from "@/components/dinsides/DinsidesGuideButton";
import { useDinsidesGuideShipments } from "@/components/dinsides/DinsidesOrderShipmentCell";
import { DinsidesPullButton } from "@/components/dinsides/DinsidesPullButton";
import {
  buildDinsidesDraft,
  dinsidesPhone,
  matchDinsidesDistrict,
  pullSummary,
  registrableOrderIds,
  samePhoneOrderIds,
  shipmentsByOrder,
} from "@/components/dinsides/dinsidesGuide";
import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import {
  type DinsidesPullItem,
  type DinsidesShipmentRow,
  pullDinsidesShipments,
} from "@/services/dinsidesService";
import { isDinsidesCourier } from "@/utils/courierNormalizer";

jest.mock("@/services/dinsidesService", () => ({
  ...jest.requireActual("@/services/dinsidesService"),
  pullDinsidesShipments: jest.fn(),
}));
jest.mock("sonner", () => ({
  toast: { success: jest.fn(), info: jest.fn(), warning: jest.fn(), error: jest.fn() },
}));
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
    expect(isDinsidesCourier("Dinsides Courier")).toBe(true);
    expect(isDinsidesCourier(" DINSIDES COURIER ")).toBe(true);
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
    expect(matchDinsidesDistrict([{ name: "Lurigancho", hasCoverage: true }], "Chosica")).toBe("Lurigancho");
    expect(
      matchDinsidesDistrict(
        [
          { name: "Lurigancho", hasCoverage: true },
          { name: "Chosica", hasCoverage: true },
        ],
        "Chosica",
      ),
    ).toBe("Chosica");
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

describe("Traer de Dinsides", () => {
  const item = (outcome: DinsidesPullItem["outcome"], extra: Partial<DinsidesPullItem> = {}) =>
    ({ orderId: "x", outcome, ...extra }) as DinsidesPullItem;

  it("resume enlazados, cotizados y sin envío", () => {
    const r = pullSummary([
      item("enlazado", { costSource: "cotizado" }),
      item("actualizado"),
      item("sin_envio"),
    ]);
    expect(r.tone).toBe("success");
    expect(r.text).toContain("1 envío enlazado");
    expect(r.text).toContain("1 al día");
    expect(r.text).toContain("1 con costo cotizado");
    expect(r.text).toContain("1 sin envío en Dinsides");
  });

  it("avisa con advertencia cuando algo queda por revisar", () => {
    const r = pullSummary([item("ambiguo"), item("ya_enlazado")]);
    expect(r.tone).toBe("warning");
    expect(r.text).toContain("2 por revisar a mano");
  });

  it("sin envíos nuevos dice «info»", () => {
    expect(pullSummary([item("sin_envio")]).tone).toBe("info");
    expect(pullSummary([]).text).toBe("Sin cambios.");
  });

  it("el botón trae las ventas seleccionadas y recarga la guía", async () => {
    (pullDinsidesShipments as jest.Mock).mockResolvedValue([item("enlazado")]);
    const onDone = jest.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DinsidesPullButton
          guideOrderIds={["a", "b"]}
          orderIds={["a"]}
          hasSelection
          onDone={onDone}
        />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Traer seleccionados de Dinsides" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(pullDinsidesShipments).toHaveBeenCalledWith(["a"], []);
  });

  it("al traer seleccionados manda como contexto las otras ventas de la guía con el mismo celular", async () => {
    (pullDinsidesShipments as jest.Mock).mockResolvedValue([item("ambiguo")]);
    const onDone = jest.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DinsidesPullButton
          guideOrderIds={["a", "b"]}
          orderIds={["a"]}
          contextOrderIds={["b"]}
          hasSelection
          onDone={onDone}
        />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Traer seleccionados de Dinsides" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(pullDinsidesShipments).toHaveBeenCalledWith(["a"], ["b"]);
  });

  it("otras ventas de la guía con el mismo celular (con +51, espacios o guiones); sin celular no cuenta", () => {
    const sale = (id: string, phoneNumber: string | null) =>
      ({ id, orderNumber: id, customer: { fullName: id, phoneNumber } }) as unknown as OrderDetail;
    const orders = [
      sale("a", "987654321"),
      sale("b", "+51 987 654-321"),
      sale("c", "912345678"),
      sale("d", null),
      sale("e", ""),
    ];
    expect(samePhoneOrderIds(orders, ["a"])).toEqual(["b"]);
    expect(samePhoneOrderIds(orders, ["a", "b"])).toEqual([]);
    expect(samePhoneOrderIds(orders, ["c"])).toEqual([]);
    expect(samePhoneOrderIds(orders, ["d"])).toEqual([]);
  });
});
