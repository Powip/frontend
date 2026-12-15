/**
 * Tests: `useAccion` con los errores de Flow de la E3 (FEAT-37). Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import type { ContextoError } from "@/lib/superadmin/acciones";
import { useAccion } from "../_components/acciones/useAccion";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const errorHttp = (status: number, data: unknown) => Object.assign(new Error("Request failed"), { response: { status, data } });

const envoltorio = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

const usar = (fn: (requestId: string) => Promise<unknown>, contexto?: ContextoError) =>
  renderHook(() => useAccion(fn, "Hecho", undefined, contexto), { wrapper: envoltorio });

beforeEach(() => {
  jest.clearAllMocks();
  let n = 0;
  Object.defineProperty(globalThis, "crypto", { value: { randomUUID: () => `req-${++n}` }, configurable: true });
});

it("FLOW_REVIEW_NEEDED: bloquea (incierto), muestra los ids de Flow y no dice «reintentá sin cambiar nada»", async () => {
  const fn = jest.fn().mockRejectedValue(
    errorHttp(409, {
      code: "FLOW_REVIEW_NEEDED",
      error: "Texto del backend",
      details: { subscriptionId: "s-1", subscriptionFlowId: "sus_demo1", toPlan: "Medium" },
    }),
  );
  const { result } = usar(fn, "plan");
  await act(async () => {
    await result.current.ejecutar();
  });
  expect(result.current.incierto).toBe(true);
  expect(result.current.revisionFlow?.ids).toEqual(["sus_demo1"]);
  expect(result.current.revisionFlow?.toPlan).toBe("Medium");
  expect(result.current.error).toContain("Revisá en Flow");
  expect(result.current.error).not.toContain("No sabemos si se guardó");
});

it("FLOW_ERROR (502): incierto con el aviso de reintentar lo mismo, y el reintento usa el mismo requestId", async () => {
  const fn = jest
    .fn()
    .mockRejectedValueOnce(errorHttp(502, { code: "FLOW_ERROR", error: "Texto del backend" }))
    .mockResolvedValueOnce({ ok: true });
  const { result } = usar(fn, "plan");
  await act(async () => {
    await result.current.ejecutar();
  });
  expect(result.current.incierto).toBe(true);
  expect(result.current.revisionFlow).toBeNull();
  expect(result.current.error).toContain("Flow no respondió bien");
  expect(result.current.error).toContain("No sabemos si se guardó");
  await act(async () => {
    await result.current.ejecutar();
  });
  expect(fn).toHaveBeenCalledTimes(2);
  expect(fn.mock.calls[1][0]).toBe(fn.mock.calls[0][0]);
  expect(result.current.error).toBeNull();
});

it.each(["plan", "baja"] as const)("el contexto «%s» llega a mensajeError: un 404 sin código se lee por el estado", async (contexto) => {
  const fn = jest.fn().mockRejectedValue(errorHttp(404, { status: 404, error: "Plan no encontrado con id: 1" }));
  const { result } = usar(fn, contexto);
  await act(async () => {
    await result.current.ejecutar();
  });
  expect(result.current.error).toContain("No se encontró");
  expect(result.current.incierto).toBe(false);
});

it("un error claro no marca revisionFlow y se limpia al volver a intentar", async () => {
  const fn = jest
    .fn()
    .mockRejectedValueOnce(errorHttp(409, { code: "FLOW_REVIEW_NEEDED", details: { subscriptionFlowId: "sus_demo1" } }))
    .mockRejectedValueOnce(errorHttp(409, { code: "SAME_PLAN", error: "x" }));
  const { result } = usar(fn, "plan");
  await act(async () => {
    await result.current.ejecutar();
  });
  expect(result.current.revisionFlow).not.toBeNull();
  await act(async () => {
    await result.current.ejecutar();
  });
  expect(result.current.revisionFlow).toBeNull();
  expect(result.current.error).toBe("Ya está en ese plan: elegí otro.");
  expect(result.current.incierto).toBe(false);
});

it("PENDING_INVOICE: sinReintento queda prendido y no es una falla dudosa", async () => {
  const fn = jest.fn().mockRejectedValue(errorHttp(409, { code: "PENDING_INVOICE", error: "pendiente" }));
  const { result } = usar(fn, "plan");
  expect(result.current.sinReintento).toBe(false);
  await act(async () => {
    await result.current.ejecutar();
  });
  expect(result.current.sinReintento).toBe(true);
  expect(result.current.incierto).toBe(false);
  expect(result.current.error).toContain("cerrá esta ventana y volvé a abrirla");
});

it("otra falla no prende sinReintento", async () => {
  const fn = jest.fn().mockRejectedValue(errorHttp(422, { code: "PLAN_NOT_AVAILABLE", error: "no" }));
  const { result } = usar(fn, "plan");
  await act(async () => {
    await result.current.ejecutar();
  });
  expect(result.current.sinReintento).toBe(false);
});
