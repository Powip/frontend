/**
 * Tests: pantalla de Dinsides (app/configuracion/integraciones/dinsides/page.tsx)
 *
 * 1. Sin conectar: «Conectar con Dinsides» lleva a la dirección de Dinsides.
 * 2. Quien no es administrador no ve el botón de conectar.
 * 3. Vuelta con `?conexion=error&motivo=…`: muestra el motivo en español simple y limpia la dirección.
 * 4. Conectada: muestra la cuenta y el modo de prueba.
 * 5. Cotiza un envío a un distrito.
 * 6. Revisa (sin crear) y registra un envío con llave de registro.
 * 7. Agencia Shalom: pide los datos de quien recoge y valida la clave de recojo.
 * 8. Errores por campo de Dinsides.
 * 9. Lista: anula avisando si tiene costo.
 * 10. Desconectar pide confirmación.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type React from "react";

jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/services/dinsidesService", () => {
  const actual = jest.requireActual("@/services/dinsidesService");
  return {
    ...actual,
    getDinsidesConnection: jest.fn(),
    refreshDinsidesConnection: jest.fn(),
    startDinsidesConnect: jest.fn(),
    disconnectDinsides: jest.fn(),
    selectDinsidesBrand: jest.fn(),
    getDinsidesAccount: jest.fn(),
    getDinsidesDistricts: jest.fn(),
    getDinsidesAgencies: jest.fn(),
    getDinsidesCancellation: jest.fn(),
    quoteDinsides: jest.fn(),
    validateDinsidesShipment: jest.fn(),
    createDinsidesShipment: jest.fn(),
    listDinsidesShipments: jest.fn(),
    getDinsidesShipment: jest.fn(),
    getDinsidesLabel: jest.fn(),
    cancelDinsidesShipment: jest.fn(),
  };
});
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

import { useAuth } from "@/contexts/AuthContext";
import * as service from "@/services/dinsidesService";
import DinsidesPage from "../page";

const api = service as jest.Mocked<typeof service>;
const mockAuth = useAuth as jest.Mock;

const disconnected: service.DinsidesConnection = {
  connected: false,
  status: "desconectada",
  statusReason: null,
  mode: null,
  clientName: null,
  brands: [],
  selectedBrand: null,
  connectedAt: null,
  lastUsedAt: null,
};
const activeConnection: service.DinsidesConnection = {
  ...disconnected,
  connected: true,
  status: "activa",
  mode: "test",
  clientName: "Tienda Prueba Powip",
  brands: [{ alias: "M-AB12", nombre: "Marca Prueba", puede_escribir: true }],
  selectedBrand: "M-AB12",
  connectedAt: "2026-12-04T15:00:00.000Z",
};
const account = service.normalizeDinsidesAccount({
  modo: "test",
  cliente: { nombre: "Tienda Prueba Powip" },
  marcas: [
    {
      alias: "M-AB12",
      nombre: "Marca Prueba",
      puede_escribir: true,
      direcciones_recojo: [
        {
          alias: "D-001",
          nombre: "Almacén",
          linea: "Av. Uno 123",
          distrito: "Surquillo",
          predeterminada: true,
          tiene_cobertura: true,
        },
      ],
      turnos: [{ codigo: "manana", nombre: "Mañana", hora_corte: "10:00" }],
    },
  ],
  servicios: [
    { codigo: "entrega", nombre: "Entrega" },
    { codigo: "agencia", nombre: "Agencia" },
  ],
  tamanos: [
    { codigo: "estandar", nombre: "Estándar" },
    { codigo: "a4", nombre: "A4" },
  ],
  metodos_pago: [
    { codigo: "efectivo", nombre: "Efectivo" },
    { codigo: "yape_plin", nombre: "Yape / Plin" },
  ],
});
const districts: service.DinsidesDistrict[] = [
  { name: "Miraflores", hasCoverage: true },
  { name: "Ancón", hasCoverage: false },
];
const registeredRow: service.DinsidesShipmentRow = {
  trackingCode: "TEST-1001",
  brand: "M-AB12",
  externalReference: "P-1",
  orderId: null,
  status: "registrado",
  statusAt: null,
  serviceType: "entrega",
  size: "estandar",
  shippingDate: "2026-12-05",
  shift: null,
  recipientName: "María López",
  recipientPhone: "987654321",
  recipientDistrict: "Miraflores",
  paymentMethod: "efectivo",
  collectAmount: 95,
  shippingCost: 12,
  agencyNumber: null,
  cancelReason: null,
  mode: "test",
  source: "powip",
  createdAt: null,
};

const axiosError = (status: number, data: unknown) =>
  Object.assign(new Error("fail"), { isAxiosError: true, response: { status, data, headers: {} } });

const signIn = (role = "ADMINISTRADOR") =>
  mockAuth.mockReturnValue({
    auth: { company: { id: "c1" }, accessToken: "t", user: { id: "u1", role, permissions: [] } },
  });

const renderActive = async () => {
  api.getDinsidesConnection.mockResolvedValue(activeConnection);
  render(<DinsidesPage />);
  await screen.findByText("Cotizar un envío");
};

const byId = (id: string) => document.getElementById(id) as HTMLElement;

beforeEach(() => {
  jest.clearAllMocks();
  window.history.replaceState(null, "", "/configuracion/integraciones/dinsides");
  signIn();
  api.getDinsidesConnection.mockResolvedValue(disconnected);
  api.getDinsidesAccount.mockResolvedValue(account);
  api.getDinsidesDistricts.mockResolvedValue(districts);
  api.listDinsidesShipments.mockResolvedValue({ items: [], total: 0, page: 1, perPage: 10 });
});

describe("Dinsides · conexión", () => {
  it("sin conectar: el botón lleva a Dinsides", async () => {
    api.startDinsidesConnect.mockReturnValue(new Promise(() => undefined));
    render(<DinsidesPage />);
    const button = await screen.findByRole("button", { name: "Conectar con Dinsides" });
    expect(screen.getByText("Sin conectar")).toBeInTheDocument();
    expect(screen.queryByText("Registrar un envío")).not.toBeInTheDocument();
    await userEvent.click(button);
    expect(api.startDinsidesConnect).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("button", { name: "Abriendo Dinsides…" })).toBeDisabled();
  });

  it("quien no es administrador no puede conectar", async () => {
    signIn("Vendedor");
    render(<DinsidesPage />);
    expect(await screen.findByText(/Solo un administrador de la empresa/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Conectar con Dinsides" })).not.toBeInTheDocument();
  });

  it.each([
    ["permiso_denegado", /No diste el permiso en Dinsides/],
    ["emisor_invalido", /La respuesta no vino de Dinsides/],
    ["otro", /Dinsides no pudo completar la conexión/],
  ])("explica el motivo %s al volver de Dinsides", async (motivo, text) => {
    window.history.replaceState(
      null,
      "",
      `/configuracion/integraciones/dinsides?conexion=error&motivo=${motivo}`,
    );
    render(<DinsidesPage />);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("conectada: muestra la cuenta y el modo de prueba", async () => {
    window.history.replaceState(null, "", "/configuracion/integraciones/dinsides?conexion=ok");
    await renderActive();
    expect(screen.getByText("Tu tienda quedó conectada con Dinsides.")).toBeInTheDocument();
    expect(screen.getByText("Modo de prueba")).toBeInTheDocument();
    expect(screen.getByTestId("dins-account")).toHaveTextContent("Tienda Prueba Powip");
    expect(screen.getByTestId("dins-account")).toHaveTextContent("Marca Prueba");
  });

  it("conexión caída: pide volver a conectar sin cargar la cuenta", async () => {
    api.getDinsidesConnection.mockResolvedValue({
      ...disconnected,
      statusReason: "token_revocado",
    });
    render(<DinsidesPage />);
    expect(await screen.findByText("Volver a conectar")).toBeInTheDocument();
    expect(screen.getByText(/Dinsides ya no reconoce la conexión/)).toBeInTheDocument();
    expect(api.getDinsidesAccount).not.toHaveBeenCalled();
  });

  it("desconectar pide confirmación", async () => {
    api.disconnectDinsides.mockResolvedValue(disconnected);
    await renderActive();
    await userEvent.click(screen.getByRole("button", { name: "Desconectar" }));
    expect(api.disconnectDinsides).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Desconectar" }));
    await waitFor(() => expect(api.disconnectDinsides).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByRole("button", { name: "Conectar con Dinsides" }),
    ).toBeInTheDocument();
  });
});

describe("Dinsides · cotizar y registrar", () => {
  it("cotiza un envío a un distrito (los sin cobertura no se pueden elegir)", async () => {
    api.quoteDinsides.mockResolvedValue(12);
    await renderActive();
    expect(
      within(byId("dins-quote-district")).getByRole("option", { name: "Ancón (sin cobertura)" }),
    ).toBeDisabled();
    await userEvent.selectOptions(byId("dins-quote-district"), "Miraflores");
    await userEvent.click(screen.getByRole("button", { name: "Cotizar" }));
    expect(api.quoteDinsides).toHaveBeenCalledWith({
      servicio: "entrega",
      tamano: "estandar",
      direccion: { distrito: "Miraflores" },
    });
    expect(await screen.findByTestId("dins-quote-result")).toHaveTextContent("S/ 12.00");
  });

  const fillDelivery = async () => {
    await userEvent.type(byId("dins-name"), "María López");
    await userEvent.type(byId("dins-phone"), "987654321");
    await userEvent.selectOptions(byId("dins-district"), "Miraflores");
    await userEvent.type(byId("dins-address"), "Av. Larco 450");
    await userEvent.type(byId("dins-content"), "Polo");
    // Si se cobra o no, lo elige la persona: nunca viene puesto.
    expect(screen.getByRole("button", { name: "Revisar envío" })).toBeDisabled();
    await userEvent.selectOptions(byId("dins-payment"), "no_cobrar");
  };

  it("revisa sin crear y luego registra con llave de registro", async () => {
    api.validateDinsidesShipment.mockResolvedValue({
      dryRun: true,
      replayed: false,
      shipment: { valido: true, precio: { monto: 12, moneda: "PEN" } },
    });
    api.createDinsidesShipment.mockResolvedValue({
      dryRun: false,
      replayed: false,
      shipment: { codigo: "TEST-1001" },
    });
    await renderActive();
    await fillDelivery();
    await userEvent.click(screen.getByRole("button", { name: "Revisar envío" }));

    expect(await screen.findByTestId("dins-review-price")).toHaveTextContent("S/ 12.00");
    const input = api.validateDinsidesShipment.mock.calls[0][0];
    expect(input).toMatchObject({
      marca: "M-AB12",
      servicio: "entrega",
      nombre: "María López",
      telefono: "987654321",
      direccion: { distrito: "Miraflores", linea: "Av. Larco 450" },
      metodoCobro: "no_cobrar",
    });
    expect(api.createDinsidesShipment).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Registrar envío" }));
    expect(await screen.findByTestId("dins-created")).toHaveTextContent("TEST-1001");
    const [created, key] = api.createDinsidesShipment.mock.calls[0];
    expect(created).toMatchObject({ servicio: "entrega", nombre: "María López" });
    expect(key).toEqual(expect.any(String));
    expect(key.length).toBeGreaterThan(8);
  });

  it("muestra los errores por campo de Dinsides", async () => {
    api.validateDinsidesShipment.mockRejectedValue(
      axiosError(422, {
        code: "VALIDACION",
        message: "Revisa los datos del envío.",
        fields: [
          {
            campo: "destinatario.telefono",
            codigo: "FORMATO",
            mensaje: "El teléfono no es válido.",
          },
        ],
      }),
    );
    await renderActive();
    await fillDelivery();
    await userEvent.click(screen.getByRole("button", { name: "Revisar envío" }));
    expect(await screen.findByTestId("dins-field-errors")).toHaveTextContent(
      "El teléfono no es válido.",
    );
  });

  it("no deja enviar un domingo y lo explica", async () => {
    await renderActive();
    await fillDelivery();
    fireEvent.change(byId("dins-date"), { target: { value: "2027-01-03" } });
    expect(screen.getByText(/no trabaja los domingos/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Revisar envío" })).toBeDisabled();
  });

  it("envío igual a otro: muestra cuál y solo se repite si la persona lo confirma", async () => {
    api.validateDinsidesShipment
      .mockRejectedValueOnce(
        axiosError(409, {
          code: "ENVIO_DUPLICADO",
          message: "Dinsides ve un envío igual.",
          existingTrackingCode: "AAA111",
        }),
      )
      .mockResolvedValueOnce({
        dryRun: true,
        replayed: false,
        shipment: { precio: { monto: 12 }, avisos: ["Dinsides confirma el flete."] },
      });
    await renderActive();
    await fillDelivery();
    await userEvent.click(screen.getByRole("button", { name: "Revisar envío" }));
    expect(await screen.findByText("AAA111")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("dins-allow-duplicate"));
    expect(await screen.findByTestId("dins-notices")).toHaveTextContent("confirma el flete");
    const calls = api.validateDinsidesShipment.mock.calls;
    expect(calls[0][0].permitirDuplicado).toBeUndefined();
    expect(calls[1][0].permitirDuplicado).toBe(true);
  });

  it("agencia Shalom: pide quién recoge y rechaza una clave fácil", async () => {
    api.getDinsidesAgencies.mockResolvedValue([
      {
        number: 101,
        name: "Shalom Arequipa Centro",
        department: "AREQUIPA",
        province: "AREQUIPA",
        address: "Calle 1",
        schedule: null,
      },
      {
        number: 202,
        name: "Shalom Cusco",
        department: "CUSCO",
        province: "CUSCO",
        address: "Calle 2",
        schedule: null,
      },
    ]);
    api.validateDinsidesShipment.mockResolvedValue({
      dryRun: true,
      replayed: false,
      shipment: { valido: true, precio: { monto: 18 } },
    });
    await renderActive();
    await userEvent.selectOptions(byId("dins-service"), "agencia");
    expect(await screen.findByTestId("dins-agency")).toBeInTheDocument();
    await waitFor(() => expect(api.getDinsidesAgencies).toHaveBeenCalled());

    await userEvent.type(byId("dins-name"), "María López");
    await userEvent.type(byId("dins-phone"), "987654321");
    await userEvent.type(byId("dins-content"), "Polo");
    await userEvent.selectOptions(byId("dins-department"), "AREQUIPA");
    await userEvent.selectOptions(byId("dins-agency-select"), "101");
    await userEvent.type(byId("dins-doc"), "12345678");
    await userEvent.type(byId("dins-names"), "María");
    await userEvent.type(byId("dins-last1"), "López");
    await userEvent.type(byId("dins-last2"), "Ruiz");

    await userEvent.type(byId("dins-key"), "1234");
    expect(screen.getByText("No uses números seguidos (como 1234).")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Revisar envío" })).toBeDisabled();

    await userEvent.clear(byId("dins-key"));
    await userEvent.type(byId("dins-key"), "4719");
    await userEvent.click(screen.getByRole("button", { name: "Revisar envío" }));
    await screen.findByTestId("dins-review-price");
    const input = api.validateDinsidesShipment.mock.calls[0][0];
    expect(input).toMatchObject({
      servicio: "agencia",
      documento: "12345678",
      metodoCobro: "no_cobrar",
      agencia: {
        agenciaDestino: 101,
        tipoDocumento: "dni",
        nombres: "María",
        apellidoPaterno: "López",
        apellidoMaterno: "Ruiz",
        claveRecojo: "4719",
      },
    });
    expect(input.direccion).toBeUndefined();
  });
});

describe("Dinsides · envíos", () => {
  const openCancel = async (
    cancellation: Partial<service.DinsidesCancellation>,
    row: Partial<service.DinsidesShipmentRow> = {},
  ) => {
    api.listDinsidesShipments.mockResolvedValue({
      items: [{ ...registeredRow, ...row }],
      total: 1,
      page: 1,
      perPage: 10,
    });
    api.getDinsidesCancellation.mockResolvedValue({
      trackingCode: "TEST-1001",
      cancellable: true,
      charged: false,
      requiresNote: false,
      minNoteLength: 5,
      reason: null,
      ...cancellation,
    });
    api.cancelDinsidesShipment.mockResolvedValue({ codigo: "TEST-1001", estado: "anulado" });
    await renderActive();
    const line = await screen.findByTestId("dins-row-TEST-1001");
    await userEvent.click(within(line).getByRole("button", { name: "Anular" }));
    return screen.findByRole("dialog");
  };

  it("anula sin costo: lo dice y no pide nota", async () => {
    const dialog = await openCancel({});
    expect(await within(dialog).findByTestId("dins-cancel-free")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Anular envío" }));
    await waitFor(() =>
      expect(api.cancelDinsidesShipment).toHaveBeenCalledWith("TEST-1001", undefined),
    );
  });

  it("anular con costo: avisa del cobro y exige la nota", async () => {
    const dialog = await openCancel({ charged: true, requiresNote: true });
    expect(await within(dialog).findByTestId("dins-cancel-charged")).toHaveTextContent(
      "te va a cobrar",
    );
    const button = within(dialog).getByRole("button", { name: "Anular y aceptar el cobro" });
    expect(button).toBeDisabled();
    await userEvent.type(byId("dins-cancel-note"), "abc");
    expect(button).toBeDisabled();
    await userEvent.type(byId("dins-cancel-note"), " el cliente canceló");
    await userEvent.click(button);
    await waitFor(() =>
      expect(api.cancelDinsidesShipment).toHaveBeenCalledWith(
        "TEST-1001",
        "abc el cliente canceló",
      ),
    );
  });

  it("si ya no se puede anular dice por qué; la venta anulada en Powip se avisa en la lista", async () => {
    const dialog = await openCancel(
      { cancellable: false, reason: "Ya fue recogido." },
      { saleVoided: true },
    );
    expect(await within(dialog).findByTestId("dins-cancel-blocked")).toHaveTextContent(
      "Ya fue recogido.",
    );
    expect(within(dialog).getByRole("button", { name: "Anular envío" })).toBeDisabled();
    expect(screen.getByTestId("dins-sale-voided-TEST-1001")).toHaveTextContent("sigue vigente");
  });
});
