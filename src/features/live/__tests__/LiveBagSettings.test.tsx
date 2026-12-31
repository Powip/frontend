import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import LiveConfigPanel from "../LiveConfigPanel";
import type { LiveConfig } from "../types";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

beforeAll(() => {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

const config: LiveConfig = {
  enabled: true,
  allowBuyNow: true,
  allowReservations: true,
  reservationMinutes: 15,
  maxReservedUnits: 5,
  allowAccumulation: false,
  combineShipping: false,
  homeShipping: null,
  agencyShipping: null,
  reminderEnabled: false,
  showBackLink: false,
  allowSellerLive: false,
  closePolicy: "END_OF_DAY",
  liveUrl: "",
  hideSoldOut: true,
  slug: "kunca",
};
const renderConfig = (onSave = jest.fn().mockResolvedValue(true), saved: LiveConfig = config) => {
  render(
    <LiveConfigPanel
      config={saved}
      readiness={{ ready: true, checks: [] }}
      canManage
      busy={false}
      onConsole={jest.fn()}
      onSave={onSave}
    />,
  );
  return onSave;
};
const turnOn = () => fireEvent.click(screen.getByRole("switch", { name: "Juntar compras de varios días en una bolsa" }));
const save = () => fireEvent.click(screen.getAllByRole("button", { name: "Guardar configuración" })[0]);

describe("Configuración: bolsa de clientes que acumulan (punto 18)", () => {
  test("viene apagada y no muestra las opciones", () => {
    renderConfig();
    expect(screen.getByRole("switch", { name: "Juntar compras de varios días en una bolsa" })).not.toBeChecked();
    expect(screen.queryByText("¿Cómo pueden acumular?")).not.toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Separan sin pagar" })).toBeInTheDocument();
  });

  test("al encender muestra formas, plazo, envío y recargo con los valores de fábrica", () => {
    renderConfig();
    turnOn();
    expect(screen.getByText("¿Cómo pueden acumular?")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Pagan cada compra" })).toBeChecked();
    expect(screen.getByRole("switch", { name: "Separan con adelanto" })).toBeChecked();
    expect(screen.getByLabelText("Plazo de la bolsa (días)")).toHaveValue("7");
    expect(screen.getByRole("button", { name: /Con la primera compra/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("switch", { name: "Recargo si la bolsa es grande" })).not.toBeChecked();
    expect(screen.getAllByRole("switch", { name: "Separan sin pagar" })).toHaveLength(1);
  });

  test("guarda solo lo que cambió dentro de bag", async () => {
    const onSave = renderConfig();
    turnOn();
    fireEvent.change(screen.getByLabelText("Plazo de la bolsa (días)"), { target: { value: "14" } });
    fireEvent.click(screen.getByRole("button", { name: /Al cerrar la bolsa/ }));
    save();
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ bag: { enabled: true, days: 14, shipping: "CLOSING" } }));
  });

  test("plazo fuera de 1 a 60 muestra el error y no guarda", () => {
    const onSave = renderConfig();
    turnOn();
    fireEvent.change(screen.getByLabelText("Plazo de la bolsa (días)"), { target: { value: "61" } });
    save();
    expect(screen.getByText("Entre 1 y 60 días.")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  test("adelanto fuera de 10% a 90% muestra el error y no guarda", () => {
    const onSave = renderConfig();
    turnOn();
    fireEvent.change(screen.getByLabelText("Adelanto de"), { target: { value: "95" } });
    save();
    expect(screen.getByText("El adelanto va de 10% a 90%.")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  test("sin ninguna forma de acumular no deja guardar", () => {
    const onSave = renderConfig();
    turnOn();
    fireEvent.click(screen.getByRole("switch", { name: "Pagan cada compra" }));
    fireEvent.click(screen.getByRole("switch", { name: "Separan con adelanto" }));
    save();
    expect(screen.getByText("Activa al menos una forma de acumular.")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  test("recargo sin monto o con menos de 2 prendas no deja guardar", () => {
    const onSave = renderConfig();
    turnOn();
    fireEvent.click(screen.getByRole("switch", { name: "Recargo si la bolsa es grande" }));
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "1" } });
    save();
    expect(screen.getByText("Escribe desde cuántas prendas (2 o más) y el monto.")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  test("recargo válido se manda con el monto como número", async () => {
    const onSave = renderConfig();
    turnOn();
    fireEvent.click(screen.getByRole("switch", { name: "Recargo si la bolsa es grande" }));
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText("Monto del recargo"), { target: { value: "6,5" } });
    save();
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        bag: { enabled: true, surcharge: true, surchargeFrom: 12, surchargeAmount: 6.5 },
      }),
    );
  });

  test("«Separan sin pagar» sigue guardándose como allowAccumulation", async () => {
    const onSave = renderConfig();
    fireEvent.click(screen.getByRole("switch", { name: "Separan sin pagar" }));
    save();
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ allowAccumulation: true }));
  });
});
