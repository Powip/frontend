/**
 * Tests: KPIs del CRM del superadmin cuando el resumen del pipeline no llega. Desde FEAT-37 T6-2a la ruta responde 502 en
 * vez de un resumen en cero: los KPIs lo dicen y ofrecen reintentar; no quedan cargando para siempre ni muestran ceros.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { CrmPipelineKpis } from "../CrmPipelineKpis";

const mockResumen: { valor: Record<string, unknown> } = { valor: {} };
jest.mock("@/hooks/usePipelineSummary", () => ({ usePipelineSummary: () => mockResumen.valor }));

it("si el resumen del CRM no llega lo dice, con Reintentar, y no muestra ceros", () => {
  const refetch = jest.fn();
  mockResumen.valor = { data: undefined, isLoading: false, isError: true, isFetching: false, refetch };
  const { container } = render(<CrmPipelineKpis leads={[]} token="t" />);

  expect(screen.getByRole("alert")).toHaveTextContent("No se pudo leer el resumen del CRM.");
  expect(screen.queryByText("Tasa de Efectividad")).not.toBeInTheDocument();
  expect(screen.queryByText("0%")).not.toBeInTheDocument();
  expect(container.querySelector(".animate-pulse")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(refetch).toHaveBeenCalledTimes(1);
});

it("mientras carga muestra el esqueleto", () => {
  mockResumen.valor = { data: undefined, isLoading: true, isError: false, isFetching: true, refetch: jest.fn() };
  const { container } = render(<CrmPipelineKpis leads={[]} token="t" />);
  expect(container.querySelector(".animate-pulse")).not.toBeNull();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
