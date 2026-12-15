/**
 * Tests: diálogo «Cambiar» del canal de adquisición de un cliente (FEAT-37 T4-1). Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import type { ChannelOption } from "@/lib/superadmin/types";
import { cambiarCanal } from "@/services/superadminUnitEconomics";
import { CanalDialog } from "../_components/acciones/CanalDialog";

jest.mock("@/services/superadminUnitEconomics", () => ({ cambiarCanal: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const CANALES: ChannelOption[] = [
  { code: "META_ADS", label: "Meta Ads" },
  { code: "GOOGLE_LANDING", label: "Google / Landing" },
  { code: "REFERRAL_PARTNER", label: "Referido / Partner" },
  { code: "OTHER", label: "Otro" },
];

let uuids = 0;
beforeAll(() => {
  // jsdom no trae randomUUID; el navegador sí.
  Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, "0")}` });
});

beforeEach(() => {
  (cambiarCanal as jest.Mock).mockReset().mockResolvedValue({});
  (toast.success as jest.Mock).mockClear();
});

const pintar = (over: Partial<Parameters<typeof CanalDialog>[0]> = {}) => {
  const onClose = jest.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CanalDialog userId="u1" actual={null} partnerCode={null} canales={CANALES} onClose={onClose} {...over} />
    </QueryClientProvider>,
  );
  return onClose;
};

it("guardaElCanal", async () => {
  const onClose = pintar();
  const guardar = screen.getByRole("button", { name: "Guardar" });
  expect(guardar).toBeDisabled();
  fireEvent.click(screen.getByRole("radio", { name: "Meta Ads" }));
  fireEvent.click(guardar);
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(cambiarCanal).toHaveBeenCalledWith("u1", { requestId: expect.any(String), channel: "META_ADS", partnerCode: null });
  expect(toast.success).toHaveBeenCalledWith("Canal guardado");
});

it("muestra los canales de la lista y deja marcado el actual", () => {
  pintar({ actual: "GOOGLE_LANDING" });
  expect(screen.getAllByRole("radio").map((r) => r.closest("label")?.textContent)).toEqual(CANALES.map((c) => c.label));
  expect(screen.getByRole("radio", { name: "Google / Landing" })).toBeChecked();
  // Sin cambios no hay nada que guardar.
  expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
});

it("codigoSoloConReferido", async () => {
  pintar();
  expect(screen.queryByLabelText("Código de partner (opcional)")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("radio", { name: "Referido / Partner" }));
  const campo = screen.getByLabelText("Código de partner (opcional)");
  expect(campo).toHaveAttribute("maxlength", "60");
  fireEvent.change(campo, { target: { value: "  PARTNER-1  " } });
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(cambiarCanal).toHaveBeenCalled());
  expect(cambiarCanal).toHaveBeenCalledWith("u1", { requestId: expect.any(String), channel: "REFERRAL_PARTNER", partnerCode: "PARTNER-1" });
});

it("un código vacío se manda como null", async () => {
  pintar();
  fireEvent.click(screen.getByRole("radio", { name: "Referido / Partner" }));
  fireEvent.change(screen.getByLabelText("Código de partner (opcional)"), { target: { value: "   " } });
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(cambiarCanal).toHaveBeenCalled());
  expect(cambiarCanal).toHaveBeenCalledWith("u1", { requestId: expect.any(String), channel: "REFERRAL_PARTNER", partnerCode: null });
});

it("con otro canal el código escrito antes no viaja", async () => {
  pintar();
  fireEvent.click(screen.getByRole("radio", { name: "Referido / Partner" }));
  fireEvent.change(screen.getByLabelText("Código de partner (opcional)"), { target: { value: "PARTNER-1" } });
  fireEvent.click(screen.getByRole("radio", { name: "Otro" }));
  expect(screen.queryByLabelText("Código de partner (opcional)")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(cambiarCanal).toHaveBeenCalled());
  expect(cambiarCanal).toHaveBeenCalledWith("u1", { requestId: expect.any(String), channel: "OTHER", partnerCode: null });
});

it("con el canal de referidos ya cargado muestra su código y deja cambiarlo", async () => {
  pintar({ actual: "REFERRAL_PARTNER", partnerCode: "PARTNER-1" });
  const campo = screen.getByLabelText("Código de partner (opcional)");
  expect(campo).toHaveValue("PARTNER-1");
  expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
  fireEvent.change(campo, { target: { value: "PARTNER-2" } });
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(cambiarCanal).toHaveBeenCalled());
  expect(cambiarCanal).toHaveBeenCalledWith("u1", { requestId: expect.any(String), channel: "REFERRAL_PARTNER", partnerCode: "PARTNER-2" });
});

it("un rechazo del backend se muestra con su texto y el diálogo sigue abierto", async () => {
  (cambiarCanal as jest.Mock).mockRejectedValue(
    Object.assign(new Error("Request failed"), { response: { status: 422, data: { code: "INVALID_CHANNEL" } } }),
  );
  const onClose = pintar();
  fireEvent.click(screen.getByRole("radio", { name: "Meta Ads" }));
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Elegí un canal de la lista");
  expect(onClose).not.toHaveBeenCalled();
});
