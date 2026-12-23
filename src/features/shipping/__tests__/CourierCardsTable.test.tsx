import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import CourierCardsTable from "../couriers/CourierCardsTable";
import { getCourierCard, listCourierCards, listShippingZones } from "../shippingService";
import { createCourier, fetchCourierGuides, updateCourier } from "@/services/courierService";
import type { LabelTemplatesResponse } from "@/lib/order-labels/types";
import {
  defaultTemplate,
  shalomVariant,
  templatesResponse,
} from "@/lib/order-labels/__tests__/fixtures";
import { card } from "./courierFixtures";

jest.mock("../shippingService", () => ({
  ...jest.requireActual("../shippingService"),
  listCourierCards: jest.fn(),
  getCourierCard: jest.fn(),
  listShippingZones: jest.fn(),
}));
jest.mock("@/services/courierService", () => ({ createCourier: jest.fn(), deleteCourier: jest.fn(), fetchCourierGuides: jest.fn(), updateCourier: jest.fn() }));
jest.mock("@/components/modals/GuideDetailsModal", () => ({ __esModule: true, default: () => null }));

const moto = card();
const indriver = card({ id: "c2", name: "Indriver 1", tariff: null, tariffSummary: "Sin tarifa", hasTariff: false, history: [] });
const market = card({ id: "c3", name: "Mercado Libre", profile: { ...moto.profile, courierClass: "MARKETPLACE" } });

beforeEach(() => {
  jest.clearAllMocks();
  (listShippingZones as jest.Mock).mockResolvedValue({ zones: [], capabilities: { canManage: true } });
});
afterEach(() => jest.restoreAllMocks());

