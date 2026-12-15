/**
 * Tests: página de Ingresos del superadmin — el esqueleto mientras la vista se prepara (Suspense) es el mismo que el de su
 * primer bloque (tarjetas), para que al llegar la vista no salte de una tabla a unas tarjetas.
 */
import { render, screen } from "@testing-library/react";
import SuperadminIngresosPage from "../ingresos/page";

// Una vista que nunca termina de prepararse: se queda en el fallback del Suspense.
jest.mock("../_components/IngresosView", () => ({
  IngresosView: () => {
    throw new Promise(() => {});
  },
}));

it("fallbackIgualAlPrimerBloque: mientras la vista se suspende se ven las tarjetas (variante «kpis»), no una tabla", () => {
  render(<SuperadminIngresosPage />);
  const esqueleto = screen.getByRole("status", { name: "Cargando ingresos" });
  // La variante «kpis» son cuatro tarjetas; la de tabla es un solo bloque de filas.
  expect(esqueleto.querySelectorAll(".rounded-2xl")).toHaveLength(4);
  expect(esqueleto.querySelector(".space-y-2")).toBeNull();
});
