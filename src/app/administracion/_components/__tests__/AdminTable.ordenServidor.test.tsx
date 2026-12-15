/**
 * Tests: AdminTable con orden del servidor (`orden` + `onOrdenChange`, FEAT-37 T5-7): no reordena las filas, muestra el
 * orden que recibe, avisa el siguiente (desc → asc → sin orden) y solo ordena las columnas con `ordenServidor`.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { AdminTable, type ColumnaTabla, type OrdenTabla } from "../ui";

interface Fila {
  id: string;
  valor: number;
}

const filas: Fila[] = [
  { id: "a", valor: 1 },
  { id: "b", valor: 3 },
  { id: "c", valor: 2 },
];
const columnas: ColumnaTabla<Fila>[] = [
  { id: "id", header: "Fila", align: "left", cell: (f) => f.id },
  { id: "valor", header: "Valor", cell: (f) => f.valor, ordenServidor: true },
  // Con `sortValue` pero sin `ordenServidor`: en una tabla del servidor no se ordena.
  { id: "local", header: "Local", cell: (f) => f.valor, sortValue: (f) => f.valor },
];

const ids = () => within(screen.getAllByRole("rowgroup")[1]).getAllByRole("row").map((r) => within(r).getAllByRole("cell")[0].textContent);

function pintar(orden: OrdenTabla | null, onOrdenChange = jest.fn()) {
  render(<AdminTable caption="t" columns={columnas} rows={filas} getRowKey={(f) => f.id} orden={orden} onOrdenChange={onOrdenChange} />);
  return onOrdenChange;
}

it("no reordena: las filas quedan como llegaron, con el orden que dice el servidor marcado", () => {
  pintar({ id: "valor", dir: "asc" });
  expect(ids()).toEqual(["a", "b", "c"]);
  expect(screen.getByRole("columnheader", { name: /Valor/ })).toHaveAttribute("aria-sort", "ascending");
});

it("el clic avisa el siguiente orden: desc, después asc, después sin orden", () => {
  let onOrden = pintar(null);
  fireEvent.click(screen.getByRole("button", { name: /Valor/ }));
  expect(onOrden).toHaveBeenCalledWith({ id: "valor", dir: "desc" });
  document.body.innerHTML = "";

  onOrden = pintar({ id: "valor", dir: "desc" });
  fireEvent.click(screen.getByRole("button", { name: /Valor/ }));
  expect(onOrden).toHaveBeenCalledWith({ id: "valor", dir: "asc" });
  document.body.innerHTML = "";

  onOrden = pintar({ id: "valor", dir: "asc" });
  fireEvent.click(screen.getByRole("button", { name: /Valor/ }));
  expect(onOrden).toHaveBeenCalledWith(null);
});

it("solo las columnas con `ordenServidor` se pueden ordenar, aunque tengan `sortValue` o haya una sola fila", () => {
  render(
    <AdminTable caption="t" columns={columnas} rows={filas.slice(0, 1)} getRowKey={(f) => f.id} orden={null} onOrdenChange={jest.fn()} />,
  );
  expect(screen.getByRole("columnheader", { name: /Valor/ })).toHaveAttribute("aria-sort", "none");
  expect(screen.getByRole("columnheader", { name: /Local/ })).not.toHaveAttribute("aria-sort");
  expect(screen.queryByRole("button", { name: /Local/ })).not.toBeInTheDocument();
});
