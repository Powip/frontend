import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { METAS_INDICADORES_ESPECIFICACION } from "@/features/panel-control/shared/config/panel-goals.defaults";
import type { MetasPanel } from "@/features/panel-control/shared/models/goal.model";
import { metaRetornoDe, useMetaRetorno } from "../metaRetorno";

const mockGetConfigMetas = jest.fn();
let mockEmpresa = "empresa-a";
let mockRol = "ADMIN";
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { user: { email: "duena@empresa.pe", role: mockRol, permissions: [] } } }),
}));
jest.mock("../useResultados", () => ({
  useAdminContexto: () => ({ companyId: mockEmpresa }),
}));
jest.mock("@/features/panel-control/configuracion/api/config.api", () => ({
  getConfigMetas: () => mockGetConfigMetas(),
}));

const DEFAULT = METAS_INDICADORES_ESPECIFICACION.retorno_publicidad;

const conRetorno = (valor: number, tolerancia = 0.2) =>
  ({
    indicadores: { retorno_publicidad: { ...DEFAULT, valor, tolerancia } },
    mensuales: { porCanal: {}, porVendedora: {}, porConfirmadora: {} },
  }) as unknown as MetasPanel;

describe("metaRetornoDe", () => {
  it("usa la meta de retorno guardada por la empresa", () => {
    expect(metaRetornoDe(conRetorno(3, 0.1))).toEqual({ ...DEFAULT, valor: 3, tolerancia: 0.1 });
  });

  it("sin respuesta, o con un valor que no es un número positivo, usa la meta por defecto (4x)", () => {
    expect(metaRetornoDe(undefined)).toEqual(DEFAULT);
    expect(metaRetornoDe(conRetorno(0))).toEqual(DEFAULT);
    expect(metaRetornoDe(conRetorno(Number.NaN))).toEqual(DEFAULT);
  });

  it("una tolerancia fuera de 0..1 se cambia por la de siempre", () => {
    expect(metaRetornoDe(conRetorno(3, 1.5))).toEqual({ ...DEFAULT, valor: 3 });
  });
});

describe("useMetaRetorno", () => {
  const envolver = () => {
    const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    function Envoltorio({ children }: { children: ReactNode }) {
      return <QueryClientProvider client={cliente}>{children}</QueryClientProvider>;
    }
    return Envoltorio;
  };

  beforeEach(() => {
    mockGetConfigMetas.mockReset();
    mockEmpresa = "empresa-a";
    mockRol = "ADMIN";
  });

  it("a quien no es Dueño no le pide las metas (solo el Dueño las lee): sin 403 en cada pantalla", () => {
    mockRol = "VENTAS";
    const { result } = renderHook(() => useMetaRetorno(), { wrapper: envolver() });
    expect(mockGetConfigMetas).not.toHaveBeenCalled();
    expect(result.current).toEqual(DEFAULT);
  });

  it("la meta es de cada empresa: al cambiar de empresa en la misma sesión no queda la de la anterior", async () => {
    const wrapper = envolver();
    mockGetConfigMetas.mockResolvedValue(conRetorno(3));
    const { result, rerender } = renderHook(() => useMetaRetorno(), { wrapper });
    await waitFor(() => expect(result.current.valor).toBe(3));
    mockEmpresa = "empresa-b";
    mockGetConfigMetas.mockResolvedValue(conRetorno(5));
    rerender();
    await waitFor(() => expect(result.current.valor).toBe(5));
  });

  it("sin empresa en la sesión no pide nada y usa la meta por defecto", () => {
    mockEmpresa = "";
    const { result } = renderHook(() => useMetaRetorno(), { wrapper: envolver() });
    expect(mockGetConfigMetas).not.toHaveBeenCalled();
    expect(result.current).toEqual(DEFAULT);
  });

  it("lee la meta del Panel (/config/metas)", async () => {
    mockGetConfigMetas.mockResolvedValue(conRetorno(3));
    const { result } = renderHook(() => useMetaRetorno(), { wrapper: envolver() });
    expect(result.current).toEqual(DEFAULT);
    await waitFor(() => expect(result.current.valor).toBe(3));
  });

  it("si el servidor la niega (403) o falla, queda la meta por defecto", async () => {
    mockGetConfigMetas.mockRejectedValue(Object.assign(new Error("403"), { response: { status: 403 } }));
    const { result } = renderHook(() => useMetaRetorno(), { wrapper: envolver() });
    await waitFor(() => expect(mockGetConfigMetas).toHaveBeenCalled());
    expect(result.current).toEqual(DEFAULT);
  });
});
