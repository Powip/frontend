/**
 * Tests: AdminTable con `pageSize` (páginas de N filas ya ordenadas) y `onRowClick`.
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

it("muestra páginas de 25 filas y pasa a la siguiente", () => {
  render(<AdminTable caption="t" columns={columnas} rows={filas} getRowKey={(f) => f.id} pageSize={25} itemName="filas" />);
  expect(within(cuerpo()).getAllByRole("row")).toHaveLength(25);
  expect(screen.getByText("Mostrando 1 - 25 de 120 filas")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
  expect(within(cuerpo()).getAllByRole("row")[0]).toHaveTextContent("f25");
  expect(screen.getByText("Mostrando 26 - 50 de 120 filas")).toBeInTheDocument();
});

it("ordena todas las filas antes de cortar y vuelve a la primera página", () => {
  render(<AdminTable caption="t" columns={columnas} rows={filas} getRowKey={(f) => f.id} pageSize={25} />);
  fireEvent.click(screen.getByRole("button", { name: /Siguiente/ }));
  fireEvent.click(screen.getByRole("button", { name: /Valor/ }));
  expect(within(cuerpo()).getAllByRole("row")[0]).toHaveTextContent("f119");
});

it("con menos filas que una página no muestra el paginador", () => {
  render(<AdminTable caption="t" columns={columnas} rows={filas.slice(0, 10)} getRowKey={(f) => f.id} pageSize={25} />);
  expect(within(cuerpo()).getAllByRole("row")).toHaveLength(10);
  expect(screen.queryByRole("button", { name: /Siguiente/ })).not.toBeInTheDocument();
});

it("avisa la fila tocada", () => {
  const onRowClick = jest.fn();
  render(<AdminTable caption="t" columns={columnas} rows={filas.slice(0, 3)} getRowKey={(f) => f.id} onRowClick={onRowClick} />);
  fireEvent.click(screen.getByText("f1"));
  expect(onRowClick).toHaveBeenCalledWith({ id: "f1", valor: 1 });
});
