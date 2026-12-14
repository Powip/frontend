/**
 * Tests: `usePipelineSummary` (FEAT-37 T6-2a) — el Dashboard del superadmin lo monta y el servidor lee todos los leads para
 * armarlo: no se vuelve a pedir en cada foco de la ventana, y se reusa un minuto.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import axios from "axios";
import type { ReactNode } from "react";
import { usePipelineSummary } from "../usePipelineSummary";

jest.mock("axios", () => ({ __esModule: true, default: { get: jest.fn() } }));
const mockGet = jest.mocked(axios.get);

function conCliente() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper };
}

describe("usePipelineSummary", () => {
  beforeEach(() => mockGet.mockReset());

  it("no pide nada sin token", () => {
    const { wrapper } = conCliente();
    renderHook(() => usePipelineSummary(undefined), { wrapper });
    expect(mockGet).not.toHaveBeenCalled();
  });

  it("pide el resumen con el token, lo reusa un minuto y no lo vuelve a pedir al volver a la ventana", async () => {
    mockGet.mockResolvedValue({ data: { leads_this_month: 4 } });
    const { client, wrapper } = conCliente();
    const { result } = renderHook(() => usePipelineSummary("tok"), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual({ leads_this_month: 4 }));
    expect(mockGet).toHaveBeenCalledWith("/api/superadmin/pipeline/summary", { headers: { Authorization: "Bearer tok" } });
    const opciones = client.getQueryCache().find({ queryKey: ["pipeline-summary"] })?.observers[0]?.options;
    expect(opciones?.staleTime).toBe(60_000);
    expect(opciones?.refetchOnWindowFocus).toBe(false);
  });
});
