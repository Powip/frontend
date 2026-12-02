import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { getObjetivosAdministracion, guardarObjetivoAdministracion } from "@/api/Administracion";
import {
  avanceObjetivo,
  claveObjetivo,
  leerObjetivo,
  metaMensualDeCanal,
  normalizarObjetivo,
  objetivoDeDias,
  objetivoDelDia,
  OBJETIVO_VACIO,
  storageKeyObjetivo,
  TODOS_LOS_CANALES,
  useObjetivoCanal,
} from "../objetivoStorage";

let mockRol = "ADMIN";
const mockGetConfigMetas = jest.fn();
const mockGetCanalesFichas = jest.fn();
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: { company: { id: "c1" }, accessToken: "t", user: { email: "duena@empresa.pe", role: mockRol, permissions: [] } },
  }),
}));
jest.mock("@/features/panel-control/configuracion/api/config.api", () => ({
  getConfigMetas: () => mockGetConfigMetas(),
}));
jest.mock("@/features/panel-control/canales/sources/canales-fichas.source", () => ({
  getCanalesFichas: (empresaId: string) => mockGetCanalesFichas(empresaId),
}));
jest.mock("../useResultados", () => ({ useAdminContexto: () => ({ companyId: "c1" }) }));

const metasDelPanel = (porCanal: Record<string, number>) => ({
  indicadores: {},
  mensuales: { porCanal, porVendedora: {}, porConfirmadora: {} },
});
jest.mock("@/api/Administracion", () => ({
  getObjetivosAdministracion: jest.fn(),
  guardarObjetivoAdministracion: jest.fn(),
}));

