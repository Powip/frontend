/**
 * Tests: sección «Integraciones con partners» de la ficha del superadmin (FEAT-38 T1). Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import {
  adminCreateConnection,
  adminGenerateKey,
  adminListConnections,
  adminRevokeKey,
  adminSetConnectionState,
  type PartnerApiKey,
  type PartnerConnection,
} from "@/services/partnerConnectionsService";
import { PartnersFicha } from "../_components/PartnersFicha";

jest.mock("@/services/partnerConnectionsService", () => ({
  ...jest.requireActual("@/services/partnerConnectionsService"),
  adminListConnections: jest.fn(),
  adminCreateConnection: jest.fn(),
  adminGenerateKey: jest.fn(),
  adminRevokeKey: jest.fn(),
  adminSetConnectionState: jest.fn(),
}));
jest.mock("@/hooks/useSuperadminData", () => ({ useHabilitado: () => ({ auth: null, habilitado: true }), retrySuperadmin: () => false }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: null }) }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const NOW = new Date("2026-12-10T15:00:00Z");
// Formato real: `pwp_live_` + 43 caracteres. Empieza con el prefijo (13) y termina con los últimos 4 de la clave `clave()`.
const CLAVE_COMPLETA = `pwp_live_AbCd${"1234567890".repeat(3)}12345WxYz`;
const LARGO_PREFIJO = 13;
const AVISO = "Esta clave se muestra una sola vez. Envíasela a Wizybot por un enlace de un solo uso, nunca por correo ni WhatsApp.";
const TIENDAS = [
  { id: "s1", name: "Tienda Norte" },
  { id: "s2", name: "Tienda Sur" },
];

const clave = (over: Partial<PartnerApiKey> = {}): PartnerApiKey => ({
  id: "k1",
  name: null,
  prefix: "pwp_live_AbCd",
  last4: "WxYz",
  scopes: ["orders:read", "orders:write"],
  status: "active",
  createdAt: "2026-12-01T15:00:00Z",
  lastUsedAt: null,
  revokedAt: null,
  ...over,
});

const conexion = (over: Partial<PartnerConnection> = {}): PartnerConnection => ({
  id: "c1",
  companyId: "co1",
  partner: "wizybot",
  partnerLabel: "Wizybot",
  storeId: "s1",
  storeName: "Tienda Norte",
  status: "active",
  consent: { version: "2026-12-v1", acceptedBy: "u1", acceptedAt: "2026-12-02T15:00:00Z" },
  createdAt: "2026-12-01T15:00:00Z",
  keys: [clave()],
  ...over,
});

let queryClient: QueryClient;
const montar = (ui: ReactNode = <PartnersFicha companyId="co1" stores={TIENDAS} now={NOW} />) => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
};

const errorHttp = (status: number, message: unknown) => ({ response: { status, data: { message } } });

/** Todas las cadenas que React Query tiene guardadas (consultas, mutaciones, sus claves y metadatos). */
const cadenasDeLaCache = (): string[] => {
  const salida: string[] = [];
  const recorrer = (valor: unknown, vistos = new Set<unknown>()) => {
    if (typeof valor === "string") salida.push(valor);
    else if (valor && typeof valor === "object" && !vistos.has(valor)) {
      vistos.add(valor);
      for (const [clave, v] of Object.entries(valor)) {
        salida.push(clave);
        recorrer(v, vistos);
      }
    }
  };
  for (const q of queryClient.getQueryCache().getAll()) recorrer({ key: q.queryKey, state: q.state, meta: q.meta });
  for (const m of queryClient.getMutationCache().getAll()) recorrer({ key: m.options.mutationKey, state: m.state });
  return salida;
};

/** Ninguna cadena que empiece con `pwp_` y sea más larga que el prefijo que muestra la lista: la clave completa no está. */
const clavesEnLaCache = () => cadenasDeLaCache().filter((c) => c.startsWith("pwp_") && c.length > LARGO_PREFIJO);

const writeText = jest.fn();
beforeEach(() => {
  for (const fn of [adminListConnections, adminCreateConnection, adminGenerateKey, adminRevokeKey, adminSetConnectionState]) {
    (fn as jest.Mock).mockReset();
  }
  (toast.error as jest.Mock).mockReset();
  (toast.success as jest.Mock).mockReset();
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  (adminListConnections as jest.Mock).mockResolvedValue([]);
});

