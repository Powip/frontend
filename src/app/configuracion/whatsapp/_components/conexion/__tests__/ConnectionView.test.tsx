import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WHATSAPP_CONNECTION_TYPES } from "@/features/whatsapp/enums/whatsapp.enums";
import { resolveEffectivePermissions } from "@/features/whatsapp/utils/whatsapp-permissions.util";
import {
  accountsFixture,
  assistedQueueFixture,
  CONNECTION_FIXTURE_NOW,
  connectedStatusFixture,
  connectionStoresFixture,
  contingencyFixture,
  liviiAccountFixture,
  partialAccountFixture,
  pricingFixture,
  redQualityAccountFixture,
  stalePricingFixture,
  testRunFixtures,
  usageFixture,
} from "@/mocks/whatsapp/whatsapp-connection.fixtures";
import { conversationAgentsFixture } from "@/mocks/whatsapp/whatsapp-conversation.fixtures";
import { schedulingTemplatesFixture } from "@/mocks/whatsapp/whatsapp-scheduling.fixtures";
import { ConnectionView, type ConnectionViewProps } from "../ConnectionView";

beforeAll(() => {
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

const PENDING = { kind: "pending-integration" } as const;

function props(overrides: Partial<ConnectionViewProps> = {}): ConnectionViewProps {
  return {
    stores: connectionStoresFixture,
    storeId: "store-livii",
    onStoreChange: jest.fn(),
    now: CONNECTION_FIXTURE_NOW,
    canManage: true,
    effectivePermissions: resolveEffectivePermissions(null),
    status: PENDING,
    account: PENDING,
    accounts: PENDING,
    templates: PENDING,
    testRun: null,
    contingency: PENDING,
    agents: PENDING,
    assistedQueue: PENDING,
    pricing: PENDING,
    usage: PENDING,
    signupAvailable: false,
    mutations: {},
    ...overrides,
  };
}

function connected(overrides: Partial<ConnectionViewProps> = {}) {
  return props({
    status: { kind: "ready", data: connectedStatusFixture },
    account: { kind: "ready", data: liviiAccountFixture },
    accounts: { kind: "ready", data: accountsFixture },
    templates: { kind: "ready", data: schedulingTemplatesFixture },
    contingency: { kind: "ready", data: contingencyFixture },
    agents: { kind: "ready", data: conversationAgentsFixture },
    assistedQueue: { kind: "ready", data: assistedQueueFixture },
    pricing: { kind: "ready", data: pricingFixture },
    usage: { kind: "ready", data: usageFixture },
    ...overrides,
  });
}

const section = (name: string) => screen.getByRole("region", { name });

describe("Conexión sin backend", () => {
  it("no da por desconectada ni conectada a la tienda y bloquea acciones", () => {
    render(<ConnectionView {...props()} />);
    expect(screen.getByText("Estado de conexión pendiente de integración")).toBeInTheDocument();
    expect(within(section("Tipo de conexión")).queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByText(/Desconectado|Sin conectar/)).not.toBeInTheDocument();
    // Lo plegado se abre solo si algo no cargó, para que el aviso no quede escondido.
    expect(screen.getByRole("button", { name: "Enviar prueba" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(within(section("Costo de los mensajes")).queryByRole("table")).not.toBeInTheDocument();
  });
});

describe("Tipo de conexión", () => {
  const card = (name: RegExp) =>
    within(section("Tipo de conexión")).getByRole("listitem", { name });

  it.each([
    [WHATSAPP_CONNECTION_TYPES.API, /API oficial de WhatsApp/],
    [WHATSAPP_CONNECTION_TYPES.COEXISTENCE, /API \+ app WhatsApp Business/],
  ])("marca el tipo real (%s) sin ofrecer cambiarlo", (connectionType, name) => {
    render(
      <ConnectionView
        {...connected({
          status: { kind: "ready", data: { ...connectedStatusFixture, connectionType } },
        })}
      />,
    );
    const types = section("Tipo de conexión");
    expect(card(name)).toHaveAttribute("aria-current", "true");
    expect(
      within(types)
        .getAllByRole("listitem", { current: true })
        .filter((item) => item.hasAttribute("aria-labelledby")),
    ).toHaveLength(1);
    expect(within(types).queryByRole("radio")).not.toBeInTheDocument();
    expect(within(types).queryByRole("button", { name: "Cambiar" })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Conectado ·/)).not.toBeInTheDocument();
  });

  it("explica lo que «Solo app» no hace", () => {
    render(<ConnectionView {...connected()} />);
    const appOnly = card(/Solo app WhatsApp Business/);
    expect(appOnly).not.toHaveTextContent("En construcción");
    expect(appOnly).not.toHaveAttribute("aria-disabled");
    expect(appOnly).toHaveTextContent("No envía solo");
    expect(appOnly).toHaveTextContent("No recibe mensajes en Powip");
    expect(appOnly).toHaveTextContent("Sin Bandeja ni Pau");
  });

  it("muestra el tipo de cada número de la tienda", () => {
    const [first] = accountsFixture;
    render(
      <ConnectionView
        {...connected({
          accounts: {
            kind: "ready",
            data: [
              { ...first, id: "n1", phoneNumberId: "n1", connectionType: "coex" },
              { ...first, id: "n2", phoneNumberId: "n2", connectionType: "api", isPrimary: false },
            ],
          },
        })}
      />,
    );
    expect(screen.getByTestId("wa-number-n1")).toHaveTextContent("API + app WhatsApp Business");
    expect(screen.getByTestId("wa-number-n2")).toHaveTextContent("API oficial de WhatsApp");
  });
});

describe("Número conectado", () => {
  it("muestra los datos de Meta y copia IDs", () => {
    render(<ConnectionView {...connected()} />);
    const number = section("Número conectado");
    expect(within(number).getByText("LIVII Store")).toBeInTheDocument();
    expect(within(number).getByText("Alta")).toBeInTheDocument();
    expect(within(number).getByText("310 559 812 447 021")).toBeInTheDocument();
    expect(
      within(number).getByRole("progressbar", { name: "Uso del límite diario" }),
    ).toHaveAttribute("aria-valuenow", "31");
    expect(within(number).getByText("Activo · último evento hace 2 min")).toBeInTheDocument();
  });

  it("los datos faltantes dicen «Sin dato» y no se convierten en cero", () => {
    render(
      <ConnectionView
        {...connected({ account: { kind: "ready", data: partialAccountFixture } })}
      />,
    );
    const number = section("Número conectado");
    expect(within(number).getByText("Sin dato de Meta")).toBeInTheDocument();
    expect(within(number).getByText("Sin dato de uso")).toBeInTheDocument();
    expect(within(number).getByText("Meta no informó cuándo se reinicia")).toBeInTheDocument();
    expect(within(number).queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("con el reinicio vencido no inventa uno nuevo", () => {
    render(
      <ConnectionView
        {...connected({ account: { kind: "ready", data: redQualityAccountFixture } })}
      />,
    );
    expect(screen.getByText("Reinicio pendiente de confirmar por Meta")).toBeInTheDocument();
    expect(screen.getByText("Baja")).toBeInTheDocument();
  });

  it("desconectar pide confirmación con su efecto y queda bloqueado", async () => {
    const user = userEvent.setup({ delay: null });
    render(<ConnectionView {...connected()} />);
    await user.click(
      within(section("Número conectado")).getByRole("button", { name: "Desconectar" }),
    );
    const dialog = await screen.findByRole("alertdialog", {
      name: "¿Desconectar el número de LIVII?",
    });
    expect(dialog).toHaveTextContent(/plantillas y el historial se conservan/);
    const confirm = within(dialog).getByRole("button", { name: "Desconectar" });
    expect(confirm).toHaveAttribute("aria-disabled", "true");
    await user.click(confirm);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });
});

describe("Mensaje de prueba", () => {
  it("con una prueba en curso no permite otra", () => {
    render(<ConnectionView {...connected({ testRun: testRunFixtures.queued })} />);
    const test = section("Enviar mensaje de prueba");
    expect(within(test).getByRole("button", { name: "Enviar prueba" })).toHaveAccessibleDescription(
      /Pendiente de integración/,
    );
    expect(within(test).getByRole("list", { name: "Estados de la prueba" })).toHaveTextContent(
      "Enviado · sin confirmar",
    );
  });

  it("termina en entregado aunque Leído no llegue", () => {
    render(<ConnectionView {...connected({ testRun: testRunFixtures.deliveredWithoutRead })} />);
    expect(screen.getByText(/«Leído» puede no aparecer.*la prueba terminó/)).toBeInTheDocument();
  });

  it("muestra el fallo informado", () => {
    render(<ConnectionView {...connected({ testRun: testRunFixtures.failed })} />);
    expect(within(section("Enviar mensaje de prueba")).getByRole("alert")).toHaveTextContent(
      "El número no tiene WhatsApp.",
    );
  });
});

describe("Orden igual al mockup", () => {
  it("no repite la insignia de estado junto al selector cuando ya está conectada", () => {
    render(<ConnectionView {...connected()} />);
    expect(screen.queryByText(/^Conectado ·/)).not.toBeInTheDocument();
  });

  it("deja Tipo de conexión antes de Números y cuentas por tienda", () => {
    render(<ConnectionView {...connected()} />);
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    const type = headings.indexOf("Tipo de conexión");
    const stores = headings.indexOf("Números y cuentas por tienda");
    expect(type).toBeGreaterThanOrEqual(0);
    expect(stores).toBeGreaterThan(type);
  });

  it("conserva estado del número, mensaje de prueba, contingencia y costos en «Más opciones del número», cerrado si todo cargó", () => {
    const { container } = render(<ConnectionView {...connected()} />);
    const more = container.querySelector(
      'details[aria-label="Más opciones del número"]',
    ) as HTMLDetailsElement | null;
    expect(more).not.toBeNull();
    expect(more?.open).toBe(false);
    for (const name of [
      "Número conectado",
      "Enviar mensaje de prueba",
      "Número de contingencia",
      "Costo de los mensajes",
    ]) {
      expect(
        within(more as HTMLElement).getByRole("region", { name, hidden: true }),
      ).toBeInTheDocument();
    }
    // Va al final: después de los números y de la Bandeja.
    const order = Array.from(container.querySelectorAll("h2, details")).map((el) =>
      el.tagName === "DETAILS" ? "details" : el.textContent,
    );
    const moreIdx = order.indexOf("details");
    expect(moreIdx).toBeGreaterThan(order.indexOf("Números y cuentas por tienda"));
    expect(moreIdx).toBeGreaterThan(order.indexOf("Bandeja de envío asistido"));
  });

  it("abre «Más opciones del número» solo si la contingencia no cargó", () => {
    const { container } = render(
      <ConnectionView {...connected({ contingency: { kind: "error", message: "boom" } })} />,
    );
    const more = container.querySelector(
      'details[aria-label="Más opciones del número"]',
    ) as HTMLDetailsElement;
    expect(more.open).toBe(true);
  });

  it("pinta la Bandeja si la cola no tiene permiso, aunque no haya Solo app", () => {
    render(
      <ConnectionView {...connected({ assistedQueue: { kind: "forbidden" } })} />,
    );
    expect(screen.getByRole("region", { name: "Bandeja de envío asistido" })).toBeInTheDocument();
  });

  it("pinta la Bandeja aunque la cola falle, para no esconder avisos pendientes", () => {
    render(
      <ConnectionView
        {...connected({ assistedQueue: { kind: "error", message: "boom" } as never })}
      />,
    );
    expect(screen.getByRole("region", { name: "Bandeja de envío asistido" })).toBeInTheDocument();
  });

  it("deja la Bandeja de envío asistido después de Números y cuentas por tienda cuando hay avisos en cola", () => {
    render(<ConnectionView {...connected()} />);
    const headings = screen.getAllByRole("heading").map((h) => h.textContent);
    const stores = headings.indexOf("Números y cuentas por tienda");
    const inbox = headings.indexOf("Bandeja de envío asistido");
    expect(stores).toBeGreaterThanOrEqual(0);
    expect(inbox).toBeGreaterThan(stores);
  });

  it("no pinta la Bandeja si la tienda no tiene número Solo app ni avisos en cola", () => {
    render(
      <ConnectionView
        {...connected({
          assistedQueue: {
            kind: "ready",
            data: { ...assistedQueueFixture, items: [], pendingTotal: 0 },
          },
        })}
      />,
    );
    expect(screen.queryByRole("region", { name: "Bandeja de envío asistido" })).not.toBeInTheDocument();
  });

  it("pinta la Bandeja vacía si la tienda tiene un número Solo app", () => {
    const appAccount = {
      ...liviiAccountFixture,
      id: "cred-app",
      phone: "+51987000111",
      connectionType: WHATSAPP_CONNECTION_TYPES.APP_MANUAL,
      verifiedName: null,
      isPrimary: true,
    };
    render(
      <ConnectionView
        {...connected({
          accounts: { kind: "ready", data: [appAccount] },
          assistedQueue: {
            kind: "ready",
            data: { ...assistedQueueFixture, items: [], pendingTotal: 0 },
          },
        })}
      />,
    );
    const inbox = section("Bandeja de envío asistido");
    expect(inbox).toHaveTextContent("No hay mensajes por enviar.");
  });

  it("muestra la tabla de lo que permite cada tipo", () => {
    render(<ConnectionView {...connected()} />);
    const table = within(section("Tipo de conexión")).getByRole("table", {
      name: "Lo que permite cada tipo de conexión",
    });
    expect(within(table).getAllByRole("row")).toHaveLength(5);
    expect(table).toHaveTextContent("QR (no oficial)");
  });
});

describe("Números y cuentas por tienda y Embedded Signup", () => {
  it("abre la conexión sin formularios propios de credenciales ni SMS y la bloquea sin configuración", async () => {
    const user = userEvent.setup({ delay: null });
    const view = connected();
    render(<ConnectionView {...view} />);
    const stores = section("Números y cuentas por tienda");
    await user.click(within(stores).getByRole("button", { name: "Ver detalle de NOVA Home" }));
    expect(view.onStoreChange).toHaveBeenCalledWith("store-nova");
    await user.click(within(stores).getByRole("button", { name: "Conectar número de KUNCA" }));
    const dialog = screen.getByRole("dialog", { name: "Conectar número de KUNCA" });
    // Sin credenciales ni SMS: el único campo es el número opcional que se va a conectar.
    expect(within(dialog).getAllByRole("textbox")).toEqual([
      within(dialog).getByLabelText("Número que vas a conectar (opcional)"),
    ]);
    // Sin modo elegido no muestra requisitos de ningún camino ni deja continuar.
    expect(dialog).not.toHaveTextContent("Un número que no esté usando la app de WhatsApp normal.");
    expect(dialog).not.toHaveTextContent(/ocurren en la ventana de Meta/);
    // Coexistencia: solo sus requisitos, nunca los del número dedicado.
    await user.click(within(dialog).getByRole("radio", { name: /API \+ app WhatsApp Business/ }));
    expect(dialog).toHaveTextContent(/ya en uso en la app WhatsApp Business del celular/);
    expect(dialog).not.toHaveTextContent("Un número que no esté usando la app de WhatsApp normal.");
    expect(dialog).not.toHaveTextContent(/código por SMS/);
    await user.click(within(dialog).getByRole("radio", { name: /API oficial de WhatsApp/ }));
    expect(dialog).toHaveTextContent("Un número que no esté usando la app de WhatsApp normal.");
    expect(dialog).toHaveTextContent(/ocurren en la ventana de Meta, no en POWIP/);
    const start = within(dialog).getByRole("button", { name: "Continuar con Facebook" });
    expect(start).toHaveAttribute("aria-disabled", "true");
    expect(start).toHaveAccessibleDescription(/Falta configurar la app de Meta/);
    await user.click(start);
    expect(within(dialog).queryByText(/Completa los pasos/)).not.toBeInTheDocument();
  });

  it("solo muestra conectado cuando POWIP lo confirma", async () => {
    const user = userEvent.setup({ delay: null });
    const startSignup = jest.fn().mockRejectedValue(new Error("Cerraste la ventana de Meta."));
    render(
      <ConnectionView
        {...connected({
          signupAvailable: true,
          effectivePermissions: resolveEffectivePermissions(["WA_CONNECTION"]),
          mutations: { startSignup },
        })}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Conectar número de KUNCA" }));
    await user.click(screen.getByRole("radio", { name: /API oficial de WhatsApp/ }));
    await user.click(screen.getByRole("button", { name: "Continuar con Facebook" }));
    // Número dedicado: antes de abrir Meta se avisa que deja la app del celular.
    expect(startSignup).not.toHaveBeenCalled();
    await user.click(await screen.findByRole("button", { name: "Sí, continuar" }));
    expect(startSignup).toHaveBeenCalledWith(
      expect.objectContaining({ storeId: "store-kunca", mode: "api", confirmNoCoexistence: true }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("Cerraste la ventana de Meta.");
    expect(screen.queryByText(/POWIP confirmó la conexión/)).not.toBeInTheDocument();
  });
});

describe("Contingencia y bandeja asistida", () => {
  it("abrir WhatsApp no marca enviado ni baja el contador", async () => {
    const user = userEvent.setup({ delay: null });
    const markAssistedOpened = jest.fn().mockResolvedValue(undefined);
    render(<ConnectionView {...connected({ mutations: { markAssistedOpened } })} />);
    const inbox = section("Bandeja de envío asistido");
    const link = within(inbox).getAllByRole("link", { name: /Abrir en WhatsApp/ })[0];
    expect(link).toHaveAttribute("href", "https://wa.me/51987111222?text=Hola%20Carlos");
    expect(link).toHaveAttribute("target", "_blank");
    link.addEventListener("click", (event) => event.preventDefault());
    await user.click(link);
    expect(markAssistedOpened).toHaveBeenCalledWith("as-1");
    expect(within(inbox).getByText("7 por enviar")).toBeInTheDocument();
    expect(within(inbox).getAllByText("Por enviar")).toHaveLength(2);
    expect(within(inbox).getAllByRole("button", { name: "Ya lo envié" })[0]).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("sin enlace de backend no ofrece abrir WhatsApp", () => {
    render(<ConnectionView {...connected()} />);
    const inbox = section("Bandeja de envío asistido");
    expect(
      within(inbox).getByRole("button", { name: "Abrir en WhatsApp" }),
    ).toHaveAccessibleDescription("POWIP no generó el enlace de WhatsApp para este aviso.");
  });

  it("muestra la contingencia activa y valida motivos excluyentes", async () => {
    const user = userEvent.setup({ delay: null });
    render(<ConnectionView {...connected()} />);
    const contingency = section("Número de contingencia");
    expect(contingency).toHaveTextContent(/Contingencia activa desde 08\/10\/2026 10:15/);
    await user.click(
      within(contingency).getByRole("checkbox", { name: "Solo cuando yo la active (manual)" }),
    );
    expect(
      await within(contingency).findByText(
        "«Solo cuando yo la active» no se combina con los demás motivos.",
      ),
    ).toBeInTheDocument();
    expect(
      within(contingency).getByRole("button", { name: "Guardar contingencia" }),
    ).toHaveAttribute("aria-disabled", "true");
  });
});

describe("Costos", () => {
  it("muestra fuente y vigencia, y avisa si no están verificadas", () => {
    const { rerender } = render(<ConnectionView {...connected()} />);
    const cost = section("Costo de los mensajes");
    expect(cost).toHaveTextContent(
      /vigentes desde 01\/10\/2026 · fuente: Fuente de ejemplo para Storybook/,
    );
    expect(within(cost).queryByText(/no verificadas/)).not.toBeInTheDocument();
    rerender(
      <ConnectionView {...connected({ pricing: { kind: "ready", data: stalePricingFixture } })} />,
    );
    expect(
      within(section("Costo de los mensajes")).getByText(/no verificadas recientemente/),
    ).toBeInTheDocument();
  });
});
