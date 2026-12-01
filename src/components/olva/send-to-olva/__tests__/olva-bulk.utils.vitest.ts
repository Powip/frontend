import { describe, expect, it, vi } from "vitest";
import { toOlvaStandardSize } from "@/features/olva/olva-catalog/mappers/to-olva-standard-size";
import { buildOlvaStandardSizesResponse } from "@/features/olva/olva-catalog/test-utils/olva-catalog.fixtures";
import {
  buildAgency,
  buildBulkResult,
  buildGuide,
  buildOrderDetail,
} from "../test-utils/send-to-olva.fixtures";
import { getOlvaRowsToUpdate } from "../utils/apply-olva-common-value";
import { buildOlvaBulkDefaults } from "../utils/build-olva-bulk-defaults";
import { buildSendToOlvaSchema } from "../utils/build-send-to-olva-schema";
import {
  getOlvaBulkEligibleOrderIds,
  isOlvaBulkEligibleOrder,
  toOlvaBulkGuideByOrder,
} from "../utils/olva-bulk-eligibility";
import { sendOlvaInGroups } from "../utils/send-olva-in-groups";
import { splitOlvaReadyItems } from "../utils/split-olva-ready-items";
import { suggestOlvaAgency } from "../utils/suggest-olva-agency";

const schema = buildSendToOlvaSchema(buildOlvaStandardSizesResponse().map(toOlvaStandardSize));

describe("isOlvaBulkEligibleOrder", () => {
  it.each(["PREPARADO", "LLAMADO", "ASIGNADO_A_GUIA", "EN_ENVIO"])(
    "takes an order in %s",
    (status) => {
      expect(isOlvaBulkEligibleOrder({ status })).toBe(true);
    },
  );

  // An approved Olva guide stays APROBADA forever: most of its orders are already delivered
  it.each(["ENTREGADO", "DESPACHADO", "ANULADO", "RECHAZADO", "PENDIENTE", "PAGADO", ""])(
    "leaves out an order in %s",
    (status) => {
      expect(isOlvaBulkEligibleOrder({ status })).toBe(false);
    },
  );

  it("leaves out an order that already has a courier guide, whatever the field is called", () => {
    expect(
      isOlvaBulkEligibleOrder({ status: "EN_ENVIO", externalTrackingNumber: "3223015-26" }),
    ).toBe(false);
    expect(
      isOlvaBulkEligibleOrder({ status: "EN_ENVIO", external_tracking_number: "3223015-26" }),
    ).toBe(false);
    expect(isOlvaBulkEligibleOrder({ status: "EN_ENVIO", externalTrackingNumber: "  " })).toBe(
      true,
    );
  });
});

describe("getOlvaBulkEligibleOrderIds", () => {
  const orders = new Map([
    ["order-1", { status: "EN_ENVIO" }],
    ["order-2", { status: "ENTREGADO" }],
  ]);

  it("gives the orders of an approved Olva guide that can still be sent", () => {
    const guide = buildGuide({
      courierName: "OLVA CURIER",
      orderIds: ["order-1", "order-2", "gone"],
    });

    expect(getOlvaBulkEligibleOrderIds(guide, orders)).toEqual(["order-1"]);
  });

  it.each([
    ["not approved", { status: "CREADA" as const }],
    ["of another courier", { courierName: "Shalom" }],
    ["without courier", { courierName: null }],
  ])("gives none for a guide %s", (_label, overrides) => {
    expect(
      getOlvaBulkEligibleOrderIds(buildGuide({ orderIds: ["order-1"], ...overrides }), orders),
    ).toEqual([]);
  });
});

describe("toOlvaBulkGuideByOrder", () => {
  it("gives each order its own guide, and an order in two guides goes once", () => {
    const byOrder = toOlvaBulkGuideByOrder([
      buildGuide({ id: "guide-1", orderIds: ["order-1", "order-2"] }),
      buildGuide({ id: "guide-2", orderIds: ["order-2", "order-3"] }),
    ]);

    expect([...byOrder]).toEqual([
      ["order-1", "guide-1"],
      ["order-2", "guide-1"],
      ["order-3", "guide-2"],
    ]);
  });
});

