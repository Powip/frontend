import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useAuth } from "@/contexts/AuthContext";
import { TrackingBrandSettings } from "../TrackingBrandSettings";
import { contrastRatio, previewPalette, readableOn } from "../trackingBrandLook";
import type { TrackingBrandView } from "../trackingBrandService";
import * as service from "../trackingBrandService";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/components/header/HeaderConfig", () => ({ HeaderConfig: () => null }));
jest.mock("../trackingBrandService", () => ({
  ...jest.requireActual("../trackingBrandService"),
  getTrackingBrand: jest.fn(),
  saveTrackingBrandAppearance: jest.fn(),
  uploadTrackingBrandLogo: jest.fn(),
  removeTrackingBrandLogo: jest.fn(),
  setTrackingBrandDomain: jest.fn(),
  checkTrackingBrandDomain: jest.fn(),
  removeTrackingBrandDomain: jest.fn(),
}));

const empty: TrackingBrandView = {
  appearance: { logoUrl: null },
  domain: null,
  domainMode: "simulado",
};
const pending: TrackingBrandView = {
  ...empty,
  domain: {
    name: "rastreo.tienda-demo.com",
    status: "PENDING",
    message: "Todavía no vemos el registro DNS.",
    record: {
      type: "CNAME",
      name: "rastreo",
      value: "cname.ejemplo-hosting.test",
      zone: "tienda-demo.com",
      fullName: "rastreo.tienda-demo.com",
    },
    verification: [],
    checkedAt: "2026-12-07T15:00:00.000Z",
  },
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useAuth).mockReturnValue({
    auth: { company: { name: "Tienda Demo" }, user: {} },
  } as unknown as ReturnType<typeof useAuth>);
});

describe("Marca del rastreo (Configuración)", () => {
  it("guarda fondo, color y nombre; la vista previa usa el nombre de la empresa si está vacío", async () => {
    jest.mocked(service.getTrackingBrand).mockResolvedValue(empty);
    jest.mocked(service.saveTrackingBrandAppearance).mockResolvedValue({
      ...empty,
      appearance: { theme: "light", color: "#027778", displayName: "Mi Marca", logoUrl: null },
    });
    render(<TrackingBrandSettings />);
    expect(await screen.findByText("Tienda Demo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar diseño" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Claro/ }));
    fireEvent.click(screen.getByRole("button", { name: "Teal" }));
    fireEvent.change(screen.getByLabelText("Nombre que ve el cliente"), {
      target: { value: "Mi Marca" },
    });
    expect(screen.getByText("● Cambios sin guardar")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Guardar diseño" }));

    await waitFor(() =>
      expect(service.saveTrackingBrandAppearance).toHaveBeenCalledWith({
        theme: "light",
        color: "#027778",
        displayName: "Mi Marca",
      }),
    );
    await waitFor(() =>
      expect(screen.queryByText("● Cambios sin guardar")).not.toBeInTheDocument(),
    );
  });

  it("rechaza un logo que no es imagen sin llamar al servidor", async () => {
    jest.mocked(service.getTrackingBrand).mockResolvedValue(empty);
    render(<TrackingBrandSettings />);
    const input = await screen.findByLabelText("Subir logo");
    fireEvent.change(input, {
      target: { files: [new File(["x"], "a.pdf", { type: "application/pdf" })] },
    });
    expect(await screen.findByText("El logo debe ser PNG, JPG, WebP o SVG.")).toBeInTheDocument();
    expect(service.uploadTrackingBrandLogo).not.toHaveBeenCalled();
  });

  it("conecta un dominio y muestra el registro DNS exacto con su estado", async () => {
    jest.mocked(service.getTrackingBrand).mockResolvedValue(empty);
    jest.mocked(service.setTrackingBrandDomain).mockResolvedValue(pending);
    render(<TrackingBrandSettings />);
    const input = await screen.findByLabelText("Dirección que quieres usar");
    fireEvent.change(input, { target: { value: "tienda" } });
    fireEvent.click(screen.getByRole("button", { name: "Conectar dominio" }));
    expect(
      await screen.findByText("Usa un subdominio de tu web, por ejemplo rastreo.tutienda.com."),
    ).toBeInTheDocument();
    expect(service.setTrackingBrandDomain).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "rastreo.tienda-demo.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Conectar dominio" }));
    expect(await screen.findByText("Pendiente")).toBeInTheDocument();
    expect(screen.getByText("CNAME")).toBeInTheDocument();
    expect(screen.getByText("rastreo")).toBeInTheDocument();
    expect(screen.getByText("cname.ejemplo-hosting.test")).toBeInTheDocument();
    expect(screen.getByText(/Modo de prueba/)).toBeInTheDocument();
  });

  it("revisar cambia el estado a conectado y quitar vuelve al formulario", async () => {
    jest.mocked(service.getTrackingBrand).mockResolvedValue(pending);
    jest.mocked(service.checkTrackingBrandDomain).mockResolvedValue({
      ...pending,
      domain: {
        ...(pending.domain as NonNullable<TrackingBrandView["domain"]>),
        status: "CONNECTED",
        message: null,
      },
    });
    jest.mocked(service.removeTrackingBrandDomain).mockResolvedValue(empty);
    render(<TrackingBrandSettings />);
    fireEvent.click(await screen.findByRole("button", { name: "Revisar ahora" }));
    expect(await screen.findByText("Conectado")).toBeInTheDocument();
    expect(screen.queryByText("CNAME")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Quitar dominio" }));
    expect(await screen.findByLabelText("Dirección que quieres usar")).toBeInTheDocument();
  });

  it("sin hosting configurado (apagado) no ofrece conectar dominio", async () => {
    jest.mocked(service.getTrackingBrand).mockResolvedValue({ ...empty, domainMode: "apagado" });
    render(<TrackingBrandSettings />);
    expect(await screen.findByText(/Todavía no puedes conectar tu propio dominio/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Dirección que quieres usar")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Conectar dominio" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Modo de prueba/)).not.toBeInTheDocument();
  });

  it("muestra el error del servidor si el dominio ya es de otra empresa", async () => {
    jest.mocked(service.getTrackingBrand).mockResolvedValue(empty);
    jest.mocked(service.setTrackingBrandDomain).mockRejectedValue({
      isAxiosError: true,
      response: { status: 409, data: { message: "Ese dominio ya lo usa otra empresa en Powip." } },
    });
    render(<TrackingBrandSettings />);
    fireEvent.change(await screen.findByLabelText("Dirección que quieres usar"), {
      target: { value: "rastreo.otra.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Conectar dominio" }));
    expect(
      await screen.findByText("Ese dominio ya lo usa otra empresa en Powip."),
    ).toBeInTheDocument();
  });
});

describe("colores de la vista previa", () => {
  it.each(["#facc15", "#ffffff", "#000033", "#4c2fb5"])(
    "el texto de acento se lee en los dos fondos (%s)",
    (color) => {
      for (const theme of ["dark", "light"] as const) {
        const palette = previewPalette({ theme, color, displayName: "" });
        expect(contrastRatio(palette.accentText, palette.card)).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrastRatio(readableOn(color, "#ffffff"), "#ffffff")).toBeGreaterThanOrEqual(4.5);
    },
  );
});
