import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import DistrictMultiSelect from "../DistrictMultiSelect";
import { regionOf } from "../ubigeo";

function Harness({ initial = [], takenBy, onChange }: { initial?: string[]; takenBy?: Record<string, string>; onChange?: (keys: string[]) => void }) {
  const [value, setValue] = useState<string[]>(initial);
  return (
    <DistrictMultiSelect
      value={value}
      takenBy={takenBy}
      onChange={(keys) => {
        setValue(keys);
        onChange?.(keys);
      }}
    />
  );
}

const lastCall = (fn: jest.Mock): string[] => fn.mock.calls[fn.mock.calls.length - 1][0];

describe("DistrictMultiSelect", () => {
  it("marcar la provincia Lima elige sus 44 distritos (el catálogo incluye Santa María de Huachipa)", () => {
    const onChange = jest.fn();
    render(<DistrictMultiSelect value={[]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Ver Lima" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Provincia Lima" }));
    const keys = lastCall(onChange);
    expect(keys).toHaveLength(44);
    expect(keys).toContain("LIMA|LIMA|SANTA MARIA DE HUACHIPA");
    expect(keys.every((key) => key.startsWith("LIMA|LIMA|"))).toBe(true);
  });

  it("el atajo Lima Norte suma sus distritos a lo elegido", () => {
    const onChange = jest.fn();
    render(<DistrictMultiSelect value={["AREQUIPA|AREQUIPA|AREQUIPA"]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Sumar Lima Norte" }));
    expect(lastCall(onChange)).toEqual(expect.arrayContaining(["AREQUIPA|AREQUIPA|AREQUIPA", "LIMA|LIMA|COMAS"]));
  });

  it("busca sin tildes ni mayúsculas", () => {
    render(<DistrictMultiSelect value={[]} onChange={jest.fn()} />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar distrito, provincia o departamento" }), { target: { value: "brena" } });
    expect(screen.getByRole("checkbox", { name: "Breña" })).toBeInTheDocument();
  });

  it("marcar un distrito que está en otra zona avisa que se va a mover", () => {
    render(<Harness takenBy={{ "LIMA|LIMA|MIRAFLORES": "Lima Top" }} />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar distrito, provincia o departamento" }), { target: { value: "miraflores" } });
    const lima = within(screen.getByRole("group", { name: "Distritos de Lima / Lima" }));
    const row = lima.getByRole("checkbox", { name: "Miraflores" }).closest("label") as HTMLElement;
    expect(within(row).getByText("en Lima Top")).toBeInTheDocument();
    expect(screen.queryByText(/Se moverán/)).not.toBeInTheDocument();
    fireEvent.click(lima.getByRole("checkbox", { name: "Miraflores" }));
    expect(screen.getByText("Se moverán 1 distritos desde otras zonas")).toBeInTheDocument();
    expect(screen.getByText("1 distritos elegidos")).toBeInTheDocument();
  });

  it("Todas las provincias no incluye Lima Metropolitana ni el Callao", () => {
    const onChange = jest.fn();
    render(<DistrictMultiSelect value={[]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Sumar Todas las provincias" }));
    const keys = lastCall(onChange);
    expect(keys.length).toBeGreaterThan(1700);
    expect(keys).toContain("LIMA|HUARAL|HUARAL");
    expect(keys.some((key) => key.startsWith("LIMA|LIMA|") || key.startsWith("CALLAO|"))).toBe(false);
    expect(keys.every((key) => regionOf(...(key.split("|") as [string, string])) === "PROVINCIA")).toBe(true);
  });

  it("con varios departamentos abiertos muestra todos sus distritos (el tope es solo para la búsqueda)", () => {
    render(<DistrictMultiSelect value={[]} onChange={jest.fn()} />);
    for (const name of [/^Ver [ÁA]ncash$/, /^Ver Cajamarca$/, /^Ver Lima$/]) fireEvent.click(screen.getByRole("button", { name }));
    for (const province of ["Huaura", "Oyon", "Yauyos"]) {
      const group = screen.getByRole("group", { name: new RegExp(`Distritos de Lima / ${province}`, "i") });
      expect(within(group).getAllByRole("checkbox").length).toBeGreaterThan(0);
    }
  });
});
