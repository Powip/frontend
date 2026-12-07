import { act, renderHook } from "@testing-library/react";
import { quoteShipping } from "../../shippingService";
import type { ShippingQuoteInput } from "../../types";
import { SALE_QUOTE_DEBOUNCE_MS, useShippingQuote } from "../useShippingQuote";

jest.mock("../../shippingService", () => ({
  quoteShipping: jest.fn(),
  shippingErrorMessage: (_error: unknown, fallback: string) => fallback,
}));

const input = (district: string): ShippingQuoteInput => ({
  storeId: "store-1",
  channelId: null,
  courierId: null,
  destination: { department: "Lima", province: "Lima", district },
  purchaseAmount: 100,
  cod: false,
});
const quote = (label: string) => ({ status: "OK", charged: 10, rule: { kind: "MODO", label, scope: "STORE" }, region: "LIMA", zoneId: null, couriers: [] });
const flush = async () => {
  await act(async () => {
    jest.advanceTimersByTime(SALE_QUOTE_DEBOUNCE_MS);
  });
  await act(async () => undefined);
};

/** FEAT-39 T3b — cotización de la venta: espera, cancela lo viejo y dice si la cotización es la de ahora. */
describe("useShippingQuote", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.mocked(quoteShipping).mockReset();
  });
  afterEach(() => jest.useRealTimers());

  it("sin datos no cotiza", async () => {
    const { result } = renderHook(() => useShippingQuote("co-1", null));
    await flush();
    expect(quoteShipping).not.toHaveBeenCalled();
    expect(result.current).toEqual({ quote: null, error: null, loading: false, fresh: false });
  });

  it("espera a que se dejen de cambiar los datos y cotiza una vez", async () => {
    jest.mocked(quoteShipping).mockResolvedValue(quote("Miraflores") as never);
    const { result, rerender } = renderHook(({ district }) => useShippingQuote("co-1", input(district)), {
      initialProps: { district: "Miraflores" },
    });
    expect(result.current.loading).toBe(true);
    rerender({ district: "Miraflores" }); // mismo contenido, objeto nuevo: no reinicia
    await flush();
    expect(quoteShipping).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({ fresh: true, loading: false, quote: { rule: { label: "Miraflores" } } });
  });

  it("al cambiar los datos, la cotización vieja deja de valer hasta que llega la nueva", async () => {
    jest.mocked(quoteShipping).mockResolvedValueOnce(quote("Miraflores") as never).mockResolvedValueOnce(quote("Surco") as never);
    const { result, rerender } = renderHook(({ district }) => useShippingQuote("co-1", input(district)), {
      initialProps: { district: "Miraflores" },
    });
    await flush();
    rerender({ district: "Surco" });
    expect(result.current).toMatchObject({ fresh: false, quote: null, loading: true });
    await flush();
    expect(result.current).toMatchObject({ fresh: true, quote: { rule: { label: "Surco" } } });
    expect(jest.mocked(quoteShipping).mock.calls[1][1].destination.district).toBe("Surco");
  });

  it("una respuesta sin la forma de una cotización o un error dejan un mensaje y ninguna cotización", async () => {
    jest.mocked(quoteShipping).mockResolvedValueOnce({ ok: true } as never).mockRejectedValueOnce(new Error("caído"));
    const { result, rerender } = renderHook(({ district }) => useShippingQuote("co-1", input(district)), {
      initialProps: { district: "Miraflores" },
    });
    await flush();
    expect(result.current).toEqual({ quote: null, error: "No se pudo calcular el envío", loading: false, fresh: false });
    rerender({ district: "Surco" });
    await flush();
    expect(result.current).toEqual({ quote: null, error: "No se pudo calcular el envío", loading: false, fresh: false });
  });

  it("cancela el pedido viejo si cambian los datos antes de que responda", async () => {
    let signal: AbortSignal | undefined;
    jest.mocked(quoteShipping).mockImplementationOnce((_c, _i, s) => {
      signal = s;
      return new Promise(() => undefined);
    });
    jest.mocked(quoteShipping).mockResolvedValueOnce(quote("Surco") as never);
    const { result, rerender } = renderHook(({ district }) => useShippingQuote("co-1", input(district)), {
      initialProps: { district: "Miraflores" },
    });
    await flush();
    rerender({ district: "Surco" });
    expect(signal?.aborted).toBe(true);
    await flush();
    expect(result.current).toMatchObject({ fresh: true, quote: { rule: { label: "Surco" } } });
  });
});
