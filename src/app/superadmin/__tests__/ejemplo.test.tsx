/**
 * Tests: datos de ejemplo del superadmin (FEAT-37 T6-1, Task 4) — el interruptor `NEXT_PUBLIC_SUPERADMIN_EJEMPLOS`, la
 * insignia, la franja, el «Próximamente» y el aviso de lo que todavía no existe.
 */
import { render, screen } from "@testing-library/react";
import { Bot } from "lucide-react";
import { toast } from "sonner";
import { ejemplosVisibles } from "@/lib/superadmin/ejemplo/flag";
import { FranjaMuestra, InsigniaEjemplo, Proximamente, SoloEjemplo, todaviaNoDisponible } from "../_components/ejemplo";

jest.mock("sonner", () => ({ toast: jest.fn() }));

describe("ejemplosVisibles", () => {
  it("solo «off» (sin distinguir mayúsculas ni espacios) los oculta", () => {
    expect(ejemplosVisibles(undefined)).toBe(true);
    expect(ejemplosVisibles("on")).toBe(true);
    expect(ejemplosVisibles("")).toBe(true);
    expect(ejemplosVisibles("off")).toBe(false);
    expect(ejemplosVisibles(" OFF ")).toBe(false);
    expect(ejemplosVisibles("Off")).toBe(false);
  });

  it("cualquier otro valor los deja ver", () => {
    expect(ejemplosVisibles("0")).toBe(true);
    expect(ejemplosVisibles("false")).toBe(true);
  });
});

describe("SoloEjemplo", () => {
  const original = process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS;
  afterEach(() => {
    if (original === undefined) delete process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS;
    else process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS = original;
  });

  it("con el interruptor vacío muestra los hijos", () => {
    delete process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS;
    render(<SoloEjemplo>contenido de ejemplo</SoloEjemplo>);
    expect(screen.getByText("contenido de ejemplo")).toBeInTheDocument();
  });

  it("con «off» no renderiza los hijos", () => {
    process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS = "off";
    const { container } = render(<SoloEjemplo>contenido de ejemplo</SoloEjemplo>);
    expect(screen.queryByText("contenido de ejemplo")).not.toBeInTheDocument();
    expect(container).toBeEmptyDOMElement();
  });
});

describe("todaviaNoDisponible", () => {
  it("avisa con un toast", () => {
    todaviaNoDisponible();
    expect(toast).toHaveBeenCalledWith("Todavía no disponible");
  });
});

describe("InsigniaEjemplo y FranjaMuestra", () => {
  it("la insignia dice «Datos de ejemplo»", () => {
    render(<InsigniaEjemplo />);
    expect(screen.getByText("Datos de ejemplo")).toBeInTheDocument();
  });

  it("la franja avisa que la sección es de muestra", () => {
    render(<FranjaMuestra />);
    expect(screen.getByText("Sección de muestra: todavía no está construida y los datos son de ejemplo")).toBeInTheDocument();
  });
});

describe("Proximamente", () => {
  it("muestra el título, «Próximamente» y la descripción", () => {
    render(<Proximamente titulo="Soporte" descripcion="Los tickets de los clientes, en un solo lugar." />);
    expect(screen.getByRole("heading", { level: 3, name: "Soporte" })).toBeInTheDocument();
    expect(screen.getByText(/Próximamente/)).toBeInTheDocument();
    expect(screen.getByText("Los tickets de los clientes, en un solo lugar.")).toBeInTheDocument();
  });

  it("acepta un ícono y funciona sin descripción", () => {
    const { container } = render(<Proximamente titulo="Agentes IA" icono={Bot} />);
    expect(screen.getByRole("heading", { name: "Agentes IA" })).toBeInTheDocument();
    expect(container.querySelector("svg")).not.toBeNull();
  });
});
