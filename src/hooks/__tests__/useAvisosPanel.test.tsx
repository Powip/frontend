/**
 * Tests: useAvisosPanel (FEAT-37 T6-1) — la lista de «Qué atender hoy» que comparten el Resumen, el menú lateral y la
 * campana: servicios caídos primero, luego los rojos del backend, el de Activación y el resto de los avisos.
 */
import { renderHook } from "@testing-library/react";
import type { InsightsAlert } from "@/lib/superadmin/types";

const mockHooks: Record<string, unknown> = {};
jest.mock("@/hooks/useSuperadminData", () => ({
  useAdminInsights: () => mockHooks.insights,
  useServicios: () => mockHooks.servicios,
  useActivacion: () => mockHooks.activacion,
}));

import { useAvisosPanel } from "../useAvisosPanel";

const aviso = (id: string, tone: InsightsAlert["tone"]): InsightsAlert => ({
  id,
  tone,
  text: `aviso ${id}`,
  href: `/superadmin/${id}`,
  count: 1,
  amount: null,
});

const consulta = <T,>(data: T | undefined, over: Record<string, unknown> = {}) => ({ data, isPending: data === undefined, ...over });

beforeEach(() => {
  mockHooks.insights = consulta({ alerts: [aviso("a", "bad"), aviso("b", "warn")] });
  mockHooks.servicios = consulta({ servicios: [{ id: "s0", estado: "caido" }, { id: "s1", estado: "ok" }] });
  mockHooks.activacion = consulta({ outOfTime: 2 });
});

it("ordena servicios, rojos del backend, Activación y el resto", () => {
  const { result } = renderHook(() => useAvisosPanel());
  expect(result.current.avisos.map((a) => a.id)).toEqual(["servicios", "a", "altas-fuera-de-plazo", "b"]);
  expect(result.current.cargando).toBe(false);
});

it("sin servicios caídos ni altas fuera de plazo devuelve solo los del backend, en su orden", () => {
  mockHooks.servicios = consulta({ servicios: [{ id: "s0", estado: "ok" }] });
  mockHooks.activacion = consulta({ outOfTime: 0 });
  const { result } = renderHook(() => useAvisosPanel());
  expect(result.current.avisos.map((a) => a.id)).toEqual(["a", "b"]);
});

it("sin rojos en el backend, el de Activación va primero (después del de servicios) y los demás siguen su orden", () => {
  mockHooks.insights = consulta({ alerts: [aviso("w1", "warn"), aviso("i1", "info")] });
  const { result } = renderHook(() => useAvisosPanel());
  expect(result.current.avisos.map((a) => a.id)).toEqual(["servicios", "altas-fuera-de-plazo", "w1", "i1"]);
});

it("el de Activación va después del último rojo aunque haya avisos de otro tono en el medio", () => {
  mockHooks.insights = consulta({ alerts: [aviso("a", "bad"), aviso("w", "warn"), aviso("c", "bad"), aviso("i", "info")] });
  const { result } = renderHook(() => useAvisosPanel());
  expect(result.current.avisos.map((a) => a.id)).toEqual(["servicios", "a", "w", "c", "altas-fuera-de-plazo", "i"]);
});

it("mientras insights no llegó, cargando es true y la lista no inventa avisos del backend", () => {
  mockHooks.insights = consulta(undefined);
  const { result } = renderHook(() => useAvisosPanel());
  expect(result.current.cargando).toBe(true);
  expect(result.current.avisos.map((a) => a.id)).toEqual(["servicios", "altas-fuera-de-plazo"]);
});

it("si servicios o Activación no llegaron, los avisos de insights igual salen", () => {
  mockHooks.servicios = consulta(undefined, { isError: true });
  mockHooks.activacion = consulta(undefined, { isError: true });
  const { result } = renderHook(() => useAvisosPanel());
  expect(result.current.avisos.map((a) => a.id)).toEqual(["a", "b"]);
  expect(result.current.cargando).toBe(false);
});
