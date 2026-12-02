/**
 * Tests: AdminTable con `pageSize` (muestra de a N filas ya ordenadas) y `onRowClick`.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { AdminTable, type ColumnaTabla } from "../ui";

interface Fila {
  id: string;
  valor: number;
}

const filas: Fila[] = Array.from({ length: 120 }, (_, i) => ({ id: `f${i}`, valor: i }));
const columnas: ColumnaTabla<Fila>[] = [
  { id: "id", header: "Fila", align: "left", cell: (f) => f.id },
  { id: "valor", header: "Valor", cell: (f) => f.valor, sortValue: (f) => f.valor },
];

const cuerpo = () => screen.getAllByRole("rowgroup")[1];

it("muestra de a 50 filas y deja ver más", () => {
  render(<AdminTable caption="t" columns={columnas} rows={filas} getRowKey={(f) => f.id} pageSize={50} />);
  expect(within(cuerpo()).getAllByRole("row")).toHaveLength(50);
  fireEvent.click(screen.getByRole("button", { name: "Mostrar 50 más (quedan 70)" }));
  expect(within(cuerpo()).getAllByRole("row")).toHaveLength(100);
});

it("ordena todas las filas antes de cortar", () => {
  render(<AdminTable caption="t" columns={columnas} rows={filas} getRowKey={(f) => f.id} pageSize={50} />);
  fireEvent.click(screen.getByRole("button", { name: /Valor/ }));
  expect(within(cuerpo()).getAllByRole("row")[0]).toHaveTextContent("f119");
});

it("avisa la fila tocada", () => {
  const onRowClick = jest.fn();
  render(<AdminTable caption="t" columns={columnas} rows={filas.slice(0, 3)} getRowKey={(f) => f.id} onRowClick={onRowClick} />);
  fireEvent.click(screen.getByText("f1"));
  expect(onRowClick).toHaveBeenCalledWith({ id: "f1", valor: 1 });
});
