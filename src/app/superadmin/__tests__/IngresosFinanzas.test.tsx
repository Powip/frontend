/**
 * Tests: Ingresos del superadmin, T5-2 (tanda-5-diseno §5) — «Cascada del MRR» (cada línea del mes tal como la manda
 * `admin/overview`, el mes en curso provisorio con «Cambios sin cobrar todavía», «—» donde no hay dato, Excel y la nota
 * que separa la cascada de «Movimiento mensual») y «Cohortes» (n/N y % por celda, color por rango, leyenda, vacío y
 * fuente caída). Datos inventados.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { descargarTabla } from "@/lib/superadmin/excel";
import type { AdminCohorts, AdminMonth, AdminOverview } from "@/lib/superadmin/types";
import { CascadaMrr, Cohortes } from "../_components/IngresosFinanzas";

jest.mock("@/lib/superadmin/excel", () => ({ descargarTabla: jest.fn().mockResolvedValue(undefined) }));

const consulta = <T,>(data: T | undefined, over: Record<string, unknown> = {}) => ({
  data,
  isPending: data === undefined,
  isError: false,
  isFetching: false,
  error: null,
  refetch: jest.fn(),
  ...over,
});
const mockHooks: { cohortes: ReturnType<typeof consulta> } = { cohortes: consulta(undefined) };
jest.mock("@/hooks/useSuperadminData", () => ({ useAdminCohorts: () => mockHooks.cohortes }));

const mes = (month: string, over: Partial<AdminMonth> = {}): AdminMonth => ({
  month,
  collectedPlan: 0,
  collectedOther: 0,
  customers: 0,
  newCustomers: 0,
  newAmount: 0,
  renewed: 0,
  renewedAmount: 0,
  returned: 0,
  returnedAmount: 0,
  lost: 0,
  lostAmount: 0,
  failed: 0,
  failedAmount: 0,
  closingMrr: 0,
  closingCustomers: 0,
  openingMrr: 0,
  newMrr: 0,
  returnedMrr: 0,
  expansionMrr: 0,
  expansionCount: 0,
  contractionMrr: 0,
  contractionCount: 0,
  churnMrr: 0,
  nrr: null,
  unbilledChange: null,
  ...over,
});

const overview = {
  today: "2026-12-10",
  months: [
    // Un mes viejo sin nada: no se muestra (igual que en «Movimiento mensual»).
    mes("2026-09"),
    mes("2026-10", { newCustomers: 2, newMrr: 288, closingMrr: 288, closingCustomers: 2 }),
    mes("2026-11", {
      newCustomers: 1,
      openingMrr: 288,
      newMrr: 129.1,
      expansionMrr: 30,
      expansionCount: 1,
      churnMrr: 99,
      closingMrr: 348.1,
      closingCustomers: 3,
      nrr: 0.7604,
    }),
    mes("2026-12", {
      openingMrr: 348.1,
      returnedMrr: 99,
      contractionMrr: 20,
      contractionCount: 1,
      unbilledChange: 15.5,
      closingMrr: 442.6,
      closingCustomers: 4,
      nrr: 0.9425,
    }),
  ],
} as unknown as AdminOverview;

const pintarCascada = () =>
  render(
    <TooltipProvider>
      <CascadaMrr overview={overview} />
    </TooltipProvider>,
  );

const fila = (tabla: HTMLElement, mesTexto: string) => within(tabla).getByText(mesTexto).closest("tr") as HTMLElement;
const celdas = (tr: HTMLElement) => within(tr).getAllByRole("cell").map((c) => c.textContent ?? "");

beforeEach(() => {
  (descargarTabla as jest.Mock).mockClear();
  mockHooks.cohortes = consulta(undefined);
});

describe("Cascada del MRR", () => {
  it("columnas en el orden de la cascada: inicio → nuevos → volvieron → subas → bajadas de plan → bajas → cierre, y NRR", () => {
    pintarCascada();
    const tabla = screen.getByRole("table", { name: "Cascada del MRR por mes" });
    const encabezados = within(tabla)
      .getAllByRole("columnheader")
      .map((c) => (c.textContent ?? "").replace(/\?$/, ""));
    expect(encabezados).toEqual([
      "Mes",
      "Inicio",
      "+ Nuevos",
      "+ Volvieron",
      "+ Subas",
      "− Bajadas de plan",
      "− Bajas",
      "Cambios sin cobrar todavía",
      "= Cierre",
      "NRR",
    ]);
  });

  it("un mes cerrado muestra cada línea como llega, con cuántos clientes subieron, y «—» en lo que no se cobró todavía", () => {
    pintarCascada();
    const tabla = screen.getByRole("table", { name: "Cascada del MRR por mes" });
    expect(celdas(fila(tabla, "noviembre 2026"))).toEqual([
      "noviembre 2026",
      "S/ 288.00",
      "S/ 129.10",
      "S/ 0.00",
      "S/ 30.00 · 1 cliente",
      "S/ 0.00",
      "S/ 99.00",
      "—",
      "S/ 348.10",
      "76.0 %",
    ]);
  });

  it("el mes en curso va marcado «provisorio» y con la línea «Cambios sin cobrar todavía»", () => {
    pintarCascada();
    const tabla = screen.getByRole("table", { name: "Cascada del MRR por mes" });
    const diciembre = fila(tabla, "diciembre 2026");
    expect(within(diciembre).getByText("provisorio")).toBeInTheDocument();
    expect(celdas(diciembre)).toEqual([
      "diciembre 2026provisorio",
      "S/ 348.10",
      "S/ 0.00",
      "S/ 99.00",
      "S/ 0.00",
      "S/ 20.00 · 1 cliente",
      "S/ 0.00",
      "S/ 15.50",
      "S/ 442.60",
      "94.3 %",
    ]);
    expect(within(fila(tabla, "noviembre 2026")).queryByText("provisorio")).not.toBeInTheDocument();
  });

  it("NRR null (el mes arrancó sin MRR) se ve «—»; los meses viejos sin nada no se muestran; lo más nuevo arriba", () => {
    pintarCascada();
    const tabla = screen.getByRole("table", { name: "Cascada del MRR por mes" });
    expect(celdas(fila(tabla, "octubre 2026")).at(-1)).toBe("—");
    expect(within(tabla).queryByText("septiembre 2026")).not.toBeInTheDocument();
    const filas = within(tabla).getAllByRole("row").slice(1);
    expect(filas.map((f) => within(f).getAllByRole("cell")[0].textContent)).toEqual([
      "diciembre 2026provisorio",
      "noviembre 2026",
      "octubre 2026",
    ]);
  });

  it("una nota dice que la cascada compara cierres y que sus bajas no se mezclan con las de «Movimiento mensual»", () => {
    pintarCascada();
    const tarjeta = screen.getByRole("region", { name: "Cascada del MRR" });
    expect(within(tarjeta).getByText(/La cascada compara cierres de mes, cliente por cliente/)).toHaveTextContent(
      "pueden no coincidir con las de «Movimiento mensual»",
    );
    expect(within(tarjeta).getByText(/El mes en curso es provisorio/)).toBeInTheDocument();
  });

  it("el «?» de cada columna dice cómo se calcula", async () => {
    pintarCascada();
    fireEvent.focus(screen.getByRole("button", { name: "Qué significa Cambios sin cobrar todavía" }));
    expect((await screen.findByRole("tooltip")).textContent).toContain("Solo en el mes en curso");
  });

  it("Excel: una fila por mes con todas las líneas, el mes en curso marcado y el NRR como fracción con formato de %", () => {
    pintarCascada();
    fireEvent.click(within(screen.getByRole("region", { name: "Cascada del MRR" })).getByRole("button", { name: "Excel" }));
    expect(descargarTabla).toHaveBeenCalledTimes(1);
    const llamada = (descargarTabla as jest.Mock).mock.calls[0][0];
    expect(llamada).toMatchObject({ titulo: "Superadmin - Cascada del MRR", hoja: "Cascada", filtros: [["Fecha", "2026-12-10"]] });
    expect(llamada.columnas.find((c: { key: string }) => c.key === "nrr")).toMatchObject({ numFmt: "0.0%" });
    expect(llamada.filas).toEqual([
      {
        mes: "2026-12",
        provisorio: "Sí",
        inicio: 348.1,
        nuevos: 0,
        volvieron: 99,
        subas: 0,
        subasClientes: 0,
        bajadas: 20,
        bajadasClientes: 1,
        bajas: 0,
        sinCobrar: 15.5,
        cierre: 442.6,
        nrr: 0.9425,
      },
      expect.objectContaining({ mes: "2026-11", provisorio: "", subas: 30, subasClientes: 1, bajas: 99, sinCobrar: null, nrr: 0.7604 }),
      expect.objectContaining({ mes: "2026-10", nrr: null }),
    ]);
  });
});

describe("Cohortes", () => {
  const COHORTES: AdminCohorts = {
    generatedAt: "2026-12-10T15:00:00Z",
    today: "2026-12-10",
    months: 12,
    cohorts: [
      {
        month: "2026-10",
        size: 2,
        initialMrr: 288,
        cells: [
          { month: "2026-10", offset: 0, active: 2, retainedMrr: 288, retainedPct: 1, mrrPct: 1 },
          { month: "2026-11", offset: 1, active: 1, retainedMrr: 189, retainedPct: 0.5, mrrPct: 0.6563 },
          { month: "2026-12", offset: 2, active: 1, retainedMrr: 115, retainedPct: 0.5, mrrPct: 0.3993 },
        ],
      },
      {
        month: "2026-11",
        size: 3,
        initialMrr: 300,
        cells: [
          { month: "2026-11", offset: 0, active: 3, retainedMrr: 300, retainedPct: 1, mrrPct: 1 },
          { month: "2026-12", offset: 1, active: 3, retainedMrr: 269.9, retainedPct: 1, mrrPct: 0.8996 },
        ],
      },
      {
        month: "2026-12",
        size: 1,
        initialMrr: 0,
        cells: [{ month: "2026-12", offset: 0, active: 1, retainedMrr: 0, retainedPct: 1, mrrPct: null }],
      },
    ],
  };

  const pintarCohortes = () =>
    render(
      <TooltipProvider>
        <Cohortes />
      </TooltipProvider>,
    );

  const celda = (tabla: HTMLElement, cohorte: string, offset: number) =>
    within(within(tabla).getByRole("rowheader", { name: cohorte }).closest("tr") as HTMLElement).getAllByRole("cell")[2 + offset];

  it("una fila por mes de alta con sus clientes y su MRR inicial, y una columna por mes desde el alta", () => {
    mockHooks.cohortes = consulta(COHORTES);
    pintarCohortes();
    const tabla = screen.getByRole("table", { name: "Cohortes por mes de alta" });
    expect(within(tabla).getAllByRole("columnheader").map((c) => c.textContent)).toEqual([
      "Cohorte",
      "Clientes",
      "MRR inicial",
      "Mes 0",
      "Mes 1",
      "Mes 2",
    ]);
    const octubre = within(tabla).getByRole("rowheader", { name: "oct 2026" }).closest("tr") as HTMLElement;
    expect(within(octubre).getAllByRole("cell").map((c) => c.textContent)).toEqual(["2", "S/ 288", "2/2100.0 %", "1/265.6 %", "1/239.9 %"]);
  });

  it("cada celda lleva n/N y el % de MRR, con color por rango (se compara lo que se ve: 0,8996 es «90.0 %» y va arriba)", () => {
    mockHooks.cohortes = consulta(COHORTES);
    pintarCohortes();
    const tabla = screen.getByRole("table", { name: "Cohortes por mes de alta" });
    expect(celda(tabla, "oct 2026", 0)).toHaveAttribute("data-rango", "alto");
    expect(celda(tabla, "oct 2026", 1)).toHaveAttribute("data-rango", "medio");
    expect(celda(tabla, "oct 2026", 2)).toHaveAttribute("data-rango", "bajo");
    expect(celda(tabla, "nov 2026", 1)).toHaveTextContent("90.0 %");
    expect(celda(tabla, "nov 2026", 1)).toHaveAttribute("data-rango", "alto");
  });

  it("sin MRR inicial el % es «—» y la celda va en gris; la del mes en curso dice que es provisoria", () => {
    mockHooks.cohortes = consulta(COHORTES);
    pintarCohortes();
    const tabla = screen.getByRole("table", { name: "Cohortes por mes de alta" });
    const sinMrr = celda(tabla, "dic 2026", 0);
    expect(sinMrr).toHaveTextContent("1/1—");
    expect(sinMrr).toHaveAttribute("data-rango", "sinDato");
    expect(celda(tabla, "oct 2026", 2)).toHaveAttribute("title", expect.stringContaining("provisorio"));
    expect(celda(tabla, "oct 2026", 1).getAttribute("title")).not.toContain("provisorio");
  });

  it("la leyenda explica los colores, n/N y el %", () => {
    mockHooks.cohortes = consulta(COHORTES);
    pintarCohortes();
    const leyenda = screen.getByRole("list", { name: "Leyenda de colores" });
    expect(within(leyenda).getAllByRole("listitem").map((l) => l.textContent)).toEqual([
      "90 % o más",
      "60 % a 89.9 %",
      "menos de 60 %",
      "sin MRR inicial",
    ]);
    const tarjeta = screen.getByRole("region", { name: "Cohortes" });
    expect(within(tarjeta).getByText(/n\/N: clientes de esa cohorte que siguen pagando/)).toBeInTheDocument();
    expect(within(tarjeta).getByText(/La última celda de cada fila es el mes en curso/)).toBeInTheDocument();
  });

  it("sin cohortes lo dice, sin tabla", () => {
    mockHooks.cohortes = consulta({ ...COHORTES, cohorts: [] });
    pintarCohortes();
    expect(screen.getByText(/Todavía no hay cohortes/)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("si la ruta falla, la tarjeta lo dice con Reintentar; sin permiso no ofrece reintentar", () => {
    const refetch = jest.fn();
    mockHooks.cohortes = consulta(undefined, { isPending: false, isError: true, error: { response: { status: 500 } }, refetch });
    const vista = pintarCohortes();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
    vista.unmount();

    mockHooks.cohortes = consulta(undefined, { isPending: false, isError: true, error: { response: { status: 403 } } });
    pintarCohortes();
    expect(screen.getByText("Tu cuenta no tiene permiso para ver las cohortes")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });
});
