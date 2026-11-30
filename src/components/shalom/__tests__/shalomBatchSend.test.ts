import { SHALOM_SEND_GROUP_SIZE, sendShalomInGroups, type ShalomSendResponse } from "../shalomBatchSend";

const ids = (count: number) => Array.from({ length: count }, (_, i) => `o${i + 1}`);

const okFor = (orderIds: string[]): ShalomSendResponse => ({
  summary: { total: orderIds.length, successful: orderIds.length, failed: 0, alreadyRegistered: 0 },
  data: orderIds.map((orderId) => ({ orderId, success: true })),
  errors: [],
  trackingData: Object.fromEntries(orderIds.map((id) => [id, { orderNumber: `n-${id}` }])),
});

describe("sendShalomInGroups", () => {
  it("un lote chico sale en una sola llamada, sin onlyOrderIds", async () => {
    const send = jest.fn(async () => okFor(ids(SHALOM_SEND_GROUP_SIZE)));
    const res = await sendShalomInGroups({ orderIds: ids(SHALOM_SEND_GROUP_SIZE), send });
    expect(send.mock.calls).toEqual([[]]);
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

  it("si Shalom está limitando (throttled) no manda el resto y lo informa pedido por pedido", async () => {
    const send = jest.fn(async (group?: string[]) => ({
      ...okFor((group ?? []).slice(0, 4)),
      summary: { total: 5, successful: 4, failed: 1 },
      errors: [{ orderId: group?.[4], error: "Shalom está limitando", throttled: true }],
    }));
    const res = await sendShalomInGroups({ orderIds: ids(12), send });

    expect(send).toHaveBeenCalledTimes(1);
    expect(res.summary).toEqual({ total: 12, successful: 4, failed: 8, alreadyRegistered: 0 });
    expect(res.errors.map((e) => e.orderId)).toEqual(ids(12).slice(4));
    expect(res.errors.slice(1).every((e) => e.skipped && /No se envió/.test(e.error))).toBe(true);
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
