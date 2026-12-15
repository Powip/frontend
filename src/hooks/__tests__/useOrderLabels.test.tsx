import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { templatesResponse } from "@/lib/order-labels/__tests__/fixtures";
import { fetchLabelTemplates } from "@/services/orderLabelsService";
import { labelTemplatesQuery, orderLabelsKeys, useLabelTemplates, useOrderLabelsEnabled } from "../useOrderLabels";

let mockCompanyId: string | null = "co-1";
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: mockCompanyId ? { company: { id: mockCompanyId } } : null }),
}));
jest.mock("@/services/orderLabelsService", () => ({ fetchLabelTemplates: jest.fn() }));

const makeWrapper = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return { client, wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> };
};

beforeEach(() => {
  jest.clearAllMocks();
  mockCompanyId = "co-1";
});

describe("useOrderLabels", () => {
  it("pide las plantillas con la clave [order-labels, templates, empresa]", async () => {
    jest.mocked(fetchLabelTemplates).mockResolvedValue(templatesResponse());
    const { client, wrapper } = makeWrapper();
    const { result } = renderHook(() => ({ q: useLabelTemplates(), on: useOrderLabelsEnabled() }), { wrapper });
    await waitFor(() => expect(result.current.on).toBe(true));
    expect(fetchLabelTemplates).toHaveBeenCalledWith();
    expect(orderLabelsKeys.templates("co-1")).toEqual(["order-labels", "templates", "co-1"]);
    expect(orderLabelsKeys.all).toEqual(["order-labels"]);
    expect(client.getQueryData(["order-labels", "templates", "co-1"])).toEqual(templatesResponse());
  });

  it("bandera apagada, error o carga → false (las pantallas imprimen como hoy)", async () => {
    jest.mocked(fetchLabelTemplates).mockResolvedValueOnce(templatesResponse({ enabled: false }));
    const off = renderHook(() => ({ q: useLabelTemplates(), on: useOrderLabelsEnabled() }), { wrapper: makeWrapper().wrapper });
    expect(off.result.current.on).toBe(false);
    await waitFor(() => expect(off.result.current.q.isSuccess).toBe(true));
    expect(off.result.current.q.data?.enabled).toBe(false);
    expect(off.result.current.on).toBe(false);

    jest.mocked(fetchLabelTemplates).mockRejectedValueOnce(new Error("caído"));
    const failed = renderHook(() => ({ q: useLabelTemplates(), on: useOrderLabelsEnabled() }), { wrapper: makeWrapper().wrapper });
    await waitFor(() => expect(failed.result.current.q.isError).toBe(true));
    expect(failed.result.current.on).toBe(false);
  });

  it("sin QueryClientProvider no rompe ni pide nada", () => {
    const { result } = renderHook(() => useOrderLabelsEnabled());
    expect(result.current).toBe(false);
    expect(fetchLabelTemplates).not.toHaveBeenCalled();
  });

  it("sin empresa en la sesión no pide nada", async () => {
    mockCompanyId = null;
    const { result } = renderHook(() => ({ q: useLabelTemplates(), on: useOrderLabelsEnabled() }), { wrapper: makeWrapper().wrapper });
    expect(result.current.on).toBe(false);
    expect(result.current.q.fetchStatus).toBe("idle");
    expect(fetchLabelTemplates).not.toHaveBeenCalled();
  });

  it("labelTemplatesQuery: clave por empresa, queryFn sin el contexto de React Query y 60 s de frescura", async () => {
    jest.mocked(fetchLabelTemplates).mockResolvedValue(templatesResponse());
    const query = labelTemplatesQuery("co-9");
    expect(query.queryKey).toEqual(["order-labels", "templates", "co-9"]);
    expect(query.staleTime).toBe(60_000);
    await query.queryFn();
    expect(fetchLabelTemplates).toHaveBeenCalledWith();
  });
});
