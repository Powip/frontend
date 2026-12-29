import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { DashboardEquipo } from "@/services/equipoCompService";
import { EquipoResumenCard } from "../EquipoResumenCard";

let mockAcceso: { data?: { userId: string; esAdmin: boolean } } = {};
let mockRol: { data?: { esAdmin: boolean; esAprobador: boolean } } = {};
const mockDashboard = jest.fn<Promise<DashboardEquipo>, []>();

jest.mock("../EquipoUi", () => ({
  useEquipoAcceso: () => mockAcceso,
  useCompRol: () => mockRol,
}));
jest.mock("@/services/equipoCompService", () => ({
  getDashboardEquipo: () => mockDashboard(),
}));
jest.mock("@/components/panel-control/PanelCard", () => ({
  PanelCard: ({
    titulo,
    acciones,
    children,
  }: {
    titulo: string;
    acciones?: ReactNode;
    children: ReactNode;
  }) => (
    <section>
      <h2>{titulo}</h2>
      {acciones}
      {children}
    </section>
  ),
}));
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const DATOS: DashboardEquipo = {
  visible: true,
  periodo: "2026-12",
  dia: 23,
  rol: { esAdmin: false, esAprobador: true },
  comisiones: { aHoy: 1200, proyectado: 1650, pctVentas: 4.2 },
  costoEquipo: { comisiones: 1200, fleteEquipo: 300, porPedido: 3.5, semaforo: "verde" },
  pendientes: { periodo: "2026-11", n: 2, plazo: 5 },
  enRiesgo: [{ userId: "u1", userName: "Ana Ríos", area: "ventas", proyCumpl: 61.2 }],
  cerca: [],
  condiciones: [{ userId: "u2", userName: "Luis Paz", texto: "Faltas injustificadas: 2" }],
  compromisos: [
    {
      id: "f1",
      userId: "u1",
      userName: "Ana Ríos",
      compromiso: "Llamar a 20 leads",
      vence: null,
      vencido: true,
    },
  ],
  top: [{ area: "ventas", userId: "u3", userName: "Rosa León", cumpl: 112.4 }],
  catalogo: {},
};

function renderCard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <EquipoResumenCard />
    </QueryClientProvider>,
  );
}

describe("EquipoResumenCard (bloque Equipo de Mi negocio hoy)", () => {
  beforeEach(() => {
    mockDashboard.mockReset();
  });

  it("no se muestra ni consulta si la persona no aprueba comisiones", () => {
    mockAcceso = { data: { userId: "u9", esAdmin: false } };
    mockRol = { data: { esAdmin: false, esAprobador: false } };
    const { container } = renderCard();
    expect(container).toBeEmptyDOMElement();
    expect(mockDashboard).not.toHaveBeenCalled();
  });

  it("no se muestra si el módulo Equipo no está abierto", () => {
    mockAcceso = {};
    mockRol = {};
    const { container } = renderCard();
    expect(container).toBeEmptyDOMElement();
    expect(mockDashboard).not.toHaveBeenCalled();
  });

  it("el aprobador ve comisiones, pendientes, riesgo, condiciones, compromisos y top", async () => {
    mockAcceso = { data: { userId: "u5", esAdmin: false } };
    mockRol = { data: { esAdmin: false, esAprobador: true } };
    mockDashboard.mockResolvedValue(DATOS);
    renderCard();
    expect(await screen.findByText("Equipo")).toBeInTheDocument();
    expect(screen.getByText("Comisiones del mes")).toBeInTheDocument();
    expect(screen.getByText("Pendientes")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("Ana Ríos")).toBeInTheDocument();
    expect(screen.getByText("Faltas injustificadas: 2")).toBeInTheDocument();
    expect(screen.getByText("vencido")).toBeInTheDocument();
    expect(screen.getByText("112.4%")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver →" })).toHaveAttribute("href", "/equipo/cuotas");
  });

  it("si ms-ventas dice visible:false no pinta nada", async () => {
    mockAcceso = { data: { userId: "u1", esAdmin: true } };
    mockRol = { data: { esAdmin: true, esAprobador: true } };
    mockDashboard.mockResolvedValue({ visible: false, periodo: "2026-12" });
    const { container } = renderCard();
    await new Promise((r) => setTimeout(r, 0));
    expect(mockDashboard).toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });
});
