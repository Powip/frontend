/**
 * Tests: gráficos SVG propios del superadmin (FEAT-37 T6-1, Task 4) — cada uno es una imagen con su etiqueta y aguanta
 * los datos que no llegaron o están en cero. Datos inventados.
 */
import { render, screen } from "@testing-library/react";
import { Dona, Embudo, Medidor, Sparkline } from "../_components/graficos";

describe("Sparkline", () => {
  it("es una imagen con su etiqueta, con línea, área y punto final", () => {
    const { container } = render(<Sparkline datos={[3, 5, 4, 8]} etiqueta="Ingresos de la semana" />);
    expect(screen.getByRole("img", { name: "Ingresos de la semana" })).toBeInTheDocument();
    expect(container.querySelector("polyline")).not.toBeNull();
    expect(container.querySelector("polygon")).not.toBeNull();
    expect(container.querySelector("circle")).not.toBeNull();
  });

  it("con un solo dato no rompe ni dibuja la línea", () => {
    const { container } = render(<Sparkline datos={[5]} etiqueta="Un solo punto" />);
    expect(screen.getByRole("img", { name: "Un solo punto" })).toBeInTheDocument();
    expect(container.querySelector("polyline")).toBeNull();
  });

  it("sin datos no rompe", () => {
    const { container } = render(<Sparkline datos={[]} etiqueta="Sin datos" />);
    expect(screen.getByRole("img", { name: "Sin datos" })).toBeInTheDocument();
    expect(container.querySelector("polyline")).toBeNull();
  });

  it("con todos los valores iguales dibuja la línea sin NaN", () => {
    const { container } = render(<Sparkline datos={[4, 4, 4]} etiqueta="Plano" />);
    expect(container.querySelector("polyline")?.getAttribute("points")).not.toMatch(/NaN/);
  });

  it("cada gráfico tiene su propio gradiente", () => {
    const { container } = render(
      <>
        <Sparkline datos={[1, 2]} etiqueta="A" />
        <Sparkline datos={[1, 2]} etiqueta="B" />
      </>,
    );
    const ids = Array.from(container.querySelectorAll("linearGradient")).map((g) => g.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });
});

describe("Dona", () => {
  it("es una imagen con su etiqueta, un aro por segmento y el texto del centro", () => {
    const { container } = render(
      <Dona
        etiqueta="Clientes por estado"
        centro="120"
        segmentos={[
          { valor: 80, color: "var(--sa-green)", etiqueta: "Activos" },
          { valor: 40, color: "var(--sa-red)", etiqueta: "En mora" },
        ]}
      />,
    );
    expect(screen.getByRole("img", { name: "Clientes por estado" })).toBeInTheDocument();
    expect(screen.getByText("120")).toBeInTheDocument();
    expect(container.querySelectorAll("circle[stroke-dasharray]")).toHaveLength(2);
  });

  it("con todos los segmentos en 0 dibuja el aro gris y no rompe", () => {
    const { container } = render(
      <Dona etiqueta="Vacía" centro="0" segmentos={[{ valor: 0, color: "red", etiqueta: "A" }, { valor: 0, color: "blue", etiqueta: "B" }]} />,
    );
    expect(screen.getByRole("img", { name: "Vacía" })).toBeInTheDocument();
    expect(container.querySelectorAll("circle")).toHaveLength(1);
    expect(container.querySelector("circle")?.getAttribute("stroke")).toContain("sa-border");
    expect(container.innerHTML).not.toMatch(/NaN/);
  });

  it("sin segmentos tampoco rompe", () => {
    render(<Dona etiqueta="Nada" centro="—" segmentos={[]} />);
    expect(screen.getByRole("img", { name: "Nada" })).toBeInTheDocument();
  });
});

describe("Medidor", () => {
  it("muestra el porcentaje", () => {
    render(<Medidor valor={62} etiqueta="Meta del mes" />);
    expect(screen.getByRole("img", { name: "Meta del mes" })).toBeInTheDocument();
    expect(screen.getByText("62%")).toBeInTheDocument();
  });

  it("topa en 100% y en 0%", () => {
    const { rerender } = render(<Medidor valor={150} etiqueta="Tope" />);
    expect(screen.getByText("100%")).toBeInTheDocument();
    rerender(<Medidor valor={-5} etiqueta="Tope" />);
    expect(screen.getByText("0%")).toBeInTheDocument();
  });

  it("un valor que no es número cuenta como 0%", () => {
    render(<Medidor valor={Number.NaN} etiqueta="Roto" />);
    expect(screen.getByText("0%")).toBeInTheDocument();
  });
});

describe("Embudo", () => {
  it("muestra cada paso con su valor", () => {
    render(
      <Embudo
        pasos={[
          { etiqueta: "Leads", valor: 320 },
          { etiqueta: "Trial", valor: 80, color: "var(--sa-blue)" },
          { etiqueta: "Pago", valor: 45 },
        ]}
      />,
    );
    expect(screen.getByText("Leads")).toBeInTheDocument();
    expect(screen.getByText("320")).toBeInTheDocument();
    expect(screen.getByText("Trial")).toBeInTheDocument();
    expect(screen.getByText("80")).toBeInTheDocument();
    expect(screen.getByText("Pago")).toBeInTheDocument();
    expect(screen.getByText("45")).toBeInTheDocument();
  });

  it("sin pasos no rompe", () => {
    expect(() => render(<Embudo pasos={[]} />)).not.toThrow();
  });
});
