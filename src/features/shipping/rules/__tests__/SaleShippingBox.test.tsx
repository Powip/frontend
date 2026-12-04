import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ComponentProps } from "react";
import type { ShippingQuote } from "../../types";
import SaleShippingBox from "../SaleShippingBox";

type Props = ComponentProps<typeof SaleShippingBox>;

const quote = (patch: Partial<ShippingQuote> = {}): ShippingQuote => ({
  status: "OK",
  charged: 15,
  rule: { kind: "MODO", label: "Todo Provincia → S/ 15.00", scope: "STORE" },
  region: "PROVINCIA",
  zoneId: null,
  couriers: [],
  estimate: { status: "OK", cost: 12, codCommission: 0, source: "TARIFA", label: "Tarifa" },
  ...patch,
});

const base: Props = {
  editing: false,
  canRecalculate: true,
  quoting: true,
  loading: false,
  error: null,
  quote: quote(),
  manual: false,
  amountText: "15",
  charged: 15,
  savedRule: null,
  courierName: "Shalom",
  moneyPrefix: "S/",
  onAmountChange: jest.fn(),
  onBackToQuote: jest.fn(),
  onRecalculate: jest.fn(),
};

function mount(patch: Partial<Props> = {}) {
  const props = { ...base, ...patch };
  return { ...render(<SaleShippingBox {...props} />), props };
}

const input = () => screen.queryByLabelText("Envío cobrado al cliente");

