import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { csvDownload } from "@/lib/validarPagos";
import { mensajeErrorArchivo, validarPagosService } from "@/services/validarPagosService";
import { ValidarPagosScreen } from "../ValidarPagosScreen";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn(), message: jest.fn(), info: jest.fn() },
}));
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: jest.fn() }));
jest.mock("@/lib/validarPagos", () => ({ ...jest.requireActual("@/lib/validarPagos"), csvDownload: jest.fn() }));
jest.mock("@/services/validarPagosService", () => ({
  ...jest.requireActual("@/services/validarPagosService"),
  validarPagosService: {
    yo: jest.fn(),
    lista: jest.fn(),
    resumen: jest.fn(),
    cuentas: jest.fn(),
    avisos: jest.fn(),
    rendiciones: jest.fn(),
    detalle: jest.fn(),
    exportar: jest.fn(),
  },
}));
const api = jest.mocked(validarPagosService);

const abrir = async (tab: "validados" | "rechazados" = "validados") => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ValidarPagosScreen />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByTestId(`tab-${tab === "validados" ? "aprobado" : "rechazado"}`));
  return screen.findByTestId("btn-exportar");
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useGuiasV23).mockReturnValue(false);
  api.yo.mockResolvedValue({ canValidate: true, isAdmin: false, nombre: "Ana", rol: "Finanzas" });
  api.lista.mockResolvedValue({ items: [], total: 3687, page: 1, pageSize: 50 });
  api.resumen.mockResolvedValue({
    porValidar: { cantidad: 0, total: 0 },
    masAntiguoMinutos: 0,
    umbralMinutos: 240,
    repetidos: 0,
    masDe4h: 0,
    validadosHoy: { cantidad: 0, total: 0 },
    cuentas: [],
  });
  api.cuentas.mockResolvedValue([]);
  api.avisos.mockResolvedValue({ rechazos: [], pendientesViejos: 0, textoPendientesViejos: null });
  api.rendiciones.mockResolvedValue({ items: [], porRendir: [] });
});

