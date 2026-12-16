/**
 * FEAT-40 F4 — panel «Plantilla por courier» (mockup `despVariantPanel`): chips General + uno por courier con
 * «variante propia» / «usa General» (minúscula, ruling R6(d)), cuerpo según la selección, crear variante, volver a
 * la General y eliminar con confirmación. Crear y eliminar se deshabilitan mientras se guarda; elegir no.
 */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CourierVariantPanel } from "../CourierVariantPanel";
import { labelTemplateFixture } from "./fixtures";

const tpl = labelTemplateFixture;
const couriers = [{ id: "c-shalom", name: "Shalom" }, { id: "c-olva", name: "Olva Courier" }];
const handlers = { onSelect: jest.fn(), onCreate: jest.fn(), onDelete: jest.fn() };

beforeEach(() => jest.clearAllMocks());

describe("CourierVariantPanel", () => {
  it("cada chip dice si tiene variante", () => {
    render(<CourierVariantPanel couriers={couriers} variants={{ "c-shalom": tpl("despacho", { courier_id: "c-shalom" }) }} selected={null} {...handlers} />);
    expect(screen.getByRole("button", { name: /Shalom.*variante propia/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Olva Courier.*usa General/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /General.*base para todos/i })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Shalom/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("título, ayuda, chips en el orden de los couriers y bajadas en minúscula (R6d)", () => {
    render(<CourierVariantPanel couriers={couriers} variants={{ "c-olva": tpl("despacho") }} selected={null} {...handlers} />);
    expect(screen.getByRole("heading", { name: "Plantilla por courier" })).toBeInTheDocument();
    expect(
      screen.getByText("Algunos couriers piden datos específicos en la etiqueta. Cada courier puede tener su propia variante."),
    ).toBeInTheDocument();
    const chips = screen.getAllByRole("button").filter((b) => b.hasAttribute("aria-pressed"));
    expect(chips.map((b) => b.textContent?.replace(/\s+/g, " ").trim())).toEqual([
      "General base para todos",
      "Shalom usa General",
      "Olva Courier variante propia",
    ]);
    expect(chips[1]).toHaveAccessibleName("Shalom usa General");
  });

  it("General: nota de la plantilla base, sin botones de variante", () => {
    render(<CourierVariantPanel couriers={couriers} variants={{}} selected={null} {...handlers} />);
    expect(screen.getByText(/se usa para todos los couriers que no tienen variante propia/)).toHaveTextContent(
      "La plantilla General se usa para todos los couriers que no tienen variante propia. Aquí puedes quitar datos (interruptores), editar los títulos que se imprimen y agregar información con Campos propios.",
    );
    expect(screen.queryByRole("button", { name: /Crear variante/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Eliminar variante" })).not.toBeInTheDocument();
  });

  it("elegir un chip avisa el courier; General avisa null", async () => {
    render(<CourierVariantPanel couriers={couriers} variants={{}} selected="c-shalom" {...handlers} />);
    await userEvent.click(screen.getByRole("button", { name: /Olva Courier/ }));
    expect(handlers.onSelect).toHaveBeenLastCalledWith("c-olva");
    await userEvent.click(screen.getByRole("button", { name: /base para todos/ }));
    expect(handlers.onSelect).toHaveBeenLastCalledWith(null);
  });

  it("courier sin variante: crear o editar la General", async () => {
    render(<CourierVariantPanel couriers={couriers} variants={{}} selected="c-olva" {...handlers} />);
    expect(screen.getByText(/usa hoy la plantilla General/)).toHaveTextContent(
      "Olva Courier usa hoy la plantilla General. Para cambiar su etiqueta solo para Olva Courier, crea una variante. Se copia la General y luego la ajustas.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Crear variante para Olva Courier" }));
    expect(handlers.onCreate).toHaveBeenCalledWith("c-olva");
    await userEvent.click(screen.getByRole("button", { name: "Editar la General (afecta a todos)" }));
    expect(handlers.onSelect).toHaveBeenCalledWith(null);
  });

  it("courier con variante: nota de la variante", () => {
    render(<CourierVariantPanel couriers={couriers} variants={{ "c-shalom": tpl("despacho") }} selected="c-shalom" {...handlers} />);
    expect(screen.getByText(/se imprime en todas las guías de/)).toHaveTextContent(
      "Variante de Shalom: se imprime en todas las guías de Shalom. Los cambios en la General ya no la afectan.",
    );
    expect(screen.queryByRole("button", { name: /Crear variante/ })).not.toBeInTheDocument();
  });

  it("eliminar variante pide confirmación", async () => {
    render(<CourierVariantPanel couriers={couriers} variants={{ "c-shalom": tpl("despacho") }} selected="c-shalom" {...handlers} />);
    await userEvent.click(screen.getByRole("button", { name: "Eliminar variante" }));
    expect(screen.getByText("Eliminar variante de Shalom")).toBeInTheDocument();
    expect(screen.getByText("Shalom volverá a usar la plantilla General.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(handlers.onDelete).toHaveBeenCalledWith("c-shalom");
  });

  it("cancelar la confirmación no elimina", async () => {
    render(<CourierVariantPanel couriers={couriers} variants={{ "c-shalom": tpl("despacho") }} selected="c-shalom" {...handlers} />);
    await userEvent.click(screen.getByRole("button", { name: "Eliminar variante" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(handlers.onDelete).not.toHaveBeenCalled();
    expect(screen.queryByText("Shalom volverá a usar la plantilla General.")).not.toBeInTheDocument();
  });

  it("con las ediciones bloqueadas (guardando) no se crea ni se elimina, pero se puede elegir", async () => {
    const { rerender } = render(
      <CourierVariantPanel couriers={couriers} variants={{ "c-shalom": tpl("despacho") }} selected="c-olva" editsDisabled {...handlers} />,
    );
    expect(screen.getByRole("button", { name: "Crear variante para Olva Courier" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Editar la General (afecta a todos)" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: /Shalom/ }));
    expect(handlers.onSelect).toHaveBeenCalledWith("c-shalom");

    rerender(<CourierVariantPanel couriers={couriers} variants={{ "c-shalom": tpl("despacho") }} selected="c-shalom" editsDisabled {...handlers} />);
    expect(screen.getByRole("button", { name: "Eliminar variante" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /base para todos/ })).toBeEnabled();
  });

  it("un courier elegido que no está en la lista cuenta como General", () => {
    render(<CourierVariantPanel couriers={couriers} variants={{}} selected="c-borrado" {...handlers} />);
    expect(screen.getByRole("button", { name: /General.*base para todos/i })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/se usa para todos los couriers que no tienen variante propia/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Crear variante/ })).not.toBeInTheDocument();
  });
});