describe("Couriers y lo que te cobran", () => {
  it("muestra la tarifa de cada courier y avisa los que no tienen", async () => {
    (listCourierCards as jest.Mock).mockResolvedValue({ couriers: [moto, indriver, market], capabilities: { canManage: true } });
    render(<CourierCardsTable companyId="co-1" />);
    expect(await screen.findByText("Plana S/ 3.00")).toBeInTheDocument();
    expect(screen.getByText("Sin tarifa")).toBeInTheDocument();
    expect(screen.getByText(/1 courier sin tarifa: Indriver 1/)).toBeInTheDocument();
    expect(screen.getByText(/Lo que tú cobras al cliente se configura por canal en la pestaña Envíos/)).toBeInTheDocument();
    expect(screen.queryByText("Mercado Libre")).not.toBeInTheDocument();
    expect(screen.getByText(/1 marcado como marketplace/)).toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: /Moto Juan/ })).getByText("Manual")).toBeInTheDocument();
  });

  it("al crear un courier abre su ficha en la pestaña de la tarifa", async () => {
    (listCourierCards as jest.Mock).mockResolvedValue({ couriers: [moto], capabilities: { canManage: true } });
    (createCourier as jest.Mock).mockResolvedValue({ id: "c-new", name: "Rayo" });
    (getCourierCard as jest.Mock).mockResolvedValue(card({ id: "c-new", name: "Rayo", tariff: null, tariffSummary: "Sin tarifa", hasTariff: false, history: [] }));
    render(<CourierCardsTable companyId="co-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Nuevo Courier" }));
    const form = await screen.findByRole("dialog");
    const name = within(form).getByLabelText("Nombre / Razón social");
    expect(name).toHaveAttribute("autoComplete", "off");
    fireEvent.change(name, { target: { value: "Rayo" } });
    fireEvent.click(within(form).getByRole("button", { name: "Crear courier" }));
    await waitFor(() => expect(createCourier).toHaveBeenCalledWith({ name: "Rayo", phone: "", email: "", companyId: "co-1" }));
    expect(await screen.findByRole("tab", { name: "Tarifa que te cobra", selected: true })).toBeInTheDocument();
    expect(getCourierCard).toHaveBeenCalledWith("co-1", "c-new", expect.anything());
  });

  it("abre la ficha del courier que viene en el enlace", async () => {
    (listCourierCards as jest.Mock).mockResolvedValue({ couriers: [moto], capabilities: { canManage: true } });
    (getCourierCard as jest.Mock).mockResolvedValue(moto);
    render(<CourierCardsTable companyId="co-1" initialCourierId="c1" />);
    expect(await screen.findByRole("tab", { name: "Tarifa que te cobra", selected: true })).toBeInTheDocument();
    expect(getCourierCard).toHaveBeenCalledWith("co-1", "c1", expect.anything());
  });

  it("sin permiso no ofrece crear ni desactivar couriers", async () => {
    (listCourierCards as jest.Mock).mockResolvedValue({ couriers: [moto], capabilities: { canManage: false } });
    render(<CourierCardsTable companyId="co-1" />);
    expect(await screen.findByText("Plana S/ 3.00")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nuevo Courier" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Desactivar Moto Juan" })).not.toBeInTheDocument();
  });

  it("un courier inactivo se puede reactivar", async () => {
    const inactive = card({ isActive: false });
    (listCourierCards as jest.Mock)
      .mockResolvedValueOnce({ couriers: [inactive], capabilities: { canManage: true } })
      .mockResolvedValueOnce({ couriers: [moto], capabilities: { canManage: true } });
    (updateCourier as jest.Mock).mockResolvedValue({ id: "c1", isActive: true });
    render(<CourierCardsTable companyId="co-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Reactivar Moto Juan" }));
    await waitFor(() => expect(updateCourier).toHaveBeenCalledWith("c1", { isActive: true }));
    expect(await screen.findByRole("button", { name: "Desactivar Moto Juan" })).toBeInTheDocument();
  });

  it("ir a Zonas desde la ficha abierta no deja la página sin responder (Configuración desmonta la pestaña)", async () => {
    (listCourierCards as jest.Mock).mockResolvedValue({ couriers: [moto], capabilities: { canManage: true } });
    (getCourierCard as jest.Mock).mockResolvedValue(card({ tariff: null, history: [], hasTariff: false }));
    function Page() {
      const [tab, setTab] = useState("couriers");
      return tab === "couriers" ? <CourierCardsTable companyId="co-1" initialCourierId="c1" onGoToZones={() => setTab("zonas")} /> : <p>Zonas</p>;
    }
    render(<Page />);
    fireEvent.click(await screen.findByRole("radio", { name: /Por zonas/ }));
    expect(document.body.style.pointerEvents).toBe("none"); // la ficha (modal) bloquea el resto mientras está abierta
    fireEvent.click(screen.getByRole("button", { name: "Crear o editar zonas →" }));
    expect(await screen.findByText("Zonas")).toBeInTheDocument();
    await waitFor(() => expect(document.body.style.pointerEvents).not.toBe("none"));
  });
});

