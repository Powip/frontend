/**
 * Tests: WizybotPage (app/configuracion/integraciones/wizybot/page.tsx) — FEAT-38 T1.
 *
 * Comportamiento verificado:
 * 1. Sin conexión → "Sin conexión" y el texto para pedir que se habilite.
 * 2. `pending_consent` + admin → texto de autorización con la tienda y de qué pedidos se comparten todos los datos (según
 *    el alcance de lectura: «estos datos de todos los pedidos de la tienda» o «estos datos de los pedidos que cierre
 *    Wizybot en la tienda», antes de «nombre y teléfono»), checkbox y "Autorizar y conectar"
 *    desactivado hasta marcarlo; al confirmar manda `acceptConsent(id, '2026-12-v2-<alcance>')`, avisa y vuelve a pedir
 *    la lista.
 * 2b. Un 409 al autorizar (el texto cambió con la página abierta): aviso con el mensaje del backend, la casilla vuelve a
 *    quedar desmarcada (no se acepta el texto nuevo con un clic sin leerlo) y se vuelve a pedir la lista. Si la lista
 *    recargada trae otro alcance, la casilla también arranca desmarcada.
 * 3. `pending_consent` + no admin → solo el aviso; sin checkbox ni botón.
 * 4. `active` → "Conectado ●", tienda, "Autorizada el …" (y "por ti" solo si autorizó quien tiene la sesión; nunca el
 *    uuid), qué pedidos puede ver Wizybot y claves.
 * 4b. "Desconectar Wizybot" (solo admin) con confirmación antes de llamar a `disconnectMyConnection`, en cualquier
 *    estado que no sea desconectada: pendiente, activa y suspendida (el texto de consentimiento promete que se puede
 *    desconectar cuando se quiera). Quien no es admin no lo ve en ningún estado.
 * 5. Claves: solo las activas y solo `prefix…last4` con su último uso; nada más de la clave (nombre, id, scopes).
 * 6. `suspended` → "Suspendida por Powip"; sin autorizar ni claves, pero el admin puede desconectar.
 * 7. Un bloque por conexión (una por tienda).
 * 8. Un error del backend que no es 409 se muestra como toast con su mensaje en español y no recarga la lista.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { toast } from "sonner";
import WizybotPage from "@/app/configuracion/integraciones/wizybot/page";
import { useAuth } from "@/contexts/AuthContext";
import { MY_PARTNER_CONNECTIONS_KEY } from "@/hooks/usePartnerConnections";
import {
  acceptConsent,
  disconnectMyConnection,
  listMyConnections,
  type PartnerApiKey,
  type PartnerConnection,
} from "@/services/partnerConnectionsService";

jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/services/partnerConnectionsService", () => ({
  ...jest.requireActual("@/services/partnerConnectionsService"),
  listMyConnections: jest.fn(),
  acceptConsent: jest.fn(),
  disconnectMyConnection: jest.fn(),
}));

const useAuthMock = useAuth as jest.Mock;
const listMock = listMyConnections as jest.Mock;
const acceptMock = acceptConsent as jest.Mock;
const disconnectMock = disconnectMyConnection as jest.Mock;

const USER_ID = "7c1f0c52-0000-4000-8000-00000000aaaa";
const OTRO_USUARIO_ID = "9d2e1d63-0000-4000-8000-00000000bbbb";

function sesion(role: string) {
  useAuthMock.mockReturnValue({
    auth: { accessToken: "token", user: { id: USER_ID, role, permissions: [] }, company: { id: "company-1" } },
  });
}

function clave(parcial: Partial<PartnerApiKey> = {}): PartnerApiKey {
  return {
    id: "key-id-1",
    name: "Clave del bot de ventas",
    prefix: "pwp_live_AbCd",
    last4: "wXyZ",
    scopes: ["orders:read", "orders:write"],
    status: "active",
    createdAt: "2026-12-01T10:00:00.000Z",
    lastUsedAt: null,
    revokedAt: null,
    ...parcial,
  };
}

function conexion(parcial: Partial<PartnerConnection> = {}): PartnerConnection {
  return {
    id: "c1",
    companyId: "company-1",
    partner: "wizybot",
    partnerLabel: "Wizybot",
    storeId: "store-1",
    storeName: "Tienda Lima",
    status: "pending_consent",
    readScope: "partner_orders",
    consent: null,
    createdAt: "2026-12-01T10:00:00.000Z",
    keys: [],
    ...parcial,
  };
}

function activa(parcial: Partial<PartnerConnection> = {}): PartnerConnection {
  return conexion({
    status: "active",
    consent: { version: "2026-12-v2-partner_orders", acceptedBy: USER_ID, acceptedAt: "2026-12-03T15:21:00.000Z" },
    keys: [clave()],
    ...parcial,
  });
}

function renderPage() {
  // El hook reintenta una vez por su cuenta (`retrySuperadmin`): sin espera entre intentos, el error sale enseguida.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <WizybotPage />
      </QueryClientProvider>,
    ),
  };
}

/** El texto que lee el comerciante: igual para los dos alcances salvo de qué pedidos se comparten todos los datos. */
const textoConsentimiento = (pedidos: string) =>
  `Autorizo a Powip a compartir con Wizybot estos datos ${pedidos}: nombre y teléfono del cliente, dirección de entrega, productos y montos, y estado y seguimiento. Wizybot los usa para informar a mis clientes. Puedo desconectar Wizybot cuando quiera.`;

