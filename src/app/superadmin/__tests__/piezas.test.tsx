/**
 * Tests: piezas compartidas del superadmin con el estilo del mockup (FEAT-37 T6-1, Task 4) — KPI con ícono y variación,
 * pastillas, tarjeta, encabezado de sección, avatar con inicial, menú de fila y estados del cliente. Datos inventados.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DollarSign, PauseCircle, Users } from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  AvatarInicial,
  avanceMeta,
  ESTADO_CLIENTE,
  EstadoCliente,
  MasFiltros,
  MenuFila,
  Pastilla,
  SecHead,
  Stepper,
  SuperKpi,
  Tarjeta,
} from "../_components/ui";

describe("SuperKpi", () => {
  it("con icono, tono y variación que sube muestra «▲ 14%» y el pie", () => {
    render(<SuperKpi label="MRR" value="S/ 1,000" icono={DollarSign} tono="green" variacion={{ texto: "14%", sube: true }} sub="vs. el mes pasado" />);
    const kpi = screen.getByRole("region", { name: "MRR" });
    expect(kpi).toHaveTextContent("▲ 14%");
    expect(kpi).toHaveTextContent("vs. el mes pasado");
    expect(kpi).toHaveTextContent("S/ 1,000");
    expect(kpi.querySelector("svg")).not.toBeNull();
  });

  it("con variación que baja muestra «▼»", () => {
    render(<SuperKpi label="MRR" value="S/ 1,000" icono={DollarSign} variacion={{ texto: "3%", sube: false }} />);
    const kpi = screen.getByRole("region", { name: "MRR" });
    expect(kpi).toHaveTextContent("▼ 3%");
    expect(kpi).not.toHaveTextContent("▲");
  });

  it("sin icono sigue igual que hoy: etiqueta, valor y sub, sin cuadrito ni flecha", () => {
    render(<SuperKpi label="Clientes" value="42" sub="activos" />);
    const kpi = screen.getByRole("region", { name: "Clientes" });
    expect(within(kpi).getByRole("heading", { level: 3, name: "Clientes" })).toBeInTheDocument();
    expect(kpi).toHaveTextContent("42");
    expect(kpi).toHaveTextContent("activos");
    expect(kpi.querySelector("svg")).toBeNull();
    expect(kpi).not.toHaveTextContent("▲");
  });

  it("cargando muestra el esqueleto con su aviso", () => {
    render(<SuperKpi label="MRR" value="S/ 1,000" icono={DollarSign} loading />);
    expect(screen.getByRole("status", { name: "Cargando MRR" })).toBeInTheDocument();
    expect(screen.queryByText("S/ 1,000")).not.toBeInTheDocument();
  });

  it("la meta sigue mostrando su avance", () => {
    render(<SuperKpi label="MRR" value="S/ 500" meta={{ actual: 500, objetivo: 1000, formato: (n) => `S/ ${n}` }} />);
    expect(screen.getByRole("progressbar", { name: "Avance de MRR contra la meta" })).toHaveAttribute("aria-valuenow", "50");
  });
});

describe("Pastilla", () => {
  it("mantiene los tonos de hoy y suma «teal»", () => {
    render(
      <>
        <Pastilla tono="ok">Uno</Pastilla>
        <Pastilla tono="warn">Dos</Pastilla>
        <Pastilla tono="bad">Tres</Pastilla>
        <Pastilla tono="info">Cuatro</Pastilla>
        <Pastilla>Cinco</Pastilla>
        <Pastilla tono="teal">Seis</Pastilla>
      </>,
    );
    expect(screen.getByText("Uno")).toHaveClass("bg-pc-ok-soft", "text-pc-ok");
    expect(screen.getByText("Dos")).toHaveClass("bg-pc-warn-soft", "text-pc-warn");
    expect(screen.getByText("Tres")).toHaveClass("bg-pc-bad-soft", "text-pc-bad");
    expect(screen.getByText("Cuatro")).toHaveClass("bg-pc-info-soft", "text-pc-info");
    expect(screen.getByText("Cinco").className).toContain("--sa-gray-ink");
    expect(screen.getByText("Seis")).toHaveClass("bg-pc-primary-soft", "text-pc-primary");
  });

  it("tiene la forma del mockup", () => {
    render(<Pastilla tono="ok">Forma</Pastilla>);
    expect(screen.getByText("Forma")).toHaveClass("text-[11px]", "font-bold", "px-2.5", "py-0.5", "rounded-full");
  });

  it("la gris conserva el tamaño del texto junto a su color", () => {
    render(<Pastilla>Gris</Pastilla>);
    expect(screen.getByText("Gris")).toHaveClass("text-[11px]", "font-bold");
    expect(screen.getByText("Gris").className).toContain("--sa-gray-soft");
  });
});

describe("EstadoCliente", () => {
  it("dice «Activo» para PAYING y «Sin pago» para NEVER_PAID", () => {
    render(
      <>
        <EstadoCliente state="PAYING" />
        <EstadoCliente state="NEVER_PAID" />
      </>,
    );
    expect(screen.getByText("Activo")).toBeInTheDocument();
    expect(screen.getByText("Sin pago")).toBeInTheDocument();
    expect(screen.queryByText("Paga")).not.toBeInTheDocument();
    expect(screen.queryByText("Sin plan")).not.toBeInTheDocument();
  });

  it("deja el resto de los textos como estaban (§11.1)", () => {
    expect(ESTADO_CLIENTE.OVERDUE.texto).toBe("En mora");
    expect(ESTADO_CLIENTE.COURTESY.texto).toBe("Cortesía");
    expect(ESTADO_CLIENTE.LOST.texto).toBe("Se fue");
  });

  it("sin estado dice «sin datos»", () => {
    render(<EstadoCliente state={null} />);
    expect(screen.getByText("sin datos")).toBeInTheDocument();
  });
});

describe("Tarjeta", () => {
  it("es una sección con su título, subtítulo, insignia y el enlace de la acción", () => {
    render(
      <Tarjeta titulo="Clientes nuevos" subtitulo="últimos 7 días" insignia={<span>Ejemplo</span>} accion={{ texto: "Ver todos", href: "/superadmin/clientes" }}>
        <p>Contenido</p>
      </Tarjeta>,
    );
    const tarjeta = screen.getByRole("region", { name: "Clientes nuevos" });
    expect(within(tarjeta).getByRole("heading", { level: 3, name: "Clientes nuevos" })).toBeInTheDocument();
    expect(tarjeta).toHaveTextContent("últimos 7 días");
    expect(tarjeta).toHaveTextContent("Ejemplo");
    expect(tarjeta).toHaveTextContent("Contenido");
    expect(screen.getByRole("link", { name: "Ver todos →" })).toHaveAttribute("href", "/superadmin/clientes");
  });

  it("una acción con onClick es un botón que lo llama", async () => {
    const onClick = jest.fn();
    render(
      <Tarjeta titulo="Avisos" accion={{ texto: "Ver más", onClick }}>
        x
      </Tarjeta>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Ver más →" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("sin acción no hay enlace ni botón", () => {
    render(<Tarjeta titulo="Solo texto">x</Tarjeta>);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("Tarjeta con herramientas, id y definición", () => {
    render(
      <TooltipProvider>
        <Tarjeta
          titulo="Vencimientos"
          id="vencimientos"
          herramientas={<button type="button">Excel</button>}
          definicion="Qué es"
          accion={{ texto: "Ver todos", href: "/superadmin/ingresos" }}
        >
          <p>Contenido</p>
        </Tarjeta>
      </TooltipProvider>,
    );
    const tarjeta = screen.getByRole("region", { name: "Vencimientos" });
    expect(tarjeta).toHaveAttribute("id", "vencimientos");
    expect(within(tarjeta).getByRole("button", { name: "Excel" })).toBeInTheDocument();
    expect(within(tarjeta).getByRole("button", { name: "Qué significa Vencimientos" })).toBeInTheDocument();
    // Lo de siempre sigue donde estaba: la acción del encabezado y el cuerpo.
    expect(within(tarjeta).getByRole("link", { name: "Ver todos →" })).toHaveAttribute("href", "/superadmin/ingresos");
    expect(tarjeta).toHaveTextContent("Contenido");
  });

  it("las herramientas van antes de la acción, las dos a la derecha del encabezado", () => {
    render(
      <Tarjeta titulo="Vencimientos" herramientas={<button type="button">Excel</button>} accion={{ texto: "Ver todos", href: "/x" }}>
        x
      </Tarjeta>,
    );
    const excel = screen.getByRole("button", { name: "Excel" });
    const enlace = screen.getByRole("link", { name: "Ver todos →" });
    expect(excel.compareDocumentPosition(enlace) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(excel.parentElement).toHaveClass("ml-auto");
  });

  it("sin herramientas, id ni definición queda como hoy", () => {
    render(<Tarjeta titulo="Simple">x</Tarjeta>);
    const tarjeta = screen.getByRole("region", { name: "Simple" });
    expect(tarjeta).not.toHaveAttribute("id");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("el subtítulo puede ser un nodo", () => {
    render(
      <Tarjeta titulo="Con nodo" subtitulo={<b>en negrita</b>}>
        x
      </Tarjeta>,
    );
    expect(screen.getByText("en negrita").tagName).toBe("B");
  });
});

describe("SecHead", () => {
  it("muestra el número, el título como h2 y el subtítulo", () => {
    render(<SecHead numero={2} titulo="Salud" subtitulo="cómo van los clientes" />);
    expect(screen.getByRole("heading", { level: 2, name: "Salud" })).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("cómo van los clientes")).toBeInTheDocument();
  });

  it("la acción con href es un enlace «texto →»", () => {
    render(<SecHead numero={1} titulo="Resumen" accion={{ texto: "Ver todo", href: "/superadmin/ingresos" }} primero />);
    expect(screen.getByRole("link", { name: "Ver todo →" })).toHaveAttribute("href", "/superadmin/ingresos");
  });

  it("SecHead acepta un ícono como número", () => {
    render(<SecHead numero={<Users aria-hidden />} titulo="Composición de clientes" />);
    expect(screen.getByRole("heading", { level: 2, name: "Composición de clientes" })).toBeInTheDocument();
  });

  it("los hijos van a la derecha como toolbar", () => {
    render(
      <SecHead numero={3} titulo="Filtros">
        <button type="button">Exportar</button>
      </SecHead>,
    );
    expect(screen.getByRole("button", { name: "Exportar" })).toBeInTheDocument();
  });
});

describe("MasFiltros", () => {
  it("MasFiltros cerrado oculta, abre con clic y con activos arranca abierto", async () => {
    const { unmount } = render(
      <MasFiltros activos={0}>
        <label>
          Uso
          <select>
            <option>Todas</option>
          </select>
        </label>
      </MasFiltros>,
    );
    expect(screen.queryByRole("group", { name: "Más filtros" })).not.toBeInTheDocument();
    const boton = screen.getByRole("button", { name: "Más filtros" });
    expect(boton).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(boton);
    expect(boton).toHaveAttribute("aria-expanded", "true");
    expect(within(screen.getByRole("group", { name: "Más filtros" })).getByRole("combobox", { name: "Uso" })).toBeInTheDocument();

    await userEvent.click(boton);
    expect(screen.queryByRole("group", { name: "Más filtros" })).not.toBeInTheDocument();
    unmount();

    render(
      <MasFiltros activos={2}>
        <button type="button">Solo exentas</button>
      </MasFiltros>,
    );
    const conActivos = screen.getByRole("button", { name: "Más filtros (2)" });
    expect(conActivos).toHaveAttribute("aria-expanded", "true");
    expect(within(screen.getByRole("group", { name: "Más filtros" })).getByRole("button", { name: "Solo exentas" })).toBeInTheDocument();
  });

  it("si un filtro se pone con el grupo cerrado (activos pasa de 0 a 1), se abre; nunca se cierra solo", () => {
    const { rerender } = render(<MasFiltros activos={0}>x</MasFiltros>);
    const boton = screen.getByRole("button", { name: "Más filtros" });
    expect(boton).toHaveAttribute("aria-expanded", "false");
    rerender(<MasFiltros activos={1}>x</MasFiltros>);
    expect(screen.getByRole("button", { name: "Más filtros (1)" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("group", { name: "Más filtros" })).toBeInTheDocument();
    rerender(<MasFiltros activos={0}>x</MasFiltros>);
    expect(screen.getByRole("button", { name: "Más filtros" })).toHaveAttribute("aria-expanded", "true");
  });

  it("el contador va en una pastilla «teal»", () => {
    render(<MasFiltros activos={3}>x</MasFiltros>);
    expect(screen.getByText("(3)")).toHaveClass("bg-pc-primary-soft", "text-pc-primary");
  });

  it("el botón apunta a la región que abre", () => {
    render(<MasFiltros activos={0}>x</MasFiltros>);
    const boton = screen.getByRole("button", { name: "Más filtros" });
    const id = boton.getAttribute("aria-controls");
    expect(id).toBeTruthy();
    expect(document.getElementById(id as string)).toHaveAttribute("aria-label", "Más filtros");
  });
});

describe("avanceMeta", () => {
  it("avanceMeta", () => {
    expect(avanceMeta(2917, 15000)).toBe(19);
    expect(avanceMeta(5, 0)).toBeNull();
  });

  it("redondea como el KPI y no topa en 100", () => {
    expect(avanceMeta(500, 1000)).toBe(50);
    expect(avanceMeta(1500, 1000)).toBe(150);
    expect(avanceMeta(0, 1000)).toBe(0);
  });
});

describe("AvatarInicial", () => {
  it("la inicial va en mayúscula y el color es el mismo para el mismo id", () => {
    const { rerender } = render(<AvatarInicial nombre="kunca" id="c-1" />);
    const primero = screen.getByText("K");
    const color = primero.style.backgroundColor;
    expect(color).not.toBe("");
    rerender(<AvatarInicial nombre="Kunca" id="c-1" />);
    expect(screen.getByText("K").style.backgroundColor).toBe(color);
  });

  it("usa un color de la lista fija", () => {
    const lista = ["#0891B2", "#7C3AED", "#027778", "#F5A623", "#94A3B8", "#12B886", "#EC4899", "#3B82F6"];
    const colores = new Set<string>();
    for (const id of ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"]) {
      const { unmount } = render(<AvatarInicial nombre="Empresa" id={id} />);
      colores.add(screen.getByText("E").style.backgroundColor);
      unmount();
    }
    const esperados = lista.map((c) => {
      const el = document.createElement("div");
      el.style.backgroundColor = c;
      return el.style.backgroundColor;
    });
    for (const c of colores) expect(esperados).toContain(c);
    expect(colores.size).toBeGreaterThan(1);
  });

  it("con nombre vacío no rompe", () => {
    render(<AvatarInicial nombre="" id="x" />);
    expect(screen.getByText("?")).toBeInTheDocument();
  });
});

describe("MenuFila", () => {
  it("abre el menú con el botón de acciones y al elegir una opción la ejecuta", async () => {
    const onSelect = jest.fn();
    const otra = jest.fn();
    render(
      <MenuFila
        etiqueta="Kunca"
        acciones={[
          { texto: "Suspender", icono: PauseCircle, onSelect },
          { texto: "Dar de baja", onSelect: otra, peligro: true, separadorAntes: true },
        ]}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Acciones de Kunca" }));
    const opcion = await screen.findByRole("menuitem", { name: "Suspender" });
    expect(screen.getByRole("menuitem", { name: "Dar de baja" })).toBeInTheDocument();
    await userEvent.click(opcion);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(otra).not.toHaveBeenCalled();
  });

  it("la acción de peligro va en rojo y lleva un separador antes", async () => {
    render(
      <MenuFila
        etiqueta="Kunca"
        acciones={[
          { texto: "Suspender", onSelect: jest.fn() },
          { texto: "Dar de baja", onSelect: jest.fn(), peligro: true, separadorAntes: true },
        ]}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Acciones de Kunca" }));
    const baja = await screen.findByRole("menuitem", { name: "Dar de baja" });
    expect(baja.className).toContain("text-pc-bad");
    expect(screen.getByRole("menuitem", { name: "Suspender" }).className).not.toContain("text-pc-bad");
    expect(screen.getByRole("separator")).toBeInTheDocument();
  });

  describe("dentro de una fila que se abre al hacer clic", () => {
    const pintar = (onSelect: () => void, alClicFila: () => void, alTeclaFila: () => void) =>
      render(
        <div data-testid="fila" onClick={alClicFila} onKeyDown={alTeclaFila}>
          <MenuFila etiqueta="Kunca" acciones={[{ texto: "Suspender", onSelect }]} />
        </div>,
      );

    it("elegir una opción con el mouse la ejecuta y no abre la fila", async () => {
      const onSelect = jest.fn();
      const alClicFila = jest.fn();
      pintar(onSelect, alClicFila, jest.fn());
      await userEvent.click(screen.getByRole("button", { name: "Acciones de Kunca" }));
      await userEvent.click(await screen.findByRole("menuitem", { name: "Suspender" }));
      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(alClicFila).not.toHaveBeenCalled();
    });

    it("elegir una opción con el teclado la ejecuta y no abre la fila", async () => {
      const onSelect = jest.fn();
      const alClicFila = jest.fn();
      const alTeclaFila = jest.fn();
      pintar(onSelect, alClicFila, alTeclaFila);
      await userEvent.click(screen.getByRole("button", { name: "Acciones de Kunca" }));
      fireEvent.keyDown(await screen.findByRole("menuitem", { name: "Suspender" }), { key: "Enter" });
      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(alClicFila).not.toHaveBeenCalled();
      expect(alTeclaFila).not.toHaveBeenCalled();
    });

    it("abrir el menú tampoco abre la fila", async () => {
      const alClicFila = jest.fn();
      pintar(jest.fn(), alClicFila, jest.fn());
      await userEvent.click(screen.getByRole("button", { name: "Acciones de Kunca" }));
      expect(await screen.findByRole("menuitem", { name: "Suspender" })).toBeInTheDocument();
      expect(alClicFila).not.toHaveBeenCalled();
    });
  });
});

describe("Stepper", () => {
  const PASOS = [
    { etiqueta: "Pago", estado: "hecho" },
    { etiqueta: "Cuenta", estado: "actual" },
    { etiqueta: "Integración", estado: "pendiente" },
    { etiqueta: "Capacitación", estado: "pendiente" },
    { etiqueta: "Activo", estado: "pendiente" },
  ] as const;

  it("es una lista con nombre y marca el paso actual con aria-current=\"step\"", () => {
    render(<Stepper etiqueta="Pasos de la activación" pasos={[...PASOS]} />);
    const lista = screen.getByRole("list", { name: "Pasos de la activación" });
    const items = within(lista).getAllByRole("listitem");
    expect(items).toHaveLength(5);
    ["Pago", "Cuenta", "Integración", "Capacitación", "Activo"].forEach((nombre, i) => expect(items[i]).toHaveTextContent(nombre));
    expect(items[1]).toHaveAttribute("aria-current", "step");
    items.filter((_, i) => i !== 1).forEach((li) => expect(li).not.toHaveAttribute("aria-current"));
  });

  it("un paso hecho lo dice con texto (no solo con el color) y el pendiente no dice nada", () => {
    render(<Stepper etiqueta="Pasos" pasos={[...PASOS]} />);
    const items = within(screen.getByRole("list", { name: "Pasos" })).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Pago (hecho)");
    expect(items[1]).not.toHaveTextContent("hecho");
    expect(items[2]).not.toHaveTextContent("hecho");
  });

  it("la etiqueta va debajo del círculo, entera (sin truncar) y con su título", () => {
    render(<Stepper etiqueta="Pasos" pasos={[...PASOS]} />);
    const items = within(screen.getByRole("list", { name: "Pasos" })).getAllByRole("listitem");
    items.forEach((li, i) => {
      expect(li).toHaveAttribute("title", PASOS[i].etiqueta);
      expect(li).toHaveClass("flex-col");
      expect(within(li).getByText(PASOS[i].etiqueta)).not.toHaveClass("truncate");
    });
  });
});
