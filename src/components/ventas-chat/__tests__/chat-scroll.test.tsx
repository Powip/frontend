import { act, fireEvent, render, screen } from "@testing-library/react";
import type { Conversation, Message } from "@/types/crm";
import ChatPanel from "../ChatPanel";

let mockItems: Message[] = [];
let mockConversation: Conversation;

const noop = () => ({ mutate: jest.fn(), isPending: false });

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { company: { id: "co" }, user: { id: "u1", name: "Ana" } } }),
}));
jest.mock("@/hooks/useCrmMe", () => ({ useCrmMe: () => ({ isSupervisor: true }) }));
jest.mock("@/hooks/useCrmChat", () => ({
  useAutoLinkClient: () => undefined,
  useConversation: () => ({ data: mockConversation, isError: false }),
  useConversationClient: () => ({ data: undefined }),
  useLoadOlder: () => ({ load: jest.fn(), loading: false }),
  useMarkRead: () => noop(),
  useMessages: () => ({ data: { items: mockItems, hasMore: false }, isLoading: false, isError: false }),
  useSendMessage: () => noop(),
  useSendNote: () => noop(),
  useUpdateConversation: () => noop(),
}));
jest.mock("@/hooks/useCallSessions", () => ({ useCallPermission: () => ({ data: undefined }) }));
jest.mock("@/hooks/useChatSuggestion", () => ({ useChatSuggestion: () => null }));
jest.mock("../VistaContext", () => ({ useVista: () => ({ focused: false }), useCrmNarrowWindow: () => false }));
jest.mock("../ConversationList", () => ({ CRM_UNREACHABLE: "sin conexión" }));
jest.mock("../ChatHeader", () => ({ __esModule: true, default: () => null }));
jest.mock("../CallBubble", () => ({ CallBubble: () => null, isCallNote: () => false }));
jest.mock("../WhatsAppCallButton", () => ({ __esModule: true, default: () => null }));
jest.mock("../ClientOrderPanel", () => ({ __esModule: true, default: () => null }));
jest.mock("../WhatsAppMedia", () => ({ isWhatsAppMedia: () => false, WhatsAppMedia: () => null }));
jest.mock("../SaveTestimonyButton", () => ({ __esModule: true, default: () => null, canSaveAsTestimony: () => false }));
jest.mock("../SendImageButton", () => ({ SendImageButton: () => null }));
jest.mock("../SendAudioButton", () => ({ SendAudioButton: () => null }));
jest.mock("../ContentChatBar", () => ({ __esModule: true, default: () => null }));
jest.mock("../Presence", () => ({ PresenceBanner: () => null }));
jest.mock("../ChatBanners", () => ({ __esModule: true, default: () => null }));
jest.mock("../ChatSaleGuide", () => ({ QuickChips: () => null, SaleStepsBar: () => null }));
jest.mock("../SendLinkButton", () => ({ __esModule: true, default: () => null }));
jest.mock("../SuggestionCard", () => ({ __esModule: true, default: () => null }));
jest.mock("../PauChatBar", () => ({ __esModule: true, default: () => null }));
jest.mock("../QueueReasonBar", () => ({ __esModule: true, default: () => null }));
jest.mock("../ChatContextBar", () => ({ __esModule: true, default: () => null }));
jest.mock("../PauPauseButton", () => ({ __esModule: true, default: () => null }));
jest.mock("../ChatAdSignalSection", () => ({ __esModule: true, default: () => null, AdArrivalNote: () => null }));
jest.mock("@/hooks/useCrmContext", () => ({ useConversationContext: () => ({ data: undefined }) }));
jest.mock("@/hooks/useCrmStoreProducts", () => ({ useStoreProducts: () => ({ data: undefined }) }));
jest.mock("../QuickRepliesBar", () => ({ __esModule: true, default: () => null }));
jest.mock("@/hooks/useCrmSaleProduct", () => ({ useMarkQuickUsed: () => ({ mutate: jest.fn(), isPending: false }) }));
jest.mock("@/hooks/useCrmQuickReplies", () => ({ useQuickReplies: () => ({ data: undefined }) }));
jest.mock("../QuickPanelSide", () => ({ __esModule: true, default: () => null }));
jest.mock("../QuickRepliesDialog", () => ({ __esModule: true, default: () => null }));
jest.mock("@/hooks/useCrmContent", () => ({ useSendMaterialToChat: () => ({ mutate: jest.fn(), isPending: false }) }));
jest.mock("../TemplateDialog", () => ({ __esModule: true, default: () => null }));
jest.mock("../SocialParts", () => ({
  ReactButton: () => null,
  ReactionBadges: () => null,
  SocialComposer: () => null,
  SocialContent: () => null,
  isSocialChannel: () => false,
  reactionsByTarget: () => new Map(),
}));

