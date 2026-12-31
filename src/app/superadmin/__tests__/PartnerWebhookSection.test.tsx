/**
 * Tests: sección «Webhook» de cada conexión en la ficha del superadmin (FEAT-38 T3). Datos inventados.
 * El servicio va con `jest.mock`, como en `wizybot/__tests__/page.test.tsx`.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import {
  actorLabel,
  adminGetWebhook,
  adminListWebhookDeliveries,
  adminResendWebhookDelivery,
  adminRotateWebhookSecret,
  adminSetWebhookActive,
  adminTestWebhook,
  adminUpsertWebhook,
  type PartnerConnection,
  type PartnerWebhook,
  type PartnerWebhookDelivery,
} from "@/services/partnerConnectionsService";
import { PartnerWebhookSection } from "../_components/PartnerWebhookSection";

jest.mock("@/services/partnerConnectionsService", () => ({
  ...jest.requireActual("@/services/partnerConnectionsService"),
  adminGetWebhook: jest.fn(),
  adminUpsertWebhook: jest.fn(),
  adminRotateWebhookSecret: jest.fn(),
  adminSetWebhookActive: jest.fn(),
  adminTestWebhook: jest.fn(),
  adminListWebhookDeliveries: jest.fn(),
  adminResendWebhookDelivery: jest.fn(),
}));
jest.mock("@/hooks/useSuperadminData", () => ({ useHabilitado: () => ({ auth: null, habilitado: true }), retrySuperadmin: () => false }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const NOW = new Date("2026-12-10T15:00:00Z");
const URL_WEBHOOK = "https://hooks.wizybot.example/powip";
// Formato real: `whsec_` + 32 bytes en base64url (43 caracteres).
const SECRETO = "whsec_Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MDEyMzQ1Njc4OTA";
const SECRETO_NUEVO = "whsec_bnVldm9zZWNyZXRvMDAwMTExMjIyMzMzNDQ0NTU1Njc";
const AVISO_UNA_VEZ = "Este secreto se muestra una sola vez";
const AVISO_ACTIVAR = "los cambios ocurridos mientras estuvo pausado no se envían";

const conexion = (over: Partial<PartnerConnection> = {}): PartnerConnection => ({
  id: "c1",
  companyId: "co1",
  partner: "wizybot",
  partnerLabel: "Wizybot",
  storeId: "s1",
  storeName: "Tienda Norte",
  status: "active",
  readScope: "all_store_orders",
  consent: { version: "2026-12-v2-all_store_orders", acceptedBy: "u1", acceptedAt: "2026-12-02T15:00:00Z" },
  createdAt: "2026-12-01T15:00:00Z",
  keys: [],
  ...over,
});

const webhook = (over: Partial<PartnerWebhook> = {}): PartnerWebhook => ({
  url: URL_WEBHOOK,
  authHeaderName: null,
  authHeaderLast4: null,
  statuses: [],
  active: true,
  disabledReason: null,
  disabledAt: null,
  consecutiveFailures: 0,
  lastSuccessAt: null,
  deliverFrom: "2026-12-10T10:00:00Z",
  ...over,
});

const entrega = (over: Partial<PartnerWebhookDelivery> = {}): PartnerWebhookDelivery => ({
  id: "d1",
  eventId: "evt_1001",
  eventType: "order.status_changed",
  status: "PREPARADO",
  previousStatus: "PENDIENTE",
  state: "succeeded",
  attempts: 1,
  lastStatusCode: 200,
  lastError: null,
  lastAttemptAt: "2026-12-10T14:00:00Z",
  nextAttemptAt: null,
  succeededAt: "2026-12-10T14:00:00Z",
  expiresAt: "2026-12-13T14:00:00Z",
  ...over,
});

let queryClient: QueryClient;
const montar = (c: PartnerConnection = conexion()) => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui: ReactNode = <PartnerWebhookSection conexion={c} now={NOW} />;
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
const secretosEnLaCache = () => cadenasDeLaCache().filter((c) => c.includes("whsec_"));

const writeText = jest.fn();
beforeEach(() => {
  for (const fn of [
    adminGetWebhook,
    adminUpsertWebhook,
    adminRotateWebhookSecret,
    adminSetWebhookActive,
    adminTestWebhook,
    adminListWebhookDeliveries,
    adminResendWebhookDelivery,
  ]) {
    (fn as jest.Mock).mockReset();
  }
  (toast.error as jest.Mock).mockReset();
  (toast.success as jest.Mock).mockReset();
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  (adminGetWebhook as jest.Mock).mockResolvedValue(webhook());
  (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([]);
});

const seccion = async () => within(await screen.findByRole("region", { name: /^Webhook/ }));
/** La fila de la tabla de entregas de ese evento. */
const fila = async (eventId: string) => {
  const celda = await screen.findByText(eventId);
  return within(celda.closest("tr") as HTMLElement);
};

describe("actorLabel", () => {
  it("system y company_admin sin usuario dan «Powip (automático)»; con usuario, el nombre", () => {
    expect(actorLabel("system", null)).toBe("Powip (automático)");
    expect(actorLabel("company_admin", null)).toBe("Powip (automático)");
    expect(actorLabel("platform_admin", null)).toBe("Powip (automático)");
    expect(actorLabel("system", "u1", "Ana")).toBe("Powip (automático)");
    expect(actorLabel("platform_admin", "u1", "Ana")).toBe("Ana");
    expect(actorLabel("company_admin", "u2", "Beto")).toBe("Beto");
  });

  it("con usuario y sin nombre, el id; nunca sale vacío", () => {
    expect(actorLabel("platform_admin", "u1")).toBe("u1");
    expect(actorLabel("platform_admin", "u1", "")).toBe("u1");
    expect(actorLabel("platform_admin", "u1", "   ")).toBe("u1");
    expect(actorLabel("company_admin", "")).toBe("Powip (automático)");
  });
});

