import {
  SHALOM_GROUP_PAUSE_MS,
  SHALOM_SEND_GROUP_SIZE,
  SHALOM_SLOW_GROUP_PAUSE_MS,
  sendShalomInGroups,
  type ShalomSendResponse,
  type ShalomShipmentError,
} from "../shalomBatchSend";
import { shalomSleep } from "../shalomSleep";

jest.mock("../shalomSleep", () => ({ shalomSleep: jest.fn(async () => undefined) }));

const ids = (count: number) => Array.from({ length: count }, (_, i) => `o${i + 1}`);

const okFor = (orderIds: string[]): ShalomSendResponse => ({
  summary: { total: orderIds.length, successful: orderIds.length, failed: 0, alreadyRegistered: 0 },
  data: orderIds.map((orderId) => ({ orderId, success: true })),
  errors: [],
  trackingData: Object.fromEntries(orderIds.map((id) => [id, { orderNumber: `n-${id}` }])),
});

describe("sendShalomInGroups", () => {
  it("un lote chico sale en una sola llamada", async () => {
    const send = jest.fn(async () => okFor(ids(SHALOM_SEND_GROUP_SIZE)));
    const res = await sendShalomInGroups({ orderIds: ids(SHALOM_SEND_GROUP_SIZE), send });
    expect(send.mock.calls).toEqual([[ids(SHALOM_SEND_GROUP_SIZE)]]);
    expect(res.summary.successful).toBe(SHALOM_SEND_GROUP_SIZE);
  });

  it("un lote grande va en grupos, uno detrás de otro, y junta los resultados", async () => {
    let running = 0;
    const send = jest.fn(async (group?: string[]) => {
      running += 1;
      expect(running).toBe(1);
      await Promise.resolve();
      running -= 1;
      return okFor(group ?? []);
    });
    const onProgress = jest.fn();
    const res = await sendShalomInGroups({ orderIds: ids(12), send, onProgress });

    expect(send.mock.calls.map(([group]) => group?.length)).toEqual([5, 5, 2]);
    expect(onProgress.mock.calls).toEqual([[0, 12], [5, 12], [10, 12]]);
    expect(res.summary).toEqual({ total: 12, successful: 12, failed: 0, alreadyRegistered: 0 });
    expect(res.data).toHaveLength(12);
    expect(Object.keys(res.trackingData)).toHaveLength(12);
  });

  it("si un grupo se cae, conserva lo ya registrado y no sigue con los demás", async () => {
    const send = jest
      .fn<Promise<ShalomSendResponse>, [string[]?]>()
      .mockImplementationOnce(async (group) => okFor(group ?? []))
      .mockRejectedValueOnce({ response: { data: { message: "No tuvimos respuesta a tiempo." } } });
    const res = await sendShalomInGroups({ orderIds: ids(12), send });

    expect(send).toHaveBeenCalledTimes(2);
    expect(res.summary).toEqual({ total: 12, successful: 5, failed: 7, alreadyRegistered: 0 });
    expect(res.errors.slice(0, 5).map((e) => e.error)).toEqual(Array(5).fill("No tuvimos respuesta a tiempo."));
    expect(res.errors.slice(5).every((e) => e.skipped)).toBe(true);
  });

  it("si se cae el primer grupo, el error sale tal cual", async () => {
    const boom = new Error("boom");
    await expect(
      sendShalomInGroups({ orderIds: ids(12), send: jest.fn().mockRejectedValue(boom) }),
    ).rejects.toBe(boom);
  });

  it("el índice de un error sin orderId se lee dentro de su grupo", async () => {
    const send = jest.fn(async (group?: string[]) =>
      group?.includes("o6")
        ? { summary: { total: 5, successful: 4, failed: 1 }, data: [], errors: [{ index: 1, error: "x" }] }
        : okFor(group ?? []),
    );
    const res = await sendShalomInGroups({ orderIds: ids(10), send });
    expect(res.errors).toEqual([expect.objectContaining({ orderId: "o7", error: "x" })]);
  });
});

/**
 * Doble de «send-to-shalom»: registra cada pedido y frena (429) en los intentos de registro indicados,
 * como ms-integrations: el que choca y los que siguen del grupo vuelven como seguros de reintentar.
 */
