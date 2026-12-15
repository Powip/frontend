import { renderHook } from "@testing-library/react";
import type { Conversation } from "@/types/crm";
import { useChatSuggestion } from "../useChatSuggestion";

const mockDetect = jest.fn();

/** Tienda Kunca en «Copiloto»; su número de ventas apagado y el de reclamos sin modo propio. */
jest.mock("../useCrmPau", () => ({
  usePauSettings: () => ({
    data: {
      mode: "off",
      storeModes: { kunca: "copilot" },
      channelModes: { "num-ventas": "off", "num-mayorista": "copilot" },
    },
  }),
}));
jest.mock("../useCrmContent", () => ({
  useScript: () => ({ data: { steps: [{ name: "Saludo", message: "Hola", question: "¿Para dónde lo deseas?" }] } }),
  useGeneralMaterials: () => ({ data: [] }),
  useRegisterObjectionUse: () => ({ mutate: jest.fn() }),
}));
jest.mock("../useCrmSalesTools", () => ({
  useDetectObjection: (...args: unknown[]) => {
    mockDetect(...args);
    return { data: undefined };
  },
}));
jest.mock("../useChatCart", () => ({ useChatCart: () => ({ lowStock: null }) }));

const chat = (storeId: string | null, channelAccountId: string) =>
  ({
    id: channelAccountId,
    status: "open",
    lastInboundAt: "2026-12-11T10:00:00Z",
    contactName: "Ana",
    storeId,
    channelAccountId,
  }) as unknown as Conversation;

describe("useChatSuggestion lee el modo del número del chat", () => {
  beforeEach(() => mockDetect.mockClear());

  it("dos números de la misma tienda con modos distintos: cada chat usa el de su número", () => {
    expect(renderHook(() => useChatSuggestion(chat("kunca", "num-ventas"), true)).result.current).toBeNull();
    expect(renderHook(() => useChatSuggestion(chat("kunca", "num-mayorista"), true)).result.current?.text).toBeTruthy();
  });

  it("número sin modo propio: usa el de su tienda y, sin tienda, el general", () => {
    expect(renderHook(() => useChatSuggestion(chat("kunca", "num-reclamos"), true)).result.current?.text).toBeTruthy();
    expect(renderHook(() => useChatSuggestion(chat(null, "num-reclamos"), true)).result.current).toBeNull();
  });
});