describe("Validar pagos › Exportar todos los pagos", () => {
  it("sin fechas pide todo a la pestaña Validados y descarga el .xlsx", async () => {
    const archivo = new Blob(["x"]);
    api.exportar.mockResolvedValue(archivo);
    fireEvent.click(await abrir());
    await waitFor(() => expect(csvDownload).toHaveBeenCalled());
    expect(api.exportar).toHaveBeenCalledWith({ estado: "APROBADO", q: undefined, desde: undefined, hasta: undefined });
    expect(jest.mocked(csvDownload).mock.calls[0][0]).toBe(archivo);
    expect(jest.mocked(csvDownload).mock.calls[0][1]).toMatch(/^pagos-validados-\d{4}-\d{2}-\d{2}\.xlsx$/);
  });

  it("manda la búsqueda y las fechas que se ven en pantalla (también a la lista y al total)", async () => {
    api.exportar.mockResolvedValue(new Blob(["x"]));
    const boton = await abrir();
    fireEvent.change(screen.getByTestId("filtro-desde"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByTestId("filtro-hasta"), { target: { value: "2026-12-28" } });
    fireEvent.change(screen.getByPlaceholderText(/Buscar pedido/), { target: { value: "ana" } });
    await waitFor(() => expect(api.lista).toHaveBeenLastCalledWith(expect.objectContaining({ estado: "APROBADO", q: "ana", desde: "2026-12-01", hasta: "2026-12-28", page: 1 })));
    fireEvent.click(boton);
    await waitFor(() => expect(csvDownload).toHaveBeenCalled());
    expect(api.exportar).toHaveBeenCalledWith({ estado: "APROBADO", q: "ana", desde: "2026-12-01", hasta: "2026-12-28" });
  });

  it("en Rechazados pide el estado RECHAZADO y nombra el archivo «rechazados»", async () => {
    api.exportar.mockResolvedValue(new Blob(["x"]));
    fireEvent.click(await abrir("rechazados"));
    await waitFor(() => expect(csvDownload).toHaveBeenCalled());
    expect(api.exportar).toHaveBeenCalledWith(expect.objectContaining({ estado: "RECHAZADO" }));
    expect(jest.mocked(csvDownload).mock.calls[0][1]).toMatch(/^pagos-rechazados-/);
  });

  it("mientras prepara dice «Preparando…», se bloquea y un segundo clic no pide otro archivo", async () => {
    let terminar: (b: Blob) => void = () => undefined;
    api.exportar.mockReturnValue(new Promise<Blob>((r) => { terminar = r; }));
    const boton = await abrir();
    fireEvent.click(boton);
    await waitFor(() => expect(boton).toBeDisabled());
    expect(boton).toHaveTextContent("Preparando…");
    fireEvent.click(boton);
    expect(api.exportar).toHaveBeenCalledTimes(1);
    await act(async () => { terminar(new Blob(["x"])); });
    await waitFor(() => expect(boton).not.toBeDisabled());
    expect(boton).toHaveTextContent("Exportar");
    expect(csvDownload).toHaveBeenCalledTimes(1);
  });

  it("si no hay pagos avisa y no descarga un archivo vacío", async () => {
    api.exportar.mockResolvedValue(null);
    const boton = await abrir();
    fireEvent.click(boton);
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith("No hay pagos para exportar con estos filtros."));
    expect(csvDownload).not.toHaveBeenCalled();
    await waitFor(() => expect(boton).not.toBeDisabled());
  });

  it("si falla avisa con el mensaje del servidor y deja volver a intentar", async () => {
    const e = { response: { data: new Blob([JSON.stringify({ message: "Hay 400.000 pagos. Acota las fechas e inténtalo de nuevo." })]) } };
    api.exportar.mockRejectedValueOnce(e);
    const boton = await abrir();
    fireEvent.click(boton);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Hay 400.000 pagos. Acota las fechas e inténtalo de nuevo."));
    expect(csvDownload).not.toHaveBeenCalled();
    await waitFor(() => expect(boton).not.toBeDisabled());
  });

  it("si falla sin mensaje usa el texto por defecto", async () => {
    api.exportar.mockRejectedValueOnce(new Error("Network Error"));
    const boton = await abrir();
    fireEvent.click(boton);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo exportar. Inténtalo de nuevo."));
  });

  it("«Limpiar fechas» vuelve a pedir todo sin fechas; «Desde» mayor que «Hasta» avisa", async () => {
    api.exportar.mockResolvedValue(new Blob(["x"]));
    const boton = await abrir();
    fireEvent.change(screen.getByTestId("filtro-desde"), { target: { value: "2026-12-20" } });
    fireEvent.change(screen.getByTestId("filtro-hasta"), { target: { value: "2026-12-10" } });
    expect(screen.getByTestId("aviso-fechas")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("btn-limpiar-fechas"));
    expect(screen.queryByTestId("aviso-fechas")).not.toBeInTheDocument();
    fireEvent.click(boton);
    await waitFor(() => expect(csvDownload).toHaveBeenCalled());
    expect(api.exportar).toHaveBeenCalledWith(expect.objectContaining({ desde: undefined, hasta: undefined }));
  });
});

describe("mensajeErrorArchivo", () => {
  it("en Validados y Rechazados la pantalla crece y se desplaza en móvil (lista, paginación y ficha no se tapan); en escritorio conserva el alto fijo", async () => {
    await abrir("validados");
    const raiz = screen.getByTestId("validar-pagos");
    expect(raiz.className).toContain("min-h-[calc(100vh-64px)]");
    expect(raiz.className).toContain("lg:h-[calc(100vh-64px)]");
    expect(screen.getByTestId("tabla-aprobado").className).toContain("lg:flex-1");
    fireEvent.click(screen.getByTestId("tab-rechazado"));
    await screen.findByTestId("tabla-rechazado");
    expect(screen.getByTestId("validar-pagos").className).toContain("lg:h-[calc(100vh-64px)]");
  });

  it("lee el mensaje de un error que llegó como Blob", async () => {
    expect(await mensajeErrorArchivo({ response: { data: new Blob([JSON.stringify({ message: "Acota las fechas." })]) } }, "x")).toBe("Acota las fechas.");
  });
  it("si el Blob no es JSON o no hay respuesta, usa el texto por defecto", async () => {
    expect(await mensajeErrorArchivo({ response: { data: new Blob(["<html>"]) } }, "por defecto")).toBe("por defecto");
    expect(await mensajeErrorArchivo(new Error("x"), "por defecto")).toBe("por defecto");
  });
  it("si el error no es un Blob, lee el mensaje normal", async () => {
    expect(await mensajeErrorArchivo({ response: { data: { message: "Estado no válido." } } }, "x")).toBe("Estado no válido.");
  });
});
