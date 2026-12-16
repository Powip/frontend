import { render, screen } from "@testing-library/react";
import { PauSeguridad } from "../PauSeguridad";
import { getPauEstado, getPauRegistro, type PauEstadoResponse, type PauResumen } from "../pauSeguridadService";

jest.mock("@/components/header/HeaderConfig", () => ({
  HeaderConfig: ({ title, description }: { title: string; description?: string }) => (
    <header>
      <h1>{title}</h1>
      <p>{description}</p>
    </header>
  ),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("../pauSeguridadService", () => ({
  ...jest.requireActual("../pauSeguridadService"),
  getPauEstado: jest.fn(),
  getPauRegistro: jest.fn(),
}));

const crm = (estado: PauResumen["estado"]): PauResumen => ({
  agente: "crm",
  estado,
  puedeTrabajar: estado === "activa",
  dePago: true,
  prueba: null,
  apagado: null,
});

const interna: PauResumen = {
  agente: "interna",
  estado: "en_prueba",
  puedeTrabajar: true,
  dePago: false,
  prueba: { dias: 3, inicio: "2026-12-15T10:00:00Z", vence: "2026-12-18T10:00:00Z", diasRestantes: 2 },
  apagado: null,
};

function respuesta(over: Partial<PauEstadoResponse>): PauEstadoResponse {
  return { leido: true, firma: null, agentes: [interna, crm("activa")], ...over };
}

beforeEach(() => {
  jest.mocked(getPauRegistro).mockResolvedValue({ filas: [], siguiente: null });
});

it("empresa exenta: solo Pau CRM, sin pestaña ni frases de consentimiento o de prueba", async () => {
  jest.mocked(getPauEstado).mockResolvedValue(respuesta({ consentimientoExento: true }));
  render(<PauSeguridad />);

  expect(await screen.findByTestId("pau-crm")).toBeInTheDocument();
  expect(screen.queryByTestId("pau-interna")).not.toBeInTheDocument();
  expect(screen.queryByRole("tab", { name: /consentimiento/i })).not.toBeInTheDocument();
  expect(screen.getByRole("tab", { name: /estado de pau/i })).toHaveAttribute("aria-selected", "true");
  const texto = document.body.textContent ?? "";
  expect(texto).not.toMatch(/consentimiento/i);
  expect(texto).not.toMatch(/prueba/i);
  expect(texto).not.toMatch(/Pau principal/);
});

it("empresa no exenta sin firma: ve el consentimiento y Pau CRM bloqueada", async () => {
  jest.mocked(getPauEstado).mockResolvedValue(respuesta({ agentes: [interna, crm("sin_consentimiento")] }));
  render(<PauSeguridad />);

  expect(await screen.findByRole("tab", { name: /consentimiento/i })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByTestId("pau-texto")).toBeInTheDocument();
  expect(screen.queryByTestId("pau-interna")).not.toBeInTheDocument();
});
