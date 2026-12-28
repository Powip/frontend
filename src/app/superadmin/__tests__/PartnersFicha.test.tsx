/**
 * Tests: sección «Integraciones con partners» de la ficha del superadmin (FEAT-38 T1 y, con el alcance de lectura, T2).
 * Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import {
  adminCreateConnection,
  adminGenerateKey,
  adminGetWebhook,
  adminListConnections,
  adminRevokeKey,
  adminSetConnectionState,
  adminSetReadScope,
  type PartnerApiKey,
  type PartnerConnection,
} from "@/services/partnerConnectionsService";
import { PartnersFicha } from "../_components/PartnersFicha";

jest.mock("@/services/partnerConnectionsService", () => ({
  ...jest.requireActual("@/services/partnerConnectionsService"),
  adminListConnections: jest.fn(),
  adminGetWebhook: jest.fn(),
  adminCreateConnection: jest.fn(),
  adminGenerateKey: jest.fn(),
  adminRevokeKey: jest.fn(),
  adminSetConnectionState: jest.fn(),
  adminSetReadScope: jest.fn(),
}));
jest.mock("@/hooks/useSuperadminData", () => ({ useHabilitado: () => ({ auth: null, habilitado: true }), retrySuperadmin: () => false }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: null }) }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const NOW = new Date("2026-12-10T15:00:00Z");
// Formato real: `pwp_live_` + 43 caracteres. Empieza con el prefijo (13) y termina con los últimos 4 de la clave `clave()`.
const CLAVE_COMPLETA = `pwp_live_AbCd${"1234567890".repeat(3)}12345WxYz`;
const LARGO_PREFIJO = 13;
const AVISO = "Esta clave se muestra una sola vez. Envíasela a Wizybot por un enlace de un solo uso, nunca por correo ni WhatsApp.";
const SOLO_WIZYBOT = "Solo los pedidos que cierre Wizybot";
const TODOS = "Todos los pedidos de la tienda";
const NOTA_TODOS =
  "Wizybot tiene que mandar el teléfono del cliente para leer un pedido, y recibe por webhook los cambios de todos los pedidos de la tienda.";
const NOTA_SOLO_WIZYBOT =
  "Ve solo los pedidos que Wizybot marque como cerrados por él (atribución), desde que la tienda los confirma. Los cambios de estado de antes de marcarlos puede que no le lleguen por webhook.";
const AVISO_AMPLIAR =
  "El cliente tiene que volver a autorizar la conexión con el texto nuevo. Hasta que lo haga, las claves responden 403 y Wizybot no puede leer nada.";
const AVISO_ACHICAR =
  "Wizybot deja de ver los pedidos que no cerró desde la próxima llamada, y deja de recibir sus webhooks. No hace falta una nueva autorización.";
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
  readScope: "partner_orders",
  consent: { version: "2026-12-v2-partner_orders", acceptedBy: "u1", acceptedAt: "2026-12-02T15:00:00Z" },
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
  for (const fn of [adminListConnections, adminGetWebhook, adminCreateConnection, adminGenerateKey, adminRevokeKey, adminSetConnectionState, adminSetReadScope]) {
    (fn as jest.Mock).mockReset();
  }
  (toast.error as jest.Mock).mockReset();
  (toast.success as jest.Mock).mockReset();
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  (adminListConnections as jest.Mock).mockResolvedValue([]);
  // La sección «Webhook» de cada conexión pide el suyo (T3); acá no tiene (null) y se prueba aparte.
  (adminGetWebhook as jest.Mock).mockResolvedValue(null);
});

const seccion = async (nombre = /Wizybot · Tienda Norte/) => within(await screen.findByRole("region", { name: nombre }));

describe("sin conexiones", () => {
  it("dice que no hay integraciones y ofrece conectar Wizybot", async () => {
    montar();
    expect(await screen.findByText("Sin integraciones con partners")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Conectar Wizybot" })).toBeEnabled();
    expect(adminListConnections).toHaveBeenCalledWith("co1");
  });

  it("conectar pide tienda y alcance: sin alcance «Confirmar» está desactivado; crea con el alcance elegido", async () => {
    (adminCreateConnection as jest.Mock).mockResolvedValue(conexion({ status: "pending_consent", keys: [] }));
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Conectar Wizybot" }));
    const dialogo = within(await screen.findByRole("dialog"));
    const confirmar = dialogo.getByRole("button", { name: "Confirmar" });
    expect(confirmar).toBeDisabled();
    fireEvent.change(dialogo.getByLabelText("Tienda"), { target: { value: "s2" } });
    // Con la tienda sola no alcanza: el alcance se elige a conciencia.
    expect(confirmar).toBeDisabled();
    const alcance = dialogo.getByLabelText("Pedidos que Wizybot puede ver");
    expect(alcance).toHaveValue("");
    expect(within(alcance).getByRole("option", { name: "Elige qué pedidos" })).toBeInTheDocument();
    expect(within(alcance).getAllByRole("option").map((o) => o.textContent)).toEqual(["Elige qué pedidos", SOLO_WIZYBOT, TODOS]);
    fireEvent.change(alcance, { target: { value: "all_store_orders" } });
    expect(confirmar).toBeEnabled();
    fireEvent.click(confirmar);
    await waitFor(() =>
      expect(adminCreateConnection).toHaveBeenCalledWith({ companyId: "co1", partner: "wizybot", storeId: "s2", readScope: "all_store_orders" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalled();
    await waitFor(() => expect(adminListConnections).toHaveBeenCalledTimes(2));
  });

  it("sin tienda «Confirmar» sigue desactivado aunque ya haya alcance", async () => {
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Conectar Wizybot" }));
    const dialogo = within(await screen.findByRole("dialog"));
    fireEvent.change(dialogo.getByLabelText("Pedidos que Wizybot puede ver"), { target: { value: "partner_orders" } });
    expect(dialogo.getByRole("button", { name: "Confirmar" })).toBeDisabled();
  });

  it("con una sola tienda ya viene elegida, pero el alcance no", async () => {
    (adminCreateConnection as jest.Mock).mockResolvedValue(conexion());
    montar(<PartnersFicha companyId="co1" stores={[TIENDAS[0]]} now={NOW} />);
    fireEvent.click(await screen.findByRole("button", { name: "Conectar Wizybot" }));
    const dialogo = within(await screen.findByRole("dialog"));
    expect(dialogo.getByLabelText("Tienda")).toHaveValue("s1");
    expect(dialogo.getByLabelText("Pedidos que Wizybot puede ver")).toHaveValue("");
    expect(dialogo.getByRole("button", { name: "Confirmar" })).toBeDisabled();
    fireEvent.change(dialogo.getByLabelText("Pedidos que Wizybot puede ver"), { target: { value: "partner_orders" } });
    fireEvent.click(dialogo.getByRole("button", { name: "Confirmar" }));
    await waitFor(() =>
      expect(adminCreateConnection).toHaveBeenCalledWith({ companyId: "co1", partner: "wizybot", storeId: "s1", readScope: "partner_orders" }),
    );
  });

  it("elegir «Todos los pedidos de la tienda» muestra el aviso del teléfono y de los webhooks de todos los pedidos", async () => {
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Conectar Wizybot" }));
    const dialogo = within(await screen.findByRole("dialog"));
    // Antes de elegir no hay ningún aviso de alcance.
    expect(dialogo.queryByText(NOTA_TODOS)).not.toBeInTheDocument();
    expect(dialogo.queryByText(NOTA_SOLO_WIZYBOT)).not.toBeInTheDocument();
    fireEvent.change(dialogo.getByLabelText("Pedidos que Wizybot puede ver"), { target: { value: "all_store_orders" } });
    expect(dialogo.getByText(NOTA_TODOS)).toBeInTheDocument();
    expect(dialogo.queryByText(NOTA_SOLO_WIZYBOT)).not.toBeInTheDocument();
  });

  it("elegir «Solo los pedidos que cierre Wizybot» explica que ve los pedidos que Wizybot marque como suyos", async () => {
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Conectar Wizybot" }));
    const dialogo = within(await screen.findByRole("dialog"));
    fireEvent.change(dialogo.getByLabelText("Pedidos que Wizybot puede ver"), { target: { value: "partner_orders" } });
    expect(dialogo.getByText(NOTA_SOLO_WIZYBOT)).toBeInTheDocument();
    expect(dialogo.queryByText(NOTA_TODOS)).not.toBeInTheDocument();
  });

  it("si el backend rechaza (la tienda ya tiene conexión) muestra su mensaje y deja el diálogo abierto", async () => {
    (adminCreateConnection as jest.Mock).mockRejectedValue(errorHttp(409, "Esa tienda ya tiene una conexión con Wizybot."));
    montar(<PartnersFicha companyId="co1" stores={[TIENDAS[0]]} now={NOW} />);
    fireEvent.click(await screen.findByRole("button", { name: "Conectar Wizybot" }));
    const dialogo = within(await screen.findByRole("dialog"));
    fireEvent.change(dialogo.getByLabelText("Pedidos que Wizybot puede ver"), { target: { value: "partner_orders" } });
    fireEvent.click(dialogo.getByRole("button", { name: "Confirmar" }));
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

  it("muestra qué pedidos ve cada conexión", async () => {
    (adminListConnections as jest.Mock).mockResolvedValue([
      conexion(),
      conexion({ id: "c2", storeId: "s2", storeName: "Tienda Sur", readScope: "all_store_orders", keys: [] }),
    ]);
    montar();
    const norte = await seccion(/Wizybot · Tienda Norte/);
    expect(norte.getByText("Pedidos que ve")).toBeInTheDocument();
    expect(norte.getByText(SOLO_WIZYBOT)).toBeInTheDocument();
    expect(norte.queryByText(TODOS)).not.toBeInTheDocument();
    const sur = await seccion(/Wizybot · Tienda Sur/);
    expect(sur.getByText(TODOS)).toBeInTheDocument();
    expect(sur.queryByText(SOLO_WIZYBOT)).not.toBeInTheDocument();
  });

  it("cada conexión trae su propia sección «Webhook»", async () => {
    (adminListConnections as jest.Mock).mockResolvedValue([conexion(), conexion({ id: "c2", storeId: "s2", storeName: "Tienda Sur", keys: [] })]);
    montar();
    const norte = await seccion(/Wizybot · Tienda Norte/);
    const sur = await seccion(/Wizybot · Tienda Sur/);
    expect(await norte.findByRole("region", { name: "Webhook de Tienda Norte" })).toBeInTheDocument();
    expect(await sur.findByRole("region", { name: "Webhook de Tienda Sur" })).toBeInTheDocument();
    expect(adminGetWebhook).toHaveBeenCalledWith("c1");
    expect(adminGetWebhook).toHaveBeenCalledWith("c2");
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
    for (const nombre of [/Suspender/, /Reactivar/, /Desconectar/, /Revocar/, /Cambiar alcance/]) {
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

describe("cambiar alcance", () => {
  beforeEach(() => {
    (adminListConnections as jest.Mock).mockResolvedValue([conexion()]);
    (adminSetReadScope as jest.Mock).mockResolvedValue(conexion({ readScope: "all_store_orders" }));
  });

  const abrir = async () => {
    montar();
    fireEvent.click((await seccion()).getByRole("button", { name: "Cambiar alcance" }));
    const dialogo = within(await screen.findByRole("dialog"));
    expect(dialogo.getByText("Pedidos que ve Wizybot")).toBeInTheDocument();
    return dialogo;
  };

  it("viene con el alcance actual elegido y «Confirmar» desactivado: con el mismo alcance no hay nada que cambiar", async () => {
    const dialogo = await abrir();
    expect(dialogo.getByLabelText("Pedidos que Wizybot puede ver")).toHaveValue("partner_orders");
    expect(dialogo.getByRole("button", { name: "Confirmar" })).toBeDisabled();
    // Con el actual elegido no hay aviso de ampliar ni de achicar, solo el texto chico de ese alcance.
    expect(dialogo.queryByText(AVISO_AMPLIAR)).not.toBeInTheDocument();
    expect(dialogo.queryByText(AVISO_ACHICAR)).not.toBeInTheDocument();
    expect(dialogo.getByText(NOTA_SOLO_WIZYBOT)).toBeInTheDocument();
    expect(adminSetReadScope).not.toHaveBeenCalled();
  });

  it("«Cambiar alcance» a todos los pedidos avisa que el cliente tiene que volver a autorizar y llama a adminSetReadScope('c1', 'all_store_orders')", async () => {
    const dialogo = await abrir();
    fireEvent.change(dialogo.getByLabelText("Pedidos que Wizybot puede ver"), { target: { value: "all_store_orders" } });
    expect(dialogo.getByText(AVISO_AMPLIAR)).toBeInTheDocument();
    expect(dialogo.queryByText(AVISO_ACHICAR)).not.toBeInTheDocument();
    // El mismo texto chico que al conectar.
    expect(dialogo.getByText(NOTA_TODOS)).toBeInTheDocument();
    expect(adminSetReadScope).not.toHaveBeenCalled();
    fireEvent.click(dialogo.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(adminSetReadScope).toHaveBeenCalledWith("c1", "all_store_orders"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("Alcance actualizado");
    await waitFor(() => expect(adminListConnections).toHaveBeenCalledTimes(2));
  });

  it("«Cambiar alcance» a solo los de Wizybot no muestra ese aviso: achicar no pide nueva autorización", async () => {
    (adminListConnections as jest.Mock).mockResolvedValue([conexion({ readScope: "all_store_orders" })]);
    const dialogo = await abrir();
    expect(dialogo.getByLabelText("Pedidos que Wizybot puede ver")).toHaveValue("all_store_orders");
    fireEvent.change(dialogo.getByLabelText("Pedidos que Wizybot puede ver"), { target: { value: "partner_orders" } });
    expect(dialogo.queryByText(AVISO_AMPLIAR)).not.toBeInTheDocument();
    expect(dialogo.getByText(AVISO_ACHICAR)).toBeInTheDocument();
    expect(dialogo.getByText(NOTA_SOLO_WIZYBOT)).toBeInTheDocument();
    fireEvent.click(dialogo.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(adminSetReadScope).toHaveBeenCalledWith("c1", "partner_orders"));
  });

  it("con el mismo alcance «Confirmar» está desactivado, también si se elige otro y se vuelve al actual", async () => {
    const dialogo = await abrir();
    const select = dialogo.getByLabelText("Pedidos que Wizybot puede ver");
    fireEvent.change(select, { target: { value: "all_store_orders" } });
    expect(dialogo.getByRole("button", { name: "Confirmar" })).toBeEnabled();
    fireEvent.change(select, { target: { value: "partner_orders" } });
    expect(dialogo.getByRole("button", { name: "Confirmar" })).toBeDisabled();
    fireEvent.click(dialogo.getByRole("button", { name: "Confirmar" }));
    expect(adminSetReadScope).not.toHaveBeenCalled();
  });

  it("si el backend rechaza el cambio, muestra su mensaje y deja el diálogo abierto", async () => {
    (adminSetReadScope as jest.Mock).mockRejectedValue(errorHttp(409, "La conexión ya fue desconectada."));
    const dialogo = await abrir();
    fireEvent.change(dialogo.getByLabelText("Pedidos que Wizybot puede ver"), { target: { value: "all_store_orders" } });
    fireEvent.click(dialogo.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La conexión ya fue desconectada."));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("«Cancelar» cierra el diálogo sin cambiar nada", async () => {
    const dialogo = await abrir();
    fireEvent.click(dialogo.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(adminSetReadScope).not.toHaveBeenCalled();
  });

  it.each(["pending_consent", "suspended"] as const)("una conexión %s también ofrece «Cambiar alcance»", async (status) => {
    (adminListConnections as jest.Mock).mockResolvedValue([conexion({ status })]);
    montar();
    expect((await seccion()).getByRole("button", { name: "Cambiar alcance" })).toBeEnabled();
  });

  it("una conexión desconectada no ofrece «Cambiar alcance»", async () => {
    (adminListConnections as jest.Mock).mockResolvedValue([conexion({ status: "disconnected", keys: [] })]);
    montar();
    expect((await seccion()).queryByRole("button", { name: "Cambiar alcance" })).not.toBeInTheDocument();
  });
});