const seccion = async (nombre = /Wizybot · Tienda Norte/) => within(await screen.findByRole("region", { name: nombre }));

describe("sin conexiones", () => {
  it("dice que no hay integraciones y ofrece conectar Wizybot", async () => {
    montar();
    expect(await screen.findByText("Sin integraciones con partners")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Conectar Wizybot" })).toBeEnabled();
    expect(adminListConnections).toHaveBeenCalledWith("co1");
  });

  it("al elegir una tienda y confirmar crea la conexión de esa tienda", async () => {
    (adminCreateConnection as jest.Mock).mockResolvedValue(conexion({ status: "pending_consent", keys: [] }));
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Conectar Wizybot" }));
    const dialogo = within(await screen.findByRole("dialog"));
    expect(dialogo.getByRole("button", { name: "Confirmar" })).toBeDisabled();
    fireEvent.change(dialogo.getByLabelText("Tienda"), { target: { value: "s2" } });
    fireEvent.click(dialogo.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(adminCreateConnection).toHaveBeenCalledWith({ companyId: "co1", partner: "wizybot", storeId: "s2" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalled();
    await waitFor(() => expect(adminListConnections).toHaveBeenCalledTimes(2));
  });

  it("con una sola tienda ya viene elegida", async () => {
    (adminCreateConnection as jest.Mock).mockResolvedValue(conexion());
    montar(<PartnersFicha companyId="co1" stores={[TIENDAS[0]]} now={NOW} />);
    fireEvent.click(await screen.findByRole("button", { name: "Conectar Wizybot" }));
    const dialogo = within(await screen.findByRole("dialog"));
    expect(dialogo.getByLabelText("Tienda")).toHaveValue("s1");
    fireEvent.click(dialogo.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(adminCreateConnection).toHaveBeenCalledWith({ companyId: "co1", partner: "wizybot", storeId: "s1" }));
  });

  it("si el backend rechaza (la tienda ya tiene conexión) muestra su mensaje y deja el diálogo abierto", async () => {
    (adminCreateConnection as jest.Mock).mockRejectedValue(errorHttp(409, "Esa tienda ya tiene una conexión con Wizybot."));
    montar(<PartnersFicha companyId="co1" stores={[TIENDAS[0]]} now={NOW} />);
    fireEvent.click(await screen.findByRole("button", { name: "Conectar Wizybot" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Esa tienda ya tiene una conexión con Wizybot."));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("una empresa sin tiendas no puede conectar", async () => {
    montar(<PartnersFicha companyId="co1" stores={[]} now={NOW} />);
    expect(await screen.findByRole("button", { name: "Conectar Wizybot" })).toBeDisabled();
    expect(screen.getByText("La empresa no tiene tiendas.")).toBeInTheDocument();
  });
});

describe("con conexiones", () => {
  it("muestra la tienda, el estado en texto y las claves activas con prefijo, últimos 4, creación y último uso", async () => {
    (adminListConnections as jest.Mock).mockResolvedValue([
      conexion({
        keys: [
          clave({ lastUsedAt: "2026-12-10T12:00:00Z" }),
          clave({ id: "k2", prefix: "pwp_live_ZyXw", last4: "9876", status: "revoked", revokedAt: "2026-12-05T15:00:00Z" }),
        ],
      }),
    ]);
    montar();
    const s = await seccion();
    expect(s.getByText("Activa")).toBeInTheDocument();
    expect(s.getByText("pwp_live_AbCd…WxYz")).toBeInTheDocument();
    expect(s.getByText(/Creada hace 9 días · Último uso hace 3 h/)).toBeInTheDocument();
    // Las revocadas no se listan.
    expect(s.queryByText("pwp_live_ZyXw…9876")).not.toBeInTheDocument();
    expect(s.getAllByRole("button", { name: /^Revocar clave/ })).toHaveLength(1);
  });

  it.each([
    ["pending_consent", "Esperando autorización del cliente"],
    ["active", "Activa"],
    ["suspended", "Suspendida"],
    ["disconnected", "Desconectada"],
  ] as const)("el estado %s se lee como «%s»", async (status, texto) => {
    (adminListConnections as jest.Mock).mockResolvedValue([conexion({ status, keys: [] })]);
    montar();
    expect((await seccion()).getByText(texto)).toBeInTheDocument();
  });

  it("una clave nunca usada dice «nunca»", async () => {
    (adminListConnections as jest.Mock).mockResolvedValue([conexion()]);
    montar();
    expect((await seccion()).getByText(/Último uso nunca/)).toBeInTheDocument();
  });

  it("si la lista no carga, lo dice sin romper la ficha", async () => {
    (adminListConnections as jest.Mock).mockRejectedValue(errorHttp(500, "boom"));
    montar();
    expect(await screen.findByText("No se pudieron leer las integraciones con partners.")).toBeInTheDocument();
  });
});

describe("generar clave", () => {
  beforeEach(() => {
    (adminListConnections as jest.Mock).mockResolvedValue([conexion()]);
    (adminGenerateKey as jest.Mock).mockResolvedValue({ key: CLAVE_COMPLETA, connection: conexion({ keys: [clave(), clave({ id: "k2", last4: "1111" })] }) });
  });

  it("muestra la clave completa una sola vez, se puede copiar y al cerrar desaparece sin pasar por la caché", async () => {
    montar();
    fireEvent.click((await seccion()).getByRole("button", { name: "Generar clave" }));
    const dialogo = within(await screen.findByRole("dialog"));
    expect(adminGenerateKey).toHaveBeenCalledWith("c1");
    const campo = dialogo.getByDisplayValue(CLAVE_COMPLETA);
    expect(campo).toHaveAttribute("readonly");
    expect(dialogo.getByText(AVISO)).toBeInTheDocument();
    // La lista guarda solo el prefijo (la comprobación no es vacía) y nunca la clave completa.
    expect(cadenasDeLaCache()).toContain("pwp_live_AbCd");
    expect(clavesEnLaCache()).toEqual([]);

    fireEvent.click(dialogo.getByRole("button", { name: "Copiar" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(CLAVE_COMPLETA));

    fireEvent.click(dialogo.getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByDisplayValue(CLAVE_COMPLETA)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(CLAVE_COMPLETA);
    expect(clavesEnLaCache()).toEqual([]);
    expect(cadenasDeLaCache().some((c) => c.includes(CLAVE_COMPLETA))).toBe(false);
    // La lista se vuelve a pedir para mostrar la clave nueva (sin la clave completa).
    expect(adminListConnections).toHaveBeenCalledTimes(2);
  });

  it("Escape no cierra el diálogo de la clave (no hay otra X): solo «Cerrar» la descarta", async () => {
    montar();
    fireEvent.click((await seccion()).getByRole("button", { name: "Generar clave" }));
    const dialogo = within(await screen.findByRole("dialog"));
    expect(dialogo.getByDisplayValue(CLAVE_COMPLETA)).toBeInTheDocument();
    // Sin la X de arriba a la derecha: la única salida es «Cerrar».
    expect(dialogo.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape", code: "Escape" });
    fireEvent.keyDown(document.body, { key: "Escape", code: "Escape" });

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByDisplayValue(CLAVE_COMPLETA)).toBeInTheDocument();

    fireEvent.click(dialogo.getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByDisplayValue(CLAVE_COMPLETA)).not.toBeInTheDocument();
  });

  it("si la copia falla, avisa", async () => {
    writeText.mockRejectedValue(new Error("denegado"));
    montar();
    fireEvent.click((await seccion()).getByRole("button", { name: "Generar clave" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Copiar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo copiar la clave. Selecciónala y cópiala a mano."));
  });

  it("con 2 claves activas, «Generar clave» está desactivado (las revocadas no cuentan)", async () => {
    (adminListConnections as jest.Mock).mockResolvedValue([
      conexion({
        keys: [clave(), clave({ id: "k2", last4: "1111" }), clave({ id: "k3", last4: "2222", status: "revoked", revokedAt: "2026-12-05T15:00:00Z" })],
      }),
    ]);
    montar();
    const s = await seccion();
    expect(s.getByRole("button", { name: "Generar clave" })).toBeDisabled();
    expect(s.getByText("Ya tiene 2 claves activas: revoca una para generar otra.")).toBeInTheDocument();
  });

  it("con una activa y una revocada todavía se puede generar", async () => {
    (adminListConnections as jest.Mock).mockResolvedValue([
      conexion({ keys: [clave(), clave({ id: "k3", last4: "2222", status: "revoked", revokedAt: "2026-12-05T15:00:00Z" })] }),
    ]);
    montar();
    expect((await seccion()).getByRole("button", { name: "Generar clave" })).toBeEnabled();
  });

  it("si el backend la rechaza, muestra su mensaje y no abre el diálogo", async () => {
    (adminGenerateKey as jest.Mock).mockRejectedValue(errorHttp(503, "Falta configurar la clave secreta de los partners."));
    montar();
    fireEvent.click((await seccion()).getByRole("button", { name: "Generar clave" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Falta configurar la clave secreta de los partners."));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("no ofrece generar en una conexión desconectada", async () => {
    (adminListConnections as jest.Mock).mockResolvedValue([conexion({ status: "disconnected", keys: [] })]);
    montar();
    const s = await seccion();
    expect(s.queryByRole("button", { name: "Generar clave" })).not.toBeInTheDocument();
  });
});

describe("revocar y cambiar el estado", () => {
  beforeEach(() => {
    (adminListConnections as jest.Mock).mockResolvedValue([conexion()]);
    (adminRevokeKey as jest.Mock).mockResolvedValue(conexion({ keys: [] }));
    (adminSetConnectionState as jest.Mock).mockResolvedValue(conexion());
  });

  it("«Revocar» pide confirmación antes de llamar, y «Cancelar» no hace nada", async () => {
    montar();
    fireEvent.click((await seccion()).getByRole("button", { name: /^Revocar clave/ }));
    const confirmacion = within(await screen.findByRole("alertdialog"));
    expect(adminRevokeKey).not.toHaveBeenCalled();
    fireEvent.click(confirmacion.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(adminRevokeKey).not.toHaveBeenCalled();
  });

  it("al confirmar revoca esa clave y vuelve a pedir la lista", async () => {
    montar();
    fireEvent.click((await seccion()).getByRole("button", { name: /^Revocar clave/ }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Revocar" }));
    await waitFor(() => expect(adminRevokeKey).toHaveBeenCalledWith("c1", "k1"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("Clave revocada");
    await waitFor(() => expect(adminListConnections).toHaveBeenCalledTimes(2));
  });

  it("si revocar falla, muestra el mensaje del backend", async () => {
    (adminRevokeKey as jest.Mock).mockRejectedValue(errorHttp(404, ["La clave no existe", "Revisa la conexión"]));
    montar();
    fireEvent.click((await seccion()).getByRole("button", { name: /^Revocar clave/ }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Revocar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La clave no existe. Revisa la conexión"));
  });

  it.each([
    ["Suspender", "suspend"],
    ["Desconectar", "disconnect"],
  ] as const)("«%s» pide confirmación y recién entonces llama con %s", async (boton, accion) => {
    montar();
    fireEvent.click((await seccion()).getByRole("button", { name: boton }));
    const confirmacion = within(await screen.findByRole("alertdialog"));
    expect(adminSetConnectionState).not.toHaveBeenCalled();
    fireEvent.click(confirmacion.getByRole("button", { name: boton }));
    await waitFor(() => expect(adminSetConnectionState).toHaveBeenCalledWith("c1", accion));
  });

  it("una conexión suspendida ofrece «Reactivar» (y no «Suspender») con confirmación", async () => {
    (adminListConnections as jest.Mock).mockResolvedValue([conexion({ status: "suspended" })]);
    montar();
    const s = await seccion();
    expect(s.queryByRole("button", { name: "Suspender" })).not.toBeInTheDocument();
    fireEvent.click(s.getByRole("button", { name: "Reactivar" }));
    expect(adminSetConnectionState).not.toHaveBeenCalled();
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Reactivar" }));
    await waitFor(() => expect(adminSetConnectionState).toHaveBeenCalledWith("c1", "reactivate"));
  });

  it("una conexión desconectada no ofrece ninguna acción", async () => {
    (adminListConnections as jest.Mock).mockResolvedValue([conexion({ status: "disconnected" })]);
    montar();
    const s = await seccion();
    for (const nombre of [/Suspender/, /Reactivar/, /Desconectar/, /Revocar/]) {
      expect(s.queryByRole("button", { name: nombre })).not.toBeInTheDocument();
    }
  });

  it("si la acción falla, muestra el mensaje del backend y deja la confirmación abierta", async () => {
    (adminSetConnectionState as jest.Mock).mockRejectedValue(errorHttp(409, "La conexión ya fue desconectada."));
    montar();
    fireEvent.click((await seccion()).getByRole("button", { name: "Desconectar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desconectar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La conexión ya fue desconectada."));
  });
});