/** FEAT-39 T6 (6.4) — la caja «Envío cobrado al cliente» de Registrar venta. */
describe("SaleShippingBox", () => {
  it("calculando", () => {
    mount({ loading: true, quote: null });
    expect(screen.getByText("Calculando el envío…")).toBeInTheDocument();
    expect(input()).not.toBeInTheDocument();
  });

  it("regla OK: monto grande, la regla y «Cambiar monto» abre el campo", async () => {
    const user = userEvent.setup();
    mount();
    expect(screen.getByText("S/ 15.00")).toBeInTheDocument();
    expect(screen.getByText("Regla: Todo Provincia → S/ 15.00")).toBeInTheDocument();
    expect(input()).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cambiar monto" }));
    expect(input()).toHaveValue("15");
  });

  it("por coordinar: aviso ámbar con el campo ya abierto", () => {
    mount({ quote: quote({ status: "POR_COORDINAR", charged: null, rule: { kind: "MODO", label: "Envío por coordinar", scope: "STORE" } }), amountText: "", charged: 0 });
    expect(screen.getByText("Por coordinar")).toBeInTheDocument();
    expect(screen.getByText("Escribe el monto acordado (0 si es gratis).")).toBeInTheDocument();
    expect(input()).toHaveValue("");
  });

  it("no envío: «No disponible» en rojo; «Cambiar monto» abre el campo", async () => {
    const user = userEvent.setup();
    mount({ quote: quote({ status: "NO_ENVIO", charged: null, rule: { kind: "EXCEPCION_DISTRITO", label: "Excepción de distrito: no hay envío", scope: "STORE" } }), amountText: "", charged: 0 });
    expect(screen.getByRole("alert")).toHaveTextContent("No disponible");
    expect(screen.getByRole("alert")).toHaveTextContent("Excepción de distrito: no hay envío. Elige otro courier o escribe el monto.");
    expect(input()).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cambiar monto" }));
    expect(input()).toBeInTheDocument();
  });

  it("error: «No se pudo calcular el envío» con el campo abierto y vacío", () => {
    mount({ quote: null, error: "No se pudo calcular el envío", amountText: "9", charged: 9 });
    expect(screen.getByText("No se pudo calcular el envío")).toBeInTheDocument();
    expect(screen.getByText("Escribe el monto cobrado al cliente (0 si es gratis).")).toBeInTheDocument();
    // No muestra un monto que no salió de la regla ni lo escribió la vendedora.
    expect(input()).toHaveValue("");
  });

  it("manual: el campo, «Monto manual» y «Volver al calculado (S/ X)»", async () => {
    const user = userEvent.setup();
    const { props } = mount({ manual: true, amountText: "20", charged: 20 });
    expect(input()).toHaveValue("20");
    expect(screen.getByText("Monto manual")).toBeInTheDocument();
    expect(screen.getByText("Costo estimado de Shalom: S/ 12.00 · Margen de envío: S/ 8.00")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Volver al calculado (S/ 15.00)" }));
    expect(props.onBackToQuote).toHaveBeenCalled();
  });

  it("edición: monto guardado, «Regla guardada», «Recalcular» y «Cambiar monto»", async () => {
    const user = userEvent.setup();
    const { props } = mount({ editing: true, quoting: false, quote: null, amountText: "9", charged: 9, savedRule: "Lima S/ 9.00" });
    expect(screen.getByText("S/ 9.00")).toBeInTheDocument();
    expect(screen.getByText("Regla guardada: Lima S/ 9.00")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Recalcular" }));
    expect(props.onRecalculate).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Cambiar monto" }));
    expect(input()).toHaveValue("9");
  });

  it("al dejar el monto manual (p. ej. se recarga el pedido) el campo abierto se cierra", async () => {
    const user = userEvent.setup();
    const props = { ...base, editing: true, quoting: false, quote: null, amountText: "9", charged: 9 };
    const view = render(<SaleShippingBox {...props} />);
    await user.click(screen.getByRole("button", { name: "Cambiar monto" }));
    view.rerender(<SaleShippingBox {...props} manual amountText="15" charged={15} />);
    expect(input()).toHaveValue("15");
    view.rerender(<SaleShippingBox {...props} amountText="15" charged={15} />);
    expect(input()).not.toBeInTheDocument();
    expect(screen.getByText("S/ 15.00")).toBeInTheDocument();
  });

  it("edición sin datos para cotizar: no ofrece «Recalcular»", () => {
    mount({ editing: true, quoting: false, canRecalculate: false, quote: null, charged: 0, amountText: "" });
    expect(screen.getByText("S/ 0.00")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Recalcular" })).not.toBeInTheDocument();
  });

  it("sin cotizar (falta el destino u otra moneda): el campo abierto", () => {
    mount({ quoting: false, quote: null, amountText: "", charged: 0 });
    expect(input()).toBeInTheDocument();
    expect(screen.queryByText(/Calculando/)).not.toBeInTheDocument();
  });

  it("costo y margen solo si la cotización trae el estimado (permiso de costos)", () => {
    const view = mount();
    expect(screen.getByText("Costo estimado de Shalom: S/ 12.00 · Margen de envío: S/ 3.00")).toBeInTheDocument();
    view.unmount();
    mount({ quote: quote({ estimate: undefined }) });
    expect(screen.queryByText(/Costo estimado/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Margen/)).not.toBeInTheDocument();
  });

  it("tarifa por viaje: el costo se calcula al generar la guía", () => {
    mount({ quote: quote({ estimate: { status: "POR_VIAJE", cost: null, codCommission: null, source: null, label: "Se define en la guía" } }) });
    expect(screen.getByText("Costo estimado de Shalom: se calcula al generar la guía · Margen de envío: —")).toBeInTheDocument();
  });

  it("escribir manda el texto; un «0» se conserva al salir del campo", async () => {
    const user = userEvent.setup();
    const changes: string[] = [];
    function Harness() {
      const [text, setText] = useState("");
      return (
        <SaleShippingBox
          {...base}
          quote={null}
          quoting={false}
          manual={text !== ""}
          amountText={text}
          charged={Number(text) || 0}
          onAmountChange={(value) => {
            changes.push(value);
            setText(value);
          }}
        />
      );
    }
    render(<Harness />);
    await user.type(input()!, "0");
    await user.tab();
    expect(input()).toHaveValue("0");
    await user.clear(input()!);
    await user.type(input()!, "12.");
    await user.tab();
    expect(input()).toHaveValue("12");
    await user.type(input()!, "a");
    expect(changes).not.toContain("12a");
  });

  it("V5: el monto escrito y borrado vuelve a lo calculado al salir del campo (vacío no vale)", async () => {
    const user = userEvent.setup();
    const onBackToQuote = jest.fn();
    function Harness({ editing = false }: { editing?: boolean }) {
      const [text, setText] = useState(editing ? "9" : "15");
      const [manual, setManual] = useState(false);
      return (
        <SaleShippingBox
          {...base}
          editing={editing}
          quoting={!editing}
          quote={editing ? null : quote()}
          manual={manual}
          amountText={text}
          charged={Number(text) || 0}
          onAmountChange={(value) => {
            setManual(true);
            setText(value);
          }}
          onBackToQuote={() => {
            onBackToQuote();
            setManual(false);
            setText(editing ? "9" : "15");
          }}
        />
      );
    }
    const view = render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Cambiar monto" }));
    await user.clear(input()!);
    // Mientras se escribe, vacío se deja (no se pisa con el calculado).
    expect(input()).toHaveValue("");
    expect(onBackToQuote).not.toHaveBeenCalled();
    await user.tab();
    expect(onBackToQuote).toHaveBeenCalledTimes(1);
    expect(input()).not.toBeInTheDocument();
    expect(screen.getByText("S/ 15.00")).toBeInTheDocument();
    view.unmount();

    // Edición: vuelve lo guardado.
    render(<Harness editing />);
    await user.click(screen.getByRole("button", { name: "Cambiar monto" }));
    await user.clear(input()!);
    await user.tab();
    expect(onBackToQuote).toHaveBeenCalledTimes(2);
    expect(input()).not.toBeInTheDocument();
    expect(screen.getByText("S/ 9.00")).toBeInTheDocument();
  });

  it("por coordinar o error: borrar el monto deja el campo abierto pidiéndolo", async () => {
    const user = userEvent.setup();
    const { props } = mount({ quote: quote({ status: "POR_COORDINAR", charged: null }), manual: true, amountText: "", charged: 0 });
    await user.click(input()!);
    await user.tab();
    expect(input()).toBeInTheDocument();
    expect(screen.getByText("Escribe el monto acordado (0 si es gratis).")).toBeInTheDocument();
    // La página decide (sin calculado, sigue pidiendo); la caja no inventa un monto.
    expect(props.onAmountChange).not.toHaveBeenCalled();
  });
});
