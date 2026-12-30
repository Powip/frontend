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
  expect(screen.getByRole("note")).toHaveTextContent(/1 producto vendido sin costo.*S\/\s79\.00.*no entra en el margen/);
});

it("el aviso de los días suma lo que falta y dice qué días; sin faltantes no aparece", () => {
  const { container, rerender } = render(
    <CcCierreDiaCostNotice records={[
      { date: "2026-10-03", sinCosto: { productos: 1, ingreso: 79 } },
      { date: "2026-10-04", sinCosto: { productos: 2, ingreso: 21 } },
      { date: "2026-10-05" },
    ]} />,
  );
  expect(screen.getByRole("note")).toHaveTextContent(/Falta el costo de productos vendidos por S\/\s100\.00.*margen real es menor.*2 días/);
  rerender(<CcCierreDiaCostNotice records={[{ date: "2026-10-05" }]} />);
  expect(container).toBeEmptyDOMElement();
});
