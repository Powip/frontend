import { esVentaPropia, isCommercialSale } from "../commercialOrderReporting";
import { estaEnTransito, pagadoPedido, soloVentas } from "@/app/administracion/_lib/ventas";
import { mapOrderToFunnelBucket } from "@/services/cierreDiaProductosService";
it("excludes explicit Leads while preserving legacy NULL and classified sales", () => {
  expect(isCommercialSale({ commercialStage: "LEAD" })).toBe(false);
  expect(isCommercialSale({ commercialStage: "SALE" })).toBe(true);
  expect(isCommercialSale({ commercialStage: null })).toBe(true);
  expect(isCommercialSale({})).toBe(true);
});
it("does not count a paid/delivered Lead in delivered sales or transit receivables, preserving its payment", () => {
  const lead = {
    commercialStage: "LEAD",
    status: "ENTREGADO",
    payments: [{ status: "PAID", amount: 100 }],
  };
  expect(soloVentas([lead, { status: "ENTREGADO" }])).toHaveLength(1);
  expect(estaEnTransito({ ...lead, status: "EN_ENVIO" })).toBe(false);
  expect(pagadoPedido(lead)).toBe(100);
});
it("does not infer commercial confirmation from imported operative status or a scheduled callback", () => {
  expect(
    mapOrderToFunnelBucket({
      commercialStage: "LEAD",
      status: "PREPARADO",
      subEstadoCc: "confirmado",
    }),
  ).toBe("porConfirmar");
  expect(
    mapOrderToFunnelBucket({
      commercialStage: "SALE",
      status: "PENDIENTE",
      subEstadoCc: "por_confirmar",
    }),
  ).toBe("confirmado");
  expect(
    mapOrderToFunnelBucket({ status: "PREPARADO", subEstadoCc: null }),
  ).toBe("confirmado");
});

it("un pedido vinculado no es una venta, pero su saldo sigue en tránsito", () => {
  const cambio = { status: "ENTREGADO", commercialStage: "SALE", parentOrderId: "pedido-original" };
  expect(esVentaPropia(cambio)).toBe(false);
  expect(esVentaPropia({ commercialStage: "SALE", orderType: "CAMBIO", parentOrderId: null })).toBe(true);
  expect(esVentaPropia({ commercialStage: "LEAD" })).toBe(false);
  expect(soloVentas([cambio, { status: "ENTREGADO" }])).toHaveLength(1);
  expect(estaEnTransito({ ...cambio, status: "EN_ENVIO" })).toBe(true);
});