const TEXTO_CONSENTIMIENTO = {
  partner_orders: textoConsentimiento("de los pedidos que cierre Wizybot en la tienda Tienda Lima"),
  all_store_orders: textoConsentimiento("de todos los pedidos de la tienda Tienda Lima"),
} as const;

beforeEach(() => {
  jest.clearAllMocks();
  sesion("ADMIN");
  listMock.mockResolvedValue([]);
});

describe("Wizybot: sin conexión", () => {
  it("avisa que no hay conexión y cómo pedirla", async () => {
    renderPage();

    expect(await screen.findByText("Sin conexión")).toBeInTheDocument();
    expect(screen.getByText("Para conectar Wizybot, escríbenos y lo habilitamos para tu tienda.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("no muestra 'Sin conexión' mientras carga ni cuando la lista falla", async () => {
    listMock.mockRejectedValue(new Error("boom"));
    renderPage();

    expect(await screen.findByText("No se pudo cargar la conexión con Wizybot.")).toBeInTheDocument();
    expect(screen.queryByText("Sin conexión")).not.toBeInTheDocument();
  });
});

describe("Wizybot: pendiente de autorización", () => {
  it("un admin lee el texto, y el botón está desactivado hasta marcar el checkbox", async () => {
    const user = userEvent.setup();
    listMock.mockResolvedValue([conexion()]);
    renderPage();

    expect(await screen.findByText(TEXTO_CONSENTIMIENTO.partner_orders)).toBeInTheDocument();
    const boton = screen.getByRole("button", { name: "Autorizar y conectar" });
    expect(boton).toBeDisabled();

    await user.click(screen.getByRole("checkbox"));
    expect(boton).toBeEnabled();

    await user.click(screen.getByRole("checkbox"));
    expect(boton).toBeDisabled();
    expect(acceptMock).not.toHaveBeenCalled();
  });

  it("al autorizar manda la versión del texto, avisa y vuelve a pedir la lista", async () => {
    const user = userEvent.setup();
    listMock.mockResolvedValueOnce([conexion()]).mockResolvedValue([activa()]);
    acceptMock.mockResolvedValue(activa());
    renderPage();

    await user.click(await screen.findByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Autorizar y conectar" }));

    await waitFor(() => expect(acceptMock).toHaveBeenCalledWith("c1", "2026-12-v2-partner_orders"));
    expect(acceptMock).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Wizybot conectado"));
    expect(await screen.findByText("Conectado ●")).toBeInTheDocument();
    expect(listMock).toHaveBeenCalledTimes(2);
  });

  it("con all_store_orders el texto dice «estos datos de todos los pedidos de la tienda» y al autorizar manda '2026-12-v2-all_store_orders'", async () => {
    const user = userEvent.setup();
    listMock.mockResolvedValueOnce([conexion({ readScope: "all_store_orders" })]).mockResolvedValue([activa({ readScope: "all_store_orders" })]);
    acceptMock.mockResolvedValue(activa({ readScope: "all_store_orders" }));
    renderPage();

    expect(await screen.findByText(TEXTO_CONSENTIMIENTO.all_store_orders)).toBeInTheDocument();
    // Los datos cuelgan del alcance: «estos datos de todos los pedidos de la tienda» va antes de «nombre y teléfono».
    expect(screen.getByText(/estos datos de todos los pedidos de la tienda Tienda Lima: nombre y teléfono/)).toBeInTheDocument();
    expect(screen.queryByText(/los pedidos que cierre Wizybot/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Autorizar y conectar" }));

    await waitFor(() => expect(acceptMock).toHaveBeenCalledWith("c1", "2026-12-v2-all_store_orders"));
    expect(acceptMock).toHaveBeenCalledTimes(1);
  });

  it("con partner_orders el texto dice «estos datos de los pedidos que cierre Wizybot en la tienda» y manda '2026-12-v2-partner_orders'", async () => {
    const user = userEvent.setup();
    listMock.mockResolvedValueOnce([conexion({ readScope: "partner_orders" })]).mockResolvedValue([activa()]);
    acceptMock.mockResolvedValue(activa());
    renderPage();

    expect(await screen.findByText(TEXTO_CONSENTIMIENTO.partner_orders)).toBeInTheDocument();
    // Los datos cuelgan del alcance: «estos datos de los pedidos que cierre Wizybot en la tienda» va antes de «nombre y teléfono».
    expect(
      screen.getByText(/estos datos de los pedidos que cierre Wizybot en la tienda Tienda Lima: nombre y teléfono/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/todos los pedidos de la tienda/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Autorizar y conectar" }));

    await waitFor(() => expect(acceptMock).toHaveBeenCalledWith("c1", "2026-12-v2-partner_orders"));
    expect(acceptMock).toHaveBeenCalledTimes(1);
  });

  it("un 409 al autorizar muestra el mensaje del backend y vuelve a pedir la lista, con el texto nuevo", async () => {
    const user = userEvent.setup();
    // Con la página abierta, Powip amplió el alcance: el backend ya no acepta la versión vieja.
    listMock.mockResolvedValueOnce([conexion()]).mockResolvedValue([conexion({ readScope: "all_store_orders" })]);
    acceptMock.mockRejectedValue({
      response: { status: 409, data: { message: "El texto de autorización cambió: vuelve a leerlo." } },
    });
    renderPage();

    await user.click(await screen.findByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Autorizar y conectar" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("El texto de autorización cambió: vuelve a leerlo."),
    );
    expect(toast.success).not.toHaveBeenCalled();
    expect(acceptMock).toHaveBeenCalledWith("c1", "2026-12-v2-partner_orders");
    expect(await screen.findByText(TEXTO_CONSENTIMIENTO.all_store_orders)).toBeInTheDocument();
    expect(listMock).toHaveBeenCalledTimes(2);
  });

  it("tras un 409 la casilla queda desmarcada y «Autorizar y conectar» desactivado hasta volver a marcarla", async () => {
    const user = userEvent.setup();
    // La lista que vuelve trae el MISMO alcance (la tarjeta no se reinicia sola): la casilla se desmarca por el 409.
    listMock.mockResolvedValue([conexion()]);
    acceptMock.mockRejectedValue({ response: { status: 409, data: { message: "El texto de autorización cambió: vuelve a leerlo." } } });
    renderPage();

    await user.click(await screen.findByRole("checkbox"));
    expect(screen.getByRole("checkbox")).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Autorizar y conectar" }));

    await waitFor(() => expect(listMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("checkbox")).not.toBeChecked());
    expect(screen.getByRole("button", { name: "Autorizar y conectar" })).toBeDisabled();
    expect(acceptMock).toHaveBeenCalledTimes(1);

    // Para autorizar de nuevo hay que volver a marcarla.
    await user.click(screen.getByRole("checkbox"));
    expect(screen.getByRole("button", { name: "Autorizar y conectar" })).toBeEnabled();
  });

  it("si la lista recargada trae otro alcance, la casilla arranca desmarcada", async () => {
    const user = userEvent.setup();
    listMock.mockResolvedValueOnce([conexion()]).mockResolvedValue([conexion({ readScope: "all_store_orders" })]);
    const { client } = renderPage();

    await user.click(await screen.findByRole("checkbox"));
    expect(screen.getByRole("checkbox")).toBeChecked();

    // La lista se recarga sola (foco, otra pestaña) y trae el alcance ampliado.
    await act(async () => {
      await client.invalidateQueries({ queryKey: MY_PARTNER_CONNECTIONS_KEY });
    });

    expect(await screen.findByText(TEXTO_CONSENTIMIENTO.all_store_orders)).toBeInTheDocument();
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Autorizar y conectar" })).toBeDisabled();
    expect(acceptMock).not.toHaveBeenCalled();
  });

  it("otro error al autorizar (un 500) sale como aviso con su mensaje y no recarga la lista", async () => {
    const user = userEvent.setup();
    listMock.mockResolvedValue([conexion()]);
    acceptMock.mockRejectedValue({ response: { status: 500, data: { message: "No se pudo guardar la autorización." } } });
    renderPage();

    await user.click(await screen.findByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Autorizar y conectar" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo guardar la autorización."));
    expect(toast.success).not.toHaveBeenCalled();
    expect(listMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("checkbox")).toBeChecked();
    expect(screen.getByRole("button", { name: "Autorizar y conectar" })).toBeEnabled();
  });

  it("quien no es admin no ve ni el checkbox ni el botón, solo el aviso", async () => {
    sesion("VENDEDOR");
    listMock.mockResolvedValue([conexion()]);
    renderPage();

    expect(await screen.findByText("Un administrador de tu empresa tiene que autorizar la conexión")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Autorizar/ })).not.toBeInTheDocument();
    expect(screen.queryByText(TEXTO_CONSENTIMIENTO.partner_orders)).not.toBeInTheDocument();
  });
});

describe("Wizybot: conectado", () => {
  it("muestra la tienda, quién y cuándo autorizó, y las claves", async () => {
    listMock.mockResolvedValue([activa()]);
    renderPage();

    expect(await screen.findByText("Conectado ●")).toBeInTheDocument();
    expect(screen.getByText("Tienda Lima")).toBeInTheDocument();
    expect(screen.getByText("Autorizada el 3 de diciembre de 2026 por ti")).toBeInTheDocument();
    expect(screen.getByText("pwp_live_AbCd…wXyZ")).toBeInTheDocument();
  });

  it.each([
    ["all_store_orders", "Pedidos que Wizybot puede ver: todos los pedidos de la tienda"],
    ["partner_orders", "Pedidos que Wizybot puede ver: los pedidos que cierre Wizybot"],
  ] as const)("conectada con %s: muestra qué pedidos ve Wizybot", async (readScope, linea) => {
    listMock.mockResolvedValue([activa({ readScope })]);
    renderPage();

    expect(await screen.findByText("Conectado ●")).toBeInTheDocument();
    expect(screen.getByText(linea)).toBeInTheDocument();
  });

  it("no pone 'por ti' si autorizó otro usuario y nunca muestra su uuid", async () => {
    listMock.mockResolvedValue([
      activa({
        consent: { version: "2026-12-v2-partner_orders", acceptedBy: OTRO_USUARIO_ID, acceptedAt: "2026-12-03T15:21:00.000Z" },
      }),
    ]);
    const { container } = renderPage();

    expect(await screen.findByText("Autorizada el 3 de diciembre de 2026")).toBeInTheDocument();
    expect(container).not.toHaveTextContent("por ti");
    expect(container).not.toHaveTextContent(OTRO_USUARIO_ID);
    expect(container).not.toHaveTextContent(USER_ID);
  });

  it("muestra solo prefijo…últimos 4 y el último uso de las claves activas, y nada más de la clave", async () => {
    listMock.mockResolvedValue([
      activa({
        keys: [
          clave({ id: "key-id-1", lastUsedAt: "2026-12-04T14:30:00.000Z" }),
          clave({ id: "key-id-2", name: "Otra clave", prefix: "pwp_live_QqQq", last4: "1234", lastUsedAt: null }),
          clave({ id: "key-id-3", name: "Clave vieja", prefix: "pwp_live_Rev0", last4: "dead", status: "revoked", revokedAt: "2026-12-02T10:00:00.000Z" }),
        ],
      }),
    ]);
    const { container } = renderPage();

    expect(await screen.findByText("pwp_live_AbCd…wXyZ")).toBeInTheDocument();
    expect(screen.getByText("pwp_live_QqQq…1234")).toBeInTheDocument();
    // El conector entre fecha y hora (" a las ", ", ") sale de los datos CLDR de la versión de ICU de Node: no se fija acá.
    expect(screen.getByText(/^Último uso: 4 de diciembre de 2026.*09:30$/)).toBeInTheDocument();
    expect(screen.getByText("Sin uso todavía")).toBeInTheDocument();

    // La revocada no aparece, y de las activas no sale nada más que prefijo…last4 y el último uso.
    expect(container).not.toHaveTextContent("pwp_live_Rev0");
    expect(container).not.toHaveTextContent("dead");
    for (const secreto of ["key-id-1", "key-id-2", "Clave del bot de ventas", "Otra clave", "orders:read", "orders:write"]) {
      expect(container).not.toHaveTextContent(secreto);
    }
  });

  it("avisa cuando no hay claves activas", async () => {
    listMock.mockResolvedValue([activa({ keys: [clave({ status: "revoked", revokedAt: "2026-12-02T10:00:00.000Z" })] })]);
    renderPage();

    expect(await screen.findByText("Todavía no hay claves activas.")).toBeInTheDocument();
  });

  it("un admin desconecta tras confirmar, y cancelar no llama al backend", async () => {
    const user = userEvent.setup();
    listMock.mockResolvedValueOnce([activa()]).mockResolvedValue([]);
    disconnectMock.mockResolvedValue(conexion({ status: "disconnected" }));
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Desconectar Wizybot" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByText("Wizybot dejará de acceder a tus pedidos de inmediato.")).toBeInTheDocument();
    expect(disconnectMock).not.toHaveBeenCalled();

    await user.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(disconnectMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Desconectar Wizybot" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desconectar" }));

    await waitFor(() => expect(disconnectMock).toHaveBeenCalledWith("c1"));
    expect(disconnectMock).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Wizybot desconectado"));
    expect(await screen.findByText("Sin conexión")).toBeInTheDocument();
    expect(listMock).toHaveBeenCalledTimes(2);
  });

  it("si desconectar falla, avisa con el mensaje del backend y deja la conexión", async () => {
    const user = userEvent.setup();
    listMock.mockResolvedValue([activa()]);
    disconnectMock.mockRejectedValue({ response: { data: { message: "No se pudo desconectar." } } });
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Desconectar Wizybot" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desconectar" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo desconectar."));
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByText("Conectado ●")).toBeInTheDocument();
  });

  it.each([
    ["pending_consent", conexion()],
    ["active", activa()],
    ["suspended", activa({ status: "suspended" })],
  ] as const)("quien no es admin no ve 'Desconectar Wizybot' con la conexión en %s", async (_estado, c) => {
    sesion("VENDEDOR");
    listMock.mockResolvedValue([c]);
    renderPage();

    expect(await screen.findByText("Tienda Lima")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Desconectar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});

describe("Wizybot: suspendida y varias tiendas", () => {
  it("una conexión suspendida dice que la suspendió Powip y no ofrece autorizar, pero sí desconectar", async () => {
    listMock.mockResolvedValue([activa({ status: "suspended" })]);
    renderPage();

    expect(await screen.findByText("Suspendida por Powip")).toBeInTheDocument();
    expect(screen.queryByText("Conectado ●")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Autorizar/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Desconectar Wizybot" })).toBeEnabled();
  });

  it("un admin puede desconectar una conexión suspendida, tras confirmar", async () => {
    const user = userEvent.setup();
    listMock.mockResolvedValueOnce([activa({ status: "suspended" })]).mockResolvedValue([]);
    disconnectMock.mockResolvedValue(conexion({ status: "disconnected" }));
    renderPage();

    await user.click(await screen.findByRole("button", { name: "Desconectar Wizybot" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByText("Wizybot dejará de acceder a tus pedidos de inmediato.")).toBeInTheDocument();
    expect(disconnectMock).not.toHaveBeenCalled();

    await user.click(within(dialogo).getByRole("button", { name: "Desconectar" }));

    await waitFor(() => expect(disconnectMock).toHaveBeenCalledWith("c1"));
    expect(disconnectMock).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Wizybot desconectado"));
    expect(await screen.findByText("Sin conexión")).toBeInTheDocument();
  });

  it("un admin puede rechazar una conexión pendiente de autorización desconectándola, tras confirmar", async () => {
    const user = userEvent.setup();
    listMock.mockResolvedValueOnce([conexion()]).mockResolvedValue([]);
    disconnectMock.mockResolvedValue(conexion({ status: "disconnected" }));
    renderPage();

    // Convive con «Autorizar y conectar»: el comerciante elige entre las dos.
    expect(await screen.findByRole("button", { name: "Autorizar y conectar" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Desconectar Wizybot" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(disconnectMock).not.toHaveBeenCalled();

    await user.click(within(dialogo).getByRole("button", { name: "Desconectar" }));

    await waitFor(() => expect(disconnectMock).toHaveBeenCalledWith("c1"));
    expect(acceptMock).not.toHaveBeenCalled();
    expect(await screen.findByText("Sin conexión")).toBeInTheDocument();
  });

  it("muestra un bloque por conexión, cada una con su propia tienda y su propio checkbox", async () => {
    const user = userEvent.setup();
    listMock.mockResolvedValue([
      activa({ id: "c1", storeId: "store-1", storeName: "Tienda Lima" }),
      conexion({ id: "c2", storeId: "store-2", storeName: "Tienda Cusco" }),
    ]);
    acceptMock.mockResolvedValue(activa({ id: "c2" }));
    renderPage();

    expect(await screen.findByText("Conectado ●")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Tienda Lima" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Tienda Cusco" })).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.queryByText("Sin conexión")).not.toBeInTheDocument();

    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Autorizar y conectar" }));
    await waitFor(() => expect(acceptMock).toHaveBeenCalledWith("c2", "2026-12-v2-partner_orders"));
  });

  it("ignora las conexiones desconectadas que lleguen en la lista", async () => {
    listMock.mockResolvedValue([conexion({ id: "c9", status: "disconnected", storeName: "Tienda vieja" })]);
    renderPage();

    expect(await screen.findByText("Sin conexión")).toBeInTheDocument();
    expect(screen.queryByText("Tienda vieja")).not.toBeInTheDocument();
  });
});