describe("buildOlvaBulkDefaults", () => {
  it("sends each order with its own guide, to an agency and paid by the recipient", () => {
    const orders = [buildOrderDetail(), buildOrderDetail({ id: "order-2" })];
    const { items } = buildOlvaBulkDefaults(
      orders,
      new Map([
        ["order-1", "guide-1"],
        ["order-2", "guide-2"],
      ]),
    );

    expect(items.map((item) => item.externalRef)).toEqual([
      { orderId: "order-1", guideId: "guide-1" },
      { orderId: "order-2", guideId: "guide-2" },
    ]);
    for (const item of items) {
      expect(item).toMatchObject({ whoPays: "DESTINATION", deliveryType: "O" });
    }
  });

  it("never holds more than the 25 shipments Olva takes", () => {
    const orders = Array.from({ length: 30 }, (_, index) => buildOrderDetail({ id: `o-${index}` }));

    expect(buildOlvaBulkDefaults(orders, new Map()).items).toHaveLength(25);
  });
});

describe("getOlvaRowsToUpdate", () => {
  it("only changes the rows that still follow the common value", () => {
    expect(getOlvaRowsToUpdate(["1", "2.5", "1"], "1", "3")).toEqual([0, 2]);
  });

  it("changes nothing when the common value stays the same", () => {
    expect(getOlvaRowsToUpdate(["1", "2"], "1", "1")).toEqual([]);
  });
});

describe("splitOlvaReadyItems", () => {
  const [item] = buildOlvaBulkDefaults(
    [buildOrderDetail()],
    new Map([["order-1", "guide-1"]]),
  ).items;
  const complete = {
    ...item,
    origin: { headquarterId: "12" },
    destination: { ...item.destination, agencyCode: "LIM01", agencyLabel: "Agencia Lima Centro" },
    package: { ...item.package, articleId: "12" },
  };

  it("hands over the complete rows and says what the others lack", () => {
    const { ready, missing } = splitOlvaReadyItems(schema, {
      items: [
        complete,
        {
          ...complete,
          itemKey: "order-2",
          externalRef: { orderId: "order-2" },
          destination: item.destination,
        },
        {
          ...complete,
          itemKey: "order-3",
          externalRef: { orderId: "order-3" },
          package: item.package,
        },
        {
          ...complete,
          itemKey: "order-4",
          externalRef: { orderId: "order-4" },
          package: { ...complete.package, weightKg: "6" },
        },
        {
          ...complete,
          itemKey: "order-5",
          externalRef: { orderId: "order-5" },
          package: { ...complete.package, declaredValue: "1600" },
        },
        {
          ...complete,
          itemKey: "order-6",
          externalRef: { orderId: "order-6" },
          recipient: { ...complete.recipient, documentNumber: "" },
        },
        {
          ...complete,
          itemKey: "order-7",
          externalRef: { orderId: "order-7" },
          origin: { headquarterId: "" },
        },
      ],
    });

    expect(ready.map(({ itemKey }) => itemKey)).toEqual(["order-1"]);
    expect(ready[0].package).toMatchObject({ weightKg: 1, articleId: 12 });
    expect([...missing]).toEqual([
      ["order-2", "Falta la agencia"],
      ["order-3", "Falta la categoría"],
      ["order-4", "Revisa el peso"],
      ["order-5", "Revisa el valor declarado"],
      ["order-6", "Revisa los datos del cliente"],
      ["order-7", "Falta la sede de origen"],
    ]);
  });
});

