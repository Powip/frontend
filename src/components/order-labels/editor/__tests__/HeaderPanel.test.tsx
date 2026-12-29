/**
 * FEAT-40 F3 — panel «Encabezado» del editor: modo del encabezado (tienda, razón social o ambos) y logos por
 * tienda, que quedan pendientes hasta «Guardar cambios». Solo tiendas comerciales activas (ruling R8).
 */
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { LabelTemplate } from "@/lib/order-labels/types";
import { HeaderPanel } from "../HeaderPanel";
import { labelTemplateFixture } from "./fixtures";

const tpl = labelTemplateFixture;

const props = (over = {}) => ({
  template: tpl("picking"),
  onChange: jest.fn(),
  companyName: "Corporacion Aranni SAC",
  companyLogoUrl: null,
  stores: [{ id: "s-kunca", name: "KUNCA" }, { id: "s-kc", name: "Kunca COD - web" }],
  logos: { "s-kunca": "https://cdn.test/k.png", "s-kc": null },
  savedLogos: { "s-kunca": "https://cdn.test/k.png", "s-kc": null },
  onPickLogo: jest.fn(),
  onRemoveLogo: jest.fn(),
  ...over,
});

const NO_STORES = "Todavía no tienes tiendas. Créalas en Gestión de Tiendas.";

beforeEach(() => jest.clearAllMocks());

