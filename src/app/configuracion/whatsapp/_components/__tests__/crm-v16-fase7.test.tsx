import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DEFAULT_HISTORY_PERIOD } from "@/features/whatsapp/constants/whatsapp-settings-catalog";
import { WHATSAPP_THREAD_COLUMNS } from "@/features/whatsapp/enums/whatsapp.enums";
import { resolveEffectivePermissions } from "@/features/whatsapp/utils/whatsapp-permissions.util";
import {
  addUseById,
  addUseByName,
  crmObjectiveToUseGroup,
  emptyTemplateUseIndex,
  ruleKeyToUseGroup,
  templateUseGroups,
} from "@/features/whatsapp/utils/template-use-groups";
import {
  CONVERSATION_FIXTURE_NOW,
  conversationBoardFixture,
} from "@/mocks/whatsapp/whatsapp-conversation.fixtures";
import {
  HISTORY_FIXTURE_NOW,
  historyMetricsFixture,
  historyPageFixture,
} from "@/mocks/whatsapp/whatsapp-history.fixtures";
import { settingsStoresFixture } from "@/mocks/whatsapp/whatsapp-settings.fixtures";
import { templatesListFixture } from "@/mocks/whatsapp/whatsapp-templates.fixtures";
import { ConversationCard } from "../conversaciones/ConversationCard";
import { HistoryView } from "../historial/HistoryView";
import { TemplatesListView } from "../plantillas/TemplatesListView";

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

describe("CRM v16 · 20.3 uso de plantillas", () => {
  it("deduce el uso de reglas de avisos y del CRM", () => {
    expect(ruleKeyToUseGroup("saldo_pendiente")).toBe("cobranza");
    expect(ruleKeyToUseGroup("solo_envios_programados")).toBe("difusiones");
    expect(ruleKeyToUseGroup("guia_creada")).toBe("avisos");
    expect(ruleKeyToUseGroup("no_existe")).toBeNull();
    expect(crmObjectiveToUseGroup("collection")).toBe("cobranza");
    expect(crmObjectiveToUseGroup("sale")).toBe("seguimientos");
    expect(crmObjectiveToUseGroup("aftersale")).toBe("seguimientos");
  });

  it("junta usos por id y por nombre sin importar mayúsculas", () => {
    const index = emptyTemplateUseIndex();
    addUseById(index, "tpl-1", "avisos");
    addUseByName(index, " Recompra_Descuento ", "seguimientos");
    expect([...templateUseGroups(index, { id: "tpl-1", name: "x" })]).toEqual(["avisos"]);
    expect([...templateUseGroups(index, { id: "otro", name: "recompra_descuento" })]).toEqual([
      "seguimientos",
    ]);
  });

  it("el filtro «Uso» deja solo las plantillas de ese uso y explica cuando no hay", async () => {
    const user = userEvent.setup();
    const first = templatesListFixture[0];
    const index = emptyTemplateUseIndex();
    addUseById(index, first.id, "avisos");
    render(
      <TemplatesListView
        state={{ kind: "ready", data: templatesListFixture }}
        canManage
        onCreate={jest.fn()}
        onEdit={jest.fn()}
        onDuplicate={jest.fn()}
        useIndex={index}
      />,
    );
    const uses = screen.getByRole("group", { name: "Uso" });
    expect(
      within(uses)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual([
      "Todas",
      "Avisos de envío",
      "Seguimientos",
      "Difusiones",
      "Cobranza",
      "Confirmación COD",
    ]);
    const allRows = screen.getAllByRole("row").length;
    await user.click(within(uses).getByRole("button", { name: "Avisos de envío" }));
    const rows = screen.getAllByRole("row");
    expect(rows.length).toBeLessThan(allRows);
    expect(rows.some((row) => row.textContent?.includes(first.name))).toBe(true);
    await user.click(within(uses).getByRole("button", { name: "Confirmación COD" }));
    expect(screen.getByText(/Ninguna plantilla se usa todavía para esto/)).toBeInTheDocument();
  });
});

describe("CRM v16 · 20.5 Respondió → Bandeja", () => {
  const conversation = conversationBoardFixture.replied.items[0];

  it("sin CRM la tarjeta queda como antes", () => {
    render(
      <ConversationCard
        conversation={conversation}
        column={WHATSAPP_THREAD_COLUMNS.REPLIED}
        now={CONVERSATION_FIXTURE_NOW}
        onOpen={jest.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: /Abrir en Bandeja/ })).not.toBeInTheDocument();
  });

  it("con CRM muestra «Abrir en Bandeja» y no abre el panel lateral", async () => {
    const user = userEvent.setup();
    const onOpen = jest.fn();
    const onOpenInInbox = jest.fn();
    render(
      <ConversationCard
        conversation={conversation}
        column={WHATSAPP_THREAD_COLUMNS.REPLIED}
        now={CONVERSATION_FIXTURE_NOW}
        onOpen={onOpen}
        onOpenInInbox={onOpenInInbox}
      />,
    );
    await user.click(screen.getByRole("button", { name: /Abrir en Bandeja la conversación con/ }));
    expect(onOpenInInbox).toHaveBeenCalledWith(conversation);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("solo la columna Respondió lleva a la Bandeja", () => {
    render(
      <ConversationCard
        conversation={conversationBoardFixture.sent.items[0]}
        column={WHATSAPP_THREAD_COLUMNS.SENT}
        now={CONVERSATION_FIXTURE_NOW}
        onOpen={jest.fn()}
        onOpenInInbox={jest.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: /Abrir en Bandeja/ })).not.toBeInTheDocument();
  });
});

describe("CRM v16 · 20.6 tipo en el historial", () => {
  function renderHistory() {
    render(
      <HistoryView
        stores={settingsStoresFixture}
        filters={{ period: DEFAULT_HISTORY_PERIOD, status: "all", search: "", storeId: null }}
        onFiltersChange={jest.fn()}
        now={HISTORY_FIXTURE_NOW}
        metrics={{ kind: "ready", data: historyMetricsFixture }}
        page={{ kind: "ready", data: historyPageFixture }}
        effectivePermissions={resolveEffectivePermissions(null)}
        exportPermission={null}
        onOpenOrder={jest.fn()}
      />,
    );
  }

  it("por defecto muestra los avisos y avisa que seguimientos y difusiones aún no entran", () => {
    renderHistory();
    const kind = screen.getByRole("group", { name: "Tipo" });
    expect(
      within(kind).getByRole("radio", { name: "Avisos, seguimientos y difusiones" }),
    ).toBeChecked();
    expect(
      screen.getByText(/Por ahora este historial muestra los avisos de envío/),
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Mensajes" })).toBeInTheDocument();
  });

  it("«Solo seguimientos» no inventa filas y lleva a Ventas por chat", async () => {
    const user = userEvent.setup();
    renderHistory();
    await user.click(screen.getByRole("radio", { name: "Solo seguimientos" }));
    expect(screen.queryByRole("region", { name: "Mensajes" })).not.toBeInTheDocument();
    expect(screen.getByText(/seguimientos de venta salen de Ventas por chat/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver seguimientos" })).toHaveAttribute(
      "href",
      "/comercial/ventas-chat/seguimientos",
    );
  });

  it("«Solo difusiones» lleva a Difusiones", async () => {
    const user = userEvent.setup();
    renderHistory();
    await user.click(screen.getByRole("radio", { name: "Solo difusiones" }));
    expect(screen.getByRole("link", { name: "Ver difusiones" })).toHaveAttribute(
      "href",
      "/comercial/ventas-chat/difusiones",
    );
  });
});
