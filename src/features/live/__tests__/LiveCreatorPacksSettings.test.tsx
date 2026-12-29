import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import LiveCreatorPacksSettings from "../LiveCreatorPacksSettings";
import { updateLiveCreatorPacks } from "../liveService";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("../liveService", () => ({ ...jest.requireActual("../liveService"), updateLiveCreatorPacks: jest.fn() }));

beforeEach(() => jest.resetAllMocks());
const renderIt = (value = { mode: "negocio" as const, maxDiscountPct: 10 }, onSaved = jest.fn(), disabled = false) => {
  render(<LiveCreatorPacksSettings storeId="store" value={value} disabled={disabled} onSaved={onSaved} />);
  return onSaved;
};

test("starts on «Solo el negocio crea» and has nothing to save until something changes", () => {
  renderIt();
  expect(screen.getByRole("button", { name: /Solo el negocio crea/ })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
  expect(screen.queryByLabelText("Descuento máximo (%)")).not.toBeInTheDocument();
});

test("with approval it saves the mode without touching the percentage", async () => {
  (updateLiveCreatorPacks as jest.Mock).mockResolvedValue({ creatorPacks: { mode: "aprobacion", maxDiscountPct: 10 } });
  const onSaved = renderIt();
  fireEvent.click(screen.getByRole("button", { name: /Con aprobación/ }));
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(updateLiveCreatorPacks).toHaveBeenCalledWith("store", { mode: "aprobacion", maxDiscountPct: 10 }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ mode: "aprobacion", maxDiscountPct: 10 }));
});

test("with limits it asks for the maximum discount and refuses an invalid one", async () => {
  (updateLiveCreatorPacks as jest.Mock).mockResolvedValue({ creatorPacks: { mode: "limites", maxDiscountPct: 15 } });
  renderIt();
  fireEvent.click(screen.getByRole("button", { name: /Con límites/ }));
  const input = screen.getByLabelText("Descuento máximo (%)");
  fireEvent.change(input, { target: { value: "95" } });
  expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
  fireEvent.change(input, { target: { value: "10.5" } });
  expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
  fireEvent.change(input, { target: { value: "15" } });
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(updateLiveCreatorPacks).toHaveBeenCalledWith("store", { mode: "limites", maxDiscountPct: 15 }));
});

test("without permission to manage, nothing can be saved", () => {
  renderIt({ mode: "limites", maxDiscountPct: 20 }, jest.fn(), true);
  expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
  expect(screen.getByLabelText("Descuento máximo (%)")).toBeDisabled();
});
