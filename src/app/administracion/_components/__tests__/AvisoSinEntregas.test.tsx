import { render, screen } from "@testing-library/react";
import { resultadosVacios } from "../../_lib/servidor";
import { AvisoSinEntregas } from "../AvisoSinEntregas";

const mockVentas = jest.fn();
jest.mock("../../_lib/useResultados", () => ({
  useVentasServidor: (desde: string, hasta: string) => mockVentas(desde, hasta),
}));
jest.mock("@/contexts/AdminPeriodContext", () => ({
  useAdminPeriod: () => ({ fromDate: "2026-12-01", toDate: "2026-12-02" }),
}));

function respuesta(entregas: number, enCurso: number) {
  const r = resultadosVacios("2026-12-01", "2026-12-02");
  return {
    ...r,
    totales: { ...r.totales, pedidos: entregas },
    enCurso: { ...r.enCurso, pedidos: enCurso, monto: enCurso * 100 },
  };
}

describe("AvisoSinEntregas", () => {
  beforeEach(() => mockVentas.mockReset());

  it("con 0 entregas y pedidos en curso avisa en una línea, con el periodo elegido", () => {
    mockVentas.mockReturnValue({ data: respuesta(0, 5), isLoading: false });
    render(<AvisoSinEntregas />);
    expect(mockVentas).toHaveBeenCalledWith("2026-12-01", "2026-12-02");
    expect(
      screen.getByText("No hay pedidos marcados como entregados en este periodo (5 pedidos en curso)."),
    ).toBeInTheDocument();
  });

  it("con 1 en curso usa el singular", () => {
    mockVentas.mockReturnValue({ data: respuesta(0, 1), isLoading: false });
    render(<AvisoSinEntregas />);
    expect(screen.getByText(/\(1 pedido en curso\)/)).toBeInTheDocument();
  });

  it("no aparece con al menos una entrega, sin pedidos en curso, ni mientras carga", () => {
    for (const valor of [
      { data: respuesta(1, 5), isLoading: false },
      { data: respuesta(0, 0), isLoading: false },
      { data: undefined, isLoading: true },
    ]) {
      mockVentas.mockReturnValue(valor);
      const { container, unmount } = render(<AvisoSinEntregas />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });
});