const msg = (id: string, direction: "in" | "out", body: string): Message =>
  ({
    id,
    direction,
    type: "text",
    body,
    status: "sent",
    createdAt: "2026-12-11T10:00:00.000Z",
  }) as unknown as Message;

/** jsdom no mide: se fijan las medidas del hilo a mano. */
const medidas = { scrollHeight: 1000, clientHeight: 300 };
function medir(el: HTMLElement, scrollTop: number) {
  Object.defineProperty(el, "scrollHeight", { configurable: true, get: () => medidas.scrollHeight });
  Object.defineProperty(el, "clientHeight", { configurable: true, get: () => medidas.clientHeight });
  el.scrollTop = scrollTop;
  el.scrollTo = jest.fn() as unknown as typeof el.scrollTo;
  fireEvent.scroll(el);
}

describe("ChatPanel: el hilo al llegar mensajes nuevos", () => {
  const scrollIntoView = jest.fn();

  beforeEach(() => {
    scrollIntoView.mockClear();
    Element.prototype.scrollIntoView = scrollIntoView;
    mockConversation = {
      id: "c1",
      channel: "whatsapp",
      status: "open",
      contactName: "Ana",
      unreadCount: 0,
      lastInboundAt: new Date().toISOString(),
    } as unknown as Conversation;
    mockItems = [msg("m1", "in", "hola"), msg("m2", "out", "buenas")];
  });

  it("al abrir la conversación va al final", () => {
    render(<ChatPanel conversationId="c1" onBack={() => {}} />);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("new-messages")).toBeNull();
  });

  it("si ya estaba al final, el mensaje nuevo lo baja y no muestra el botón", () => {
    const { rerender } = render(<ChatPanel conversationId="c1" onBack={() => {}} />);
    medir(screen.getByTestId("messages"), 700); // 1000 - 700 - 300 = 0 → al final
    scrollIntoView.mockClear();
    mockItems = [...mockItems, msg("m3", "in", "ambos")];
    rerender(<ChatPanel conversationId="c1" onBack={() => {}} />);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("new-messages")).toBeNull();
  });

  it("si subió a leer, no se mueve nada y aparece «Mensajes nuevos»; al tocarlo baja", () => {
    const { rerender } = render(<ChatPanel conversationId="c1" onBack={() => {}} />);
    const hilo = screen.getByTestId("messages");
    medir(hilo, 100); // lejos del final
    scrollIntoView.mockClear();
    mockItems = [...mockItems, msg("m3", "out", "Perfecto, ya tomé nota")];
    rerender(<ChatPanel conversationId="c1" onBack={() => {}} />);
    expect(scrollIntoView).not.toHaveBeenCalled();
    const boton = screen.getByTestId("new-messages");
    expect(boton).toHaveTextContent("Mensajes nuevos");
    act(() => {
      fireEvent.click(boton);
    });
    expect(hilo.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 1000 }));
    expect(screen.queryByTestId("new-messages")).toBeNull();
  });

  it("el botón se va solo cuando la persona vuelve al final a mano", () => {
    const { rerender } = render(<ChatPanel conversationId="c1" onBack={() => {}} />);
    const hilo = screen.getByTestId("messages");
    medir(hilo, 100);
    mockItems = [...mockItems, msg("m3", "in", "otro")];
    rerender(<ChatPanel conversationId="c1" onBack={() => {}} />);
    expect(screen.getByTestId("new-messages")).toBeInTheDocument();
    hilo.scrollTop = 690;
    fireEvent.scroll(hilo);
    expect(screen.queryByTestId("new-messages")).toBeNull();
  });
});
