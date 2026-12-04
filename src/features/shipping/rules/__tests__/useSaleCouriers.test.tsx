import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { listSaleCouriers } from "../../shippingService";
import type { SaleCouriersResponse } from "../../types";
import { useSaleCouriers } from "../useSaleCouriers";

jest.mock("../../shippingService", () => ({ listSaleCouriers: jest.fn() }));

const list = jest.mocked(listSaleCouriers);
const response = (name: string): SaleCouriersResponse => ({
  ruleScope: "STORE",
  restricted: true,
  couriers: [{ courierId: `id-${name}`, name, integration: null, deliveryMode: "DOMICILIO", deliveryModeFrom: "DEFECTO", tariffKind: "MANUAL" }],
});

let client: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

/** FEAT-39 T6 (6.1, C1) — los couriers que la venta puede elegir en la tienda y el canal. */
describe("useSaleCouriers", () => {
  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } });
    list.mockReset();
  });

  it("sin tienda no consulta (la página usa la lista de respaldo)", async () => {
    const { result } = renderHook(() => useSaleCouriers("co-1", undefined, null), { wrapper });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(list).not.toHaveBeenCalled();
    expect(result.current).toEqual({ enabled: false, data: null, fresh: false, loading: false, failed: false });
  });

  it("consulta con la empresa, la tienda y el canal y guarda en la clave [sale-couriers, empresa, tienda, canal]", async () => {
    list.mockResolvedValue(response("Shalom"));
    const { result } = renderHook(() => useSaleCouriers("co-1", "store-1", "channel-1"), { wrapper });
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.fresh).toBe(true));
    expect(list).toHaveBeenCalledWith("co-1", "store-1", "channel-1", expect.any(AbortSignal));
    expect(result.current.data?.couriers.map((c) => c.name)).toEqual(["Shalom"]);
    expect(result.current.loading).toBe(false);
    expect(client.getQueryData(["sale-couriers", "co-1", "store-1", "channel-1"])).toEqual(response("Shalom"));
  });

  it("un error (timeout, 404 de un ms-courier viejo) no se reintenta y avisa que falló", async () => {
    list.mockRejectedValue(new Error("timeout of 8000ms exceeded"));
    const { result } = renderHook(() => useSaleCouriers("co-1", "store-1", null), { wrapper });
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(list).toHaveBeenCalledTimes(1);
    expect(result.current).toEqual(expect.objectContaining({ data: null, fresh: false, loading: false }));
  });

  it("una respuesta con otra forma cuenta como falla", async () => {
    list.mockResolvedValue([] as never);
    const { result } = renderHook(() => useSaleCouriers("co-1", "store-1", null), { wrapper });
    await waitFor(() => expect(result.current.failed).toBe(true));
  });

  it("al cambiar de canal muestra la lista anterior hasta que llega la nueva (no vigente mientras tanto)", async () => {
    list.mockResolvedValueOnce(response("Shalom"));
    let release: (value: SaleCouriersResponse) => void = () => {};
    list.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
    const { result, rerender } = renderHook(({ channel }) => useSaleCouriers("co-1", "store-1", channel), {
      wrapper,
      initialProps: { channel: "channel-1" },
    });
    await waitFor(() => expect(result.current.fresh).toBe(true));
    rerender({ channel: "channel-2" });
    await waitFor(() => expect(result.current.loading).toBe(true));
    expect(result.current.fresh).toBe(false);
    expect(result.current.data?.couriers[0].name).toBe("Shalom");
    release(response("Olva"));
    await waitFor(() => expect(result.current.fresh).toBe(true));
    expect(result.current.data?.couriers[0].name).toBe("Olva");
  });
});
