import { screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  renderWithPanel,
  TEST_SOURCES,
} from "@/components/panel-control/__tests__/render-with-panel";
import { detalleDemoSource } from "@/features/panel-control/detalle/sources/detalle.demo";
import { resumenDemoSource } from "@/features/panel-control/resumen/sources/resumen.demo";
import type {
  PanelSource,
  PanelSourceRegistry,
} from "@/features/panel-control/shared/data/panel-source";
import { PanelShell } from "../shell/PanelShell";
import { METAS_REALES } from "./config-test-utils";

// El bloque Equipo (Comisiones v7) usa la sesión real; aquí no se prueba.
jest.mock("@/features/equipo/EquipoResumenCard", () => ({ EquipoResumenCard: () => null }));

jest.mock("sonner", () => ({ toast: { info: jest.fn(), success: jest.fn(), error: jest.fn() } }));
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const mockPublicidad = jest.fn();
jest.mock("@/features/publicidad/usePublicidadDelPeriodo", () => ({
  usePublicidadDelPeriodo: (...args: unknown[]) => mockPublicidad(...args),
}));

beforeAll(() => {
  Element.prototype.scrollIntoView = jest.fn();
});

beforeEach(() => {
  mockPublicidad.mockReturnValue({
    total: 200,
    conectada: 0,
    gastos: 200,
    estadoConectada: "sin_cuentas",
    faltanDias: false,
    otrasMonedas: [],
    cargando: false,
    error: false,
  });
});

/** Lo que entrega hoy el backend: sin Gané, sin inventario, sin comparación ni metas. */
const resumenDelBackend: PanelSource<"resumen"> = {
  contractId: "resumen",
  kind: "real",
  descripcion: "Resumen como lo entrega ms-ventas en la Fase A",
  fetch: async (query, context) => {
    const demo = await resumenDemoSource.fetch(query, context);
    const { gane, inventario, ...actual } = demo.actual;
    void gane;
    void inventario;
    return { ...demo, actual, anterior_misma_antiguedad: null, metas: null };
  },
};

const SOURCES: PanelSourceRegistry = {
  ...TEST_SOURCES,
  resumen: resumenDelBackend,
  detalle: detalleDemoSource,
};

describe("Resumen con los datos reales de la Fase A", () => {
  it("no se rompe sin inventario, ganancia, comparación ni metas: dice «Pendiente» en vez de inventar", async () => {
    renderWithPanel(<PanelShell />, { sources: SOURCES });
    await screen.findByRole("region", { name: "Vendí" });
    await waitFor(() =>
      expect(
        within(screen.getByRole("region", { name: "Vendí" })).getByText(/^S\/ \d/),
      ).toBeVisible(),
    );

    expect(screen.getByText(/Pendiente de integración: falta el stock reservado/)).toBeVisible();

    const gane = screen.getByRole("region", { name: "Gané" });
    expect(within(gane).getByText("—")).toBeVisible();
    expect(within(gane).getByText(/Pendiente: no hay entregas con costo/)).toBeVisible();

    // Sin periodo anterior no hay variación ▲▼ en Vendí.
    expect(
      within(screen.getByRole("region", { name: "Vendí" })).queryByRole("button", {
        name: /periodo anterior/i,
      }),
    ).toBeNull();
  });

  it("«Gané» con S/ 200 de publicidad de Administración muestra la ganancia del servidor menos 200 (FEAT-34)", async () => {
    const conGane: PanelSource<"resumen"> = {
      ...resumenDelBackend,
      fetch: async (query, context) => {
        const base = await resumenDelBackend.fetch(query, context);
        return {
          ...base,
          actual: {
            ...base.actual,
            gane: {
              ganancia: 1000,
              entregado: 3800,
              envioCobrado: 200,
              margen: 0.25,
              publicidad: null,
              costoProducto: 2000,
              flete: 700,
              comisiones: 300,
              entregasSinCosto: 0,
            },
          },
        };
      },
    };
    renderWithPanel(<PanelShell />, { sources: { ...SOURCES, resumen: conGane } });
    await waitFor(() =>
      expect(within(screen.getByRole("region", { name: "Gané" })).getByText("S/ 800")).toBeVisible(),
    );
    const gane = screen.getByRole("region", { name: "Gané" });
    expect(within(gane).getByText(/publicidad S\/ 200/)).toBeVisible();
    expect(within(gane).getByText(/Margen 20/)).toBeVisible();
    expect(mockPublicidad).toHaveBeenLastCalledWith(expect.any(String), expect.any(String), { activa: true });
  });

  it("«Gané» con entregas sin flete es parcial (≤) y lo dice, como Finanzas › Resultado (FEAT-34)", async () => {
    const conGane: PanelSource<"resumen"> = {
      ...resumenDelBackend,
      fetch: async (query, context) => {
        const base = await resumenDelBackend.fetch(query, context);
        return {
          ...base,
          actual: {
            ...base.actual,
            gane: {
              ganancia: 1000,
              entregado: 3800,
              envioCobrado: 200,
              margen: 0.25,
              publicidad: null,
              costoProducto: 2000,
              flete: 600,
              comisiones: 300,
              entregasSinCosto: 0,
              entregasSinFlete: 40,
              entregasSinComision: 0,
            },
          },
        };
      },
    };
    renderWithPanel(<PanelShell />, { sources: { ...SOURCES, resumen: conGane } });
    await waitFor(() =>
      expect(
        within(screen.getByRole("region", { name: "Gané (parcial)" })).getByText("≤ S/ 800"),
      ).toBeVisible(),
    );
    const gane = screen.getByRole("region", { name: "Gané (parcial)" });
    expect(
      within(gane).getByText("40 entregas sin flete informado: la cifra es un tope, no la ganancia final"),
    ).toBeVisible();
  });

  it("con las metas reales del sobre muestra el semáforo contra la meta cargada, sin llamarla demo", async () => {
    const conMetas: PanelSource<"resumen"> = {
      ...resumenDelBackend,
      fetch: async (query, context) => ({
        ...(await resumenDelBackend.fetch(query, context)),
        metas: METAS_REALES,
      }),
    };
    renderWithPanel(<PanelShell />, { sources: { ...SOURCES, resumen: conMetas } });
    const botones = await screen.findAllByRole("button", { name: /Meta [≥≤]/ });
    expect(botones.length).toBeGreaterThan(0);
    for (const boton of botones) expect(boton).not.toHaveTextContent(/demo/i);
  });
});