describe("Columna «Etiqueta» (FEAT-40 F5)", () => {
  // Shalom (c1) tiene variante propia en A4 con 2 campos requeridos; el resto usa la General (10 × 15 cm, sin requeridos).
  const withVariant = templatesResponse({
    despacho: {
      general: defaultTemplate("despacho"),
      variants: [
        shalomVariant({
          courier_id: "c1",
          size: "a4",
          a4_por_hoja: 4,
          config: { ...shalomVariant().config, required: { dest: ["dni", "telefono"] } },
        }),
      ],
    },
  });
  type Props = { labelTemplates?: LabelTemplatesResponse; canEditLabels?: boolean };
  const renderTable = (props: Props & { cards?: ReturnType<typeof card>[] } = {}) => {
    const { cards = [moto], ...rest } = props;
    (listCourierCards as jest.Mock).mockResolvedValue({
      couriers: cards,
      capabilities: { canManage: true },
    });
    (fetchCourierGuides as jest.Mock).mockResolvedValue([]);
    return render(<CourierCardsTable companyId="co-1" {...rest} />);
  };

  it("sin plantillas cargadas (undefined) la tabla no muestra las columnas de etiqueta y el detalle ocupa 7 columnas", async () => {
    renderTable({ canEditLabels: true });
    const row = await screen.findByRole("row", { name: "Moto Juan" });
    expect(screen.queryByRole("columnheader", { name: "Etiqueta" })).toBeNull();
    expect(screen.getAllByRole("columnheader")).toHaveLength(7);
    expect(screen.queryByRole("link", { name: /Configurar etiqueta/ })).toBeNull();
    fireEvent.click(within(row).getByRole("button", { name: "Guías de Moto Juan" }));
    expect(
      await screen.findByText("No hay guías registradas para este courier."),
    ).toBeInTheDocument();
    expect(document.querySelector("td[colspan]")).toHaveAttribute("colspan", "7");
  });

  it("con plantillas, «Etiqueta», «Tamaño» y «Requeridos» van entre «Estado» y «Acciones» (como el mockup)", async () => {
    renderTable({ labelTemplates: withVariant, canEditLabels: true });
    await screen.findByRole("row", { name: "Moto Juan" });
    const names = screen.getAllByRole("columnheader").map((header) => header.textContent);
    expect(names.slice(-5)).toEqual(["Estado", "Etiqueta", "Tamaño", "Requeridos", "Acciones"]);
  });

  it("variante propia con tamaño y requeridos; Configurar etiqueta lleva al editor", async () => {
    renderTable({
      labelTemplates: withVariant,
      canEditLabels: true,
      cards: [card({ id: "c1", name: "Shalom" })],
    });
    const row = await screen.findByRole("row", { name: "Shalom" });
    expect(within(row).getByText("Variante propia")).toBeInTheDocument();
    expect(within(row).getByText("A4 · 4 por hoja")).toBeInTheDocument();
    expect(within(row).getByText("2 campos requeridos")).toBeInTheDocument();
    expect(within(row).getByRole("link", { name: "Configurar etiqueta de Shalom" })).toHaveAttribute(
      "href",
      "/configuracion/etiquetas?tab=despacho&courier=c1",
    );
  });

  it("sin variante: Usa General con el tamaño de la General y «—» sin requeridos; sin permiso no hay botón", async () => {
    renderTable({
      labelTemplates: withVariant,
      canEditLabels: false,
      cards: [card({ id: "c2", name: "Moto Juan" })],
    });
    const row = await screen.findByRole("row", { name: "Moto Juan" });
    expect(within(row).getByText("Usa General")).toBeInTheDocument();
    expect(within(row).getByText("10 × 15 cm")).toBeInTheDocument();
    const cells = within(row).getAllByRole("cell");
    expect(cells[6]).toHaveTextContent(/^Usa General$/);
    expect(cells[7]).toHaveTextContent(/^10 × 15 cm$/);
    expect(cells[8]).toHaveTextContent(/^—$/);
    expect(within(row).queryByRole("link", { name: /Configurar etiqueta/ })).toBeNull();
  });

  it("sin variante el botón también lleva al editor con ese courier", async () => {
    renderTable({
      labelTemplates: withVariant,
      canEditLabels: true,
      cards: [card({ id: "c2", name: "Moto Juan" })],
    });
    const row = await screen.findByRole("row", { name: "Moto Juan" });
    expect(within(row).getByRole("link", { name: "Configurar etiqueta de Moto Juan" })).toHaveAttribute(
      "href",
      "/configuracion/etiquetas?tab=despacho&courier=c2",
    );
  });

  it("cada fila tiene su «Configurar etiqueta de <courier>»", async () => {
    renderTable({
      labelTemplates: withVariant,
      canEditLabels: true,
      cards: [card({ id: "c1", name: "Moto Juan" }), card({ id: "c2", name: "Indriver 1" })],
    });
    const first = await screen.findByRole("row", { name: "Moto Juan" });
    const second = screen.getByRole("row", { name: "Indriver 1" });
    expect(within(first).getByRole("link", { name: "Configurar etiqueta de Moto Juan" })).toHaveAttribute(
      "href",
      "/configuracion/etiquetas?tab=despacho&courier=c1",
    );
    expect(within(second).getByRole("link", { name: "Configurar etiqueta de Indriver 1" })).toHaveAttribute(
      "href",
      "/configuracion/etiquetas?tab=despacho&courier=c2",
    );
    // Cada enlace se distingue de los demás para un lector de pantalla: ninguno se llama solo «Configurar etiqueta».
    expect(
      screen.getAllByRole("link", { name: /Configurar etiqueta/ }).map((link) => link.getAttribute("aria-label")),
    ).toEqual(["Configurar etiqueta de Moto Juan", "Configurar etiqueta de Indriver 1"]);
  });

  it("un courier marketplace no ofrece «Configurar etiqueta»", async () => {
    renderTable({ labelTemplates: withVariant, canEditLabels: true, cards: [moto, market] });
    await screen.findByRole("row", { name: "Moto Juan" });
    // Los marketplace no se listan hasta pedirlo; ya visibles, tampoco tienen enlace a la plantilla de despacho.
    expect(screen.queryByRole("row", { name: "Mercado Libre" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar" }));
    const marketRow = await screen.findByRole("row", { name: "Mercado Libre" });
    expect(within(marketRow).queryByRole("link", { name: /Configurar etiqueta/ })).toBeNull();
    expect(
      within(screen.getByRole("row", { name: "Moto Juan" })).getByRole("link", { name: "Configurar etiqueta de Moto Juan" }),
    ).toBeInTheDocument();
  });

  it("sin variante, los requeridos se cuentan sobre la General (la plantilla efectiva)", async () => {
    const generalWithOne = templatesResponse({
      despacho: {
        general: defaultTemplate("despacho", {
          config: { ...defaultTemplate("despacho").config, required: { dest: ["dni"] } },
        }),
        variants: [],
      },
    });
    renderTable({ labelTemplates: generalWithOne, cards: [card({ id: "c2", name: "Moto Juan" })] });
    const row = await screen.findByRole("row", { name: "Moto Juan" });
    expect(within(row).getByText("Usa General")).toBeInTheDocument();
    expect(within(row).getByText("1 campo requerido")).toBeInTheDocument();
  });

  it("variante sin requeridos muestra «—»", async () => {
    const bare = templatesResponse({
      despacho: {
        general: defaultTemplate("despacho"),
        variants: [shalomVariant({ courier_id: "c1", size: "10x10" })],
      },
    });
    renderTable({ labelTemplates: bare, cards: [card({ id: "c1", name: "Shalom" })] });
    const row = await screen.findByRole("row", { name: "Shalom" });
    const cells = within(row).getAllByRole("cell");
    expect(cells[6]).toHaveTextContent(/^Variante propia$/);
    expect(cells[7]).toHaveTextContent(/^10 × 10 cm$/);
    expect(cells[8]).toHaveTextContent(/^—$/);
  });

  it("courier inactivo: «—» en las tres y sin botón; el detalle expandido ocupa 10 columnas", async () => {
    renderTable({
      labelTemplates: withVariant,
      canEditLabels: true,
      cards: [card({ id: "c1", name: "Shalom", isActive: false })],
    });
    const row = await screen.findByRole("row", { name: "Shalom" });
    expect(within(row).queryByText("Variante propia")).toBeNull();
    expect(within(row).queryByRole("link", { name: /Configurar etiqueta/ })).toBeNull();
    const cells = within(row).getAllByRole("cell");
    expect([cells[6], cells[7], cells[8]].map((cell) => cell.textContent)).toEqual(["—", "—", "—"]);
    fireEvent.click(within(row).getByRole("button", { name: "Guías de Shalom" }));
    expect(
      await screen.findByText("No hay guías registradas para este courier."),
    ).toBeInTheDocument();
    expect(document.querySelector("td[colspan]")).toHaveAttribute("colspan", "10");
  });
});