describe("suggestOlvaAgency", () => {
  const agency = buildAgency();
  const place = { department: "LIMA", province: "LIMA", district: "SAN JUAN DE MIRAFLORES" };
  const customer = { city: "Lima", province: "Lima", district: "San Juan de Miraflores" };

  it("suggests the only agency of the customer's district", () => {
    expect(suggestOlvaAgency({ place, customer, agencies: [agency] })).toBe(agency);
  });

  // Some orders carry the department in `city` and the province in `province`, others the opposite
  it.each([
    { city: "La Libertad", province: "Trujillo" },
    { city: "Trujillo", province: "La Libertad" },
  ])("takes the department and the province in any order: $city / $province", (names) => {
    expect(
      suggestOlvaAgency({
        place: { department: "LA LIBERTAD", province: "TRUJILLO", district: "MOCHE" },
        customer: { ...names, district: "Moche" },
        agencies: [agency],
      }),
    ).toBe(agency);
  });

  it("ignores accents and case", () => {
    expect(
      suggestOlvaAgency({
        place: { department: "LIMA", province: "LIMA", district: "BREÑA" },
        customer: { ...customer, district: " Breña " },
        agencies: [agency],
      }),
    ).toBe(agency);
  });

  it.each([
    ["there are several", { agencies: [agency, buildAgency({ code: "LIM02" })] }],
    ["there is none", { agencies: [] }],
    ["the district only looks alike", { customer: { ...customer, district: "San Juan" } }],
    ["the district is unknown", { place: { ...place, district: "" } }],
    [
      "the province is another one",
      { customer: { city: "Arequipa", province: "Arequipa", district: customer.district } },
    ],
    [
      "the customer lives in another province of that department",
      { customer: { city: "Yauyos", province: "Lima", district: customer.district } },
    ],
    [
      "the customer's province is unknown",
      { customer: { city: "", province: "Lima", district: customer.district } },
    ],
    ["the customer has no address", { customer: undefined }],
  ])("suggests nothing when %s", (_label, overrides) => {
    expect(
      suggestOlvaAgency({ place, customer, agencies: [agency], ...overrides }),
    ).toBeUndefined();
  });
});

describe("sendOlvaInGroups", () => {
  const items = Array.from({ length: 12 }, (_, index) => ({ itemKey: `k${index}` }));
  const created = (group: readonly { itemKey: string }[]) =>
    buildBulkResult(group.map(({ itemKey }) => ({ key: itemKey, status: "created" as const })));

  it("sends five at a time, in order, and reports the progress", async () => {
    const send = vi.fn(async (group: readonly { itemKey: string }[]) => created(group));
    const onProgress = vi.fn();

    const { results, interrupted } = await sendOlvaInGroups({ items, send, onProgress });

    expect(send.mock.calls.map(([group]) => group.length)).toEqual([5, 5, 2]);
    expect(results.map(({ itemKey }) => itemKey)).toEqual(items.map(({ itemKey }) => itemKey));
    expect(interrupted).toBeNull();
    expect(onProgress.mock.calls).toEqual([
      [0, 12],
      [5, 12],
      [10, 12],
      [12, 12],
    ]);
  });

  it("stops at the group that did not answer and keeps what was registered before", async () => {
    const failure = new Error("timeout");
    const send = vi
      .fn()
      .mockImplementationOnce(async (group) => created(group))
      .mockRejectedValueOnce(failure);

    const { results, interrupted } = await sendOlvaInGroups({ items, send });

    expect(send).toHaveBeenCalledTimes(2);
    expect(results).toHaveLength(5);
    expect(interrupted).toEqual({ error: failure, notSent: 7 });
  });

  it("stops when Olva says it is busy, without burning the rest of the lot", async () => {
    const send = vi.fn(async (group: readonly { itemKey: string }[]) =>
      buildBulkResult(
        group.map(({ itemKey }, index) =>
          index === 0
            ? { key: itemKey, status: "failed" as const, code: "OLVA_RATE_LIMITED" }
            : { key: itemKey, status: "created" as const },
        ),
      ),
    );

    const { results, interrupted } = await sendOlvaInGroups({ items, send });

    expect(send).toHaveBeenCalledTimes(1);
    expect(results).toHaveLength(5);
    expect(interrupted).toEqual({ error: null, notSent: 8 });
  });

  it("being busy in the last group interrupts nothing", async () => {
    const send = vi.fn(async (group: readonly { itemKey: string }[]) =>
      buildBulkResult(
        group.map(({ itemKey }) => ({
          key: itemKey,
          status: "failed" as const,
          code: "OLVA_RATE_LIMITED",
        })),
      ),
    );

    const { interrupted } = await sendOlvaInGroups({ items: items.slice(0, 3), send });

    expect(interrupted).toBeNull();
  });

  it("goes on when a shipment fails for its own reasons", async () => {
    const send = vi.fn(async (group: readonly { itemKey: string }[]) =>
      buildBulkResult(group.map(({ itemKey }) => ({ key: itemKey, status: "failed" as const }))),
    );

    const { results } = await sendOlvaInGroups({ items, send });

    expect(send).toHaveBeenCalledTimes(3);
    expect(results).toHaveLength(12);
  });
});
