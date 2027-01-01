import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import axiosAuth from "@/lib/axiosAuth";
import CambiarEstadoModal from "../CambiarEstadoModal";
import { agruparMotivos, notaMarcado, puedeCambiarEstado, type EstadoManualResultado } from "../estadoManual";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { post: jest.fn() } }));
jest.mock("@/lib/api", () => ({ API: { ventas: "https://ventas.test" } }));
jest.mock("@/lib/flowMigration", () => ({ limaToday: () => "2026-12-24" }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const post = jest.mocked(axiosAuth.post);
const result = (extra: Partial<EstadoManualResultado> = {}, resumen: Partial<EstadoManualResultado["resumen"]> = {}): EstadoManualResultado => ({
  cambiados: ["a", "b"], omitidos: [],
  resumen: { deshacibles: 0, sinIngreso: 0, sinConfirmar: { total: 0, couriers: [] }, motorizado: { total: 0, saldo: 0 }, conSaldo: { total: 0, saldo: 0 }, ...resumen },
  ...extra,
});
const open = (ids = ["a", "b"]) => {
  const onClose = jest.fn();
  const onChanged = jest.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CambiarEstadoModal orderIds={ids} onClose={onClose} onChanged={onChanged} />
    </QueryClientProvider>,
  );
  return { onClose, onChanged };
};
const saves = () => post.mock.calls.filter(([, body]) => !(body as { simular?: boolean }).simular).map(([, body]) => body);

beforeEach(() => post.mockReset());

describe("CambiarEstadoModal", () => {
  it("revisa sin cambiar nada y muestra lo que no cambia con su motivo", async () => {
    post.mockResolvedValue({ data: result({ cambiados: ["a"], omitidos: [{ id: "b", orderNumber: "ORD-2", codigo: "X", motivo: "Sin registrar" }] }) });
    open();
    expect(await screen.findByText("1 pedido cambia")).toBeInTheDocument();
    expect(screen.getByText("Sin registrar: ORD-2")).toBeInTheDocument();
    expect(screen.queryByText("Deshacer")).not.toBeInTheDocument();
    expect(saves()).toEqual([]);
    expect(screen.getByRole("button", { name: "Pasar a DESPACHADO (1)" })).toBeEnabled();
  });

  it("para ENTREGADO pide si el motorizado cobró y manda la fecha", async () => {
    post.mockResolvedValue({ data: result({}, { motorizado: { total: 1, saldo: 50 } }) });
    const { onClose, onChanged } = open();
    fireEvent.click(screen.getByRole("radio", { name: /^ENTREGADO/ }));
    expect(await screen.findByText(/1 pedido lo llevó un motorizado y tiene saldo: S\/ 50\.00/)).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Pasar a ENTREGADO (2)" });
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: /^No cobró/ }));
    fireEvent.change(screen.getByLabelText("Fecha de entrega"), { target: { value: "2026-12-30" } });
    expect(await screen.findByText("Elige una fecha que no sea futura.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Fecha de entrega"), { target: { value: "2026-12-22" } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Pasar a ENTREGADO (2)" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Pasar a ENTREGADO (2)" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(saves()).toEqual([{ ids: ["a", "b"], estado: "ENTREGADO", fechaEntrega: "2026-12-22", cobroMotorizado: "no_cobrado" }]);
  });

  it("guarda en partes de 25 y dice cuántos quedaron sin respuesta", async () => {
    const ids = Array.from({ length: 60 }, (_, i) => `o${i}`);
    let part = 0;
    post.mockImplementation(async (_url, body) => {
      const { simular, ids: sent } = body as { simular?: boolean; ids: string[] };
      if (simular) return { data: result({ cambiados: ids }) };
      part += 1;
      if (part === 2) throw new Error("timeout");
      return { data: result({ cambiados: sent }) };
    });
    const { onClose } = open(ids);
    fireEvent.click(await screen.findByRole("button", { name: "Pasar a DESPACHADO (60)" }));
    expect(await screen.findByText(/No hubo respuesta para 25 pedidos/)).toBeInTheDocument();
    expect(screen.getByText("35 pedidos cambiaron.")).toBeInTheDocument();
    expect(saves().map((body) => (body as { ids: string[] }).ids.length)).toEqual([25, 25, 10]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("ofrece deshacer solo si hay pedidos marcados a mano", async () => {
    post.mockResolvedValue({ data: result({}, { deshacibles: 2 }) });
    open();
    fireEvent.click(await screen.findByRole("radio", { name: /^Deshacer/ }));
    expect(await screen.findByRole("button", { name: "Deshacer (2)" })).toBeInTheDocument();
  });

  it("si no puede revisar deja reintentar", async () => {
    post.mockRejectedValueOnce(new Error("503")).mockResolvedValue({ data: result() });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("2 pedidos cambian")).toBeInTheDocument();
  });
});

describe("textos y permisos", () => {
  it("agrupa los motivos y resume más de cuatro pedidos", () => {
    const rows = Array.from({ length: 5 }, (_, i) => ({ id: `${i}`, orderNumber: `ORD-${i}`, codigo: "A", motivo: "Ya entregado" }));
    expect(agruparMotivos(rows)).toEqual([{ motivo: "Ya entregado", pedidos: "5 pedidos" }]);
    expect(agruparMotivos(rows.slice(0, 2))).toEqual([{ motivo: "Ya entregado", pedidos: "ORD-0, ORD-1" }]);
  });
  it("solo el Administrador y Operaciones", () => {
    expect(["Administrador", "OPERACIONES", " admin "].map(puedeCambiarEstado)).toEqual([true, true, true]);
    expect(["VENTAS", null, undefined].map(puedeCambiarEstado)).toEqual([false, false, false]);
  });
  it("la nota dice qué falta confirmar", () => {
    expect(notaMarcado({ estado: "ENTREGADO" }, { shalomStatus: "EN_DESTINO", saldo: 20 }, "Shalom", true))
      .toBe("Marcado a mano. Shalom todavía no confirma la entrega. Falta cobrar S/ 20.00.");
    expect(notaMarcado({ estado: "DESPACHADO" }, { shalomStatus: "PENDIENTE", saldo: 0 }, "Shalom", true)).toContain("24 horas");
    expect(notaMarcado({ estado: "DESPACHADO" }, { saldo: 0 }, "Courier Tony", false)).toBe("Marcado a mano.");
  });
});
