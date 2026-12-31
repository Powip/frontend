import { render, screen, within } from "@testing-library/react";
import { CcCierreDiaProductTable } from "../CcCierreDiaProductTable";
import { CcCierreDiaCostNotice } from "../CcCierreDiaCostNotice";
import { EMPTY_PRODUCT_TOTALS } from "../cierreDiaUtils";

const row = { ...EMPTY_PRODUCT_TOTALS, productVariantId: "v1", nombre: "Lentes", sku: "L1", confirmado: 1, ingreso: 79, costo: null, margen: null, pctMargen: null };

it("un producto sin costo no muestra margen, y el total avisa", () => {
  render(
    <CcCierreDiaProductTable rows={[row]} totals={{ ...row, nombre: "TOTAL", sinCosto: { productos: 1, ingreso: 79 } }} isLoading={false} isError={false} subtitle="" />,
  );
  const line = screen.getByText("Lentes").closest("tr")!;
  expect(within(line).getByText("Sin costo")).toBeInTheDocument();
  expect(within(line).getAllByText("—")).toHaveLength(2);
  expect(line).not.toHaveTextContent("100.0%");
  expect(line).not.toHaveTextContent("0.00%");
  expect(screen.getByRole("note")).toHaveTextContent(/1 producto vendido sin costo o con costo promedio 0.*S\/\s79\.00.*no entra en el margen.*Si es un pack, su costo todavía no se calcula aquí/);
});

it("el aviso de los días suma lo que falta y dice qué días; sin faltantes no aparece", () => {
  const { container, rerender } = render(
    <CcCierreDiaCostNotice records={[
      { date: "2026-10-03", sinCosto: { productos: 1, ingreso: 79 } },
      { date: "2026-10-04", sinCosto: { productos: 2, ingreso: 21 } },
      { date: "2026-10-05" },
    ]} />,
  );
  expect(screen.getByRole("note")).toHaveTextContent(/Falta el costo \(o está en 0\) de productos vendidos por S\/\s100\.00.*margen real es menor.*2 días/);
  rerender(<CcCierreDiaCostNotice records={[{ date: "2026-10-05" }]} />);
  expect(container).toBeEmptyDOMElement();
});

it("si no se pudieron leer los costos lo dice, sin mandar a la ficha", () => {
  const sinCosto = { productos: 1, ingreso: 79, noLeido: true };
  render(
    <>
      <CcCierreDiaProductTable rows={[row]} totals={{ ...row, nombre: "TOTAL", sinCosto }} isLoading={false} isError={false} subtitle="" />
      <CcCierreDiaCostNotice records={[{ date: "2026-10-03", sinCosto }]} />
    </>,
  );
  const notes = screen.getAllByRole("note");
  expect(notes).toHaveLength(2);
  for (const note of notes) {
    expect(note).toHaveTextContent("No se pudieron leer los costos");
    expect(note).not.toHaveTextContent("ficha");
  }
  expect(within(screen.getByText("Lentes").closest("tr")!).getByText("No leído")).toBeInTheDocument();
});

it("un producto con promedio 0 muestra S/ 0.00 y no un margen de 100 %", () => {
  render(
    <CcCierreDiaProductTable rows={[{ ...row, costo: 0 }]} totals={{ ...row, nombre: "TOTAL", costo: 0, sinCosto: { productos: 1, ingreso: 79 } }} isLoading={false} isError={false} subtitle="" />,
  );
  const line = screen.getByText("Lentes").closest("tr")!;
  expect(line).toHaveTextContent(/S\/\s0\.00/);
  expect(within(line).getAllByText("—")).toHaveLength(2);
});
