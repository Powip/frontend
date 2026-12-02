import { renderHook } from "@testing-library/react";
import type { IGastoOperativo } from "@/interfaces/IAdmin";
import { usePublicidadDelPeriodo } from "../usePublicidadDelPeriodo";

const mockConectada = jest.fn();
const mockGastos = jest.fn();
jest.mock("../publicidad", () => ({
  ...jest.requireActual("../publicidad"),
  usePublicidadConectadaDe: (_auth: unknown, ...args: unknown[]) => mockConectada(...args),
}));
jest.mock("@/hooks/useAdminQueries", () => ({
  useAdminGastos: (...args: unknown[]) => mockGastos(...args),
}));
jest.mock("@/contexts/AuthContext", () => ({
  AuthContext: jest.requireActual("react").createContext({
    auth: { company: { id: "empresa-a" }, accessToken: "tok" },
  }),
}));

const conectada = (estado: string, monto: number | null) => ({
  estado,
  monto,
  porDia: new Map(),
  cobertura: null,
  diasFaltantes: 0,
  provisional: false,
  otrasMonedas: [],
});
const gasto = (categoria: string, monto: number, mes = 11): IGastoOperativo =>
  ({
    id: `${categoria}-${mes}`,
    company_id: "empresa-a",
    categoria,
    descripcion: null,
    monto,
    mes,
    anio: 2026,
  }) as IGastoOperativo;

beforeEach(() => {
  mockConectada.mockReturnValue(conectada("ok", 150));
  mockGastos.mockReturnValue({
    data: [gasto("PUBLICIDAD", 3000), gasto("PLANILLA", 999)],
    isLoading: false,
    error: null,
  });
});

describe("usePublicidadDelPeriodo (la publicidad de Administración, para el Panel; FEAT-34)", () => {
  it("suma el consumo conectado de Meta/TikTok y Gastos › Publicidad prorrateado por los días del mes", () => {
    const { result } = renderHook(() =>
      usePublicidadDelPeriodo("2026-11-01", "2026-11-15", { activa: true }),
    );
    // 3000 × 15/30 = 1500 de Gastos › Publicidad (la planilla no es publicidad) + 150 conectado
    expect(result.current).toMatchObject({
      total: 1650,
      conectada: 150,
      gastos: 1500,
      cargando: false,
    });
    expect(mockGastos).toHaveBeenCalledWith("empresa-a", "2026-11-01", "2026-11-15", "tok");
  });

  it("pasa si faltan días por importar o hay gasto en otra moneda (para avisarlo)", () => {
    mockConectada.mockReturnValue({
      ...conectada("ok", 150),
      cobertura: "partial",
      otrasMonedas: ["USD"],
    });
    const { result } = renderHook(() =>
      usePublicidadDelPeriodo("2026-11-01", "2026-11-15", { activa: true }),
    );
    expect(result.current).toMatchObject({ faltanDias: true, otrasMonedas: ["USD"] });
    mockConectada.mockReturnValue({ ...conectada("ok", 150), diasFaltantes: 2 });
    const { result: otro } = renderHook(() =>
      usePublicidadDelPeriodo("2026-11-01", "2026-11-15", { activa: true }),
    );
    expect(otro.current).toMatchObject({ faltanDias: true, otrasMonedas: [] });
  });

  it("sin consumo conectado (sin permiso, sin servicio) cuenta solo lo de Gastos, como Administración", () => {
    mockConectada.mockReturnValue(conectada("sin_permiso", null));
    const { result } = renderHook(() =>
      usePublicidadDelPeriodo("2026-11-01", "2026-11-15", { activa: true }),
    );
    expect(result.current).toMatchObject({
      total: 1500,
      conectada: null,
      estadoConectada: "sin_permiso",
    });
  });

  it("mientras carga algo de las dos fuentes, el total es null", () => {
    mockGastos.mockReturnValue({ data: undefined, isLoading: true, error: null });
    const { result } = renderHook(() =>
      usePublicidadDelPeriodo("2026-11-01", "2026-11-15", { activa: true }),
    );
    expect(result.current).toMatchObject({ total: null, cargando: true });
    mockGastos.mockReturnValue({ data: [], isLoading: false, error: null });
    mockConectada.mockReturnValue(conectada("cargando", null));
    const { result: r2 } = renderHook(() =>
      usePublicidadDelPeriodo("2026-11-01", "2026-11-15", { activa: true }),
    );
    expect(r2.current).toMatchObject({ total: null, cargando: true });
  });

  it("si no se pudieron leer los gastos, el total es null (no se inventa)", () => {
    mockGastos.mockReturnValue({ data: undefined, isLoading: false, error: new Error("500") });
    const { result } = renderHook(() =>
      usePublicidadDelPeriodo("2026-11-01", "2026-11-15", { activa: true }),
    );
    expect(result.current).toMatchObject({ total: null, cargando: false, error: true });
  });

  it("inactiva (quien no ve costos, o con filtros de canal/zona/asesora) no pide nada", () => {
    const { result } = renderHook(() =>
      usePublicidadDelPeriodo("2026-11-01", "2026-11-15", { activa: false }),
    );
    expect(result.current.total).toBeNull();
    expect(mockGastos).toHaveBeenCalledWith("", "2026-11-01", "2026-11-15", "tok");
    // Un rango vacío apaga la lectura de Meta/TikTok.
    expect(mockConectada).toHaveBeenCalledWith("2026-11-01", "");
  });
});
