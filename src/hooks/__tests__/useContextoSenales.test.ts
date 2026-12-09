/**
 * Tests: contexto de las señales de riesgo (FEAT-37 plan 13 R1) — de qué consultas sale cada fuente y cuándo está
 * «cargando» y cuándo ya es «sin datos». Datos inventados.
 */
import { renderHook } from "@testing-library/react";
import { useContextoSenales } from "../useContextoSenales";

type Consulta = { data: unknown; isPending: boolean; isError: boolean };
const mockHooks: Record<string, Consulta> = {};
jest.mock("../useSuperadminData", () => ({
  useAdminOverview: () => mockHooks.overview,
  usePlatformUsage: () => mockHooks.usage,
  useSunatUsage: () => mockHooks.sunat,
  useUsersSummary: () => mockHooks.users,
  usePlanes: () => mockHooks.planes,
}));

const llego = (data: unknown): Consulta => ({ data, isPending: false, isError: false });
const cargando: Consulta = { data: undefined, isPending: true, isError: false };
const fallo: Consulta = { data: undefined, isPending: false, isError: true };

beforeEach(() => {
  mockHooks.overview = llego({ addOnCatalog: [{ code: "courier", name: "Courier", monthlyAmount: 49, active: true }] });
  mockHooks.usage = llego({ rows: [] });
  mockHooks.sunat = llego({ sunat: { ok: true, rows: [] } });
  mockHooks.users = llego([]);
  mockHooks.planes = llego([{ name: "Basic", price: 99, durationInDays: 30 }]);
});

const contexto = () => renderHook(() => useContextoSenales()).result.current;

it("con todo cargado arma el catálogo, el uso, SUNAT y los planes, y nada está cargando", () => {
  const ctx = contexto();
  expect(ctx.filasAddOns?.map((f) => f.key)).toContain("courier");
  expect(ctx.usage).toEqual({ rows: [] });
  expect(ctx.sunat).toEqual({ ok: true, rows: [] });
  expect(ctx.planes).toEqual([{ name: "Basic", price: 99, durationInDays: 30 }]);
  expect(ctx.cargando).toEqual({ usuarios: false, uso: false, addons: false, precios: false });
});

it("cada fuente cargando enciende su bandera y deja su dato en null", () => {
  mockHooks.users = cargando;
  mockHooks.overview = cargando;
  mockHooks.planes = cargando;
  const ctx = contexto();
  expect(ctx.cargando).toMatchObject({ usuarios: true, addons: true, precios: true });
  expect(ctx.filasAddOns).toBeNull();
  expect(ctx.planes).toBeNull();
});

it("cargaYFalla: el uso carga solo mientras nada haya fallado", () => {
  mockHooks.usage = cargando;
  expect(contexto().cargando?.uso).toBe(true);

  // SUNAT todavía carga pero el uso ya falló: esa regla no va a tener dato, dice «sin datos» y no «cargando».
  mockHooks.usage = fallo;
  mockHooks.sunat = cargando;
  expect(contexto().cargando?.uso).toBe(false);

  // Al revés: SUNAT falló y el uso todavía carga.
  mockHooks.usage = cargando;
  mockHooks.sunat = fallo;
  expect(contexto().cargando?.uso).toBe(false);

  // Los dos cargando.
  mockHooks.sunat = cargando;
  expect(contexto().cargando?.uso).toBe(true);
});

it("un bloque caído no es «cargando» y deja su dato en null", () => {
  mockHooks.planes = fallo;
  mockHooks.users = fallo;
  const ctx = contexto();
  expect(ctx.planes).toBeNull();
  expect(ctx.cargando).toMatchObject({ usuarios: false, precios: false });
});

it("un servidor sin `addOnCatalog` deja el catálogo vacío: no rompe", () => {
  mockHooks.overview = llego({});
  expect(contexto().filasAddOns).not.toBeNull();
});