function envoltorio() {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Envoltorio({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={cliente}>{children}</QueryClientProvider>;
  };
}

beforeEach(() => {
  window.localStorage.clear();
  jest.mocked(getObjetivosAdministracion).mockReset().mockResolvedValue({ objetivos: {} });
  jest.mocked(guardarObjetivoAdministracion).mockReset();
  mockRol = "ADMIN";
  mockGetConfigMetas.mockReset().mockResolvedValue(metasDelPanel({}));
  mockGetCanalesFichas.mockReset().mockResolvedValue([]);
});

describe("claves", () => {
  it("agrupa las grafías de un canal y separa «Todos los canales»", () => {
    expect(claveObjetivo("LIVE TIKTOK")).toBe("TIKTOK_LIVE");
    expect(claveObjetivo("Tiktok Live")).toBe("TIKTOK_LIVE");
    expect(claveObjetivo(TODOS_LOS_CANALES)).toBe("todos");
    expect(storageKeyObjetivo("c1", "WHATSAPP")).toBe("powip:admin:objetivo-canal:c1:WHATSAPP");
    expect(storageKeyObjetivo("", "web")).toBe("powip:admin:objetivo-canal:anon:WEB");
  });
});

describe("normalizarObjetivo", () => {
  it("toma el objetivo diario y la meta mensual anterior; ignora CPV y presupuesto viejos", () => {
    expect(normalizarObjetivo({ ventasDia: 500 })).toEqual({ ventasDia: 500, metaVentasMes: null });
    expect(normalizarObjetivo({ objetivoCpv: 12, presupuestoMes: 3000, metaVentasMes: 30000 })).toEqual({
      ventasDia: null,
      metaVentasMes: 30000,
    });
    expect(normalizarObjetivo({ objetivoCpv: 0, presupuestoMes: 0, metaVentasMes: 0 })).toEqual(OBJETIVO_VACIO);
    expect(normalizarObjetivo(null)).toEqual(OBJETIVO_VACIO);
    expect(normalizarObjetivo("x")).toEqual(OBJETIVO_VACIO);
    expect(normalizarObjetivo({ ventasDia: -5 })).toEqual(OBJETIVO_VACIO);
  });
});

describe("objetivo por día", () => {
  it("usa el diario si existe", () => {
    expect(objetivoDelDia({ ventasDia: 400, metaVentasMes: 9000 }, "2026-11-03")).toBe(400);
  });

  it("reparte la meta mensual anterior por los días de cada mes", () => {
    const objetivo = { ventasDia: null, metaVentasMes: 3000 };
    expect(objetivoDelDia(objetivo, "2026-11-03")).toBe(100); // noviembre: 30 días
    expect(objetivoDelDia(objetivo, "2026-02-03")).toBeCloseTo(3000 / 28);
    expect(objetivoDeDias(objetivo, ["2026-10-31", "2026-11-01"])).toBeCloseTo(3000 / 31 + 100);
  });

  it("sin objetivo devuelve null y el avance también", () => {
    expect(objetivoDelDia(OBJETIVO_VACIO, "2026-11-03")).toBeNull();
    expect(objetivoDeDias(OBJETIVO_VACIO, ["2026-11-03"])).toBeNull();
    expect(avanceObjetivo(100, null)).toBeNull();
    expect(avanceObjetivo(150, 100)).toBe(1.5);
  });
});

describe("metaMensualDeCanal (la meta mensual por canal del Panel, en un canal de Administración; FEAT-34)", () => {
  const sinFichas = new Map<string, string>();
  it("junta las grafías del canal (txt:live_tiktok y txt:tiktok_live son TikTok Live)", () => {
    const porCanal = { "txt:live_tiktok": 900, "txt:tiktok_live": 600, "txt:whatsapp": 3000 };
    expect(metaMensualDeCanal(porCanal, sinFichas, "LIVE TIKTOK")).toBe(1500);
    expect(metaMensualDeCanal(porCanal, sinFichas, "WEB")).toBeNull();
  });

  it("un id de ficha se reconoce por la clave de la ficha", () => {
    expect(metaMensualDeCanal({ "ficha-fa": 3000 }, new Map([["ficha-fa", "falabella"]]), "FALABELLA")).toBe(3000);
    expect(metaMensualDeCanal({ "ficha-fa": 3000 }, sinFichas, "FALABELLA")).toBeNull();
  });

  it("«Todos los canales» es la suma de las metas; 0 o vacío no cuentan", () => {
    expect(metaMensualDeCanal({ "txt:a": 1000, "txt:b": 0, "ficha-x": 500 }, sinFichas, TODOS_LOS_CANALES)).toBe(1500);
    expect(metaMensualDeCanal({}, sinFichas, TODOS_LOS_CANALES)).toBeNull();
    expect(metaMensualDeCanal(undefined, sinFichas, TODOS_LOS_CANALES)).toBeNull();
  });
});

describe("useObjetivoCanal (sale de las metas mensuales del Panel; FEAT-34)", () => {
  it("lee la meta mensual del canal y la deja para repartir por los días del mes", async () => {
    mockGetConfigMetas.mockResolvedValue(metasDelPanel({ "txt:live_tiktok": 900, "txt:tiktok_live": 600, "ficha-fa": 3000 }));
    mockGetCanalesFichas.mockResolvedValue([{ id: "ficha-fa", clave: "falabella" }]);
    const { result, rerender } = renderHook(({ canal }) => useObjetivoCanal("c1", canal), {
      initialProps: { canal: "LIVE TIKTOK" },
      wrapper: envoltorio(),
    });
    await waitFor(() => expect(result.current.objetivo).toEqual({ ventasDia: null, metaVentasMes: 1500 }));
    rerender({ canal: "FALABELLA" });
    await waitFor(() => expect(result.current.objetivo.metaVentasMes).toBe(3000));
    expect(mockGetCanalesFichas).toHaveBeenCalledWith("c1");
    rerender({ canal: "WEB" });
    expect(result.current.objetivo).toEqual(OBJETIVO_VACIO);
    rerender({ canal: TODOS_LOS_CANALES });
    expect(result.current.objetivo.metaVentasMes).toBe(4500);
    // 4.500 al mes en noviembre (30 días): 150 por día.
    expect(objetivoDelDia(result.current.objetivo, "2026-11-12")).toBe(150);
  });

  it("sin metas con id de ficha no pide las fichas", async () => {
    mockGetConfigMetas.mockResolvedValue(metasDelPanel({ "txt:whatsapp": 3000 }));
    const { result } = renderHook(() => useObjetivoCanal("c1", "WHATSAPP"), { wrapper: envoltorio() });
    await waitFor(() => expect(result.current.objetivo.metaVentasMes).toBe(3000));
    expect(mockGetCanalesFichas).not.toHaveBeenCalled();
  });

  it("a quien no es Dueño no le pide las metas (no hay 403 en cada pantalla)", async () => {
    mockRol = "VENTAS";
    const { result } = renderHook(() => useObjetivoCanal("c1", TODOS_LOS_CANALES), { wrapper: envoltorio() });
    await waitFor(() => expect(result.current.cargado).toBe(true));
    expect(mockGetConfigMetas).not.toHaveBeenCalled();
    expect(result.current.objetivo).toEqual(OBJETIVO_VACIO);
  });
});

describe("leerObjetivo (lo que quedó en el navegador, para importarlo)", () => {
  it("lee la versión anterior bajo la misma clave", () => {
    window.localStorage.setItem(
      "powip:admin:objetivo-canal:c1:WHATSAPP",
      JSON.stringify({ objetivoCpv: 10, presupuestoMes: 0, metaVentasMes: 6000 }),
    );
    expect(leerObjetivo("c1", "WhatsApp")).toEqual({ ventasDia: null, metaVentasMes: 6000 });
  });
});
