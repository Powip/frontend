import { canCompleteCustomerServicePurchaseData, canConfirmCustomerServicePurchase, canManageCustomerServiceOrder, isCcConfirmableCod, isCustomerServicePurchasePending } from "../customerServiceOrderAccess";
import type { OrderHeader } from "@/interfaces/IOrder";

it.each([
  ["shopify_cod", true],
  ["flujos_cod", true],
  ["flujos", false],
  ["shopify_pagado", false],
  ["google_sheets_cod", false],
  ["manual", false],
  ["", false],
  [null, false],
  [undefined, false],
])("isCcConfirmableCod(%s) es %s", (channel, expected) => {
  expect(isCcConfirmableCod(channel)).toBe(expected);
});

it.each([
  [["MANAGE_CUSTOMER_SERVICE"], "shopify_cod", true],
  [["MANAGE_CUSTOMER_SERVICE"], "flujos_cod", true],
  [["MANAGE_CUSTOMER_SERVICE"], "manual", true],
  [["CONFIRM_SALE"], "shopify_cod", true],
  [["CONFIRM_SALE"], "flujos_cod", true],
  [["CONFIRM_SALE"], "flujos", false],
  [["CONFIRM_SALE"], "google_sheets_cod", false],
  [["VIEW_CUSTOMER_SERVICE"], "flujos_cod", false],
  [[], "flujos_cod", false],
  [["CONFIRM_SALE"], "manual", false],
  [["CONFIRM_SALE"], null, false],
  [["VIEW_CUSTOMER_SERVICE"], "shopify_cod", false],
  [[], "shopify_cod", false],
])("checks actual grants %j for channel %s", (permissions, channel, expected) => {
  const hasPermission = (permission: string) => permissions.includes(permission);
  expect(canManageCustomerServiceOrder(hasPermission, channel)).toBe(expected);
});

// Reclamo 2026-12-18 (AMA GREEN): los pedidos de Shopify con depósito llegan sin canal y CC no podía gestionarlos.
it.each([
  [["CONFIRM_SALE"], { externalSource: "shopify", commercialStage: "LEAD" }, true],
  [["MANAGE_CUSTOMER_SERVICE"], { externalSource: "shopify", commercialStage: "LEAD" }, true],
  [["VIEW_CUSTOMER_SERVICE"], { externalSource: "shopify", commercialStage: "LEAD" }, false],
  [[], { externalSource: "shopify", commercialStage: "LEAD" }, false],
  [["CONFIRM_SALE"], { externalSource: "shopify", commercialStage: "SALE" }, false],
  [["CONFIRM_SALE"], { externalSource: "shopify", commercialStage: null }, false],
  [["CONFIRM_SALE"], { externalSource: "yavendio", commercialStage: "LEAD" }, false],
  [["CONFIRM_SALE"], { externalSource: null, commercialStage: "LEAD" }, false],
] as [string[], Partial<OrderHeader>, boolean][])(
  "con %j, un pedido sin canal %j se gestiona en CC: %s",
  (permissions, order, expected) => {
    const hasPermission = (permission: string) => permissions.includes(permission);
    expect(canManageCustomerServiceOrder(hasPermission, null, order)).toBe(expected);
  },
);

it("recognizes an unconfirmed legacy manual CC order without requiring an explicit commercial lead", () => {
  const legacy: Partial<OrderHeader> = { status: "PENDIENTE", externalSource: null, subEstadoCc: "entrega_lima", commercialStage: null };
  expect(isCustomerServicePurchasePending(legacy)).toBe(true);
  for (const confirmed of [
    { commercialStage: "SALE" }, { commercialCommittedAt: "2026-10-27T12:00:00Z" },
    { ccConfirmadoAt: "2026-10-27T12:00:00Z" }, { status: "PREPARADO" }, { status: "ANULADO" },
    { subEstadoCc: "anulado_cc" }, { subEstadoCc: "confirmado" },
  ] as Partial<OrderHeader>[]) expect(isCustomerServicePurchasePending({ ...legacy, ...confirmed })).toBe(false);
  expect(canCompleteCustomerServicePurchaseData(legacy)).toBe(true);
  const lost = { ...legacy, commercialStage: "LEAD", commercialLead: { status: "PERDIDO" } } as Partial<OrderHeader>;
  expect(isCustomerServicePurchasePending(lost)).toBe(true); // Preserve the Lead detail layout.
  expect(canCompleteCustomerServicePurchaseData(lost)).toBe(false);
});

it.each([
  [["CONFIRM_SALE"], "manual", true],
  [["CONFIRM_SALE"], null, true],
  [["EDIT_SALE"], "manual", false],
  [["CREATE_SALE", "VIEW_CUSTOMER_SERVICE"], "manual", false],
  [["MANAGE_CUSTOMER_SERVICE"], "manual", false],
  [["MANAGE_CUSTOMER_SERVICE"], "shopify_cod", true],
  [["CONFIRM_SALE"], "shopify_cod", true],
  [["CONFIRM_SALE"], "flujos_cod", true],
  [["MANAGE_CUSTOMER_SERVICE"], "flujos_cod", true],
  [["CONFIRM_SALE"], "flujos", true],
  [[], "flujos_cod", false],
  [[], "flujos", false],
])("keeps purchase confirmation separate from CC management for grants %j and channel %s", (permissions, channel, expected) => {
  expect(canConfirmCustomerServicePurchase(permission => permissions.includes(permission), channel)).toBe(expected);
});
