import {
  MODALITY_FIRST_DELAY_MS,
  MODALITY_RETRY_DELAY_MS,
  MODALITY_STEP_MS,
  confirmShalomModality,
} from "../shalomModalityCheck";
import { shalomSleep } from "../shalomSleep";

jest.mock("../shalomSleep", () => ({ shalomSleep: jest.fn(async () => undefined) }));

const items = ["a", "b"].map((orderId) => ({ orderId, orderNumber: `n-${orderId}`, orderCode: "AAAA" }));
const aereo = (value: boolean) => ({ search: { data: { aereo: value } } });

describe("confirmShalomModality", () => {
  beforeEach(() => jest.mocked(shalomSleep).mockClear());

  it("consulta de a una y reintenta una sola vez la que no se pudo leer", async () => {
    const track = jest
      .fn()
      .mockRejectedValueOnce(new Error("429"))
      .mockResolvedValueOnce(aereo(true))
      .mockResolvedValue({});
    const onConfirmed = jest.fn();
    await confirmShalomModality({ items, track, onConfirmed, signal: new AbortController().signal });

    expect(onConfirmed.mock.calls).toEqual([["b", true]]);
    expect(track.mock.calls.map(([item]) => item.orderId)).toEqual(["a", "b", "a"]);
    expect(jest.mocked(shalomSleep).mock.calls.map(([ms]) => ms)).toEqual([
      MODALITY_FIRST_DELAY_MS, MODALITY_STEP_MS, MODALITY_RETRY_DELAY_MS,
    ]);
  });

  it("al cerrar la ventana no consulta nada más", async () => {
    const controller = new AbortController();
    controller.abort();
    const track = jest.fn();
    await confirmShalomModality({ items, track, onConfirmed: jest.fn(), signal: controller.signal });
    expect(track).not.toHaveBeenCalled();
  });
});