function fakeShalom(throttleAt: number[] | ((attempt: number) => boolean), extra: Partial<ShalomShipmentError> = {}) {
  const guides: string[] = [];
  let attempts = 0;
  const throttles = typeof throttleAt === "function" ? throttleAt : (n: number) => throttleAt.includes(n);
  const send = jest.fn(async (group: string[]): Promise<ShalomSendResponse> => {
    const done: string[] = [];
    const errors: ShalomShipmentError[] = [];
    for (const orderId of group) {
      if (errors.length) {
        errors.push({ orderId, error: "No se envió", skipped: true, throttled: true, retrySafe: true, ...extra });
        continue;
      }
      attempts += 1;
      if (throttles(attempts)) {
        errors.push({ orderId, error: "SearchRecipient failed (429)", throttled: true, retrySafe: true, ...extra });
        continue;
      }
      guides.push(orderId);
      done.push(orderId);
    }
    return { ...okFor(done), summary: { total: group.length, successful: done.length, failed: errors.length }, errors };
  });
  return { send, guides };
}

describe("sendShalomInGroups — Shalom pide esperar (429)", () => {
  const sleep = jest.mocked(shalomSleep);
  beforeEach(() => sleep.mockClear());
  const waits = () => sleep.mock.calls.map(([ms]) => ms);

  it("44 pedidos con freno en el 31: espera, sigue solo y termina los 44 sin duplicados", async () => {
    const { send, guides } = fakeShalom([31]);
    const onWait = jest.fn();
    const res = await sendShalomInGroups({ orderIds: ids(44), send, onWait });

    expect(res.summary).toEqual({ total: 44, successful: 44, failed: 0, alreadyRegistered: 0 });
    expect(res.errors).toEqual([]);
    expect(guides).toHaveLength(44);
    expect(new Set(guides).size).toBe(44);
    expect(onWait.mock.calls[0][0]).toMatchObject({ done: 30, total: 44, pending: 14 });
    expect(onWait.mock.calls[1]).toEqual([null]);
    expect(waits()).toEqual([
      ...Array(6).fill(SHALOM_GROUP_PAUSE_MS), 60_000, SHALOM_SLOW_GROUP_PAUSE_MS, SHALOM_SLOW_GROUP_PAUSE_MS,
    ]);
  });

  it("usa Retry-After si viene", async () => {
    const { send } = fakeShalom([1], { retryAfterMs: 90_000 });
    await sendShalomInGroups({ orderIds: ids(3), send });
    expect(waits()).toEqual([90_000]);
  });

  it("tiene tope: tras 4 esperas crecientes sin ninguna guía, lo deja para después", async () => {
    const { send, guides } = fakeShalom(() => true);
    const res = await sendShalomInGroups({ orderIds: ids(7), send });

    expect(waits()).toEqual([60_000, 120_000, 240_000, 480_000]);
    expect(send).toHaveBeenCalledTimes(5);
    expect(guides).toEqual([]);
    expect(res.summary).toMatchObject({ successful: 0, failed: 7 });
    expect(res.errors).toHaveLength(7);
    expect(res.errors.every((e) => e.skipped && /siguió pidiendo esperar/.test(e.error))).toBe(true);
  });

  it("al detener durante la espera no manda más", async () => {
    const controller = new AbortController();
    const { send } = fakeShalom([6]);
    const res = await sendShalomInGroups({
      orderIds: ids(12),
      send,
      signal: controller.signal,
      onWait: (wait) => wait && controller.abort(),
    });

    expect(send).toHaveBeenCalledTimes(2);
    expect(res.summary).toMatchObject({ successful: 5, failed: 7 });
    expect(res.errors.every((e) => e.error === "No se envió: detuviste el envío.")).toBe(true);
  });

  it("lo dudoso nunca se reintenta solo; lo que no se envió sí", async () => {
    const send = jest
      .fn<Promise<ShalomSendResponse>, [string[]]>()
      .mockImplementationOnce(async () => ({
        summary: { total: 5, successful: 0, failed: 5 },
        errors: [
          { orderId: "o1", error: "429 al leer la boleta", throttled: true },
          { orderId: "o2", error: "sin respuesta", outcomeUnknown: true, throttled: true, retrySafe: true },
          ...["o3", "o4", "o5"].map((orderId) => ({ orderId, error: "No se envió", skipped: true, throttled: true })),
        ],
      }))
      .mockImplementation(async (group) => okFor(group));
    const res = await sendShalomInGroups({ orderIds: ids(5), send });

    expect(send.mock.calls[1]).toEqual([["o3", "o4", "o5"]]);
    expect(res.errors.map((e) => e.orderId)).toEqual(["o1", "o2"]);
    expect(res.summary).toMatchObject({ successful: 3, failed: 2 });
  });
});
