import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { useGuardarConfig } from "../config-form";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

describe("useGuardarConfig", () => {
  it("al guardar refresca también las metas que lee Administración (FEAT-34)", async () => {
    const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidar = jest.spyOn(cliente, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={cliente}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useGuardarConfig(async (cuerpo: object) => cuerpo, "Metas"), { wrapper });
    act(() => result.current.guardar({}));
    await waitFor(() => expect(invalidar).toHaveBeenCalledWith({ queryKey: ["panel-config-metas"] }));
  });
});
