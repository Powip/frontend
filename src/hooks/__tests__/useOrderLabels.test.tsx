import type { ReactNode } from "react";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import axiosAuth from "@/lib/axiosAuth";
import { templatesResponse } from "@/lib/order-labels/__tests__/fixtures";
import { tokenStore } from "@/lib/tokenStore";
import { fetchLabelTemplates } from "@/services/orderLabelsService";
import { labelTemplatesQuery, orderLabelsKeys, useLabelTemplates, useOrderLabelsEnabled } from "../useOrderLabels";

let mockCompanyId: string | null = "co-1";
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: mockCompanyId ? { company: { id: mockCompanyId } } : null }),
}));
jest.mock("@/services/orderLabelsService", () => ({ fetchLabelTemplates: jest.fn() }));
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn() } }));

/** La sesión (tokenStore) con la empresa `companyId`, como la publica AuthContext. */
const sessionOf = (companyId: string) => tokenStore.set("tok", JSON.stringify(["u-1", companyId]));

const makeWrapper = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return { client, wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> };
};

beforeEach(() => {
  jest.clearAllMocks();
  mockCompanyId = "co-1";
  sessionOf("co-1");
});
afterEach(() => tokenStore.set(null));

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

  it("las claves del editor (plantillas de todas las empresas, defaults, pedidos de muestra) salen del mismo objeto", () => {
    expect(orderLabelsKeys.templatesAll).toEqual(["order-labels", "templates"]);
    expect(orderLabelsKeys.defaults).toEqual(["order-labels", "defaults"]);
    expect(orderLabelsKeys.sampleOrders("co-1")).toEqual(["order-labels", "sample-orders", "co-1"]);
    // `templatesAll` es el prefijo de la clave de cada empresa: invalidarla alcanza a todas.
    expect(orderLabelsKeys.templates("co-1").slice(0, orderLabelsKeys.templatesAll.length)).toEqual(orderLabelsKeys.templatesAll);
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
    sessionOf("co-9");
    const query = labelTemplatesQuery("co-9");
    expect(query.queryKey).toEqual(["order-labels", "templates", "co-9"]);
    expect(query.staleTime).toBe(60_000);
    await query.queryFn();
    expect(fetchLabelTemplates).toHaveBeenCalledWith();
  });

  describe("al volver a la pestaña (la app apaga refetchOnWindowFocus por defecto)", () => {
    /** Como QueryProvider: 5 min de frescura y sin recargar al enfocar, salvo que la consulta diga otra cosa. */
    const appWrapper = () => {
      const client = new QueryClient({
        defaultOptions: { queries: { retry: false, staleTime: 5 * 60 * 1000, refetchOnWindowFocus: false } },
      });
      const AppProviders = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      );
      return AppProviders;
    };
    const refocus = () =>
      act(() => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });
    afterEach(() => {
      jest.restoreAllMocks();
      focusManager.setFocused(undefined);
    });

    it("con plantillas de hace más de 60 s las vuelve a pedir (otra pestaña u otra PC guardó en el editor)", async () => {
      jest
        .mocked(fetchLabelTemplates)
        .mockResolvedValueOnce(templatesResponse())
        .mockResolvedValueOnce(templatesResponse({ enabled: false }));
      const { result } = renderHook(() => useLabelTemplates(), { wrapper: appWrapper() });
      await waitFor(() => expect(result.current.data?.enabled).toBe(true));

      const later = Date.now() + 61_000;
      jest.spyOn(Date, "now").mockReturnValue(later);
      refocus();

      await waitFor(() => expect(result.current.data?.enabled).toBe(false));
      expect(fetchLabelTemplates).toHaveBeenCalledTimes(2);
    });

    it("dentro de los 60 s no vuelve a pedir nada", async () => {
      jest.mocked(fetchLabelTemplates).mockResolvedValue(templatesResponse());
      const { result } = renderHook(() => useLabelTemplates(), { wrapper: appWrapper() });
      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      refocus();

      expect(result.current.fetchStatus).toBe("idle");
      expect(fetchLabelTemplates).toHaveBeenCalledTimes(1);
    });
  });

  it("la sesión ya es de otra empresa: la queryFn de la clave vieja falla sin pedir nada (no cachea datos ajenos)", async () => {
    // El servicio de verdad sobre axiosAuth simulado: sin el corte, pediría las plantillas de «co-2» con la clave de «co-1».
    const actual = jest.requireActual<typeof import("@/services/orderLabelsService")>("@/services/orderLabelsService");
    jest.mocked(fetchLabelTemplates).mockImplementation(actual.fetchLabelTemplates);
    try {
      sessionOf("co-2");
      await expect(labelTemplatesQuery("co-1").queryFn()).rejects.toThrow();
      const { result } = renderHook(() => ({ q: useLabelTemplates(), on: useOrderLabelsEnabled() }), { wrapper: makeWrapper().wrapper });
      await waitFor(() => expect(result.current.q.isError).toBe(true));
      expect(result.current.on).toBe(false);
      expect(fetchLabelTemplates).not.toHaveBeenCalled();
      expect(axiosAuth.get).not.toHaveBeenCalled();
    } finally {
      jest.mocked(fetchLabelTemplates).mockReset();
    }
  });
});