describe("sin webhook", () => {
  beforeEach(() => {
    (adminGetWebhook as jest.Mock).mockResolvedValue(null);
  });

  it("muestra el formulario vacío, con todos los estados, y no pide entregas", async () => {
    montar();
    const s = await seccion();
    expect(await s.findByLabelText("URL del webhook")).toHaveValue("");
    expect(s.getByLabelText("Nombre del header")).toHaveValue("");
    expect(s.getByLabelText("Valor del header")).toHaveValue("");
    expect(s.getByLabelText("Todos los estados")).toBeChecked();
    expect(s.getByRole("button", { name: "Crear webhook" })).toBeDisabled();
    expect(s.queryByRole("button", { name: "Enviar prueba" })).not.toBeInTheDocument();
    expect(s.queryByRole("button", { name: "Rotar secreto" })).not.toBeInTheDocument();
    expect(adminGetWebhook).toHaveBeenCalledWith("c1");
    expect(adminListWebhookDeliveries).not.toHaveBeenCalled();
  });

  it("al guardar abre el diálogo con el secreto, una sola vez, con Copiar; al cerrar desaparece y nunca pasa por la caché", async () => {
    (adminUpsertWebhook as jest.Mock).mockResolvedValue({ webhook: webhook(), signingSecret: SECRETO });
    montar();
    const s = await seccion();
    fireEvent.change(await s.findByLabelText("URL del webhook"), { target: { value: URL_WEBHOOK } });
    fireEvent.click(s.getByRole("button", { name: "Crear webhook" }));

    const dialogo = within(await screen.findByRole("dialog"));
    expect(adminUpsertWebhook).toHaveBeenCalledWith("c1", { url: URL_WEBHOOK, statuses: [] });
    const campo = dialogo.getByDisplayValue(SECRETO);
    expect(campo).toHaveAttribute("readonly");
    expect(dialogo.getByText(new RegExp(AVISO_UNA_VEZ))).toBeInTheDocument();
    expect(secretosEnLaCache()).toEqual([]);

    fireEvent.click(dialogo.getByRole("button", { name: "Copiar" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(SECRETO));

    // Sin el secreto a la vista no hay cómo recuperarlo: Escape no lo cierra, solo «Cerrar».
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape", code: "Escape" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(dialogo.queryByRole("button", { name: "Close" })).not.toBeInTheDocument();

    fireEvent.click(dialogo.getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByDisplayValue(SECRETO)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(SECRETO);
    expect(secretosEnLaCache()).toEqual([]);
    expect(toast.success).toHaveBeenCalledWith("Webhook creado");
    // Se vuelve a pedir la configuración para mostrar lo guardado.
    expect(adminGetWebhook).toHaveBeenCalledTimes(2);
  });

  it("si la copia falla, avisa", async () => {
    writeText.mockRejectedValue(new Error("denegado"));
    (adminUpsertWebhook as jest.Mock).mockResolvedValue({ webhook: webhook(), signingSecret: SECRETO });
    montar();
    const s = await seccion();
    fireEvent.change(await s.findByLabelText("URL del webhook"), { target: { value: URL_WEBHOOK } });
    fireEvent.click(s.getByRole("button", { name: "Crear webhook" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Copiar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo copiar el secreto. Selecciónalo y cópialo a mano."));
  });

  it("manda el header (nombre y valor) y solo los estados elegidos", async () => {
    (adminUpsertWebhook as jest.Mock).mockResolvedValue({ webhook: webhook(), signingSecret: SECRETO });
    montar();
    const s = await seccion();
    fireEvent.change(await s.findByLabelText("URL del webhook"), { target: { value: `  ${URL_WEBHOOK}  ` } });
    fireEvent.change(s.getByLabelText("Nombre del header"), { target: { value: "X-Token" } });
    fireEvent.change(s.getByLabelText("Valor del header"), { target: { value: "Bearer abc123" } });
    fireEvent.click(s.getByLabelText("Todos los estados"));
    // Sin ningún estado elegido no se puede guardar.
    expect(s.getByRole("button", { name: "Crear webhook" })).toBeDisabled();
    expect(s.getByText("Elige al menos un estado.")).toBeInTheDocument();
    fireEvent.click(s.getByLabelText("Entregado"));
    fireEvent.click(s.getByLabelText("Anulado"));
    fireEvent.click(s.getByRole("button", { name: "Crear webhook" }));
    await waitFor(() =>
      expect(adminUpsertWebhook).toHaveBeenCalledWith("c1", {
        url: URL_WEBHOOK,
        authHeaderName: "X-Token",
        authHeaderValue: "Bearer abc123",
        statuses: ["ENTREGADO", "ANULADO"],
      }),
    );
  });

  it("un nombre de header sin valor no se puede guardar y dice por qué", async () => {
    montar();
    const s = await seccion();
    fireEvent.change(await s.findByLabelText("URL del webhook"), { target: { value: URL_WEBHOOK } });
    fireEvent.change(s.getByLabelText("Nombre del header"), { target: { value: "X-Token" } });
    expect(s.getByRole("button", { name: "Crear webhook" })).toBeDisabled();
    expect(s.getByText("Para poner o cambiar el nombre del header hay que escribir también su valor.")).toBeInTheDocument();
    fireEvent.change(s.getByLabelText("Valor del header"), { target: { value: "abc" } });
    expect(s.getByRole("button", { name: "Crear webhook" })).toBeEnabled();
  });

  it("si el backend rechaza la URL, muestra su mensaje y no abre el diálogo", async () => {
    (adminUpsertWebhook as jest.Mock).mockRejectedValue(errorHttp(400, "La URL tiene que empezar con https://."));
    montar();
    const s = await seccion();
    fireEvent.change(await s.findByLabelText("URL del webhook"), { target: { value: "http://hooks.wizybot.example" } });
    fireEvent.click(s.getByRole("button", { name: "Crear webhook" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La URL tiene que empezar con https://."));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("el valor del header no es un campo de contraseña (el gestor de contraseñas podría cambiar el token) y sale enmascarado", async () => {
    montar();
    const s = await seccion();
    const campo = await s.findByLabelText("Valor del header");
    expect(campo).toHaveAttribute("type", "text");
    expect(campo).toHaveAttribute("autocomplete", "off");
    expect(campo).toHaveAttribute("spellcheck", "false");
    expect(campo).toHaveAttribute("data-1p-ignore");
    expect(campo).toHaveAttribute("data-lpignore", "true");
    // Se ve como puntos, nunca en claro.
    expect((campo as HTMLInputElement).style.getPropertyValue("-webkit-text-security")).toBe("disc");
    fireEvent.change(campo, { target: { value: "Bearer abc123" } });
    expect(campo).toHaveValue("Bearer abc123");
  });

  it("el nombre del header y la URL tampoco piden al gestor de contraseñas", async () => {
    montar();
    const s = await seccion();
    expect(await s.findByLabelText("Nombre del header")).toHaveAttribute("autocomplete", "off");
    expect(s.getByLabelText("URL del webhook")).toHaveAttribute("autocomplete", "off");
  });

  it("la pista de la URL dice que solo se acepta https por el puerto 443 y está atada al campo", async () => {
    montar();
    const s = await seccion();
    const campo = await s.findByLabelText("URL del webhook");
    expect(campo).toHaveAccessibleDescription(/https en el puerto 443/);
    expect(campo).toHaveAccessibleDescription(/no una IP/);
  });

  it("el aviso «falta el valor» está atado al campo del valor mientras se muestra, y no queda atado después", async () => {
    montar();
    const s = await seccion();
    const valor = await s.findByLabelText("Valor del header");
    expect(valor).not.toHaveAttribute("aria-describedby");
    fireEvent.change(s.getByLabelText("Nombre del header"), { target: { value: "X-Token" } });
    expect(valor).toHaveAccessibleDescription("Para poner o cambiar el nombre del header hay que escribir también su valor.");
    fireEvent.change(valor, { target: { value: "abc" } });
    expect(valor).not.toHaveAttribute("aria-describedby");
  });

  it("con la conexión desconectada no ofrece crear nada", async () => {
    montar(conexion({ status: "disconnected" }));
    const s = await seccion();
    expect(await s.findByText("Sin webhook configurado.")).toBeInTheDocument();
    expect(s.queryByLabelText("URL del webhook")).not.toBeInTheDocument();
    expect(s.queryByRole("button", { name: "Crear webhook" })).not.toBeInTheDocument();
  });
});

describe("con webhook", () => {
  it("no muestra el secreto ni el valor del header, y sí los últimos 4 cuando vienen", async () => {
    (adminGetWebhook as jest.Mock).mockResolvedValue(webhook({ authHeaderName: "Authorization", authHeaderLast4: "ab12" }));
    montar();
    const s = await seccion();
    expect(await s.findByLabelText("URL del webhook")).toHaveValue(URL_WEBHOOK);
    expect(s.getByLabelText("Nombre del header")).toHaveValue("Authorization");
    // El valor nunca vuelve del backend: el campo queda vacío y dice que lo guardado no se cambia si se deja así.
    expect(s.getByLabelText("Valor del header")).toHaveValue("");
    expect(s.getByText(/Valor guardado: termina en ab12/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("whsec_");
    expect(s.getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
  });

  it("sin últimos 4 (valor corto) no inventa nada: dice que hay un valor guardado que no se muestra", async () => {
    (adminGetWebhook as jest.Mock).mockResolvedValue(webhook({ authHeaderName: "X-Token", authHeaderLast4: null }));
    montar();
    const s = await seccion();
    expect(await s.findByText(/Hay un valor guardado, que no se muestra/)).toBeInTheDocument();
    expect(s.queryByText(/termina en/)).not.toBeInTheDocument();
  });

  it("sin header no habla de valor guardado", async () => {
    montar();
    const s = await seccion();
    await s.findByLabelText("URL del webhook");
    expect(s.queryByText(/Valor guardado/)).not.toBeInTheDocument();
    expect(s.queryByText(/Hay un valor guardado/)).not.toBeInTheDocument();
  });

  it("muestra el estado «Activo», el último éxito y las fallas seguidas", async () => {
    (adminGetWebhook as jest.Mock).mockResolvedValue(webhook({ lastSuccessAt: "2026-12-10T12:00:00Z", consecutiveFailures: 2 }));
    montar();
    const s = await seccion();
    expect(await s.findByText("Activo")).toBeInTheDocument();
    expect(s.getByText("hace 3 h")).toBeInTheDocument();
    expect(s.getByText("2")).toBeInTheDocument();
    expect(s.getByRole("button", { name: "Pausar" })).toBeEnabled();
    expect(s.queryByRole("button", { name: "Activar" })).not.toBeInTheDocument();
    expect(s.queryByText(new RegExp(AVISO_ACTIVAR))).not.toBeInTheDocument();
  });

  it("guardar un cambio de URL manda lo del formulario y no abre diálogo (no hay secreto nuevo)", async () => {
    (adminUpsertWebhook as jest.Mock).mockResolvedValue({ webhook: webhook({ url: "https://hooks.wizybot.example/otro" }), signingSecret: null });
    montar();
    const s = await seccion();
    fireEvent.change(await s.findByLabelText("URL del webhook"), { target: { value: "https://hooks.wizybot.example/otro" } });
    fireEvent.click(s.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(adminUpsertWebhook).toHaveBeenCalledWith("c1", { url: "https://hooks.wizybot.example/otro", statuses: [] }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Webhook actualizado"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("cambiar el nombre del header sin escribir el valor no se puede guardar; con el valor sí", async () => {
    (adminGetWebhook as jest.Mock).mockResolvedValue(webhook({ authHeaderName: "Authorization", authHeaderLast4: "ab12" }));
    (adminUpsertWebhook as jest.Mock).mockResolvedValue({ webhook: webhook(), signingSecret: null });
    montar();
    const s = await seccion();
    fireEvent.change(await s.findByLabelText("Nombre del header"), { target: { value: "X-Token" } });
    expect(s.getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
    expect(s.getByText("Para poner o cambiar el nombre del header hay que escribir también su valor.")).toBeInTheDocument();
    fireEvent.change(s.getByLabelText("Valor del header"), { target: { value: "nuevo-valor-123" } });
    fireEvent.click(s.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() =>
      expect(adminUpsertWebhook).toHaveBeenCalledWith("c1", {
        url: URL_WEBHOOK,
        authHeaderName: "X-Token",
        authHeaderValue: "nuevo-valor-123",
        statuses: [],
      }),
    );
  });

  it("escribir solo el valor (mismo nombre) lo manda sin nombre y se vacía al guardar", async () => {
    (adminGetWebhook as jest.Mock).mockResolvedValue(webhook({ authHeaderName: "Authorization", authHeaderLast4: "ab12" }));
    (adminUpsertWebhook as jest.Mock).mockResolvedValue({ webhook: webhook(), signingSecret: null });
    montar();
    const s = await seccion();
    fireEvent.change(await s.findByLabelText("Valor del header"), { target: { value: "Bearer nuevo-0987" } });
    fireEvent.click(s.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() =>
      expect(adminUpsertWebhook).toHaveBeenCalledWith("c1", { url: URL_WEBHOOK, authHeaderValue: "Bearer nuevo-0987", statuses: [] }),
    );
    await waitFor(() => expect(s.getByLabelText("Valor del header")).toHaveValue(""));
  });

  it("«Quitar el header» manda el valor en null", async () => {
    (adminGetWebhook as jest.Mock).mockResolvedValue(webhook({ authHeaderName: "Authorization", authHeaderLast4: "ab12" }));
    (adminUpsertWebhook as jest.Mock).mockResolvedValue({ webhook: webhook(), signingSecret: null });
    montar();
    const s = await seccion();
    fireEvent.click(await s.findByLabelText("Quitar el header de autorización"));
    fireEvent.click(s.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(adminUpsertWebhook).toHaveBeenCalledWith("c1", { url: URL_WEBHOOK, authHeaderValue: null, statuses: [] }));
  });

  it("viene con los estados que ya tenía elegidos", async () => {
    (adminGetWebhook as jest.Mock).mockResolvedValue(webhook({ statuses: ["ENTREGADO", "ANULADO"] }));
    montar();
    const s = await seccion();
    expect(await s.findByLabelText("Todos los estados")).not.toBeChecked();
    expect(s.getByLabelText("Entregado")).toBeChecked();
    expect(s.getByLabelText("Anulado")).toBeChecked();
    expect(s.getByLabelText("Pendiente")).not.toBeChecked();
  });

  it("pausar llama a adminSetWebhookActive(false) y vuelve a pedir la configuración", async () => {
    (adminSetWebhookActive as jest.Mock).mockResolvedValue(webhook({ active: false, disabledReason: "manual", disabledAt: "2026-12-10T14:00:00Z" }));
    montar();
    const s = await seccion();
    fireEvent.click(await s.findByRole("button", { name: "Pausar" }));
    await waitFor(() => expect(adminSetWebhookActive).toHaveBeenCalledWith("c1", false));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Webhook pausado"));
    await waitFor(() => expect(adminGetWebhook).toHaveBeenCalledTimes(2));
  });

  it("si el backend rechaza el cambio, muestra su mensaje", async () => {
    (adminSetWebhookActive as jest.Mock).mockRejectedValue(errorHttp(409, "La conexión fue desconectada: no se puede cambiar su webhook."));
    montar();
    const s = await seccion();
    fireEvent.click(await s.findByRole("button", { name: "Pausar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La conexión fue desconectada: no se puede cambiar su webhook."));
  });
});

describe("estado: pausado o desactivado", () => {
  it("pausado a mano dice «Pausado por Powip» y ofrece Activar con el aviso", async () => {
    (adminGetWebhook as jest.Mock).mockResolvedValue(webhook({ active: false, disabledReason: "manual", disabledAt: "2026-12-10T14:00:00Z" }));
    montar();
    const s = await seccion();
    expect(await s.findByText("Pausado por Powip")).toBeInTheDocument();
    expect(s.getByText(new RegExp(AVISO_ACTIVAR))).toBeInTheDocument();
    expect(s.queryByRole("button", { name: "Pausar" })).not.toBeInTheDocument();
    expect(s.getByRole("button", { name: "Activar" })).toBeEnabled();
  });

  it("desactivado por un 410: dice «Desactivado por Powip (automático)» con la fecha y el motivo", async () => {
    (adminGetWebhook as jest.Mock).mockResolvedValue(webhook({ active: false, disabledReason: "gone", disabledAt: "2026-12-10T15:00:00Z" }));
    montar();
    const s = await seccion();
    expect(await s.findByText("Desactivado: la URL ya no existe (410)")).toBeInTheDocument();
    expect(s.getByText("Desactivado por Powip (automático) el 10-12-2026 10:00: la URL ya no existe (410).")).toBeInTheDocument();
  });

  it("desactivado por fallas: muestra el motivo y el botón Activar con el aviso; Activar llama al servicio", async () => {
    (adminGetWebhook as jest.Mock).mockResolvedValue(
      webhook({ active: false, disabledReason: "failing", disabledAt: "2026-12-10T15:00:00Z", consecutiveFailures: 48 }),
    );
    (adminSetWebhookActive as jest.Mock).mockResolvedValue(webhook());
    montar();
    const s = await seccion();
    expect(await s.findByText("Desactivado: fallas durante 24 h")).toBeInTheDocument();
    expect(s.getByText("Desactivado por Powip (automático) el 10-12-2026 10:00: fallas durante 24 h.")).toBeInTheDocument();
    expect(s.getByText(new RegExp(AVISO_ACTIVAR))).toBeInTheDocument();
    fireEvent.click(s.getByRole("button", { name: "Activar" }));
    await waitFor(() => expect(adminSetWebhookActive).toHaveBeenCalledWith("c1", true));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Webhook activado"));
  });

  it("con la conexión desconectada solo se puede pausar, no activar ni cambiar la configuración", async () => {
    (adminGetWebhook as jest.Mock).mockResolvedValue(webhook());
    montar(conexion({ status: "disconnected" }));
    const s = await seccion();
    expect(await s.findByRole("button", { name: "Pausar" })).toBeEnabled();
    expect(s.queryByRole("button", { name: "Guardar cambios" })).not.toBeInTheDocument();
    expect(s.queryByRole("button", { name: "Rotar secreto" })).not.toBeInTheDocument();
    expect(s.queryByLabelText("Valor del header")).not.toBeInTheDocument();
  });

  it("desconectada y pausada no ofrece Activar", async () => {
    (adminGetWebhook as jest.Mock).mockResolvedValue(webhook({ active: false, disabledReason: "manual", disabledAt: "2026-12-10T14:00:00Z" }));
    montar(conexion({ status: "disconnected" }));
    const s = await seccion();
    expect(await s.findByText("Pausado por Powip")).toBeInTheDocument();
    expect(s.queryByRole("button", { name: "Activar" })).not.toBeInTheDocument();
  });
});

describe("rotar el secreto", () => {
  it("pide confirmación, muestra el secreto nuevo una sola vez y no lo deja en la caché", async () => {
    (adminRotateWebhookSecret as jest.Mock).mockResolvedValue(SECRETO_NUEVO);
    montar();
    const s = await seccion();
    fireEvent.click(await s.findByRole("button", { name: "Rotar secreto" }));
    const confirmacion = within(await screen.findByRole("alertdialog"));
    expect(adminRotateWebhookSecret).not.toHaveBeenCalled();
    expect(confirmacion.getByText(/el secreto anterior deja de servir en el acto/)).toBeInTheDocument();
    fireEvent.click(confirmacion.getByRole("button", { name: "Rotar" }));

    const dialogo = within(await screen.findByRole("dialog"));
    expect(adminRotateWebhookSecret).toHaveBeenCalledWith("c1");
    expect(dialogo.getByDisplayValue(SECRETO_NUEVO)).toHaveAttribute("readonly");
    expect(dialogo.getByText(new RegExp(AVISO_UNA_VEZ))).toBeInTheDocument();
    expect(secretosEnLaCache()).toEqual([]);
    fireEvent.click(dialogo.getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(document.body.textContent).not.toContain(SECRETO_NUEVO);
    expect(secretosEnLaCache()).toEqual([]);
  });

  it("«Cancelar» no rota nada", async () => {
    montar();
    const s = await seccion();
    fireEvent.click(await s.findByRole("button", { name: "Rotar secreto" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(adminRotateWebhookSecret).not.toHaveBeenCalled();
  });

  it("si el backend no devuelve el secreto, lo avisa y deja la confirmación abierta (no se cierra en silencio)", async () => {
    (adminRotateWebhookSecret as jest.Mock).mockResolvedValue(undefined);
    montar();
    const s = await seccion();
    fireEvent.click(await s.findByRole("button", { name: "Rotar secreto" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Rotar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("no devolvió el secreto nuevo")));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("si el backend rechaza, muestra su mensaje y no abre el diálogo del secreto", async () => {
    (adminRotateWebhookSecret as jest.Mock).mockRejectedValue(errorHttp(503, "Falta configurar la clave secreta de los partners."));
    montar();
    const s = await seccion();
    fireEvent.click(await s.findByRole("button", { name: "Rotar secreto" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Rotar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Falta configurar la clave secreta de los partners."));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("Enviar prueba", () => {
  it("muestra el código HTTP y la latencia", async () => {
    (adminTestWebhook as jest.Mock).mockResolvedValue({ ok: true, status: 200, latencyMs: 143 });
    montar();
    const s = await seccion();
    fireEvent.click(await s.findByRole("button", { name: "Enviar prueba" }));
    await waitFor(() => expect(adminTestWebhook).toHaveBeenCalledWith("c1"));
    expect(await s.findByText("Respondió 200 en 143 ms.")).toBeInTheDocument();
  });

  it("una respuesta con error la cuenta como falla, con el código y los ms", async () => {
    (adminTestWebhook as jest.Mock).mockResolvedValue({ ok: false, status: 500, latencyMs: 87, error: "http_error" });
    montar();
    const s = await seccion();
    fireEvent.click(await s.findByRole("button", { name: "Enviar prueba" }));
    expect(await s.findByText(/La prueba falló: respondió 500 en 87 ms/)).toBeInTheDocument();
  });

  it("sin respuesta del servidor muestra el motivo en español y los ms", async () => {
    (adminTestWebhook as jest.Mock).mockResolvedValue({ ok: false, latencyMs: 3001, error: "network_error" });
    montar();
    const s = await seccion();
    fireEvent.click(await s.findByRole("button", { name: "Enviar prueba" }));
    expect(await s.findByText(/La prueba falló: no se pudo conectar con la URL \(3001 ms\)/)).toBeInTheDocument();
  });

  it("un status nulo (JSON con null) cuenta como sin código: no dice «respondió null»", async () => {
    (adminTestWebhook as jest.Mock).mockResolvedValue({ ok: true, status: null, latencyMs: 143 });
    montar();
    const s = await seccion();
    fireEvent.click(await s.findByRole("button", { name: "Enviar prueba" }));
    expect(await s.findByText("Respondió en 143 ms.")).toBeInTheDocument();
  });

  it("un fallo con status nulo dice el motivo y no «respondió null»", async () => {
    (adminTestWebhook as jest.Mock).mockResolvedValue({ ok: false, status: null, latencyMs: 31, error: "timeout" });
    montar();
    const s = await seccion();
    fireEvent.click(await s.findByRole("button", { name: "Enviar prueba" }));
    expect(await s.findByText("La prueba falló: la URL no respondió a tiempo (31 ms).")).toBeInTheDocument();
  });

  it("una respuesta correcta sin código no inventa uno: dice solo los ms", async () => {
    (adminTestWebhook as jest.Mock).mockResolvedValue({ ok: true, latencyMs: 143 });
    montar();
    const s = await seccion();
    fireEvent.click(await s.findByRole("button", { name: "Enviar prueba" }));
    expect(await s.findByText("Respondió en 143 ms.")).toBeInTheDocument();
    expect(s.queryByText(/200/)).not.toBeInTheDocument();
  });

  it.each([
    ["http_error", "el servidor respondió con error"],
    ["timeout", "la URL no respondió a tiempo"],
    ["network_error", "no se pudo conectar con la URL"],
    ["ssrf_blocked", "la URL se bloqueó por seguridad"],
  ])("el error %s de la prueba se traduce al español", async (error, texto) => {
    (adminTestWebhook as jest.Mock).mockResolvedValue({ ok: false, latencyMs: 12, error });
    montar();
    const s = await seccion();
    fireEvent.click(await s.findByRole("button", { name: "Enviar prueba" }));
    expect(await s.findByText(`La prueba falló: ${texto} (12 ms).`)).toBeInTheDocument();
    expect(s.queryByText(new RegExp(error))).not.toBeInTheDocument();
  });

  // Fallan antes de abrir la conexión: el backend manda 0 ms y no hubo nada que medir, así que no se muestran.
  it.each([
    ["decrypt_failed", "no se pudo leer el secreto guardado"],
    ["header_invalid", "el header guardado ya no es válido; vuelve a cargarlo"],
  ])("el error %s no se envió: se traduce y no dice «(0 ms)»", async (error, texto) => {
    (adminTestWebhook as jest.Mock).mockResolvedValue({ ok: false, latencyMs: 0, error });
    montar();
    const s = await seccion();
    fireEvent.click(await s.findByRole("button", { name: "Enviar prueba" }));
    expect(await s.findByText(`La prueba falló: ${texto}.`)).toBeInTheDocument();
    expect(s.queryByText(/ms\)/)).not.toBeInTheDocument();
    expect(s.queryByText(new RegExp(error))).not.toBeInTheDocument();
  });

  it("un 0 ms de otro error (network_error) sí se muestra: es una medida real", async () => {
    (adminTestWebhook as jest.Mock).mockResolvedValue({ ok: false, latencyMs: 0, error: "network_error" });
    montar();
    const s = await seccion();
    fireEvent.click(await s.findByRole("button", { name: "Enviar prueba" }));
    expect(await s.findByText("La prueba falló: no se pudo conectar con la URL (0 ms).")).toBeInTheDocument();
  });

  it("un código con el nombre de una propiedad de Object («constructor») sale tal cual, no una función", async () => {
    (adminTestWebhook as jest.Mock).mockResolvedValue({ ok: false, latencyMs: 9, error: "constructor" });
    montar();
    const s = await seccion();
    fireEvent.click(await s.findByRole("button", { name: "Enviar prueba" }));
    expect(await s.findByText("La prueba falló: constructor (9 ms).")).toBeInTheDocument();
  });

  it("un error que la pantalla no conoce sale tal cual, sin cambiarle las mayúsculas", async () => {
    (adminTestWebhook as jest.Mock).mockResolvedValue({ ok: false, latencyMs: 50, error: "CODIGO_RARO" });
    montar();
    const s = await seccion();
    fireEvent.click(await s.findByRole("button", { name: "Enviar prueba" }));
    expect(await s.findByText("La prueba falló: CODIGO_RARO (50 ms).")).toBeInTheDocument();
  });

  it("si el backend rechaza (límite de pruebas) muestra su mensaje", async () => {
    (adminTestWebhook as jest.Mock).mockRejectedValue(errorHttp(429, "Demasiadas pruebas. Intenta en un minuto."));
    montar();
    const s = await seccion();
    fireEvent.click(await s.findByRole("button", { name: "Enviar prueba" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Demasiadas pruebas. Intenta en un minuto."));
  });

  it.each(["suspended", "pending_consent"] as const)("con la conexión %s, Enviar prueba está deshabilitado y dice por qué", async (status) => {
    montar(conexion({ status }));
    const s = await seccion();
    expect(await s.findByRole("button", { name: "Enviar prueba" })).toBeDisabled();
    expect(s.getByText("La conexión no está activa")).toBeInTheDocument();
    expect(adminTestWebhook).not.toHaveBeenCalled();
  });

  it("con la conexión activa no muestra ese aviso", async () => {
    montar();
    const s = await seccion();
    expect(await s.findByRole("button", { name: "Enviar prueba" })).toBeEnabled();
    expect(s.queryByText("La conexión no está activa")).not.toBeInTheDocument();
  });
});

describe("entregas", () => {
  it("dice que no hay entregas cuando la lista viene vacía", async () => {
    montar();
    const s = await seccion();
    expect(await s.findByText("Todavía no hay entregas.")).toBeInTheDocument();
    expect(adminListWebhookDeliveries).toHaveBeenCalledWith("c1");
  });

  it("lista evento, estado del pedido, estado de la entrega, intentos, último código y vencimiento", async () => {
    (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([
      entrega(),
      entrega({ id: "d2", eventId: "evt_1002", eventType: "order.created", status: "PENDIENTE", previousStatus: null, state: "pending", attempts: 0, lastStatusCode: null }),
    ]);
    montar();
    const f1 = await fila("evt_1001");
    expect(f1.getByText("Cambio de estado")).toBeInTheDocument();
    expect(f1.getByText("Pendiente → Preparado")).toBeInTheDocument();
    expect(f1.getByText("Entregada")).toBeInTheDocument();
    expect(f1.getByText("200")).toBeInTheDocument();
    expect(f1.getByText("13-12-2026 09:00")).toBeInTheDocument();
    const f2 = await fila("evt_1002");
    expect(f2.getByText("Pedido creado")).toBeInTheDocument();
    expect(f2.getByText("Pendiente")).toBeInTheDocument();
    expect(f2.getByText("En cola")).toBeInTheDocument();
    // Sin intentos ni código todavía.
    expect(f2.getAllByText("—").length).toBeGreaterThanOrEqual(1);
    // Una entregada o en cola no se reenvía.
    expect(f1.queryByRole("button", { name: /Reenviar/ })).not.toBeInTheDocument();
    expect(f2.queryByRole("button", { name: /Reenviar/ })).not.toBeInTheDocument();
  });

  it("Reenviar llama al servicio y refresca la tabla", async () => {
    (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([
      entrega({ id: "d9", eventId: "evt_9", state: "dead", attempts: 10, lastStatusCode: 500, lastError: "http_error", succeededAt: null }),
    ]);
    (adminResendWebhookDelivery as jest.Mock).mockResolvedValue(undefined);
    montar();
    const f = await fila("evt_9");
    expect(f.getByText("Sin más intentos")).toBeInTheDocument();
    fireEvent.click(f.getByRole("button", { name: "Reenviar evt_9" }));
    await waitFor(() => expect(adminResendWebhookDelivery).toHaveBeenCalledWith("c1", "d9"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Entrega puesta en cola de nuevo"));
    await waitFor(() => expect(adminListWebhookDeliveries).toHaveBeenCalledTimes(2));
  });

  it("si el reenvío se rechaza muestra el mensaje del backend", async () => {
    (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([entrega({ id: "d9", eventId: "evt_9", state: "failed", lastError: "http_error", lastStatusCode: 502 })]);
    (adminResendWebhookDelivery as jest.Mock).mockRejectedValue(errorHttp(409, "Se descartó porque la conexión no estaba activa."));
    montar();
    fireEvent.click((await fila("evt_9")).getByRole("button", { name: "Reenviar evt_9" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Se descartó porque la conexión no estaba activa."));
  });

  it.each([
    ["dead", "http_error"],
    ["failed", "network_error"],
    ["skipped", "order_not_visible"],
  ] as const)("una %s por %s ofrece Reenviar", async (state, lastError) => {
    (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([entrega({ id: "d3", eventId: "evt_3", state, lastError })]);
    montar();
    expect((await fila("evt_3")).getByRole("button", { name: "Reenviar evt_3" })).toBeEnabled();
  });

  it("una dead con connection_inactive no ofrece Reenviar y dice por qué", async () => {
    (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([
      entrega({ id: "d4", eventId: "evt_4", state: "dead", lastError: "connection_inactive", attempts: 0, lastStatusCode: null, succeededAt: null }),
    ]);
    montar();
    const f = await fila("evt_4");
    expect(f.getByText("Descartada: la conexión no estaba activa")).toBeInTheDocument();
    expect(f.queryByRole("button", { name: /Reenviar/ })).not.toBeInTheDocument();
  });

  it("una diferida muestra «Esperando que se confirme el pedido», no una falla, y no ofrece Reenviar", async () => {
    (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([
      entrega({ id: "d5", eventId: "evt_5", status: "PENDIENTE", previousStatus: null, eventType: "order.created", state: "failed", lastError: "awaiting_confirmation", attempts: 0, lastStatusCode: null, succeededAt: null }),
    ]);
    montar();
    const f = await fila("evt_5");
    expect(f.getByText("Esperando que se confirme el pedido")).toBeInTheDocument();
    expect(f.queryByText(/falla/i)).not.toBeInTheDocument();
    expect(f.queryByText(/awaiting_confirmation/)).not.toBeInTheDocument();
    expect(f.queryByRole("button", { name: /Reenviar/ })).not.toBeInTheDocument();
  });

  it("una lead_not_confirmed muestra «El pedido no se confirmó a tiempo» y ofrece Reenviar", async () => {
    (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([
      entrega({ id: "d6", eventId: "evt_6", state: "skipped", lastError: "lead_not_confirmed", attempts: 0, lastStatusCode: null, succeededAt: null }),
    ]);
    montar();
    const f = await fila("evt_6");
    expect(f.getByText("El pedido no se confirmó a tiempo")).toBeInTheDocument();
    expect(f.queryByText(/lead_not_confirmed/)).not.toBeInTheDocument();
    expect(f.getByRole("button", { name: "Reenviar evt_6" })).toBeEnabled();
  });

  it("una lead_superseded muestra «Incluido en el aviso de confirmación» y no ofrece Reenviar", async () => {
    (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([
      entrega({ id: "d7", eventId: "evt_7", state: "skipped", lastError: "lead_superseded", attempts: 0, lastStatusCode: null, succeededAt: null }),
    ]);
    montar();
    const f = await fila("evt_7");
    expect(f.getByText("Incluido en el aviso de confirmación")).toBeInTheDocument();
    expect(f.queryByText(/lead_superseded/)).not.toBeInTheDocument();
    expect(f.queryByRole("button", { name: /Reenviar/ })).not.toBeInTheDocument();
  });

  it("un motivo que la pantalla no conoce se muestra tal cual, sin romper la fila", async () => {
    (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([
      entrega({ id: "d8", eventId: "evt_8", state: "skipped", lastError: "motivo_nuevo", status: "RAROESTADO", previousStatus: null }),
    ]);
    montar();
    const f = await fila("evt_8");
    expect(f.getByText("RAROESTADO")).toBeInTheDocument();
    expect(f.getByText("motivo_nuevo")).toBeInTheDocument();
  });

  // Los `last_error` que escribe el despachador de ms-integrations, con el estado en que los deja.
  it.each([
    ["dead", "expired", "Venció antes de entregarse"],
    ["dead", "connection_inactive", "Descartada: la conexión no estaba activa"],
    ["skipped", "order_not_visible", "El pedido no es visible para Wizybot"],
    ["failed", "awaiting_confirmation", "Esperando que se confirme el pedido"],
    ["skipped", "lead_not_confirmed", "El pedido no se confirmó a tiempo"],
    ["skipped", "lead_superseded", "Incluido en el aviso de confirmación"],
    ["skipped", "status_filtered", "El estado no está entre los que se avisan"],
    ["failed", "build_failed", "No se pudo armar el aviso"],
    ["failed", "decrypt_failed", "No se pudo leer el secreto guardado"],
    ["failed", "header_invalid", "El header guardado ya no es válido; vuelve a cargarlo"],
    ["dead", "ssrf_blocked", "La URL se bloqueó por seguridad"],
    ["failed", "ventas_unavailable", "Powip no pudo leer el pedido; se reintenta solo"],
    ["failed", "attribution_unavailable", "Powip no pudo comprobar de quién es el pedido; se reintenta solo"],
    ["failed", "internal_error", "Error interno de Powip"],
    ["failed", "http_error", "El servidor respondió con error"],
    ["failed", "network_error", "No se pudo conectar con la URL"],
    ["dead", "timeout", "La URL no respondió a tiempo"],
  ])("una entrega %s con %s se lee en español y no muestra el código", async (state, lastError, texto) => {
    (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([
      entrega({ id: "dx", eventId: "evt_x", state: state as PartnerWebhookDelivery["state"], lastError, lastStatusCode: null }),
    ]);
    montar();
    const f = await fila("evt_x");
    expect(f.getByText(texto)).toBeInTheDocument();
    expect(f.queryByText(lastError)).not.toBeInTheDocument();
  });

  it("un 410 llega como http_error con el código 410 y se lee «La URL ya no existe (410)»", async () => {
    (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([
      entrega({ id: "d10", eventId: "evt_410", state: "dead", lastError: "http_error", lastStatusCode: 410, attempts: 1, succeededAt: null }),
    ]);
    montar();
    const f = await fila("evt_410");
    expect(f.getByText("La URL ya no existe (410)")).toBeInTheDocument();
    expect(f.getByText("410")).toBeInTheDocument();
    expect(f.queryByText("El servidor respondió con error")).not.toBeInTheDocument();
    expect(f.getByRole("button", { name: "Reenviar evt_410" })).toBeEnabled();
  });

  it("un http_error con otro código no se lee como 410", async () => {
    (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([
      entrega({ id: "d11", eventId: "evt_502", state: "failed", lastError: "http_error", lastStatusCode: 502 }),
    ]);
    montar();
    const f = await fila("evt_502");
    expect(f.getByText("El servidor respondió con error")).toBeInTheDocument();
    expect(f.queryByText(/ya no existe/)).not.toBeInTheDocument();
  });

  it("si el estado del pedido viene nulo, muestra «—» y no rompe la fila", async () => {
    (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([
      entrega({ id: "dn", eventId: "evt_null", status: null, previousStatus: null }),
      entrega({ id: "dm", eventId: "evt_null2", status: null, previousStatus: "PENDIENTE" }),
    ]);
    montar();
    const f = await fila("evt_null");
    expect(f.getAllByText("—")).toHaveLength(1);
    expect((await fila("evt_null2")).getByText("Pendiente → —")).toBeInTheDocument();
  });

  describe("con la conexión que no está activa", () => {
    it.each(["suspended", "pending_consent", "disconnected"] as const)(
      "con la conexión %s, Reenviar queda deshabilitado con la misma pista que Enviar prueba y no llama al servicio",
      async (status) => {
        (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([
          entrega({ id: "d9", eventId: "evt_9", state: "dead", attempts: 10, lastStatusCode: 500, lastError: "http_error", succeededAt: null }),
        ]);
        montar(conexion({ status }));
        const f = await fila("evt_9");
        const boton = f.getByRole("button", { name: "Reenviar evt_9" });
        expect(boton).toBeDisabled();
        expect(boton).toHaveAttribute("title", "La conexión no está activa");
        expect(boton).toHaveAccessibleDescription("La conexión no está activa");
        fireEvent.click(boton);
        expect(adminResendWebhookDelivery).not.toHaveBeenCalled();
      },
    );

    it("con la conexión activa, Reenviar está habilitado y sin pista", async () => {
      (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([entrega({ id: "d9", eventId: "evt_9", state: "dead", lastError: "http_error", lastStatusCode: 500 })]);
      montar();
      const boton = (await fila("evt_9")).getByRole("button", { name: "Reenviar evt_9" });
      expect(boton).toBeEnabled();
      expect(boton).not.toHaveAttribute("title");
    });
  });

  describe("entregas diferidas (`deferred` del backend)", () => {
    it.each([null, "http_error", "motivo_nuevo", "network_error"])(
      "con deferred=true y lastError %s muestra «Esperando que se confirme el pedido» y no ofrece Reenviar",
      async (lastError) => {
        (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([
          entrega({ id: "dd", eventId: "evt_d", state: "failed", deferred: true, lastError, attempts: 0, lastStatusCode: null, succeededAt: null }),
        ]);
        montar();
        const f = await fila("evt_d");
        expect(f.getByText("Esperando que se confirme el pedido")).toBeInTheDocument();
        expect(f.queryByText(/falla/i)).not.toBeInTheDocument();
        if (lastError) expect(f.queryByText(lastError)).not.toBeInTheDocument();
        expect(f.queryByRole("button", { name: /Reenviar/ })).not.toBeInTheDocument();
      },
    );

    it("con deferred=false y awaiting_confirmation manda el backend: es una falla común y se puede reenviar", async () => {
      (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([
        entrega({ id: "df", eventId: "evt_f", state: "failed", deferred: false, lastError: "awaiting_confirmation", succeededAt: null }),
      ]);
      montar();
      const f = await fila("evt_f");
      expect(f.getByText("Con falla, se reintenta")).toBeInTheDocument();
      expect(f.getByRole("button", { name: "Reenviar evt_f" })).toBeEnabled();
    });

    it("sin el campo deferred sigue la regla de antes: failed + awaiting_confirmation es una espera", async () => {
      (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([
        entrega({ id: "da", eventId: "evt_a", state: "failed", lastError: "awaiting_confirmation", succeededAt: null }),
        entrega({ id: "db", eventId: "evt_b", state: "failed", lastError: "http_error", lastStatusCode: 502 }),
      ]);
      montar();
      const a = await fila("evt_a");
      expect(a.getByText("Esperando que se confirme el pedido")).toBeInTheDocument();
      expect(a.queryByRole("button", { name: /Reenviar/ })).not.toBeInTheDocument();
      expect((await fila("evt_b")).getByRole("button", { name: "Reenviar evt_b" })).toBeEnabled();
    });
  });

  it("la columna del estado del pedido se llama «Estado del pedido»", async () => {
    (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([entrega()]);
    montar();
    await fila("evt_1001");
    expect(screen.getByRole("columnheader", { name: "Estado del pedido" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Pedido" })).not.toBeInTheDocument();
  });

  it("un código con el nombre de una propiedad de Object («constructor») sale tal cual y no rompe la fila", async () => {
    (adminListWebhookDeliveries as jest.Mock).mockResolvedValue([
      entrega({ id: "dc", eventId: "evt_c", eventType: "constructor", state: "constructor" as PartnerWebhookDelivery["state"], status: "toString", previousStatus: "valueOf", lastError: "hasOwnProperty" }),
      entrega({ id: "dk", eventId: "evt_k", state: "skipped", status: "constructor", previousStatus: null, lastError: "constructor" }),
    ]);
    montar();
    const f = await fila("evt_c");
    // Evento, estado de la entrega, estados del pedido (anterior → actual) y motivo: cada uno, su código tal cual.
    expect(f.getByText("constructor", { selector: "span.font-medium" })).toBeInTheDocument();
    expect(f.getByText("valueOf → toString")).toBeInTheDocument();
    expect(f.getByText("hasOwnProperty")).toBeInTheDocument();
    const k = await fila("evt_k");
    expect(k.getAllByText("constructor")).toHaveLength(2);
  });

  it("si las entregas no cargan, lo dice y permite reintentar sin tapar el resto", async () => {
    (adminListWebhookDeliveries as jest.Mock).mockRejectedValueOnce(errorHttp(500, "boom")).mockResolvedValue([entrega()]);
    montar();
    const s = await seccion();
    expect(await s.findByText("No se pudieron leer las entregas.")).toBeInTheDocument();
    expect(s.getByRole("button", { name: "Enviar prueba" })).toBeEnabled();
    fireEvent.click(s.getByRole("button", { name: "Reintentar" }));
    expect(await s.findByText("evt_1001")).toBeInTheDocument();
  });

  it("«Actualizar» vuelve a pedir las entregas", async () => {
    montar();
    const s = await seccion();
    await s.findByText("Todavía no hay entregas.");
    fireEvent.click(s.getByRole("button", { name: "Actualizar" }));
    await waitFor(() => expect(adminListWebhookDeliveries).toHaveBeenCalledTimes(2));
  });
});

describe("si la configuración no carga", () => {
  it("lo dice y permite reintentar", async () => {
    (adminGetWebhook as jest.Mock).mockRejectedValueOnce(errorHttp(500, "boom")).mockResolvedValue(webhook());
    montar();
    const s = await seccion();
    expect(await s.findByText("No se pudo leer el webhook.")).toBeInTheDocument();
    fireEvent.click(s.getByRole("button", { name: "Reintentar" }));
    expect(await s.findByLabelText("URL del webhook")).toHaveValue(URL_WEBHOOK);
  });
});