describe("HeaderPanel", () => {
  it("elige el modo de encabezado", async () => {
    const p = props();
    render(<HeaderPanel {...p} />);
    expect(screen.getByRole("button", { name: /Marca de la tienda/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Ambos/ })).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(screen.getByRole("button", { name: /Ambos/ }));

    const edit: (t: LabelTemplate) => LabelTemplate = p.onChange.mock.calls.at(-1)[0];
    expect(edit(tpl("picking")).header_mode).toBe("ambos");
  });

  it("marca el modo guardado en la plantilla", () => {
    render(<HeaderPanel {...props({ template: tpl("picking", { header_mode: "razon" }) })} />);
    expect(screen.getByRole("button", { name: /Razón social/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Marca de la tienda/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("textos del mockup y bajadas de cada modo", () => {
    render(<HeaderPanel {...props()} />);
    expect(screen.getByText("Encabezado")).toBeInTheDocument();
    expect(screen.getByText("Qué nombre y logo ve el cliente final. Se toma de la tienda a la que pertenece el pedido.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Marca de la tienda KUNCA, Kunca COD - web" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Razón social Corporacion Aranni SAC" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ambos Marca grande + razón social y RUC" })).toBeInTheDocument();
    expect(screen.getByText("Logos por tienda")).toBeInTheDocument();
    expect(
      screen.getByText("Las impresoras térmicas imprimen en blanco y negro: el logo se convierte a escala de grises automáticamente."),
    ).toBeInTheDocument();
  });

  it("con más de dos tiendas, la bajada de la marca muestra dos y «…»", () => {
    const stores = [{ id: "a", name: "KUNCA" }, { id: "b", name: "LIVII" }, { id: "c", name: "Tercera" }];
    render(<HeaderPanel {...props({ stores, logos: {}, savedLogos: {} })} />);
    expect(screen.getByRole("button", { name: "Marca de la tienda KUNCA, LIVII…" })).toBeInTheDocument();
  });

  it("estado de cada logo", () => {
    render(<HeaderPanel {...props()} />);
    expect(screen.getByText("Logo cargado")).toBeInTheDocument();
    expect(screen.getByText("Sin logo · se muestran iniciales")).toBeInTheDocument();
    expect(screen.getByText("KC")).toBeInTheDocument();
  });

  it("la miniatura del logo es decorativa y muestra la imagen", () => {
    const { container } = render(<HeaderPanel {...props()} />);
    const img = container.querySelector("img");
    expect(img).toHaveAttribute("src", "https://cdn.test/k.png");
    expect(img).toHaveAttribute("alt", "");
  });

  it("si la imagen no carga, la miniatura vuelve a las iniciales", () => {
    const { container } = render(<HeaderPanel {...props()} />);
    expect(screen.queryByText("K")).not.toBeInTheDocument();
    fireEvent.error(container.querySelector("img")!);
    expect(screen.getByText("K")).toBeInTheDocument();
  });

  it("sin logo propio y con logo de la empresa, avisa que se usa el de la empresa", () => {
    render(<HeaderPanel {...props({ companyLogoUrl: "https://cdn.test/e.png" })} />);
    expect(screen.getByText("Sin logo · se usa el de la empresa")).toBeInTheDocument();
    expect(screen.queryByText("Sin logo · se muestran iniciales")).not.toBeInTheDocument();
  });

  it("logo preparado o quitado se ven como pendientes", () => {
    render(<HeaderPanel {...props({ logos: { "s-kunca": null, "s-kc": "data:image/png;base64,AA" }, companyLogoUrl: "https://cdn.test/e.png" })} />);
    expect(screen.getByText("Se quita al guardar")).toBeInTheDocument();
    expect(screen.getByText("Logo nuevo · se sube al guardar")).toBeInTheDocument();
  });

  it("sube y quita", async () => {
    const p = props();
    render(<HeaderPanel {...p} />);
    const file = new File(["x"], "k.png", { type: "image/png" });
    await userEvent.upload(screen.getByLabelText("Subir logo de Kunca COD - web"), file);
    expect(p.onPickLogo).toHaveBeenCalledWith("s-kc", file);
    await userEvent.click(screen.getByRole("button", { name: "Quitar logo de KUNCA" }));
    expect(p.onRemoveLogo).toHaveBeenCalledWith("s-kunca");
  });

  it("solo acepta PNG o JPG y sin logo no ofrece quitar", () => {
    render(<HeaderPanel {...props()} />);
    expect(screen.getByLabelText("Subir logo de KUNCA")).toHaveAttribute("accept", "image/png,image/jpeg");
    expect(screen.queryByRole("button", { name: "Quitar logo de Kunca COD - web" })).not.toBeInTheDocument();
  });

  it("después de elegir un archivo limpia el input, así se puede volver a elegir el mismo", async () => {
    const p = props();
    render(<HeaderPanel {...p} />);
    const input = screen.getByLabelText("Subir logo de KUNCA") as HTMLInputElement;
    const file = new File(["x"], "k.png", { type: "image/png" });

    await userEvent.upload(input, file);
    expect(input.value).toBe("");
    await userEvent.upload(input, file);

    expect(p.onPickLogo).toHaveBeenCalledTimes(2);
    expect(p.onPickLogo).toHaveBeenLastCalledWith("s-kunca", file);
  });

  it("lista la sucursal principal (legada) después de las comerciales y deja afuera las desactivadas", () => {
    const stores = [
      { id: "s-main", name: "Tienda de Empresa S. A.", is_legacy: true, is_active: true },
      { id: "s-off", name: "Tienda Apagada", is_active: false },
      { id: "s-kunca", name: "KUNCA", is_legacy: false, is_active: true },
    ];
    render(
      <HeaderPanel
        {...props({ stores, logos: { "s-kunca": null, "s-main": null }, savedLogos: { "s-kunca": null, "s-main": null } })}
      />,
    );
    const uploads = screen.getAllByLabelText(/^Subir logo de/);
    expect(uploads.map((el) => el.getAttribute("aria-label"))).toEqual([
      "Subir logo de KUNCA",
      "Subir logo de Tienda de Empresa S. A.",
    ]);
    expect(screen.queryByText("Tienda Apagada")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Subir logo de Tienda Apagada")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Marca de la tienda KUNCA, Tienda de Empresa S. A." })).toBeInTheDocument();
  });

  it("una empresa con solo la sucursal principal la ve en logos y en la bajada de la marca", async () => {
    const stores = [{ id: "s-main", name: "Tienda de Empresa S. A.", is_legacy: true }];
    const p = props({ stores, logos: { "s-main": null }, savedLogos: { "s-main": null } });
    render(<HeaderPanel {...p} />);
    expect(screen.queryByText(NO_STORES)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Marca de la tienda Tienda de Empresa S. A." })).toBeInTheDocument();
    const file = new File(["x"], "logo.png", { type: "image/png" });
    await userEvent.upload(screen.getByLabelText("Subir logo de Tienda de Empresa S. A."), file);
    expect(p.onPickLogo).toHaveBeenCalledWith("s-main", file);
  });

  it("sin tiendas explica dónde crearlas", () => {
    render(<HeaderPanel {...props({ stores: [], logos: {}, savedLogos: {} })} />);
    expect(screen.getByText(NO_STORES)).toBeInTheDocument();
    expect(screen.queryByText("Logo cargado")).not.toBeInTheDocument();
  });

  it("si todas las tiendas están desactivadas (también la legada), explica dónde crearlas", () => {
    const stores = [
      { id: "s-old", name: "Tienda Vieja", is_legacy: true, is_active: false },
      { id: "s-off", name: "Tienda Apagada", is_active: false },
    ];
    render(<HeaderPanel {...props({ stores, logos: {}, savedLogos: {} })} />);
    expect(screen.getByText(NO_STORES)).toBeInTheDocument();
    expect(screen.queryByText("Tienda Vieja")).not.toBeInTheDocument();
  });
});
