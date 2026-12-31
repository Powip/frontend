import { fireEvent, render, screen } from "@testing-library/react";
import type { QuickReply } from "@/types/crmQuickReplies";
import {
  chipLabel,
  draftOf,
  emptyDraft,
  filterReplies,
  inputFromDraft,
  kindLabel,
  normalizeShortcut,
} from "../quickReplies";

/** CRM v16, 17.4: respuestas rápidas con adjunto. */
const reply = (over: Partial<QuickReply> = {}): QuickReply => ({
  id: "q1",
  shortcut: "precio",
  body: "El polo cuesta S/ 79",
  storeId: null,
  scope: "store",
  ownerName: "Joel",
  editable: false,
  material: null,
  updatedAt: "2026-12-16T10:00:00Z",
  ...over,
});

const mockReplies: { data: QuickReply[] } = { data: [] };
jest.mock("@/hooks/useCrmQuickReplies", () => ({
  useQuickReplies: () => mockReplies,
}));
jest.mock("../QuickRepliesDialog", () => ({
  __esModule: true,
  default: ({ open }: { open: boolean }) => (open ? <div>gestor abierto</div> : null),
}));

// eslint-disable-next-line import/first
import QuickRepliesBar from "../QuickRepliesBar";

describe("reglas de respuestas rápidas", () => {
  it("normaliza el atajo igual que el servidor", () => {
    expect(normalizeShortcut("/Envío Lima")).toBe("envio-lima");
    expect(normalizeShortcut("🔥")).toBe("");
  });

  it("filtra los chips cuando el mensaje empieza con «/»", () => {
    const list = [reply(), reply({ id: "q2", shortcut: "envio" }), reply({ id: "q3", shortcut: "pago", scope: "mine" })];
    expect(filterReplies(list, "").map((r) => r.id)).toEqual(["q1", "q2", "q3"]);
    expect(filterReplies(list, "/p").map((r) => r.id)).toEqual(["q1", "q3"]);
    expect(filterReplies(list, "hola /p")).toHaveLength(3);
    expect(filterReplies(list, "/zz")).toEqual([]);
  });

  it("etiqueta del chip marca las mías", () => {
    expect(chipLabel(reply())).toBe("/precio");
    expect(chipLabel(reply({ scope: "mine" }))).toBe("/precio · mía");
    expect(kindLabel("video")).toBe("Video");
    expect(kindLabel("raro")).toBe("Archivo");
  });

  it("la vendedora solo guarda las suyas; valida atajo y texto", () => {
    const seller = { ...emptyDraft("s1", false), shortcut: "Hola", body: "  Buenas  " };
    expect(seller.scope).toBe("mine");
    expect(inputFromDraft({ ...seller, scope: "store" }, false)).toEqual({
      input: { shortcut: "hola", body: "Buenas", storeId: "s1", scope: "mine", materialId: null },
    });
    expect(inputFromDraft({ ...seller, shortcut: "!!" }, false)).toEqual({ error: "El atajo necesita letras o números." });
    expect(inputFromDraft({ ...seller, body: " " }, false)).toEqual({ error: "Escribe el texto de la respuesta." });
    expect(emptyDraft(null, true).scope).toBe("store");
  });

  it("al editar conserva el adjunto", () => {
    const d = draftOf(reply({ material: { id: "m1", kind: "photo", title: "Foto" } }));
    expect(d.materialId).toBe("m1");
  });
});

describe("QuickRepliesBar", () => {
  beforeEach(() => {
    mockReplies.data = [
      reply({ material: { id: "m1", kind: "photo", title: "Foto polo" } }),
      reply({ id: "q2", shortcut: "envio", scope: "mine" }),
    ];
  });

  it("muestra chips y al tocar uno lo entrega con su adjunto", () => {
    const onPick = jest.fn();
    render(<QuickRepliesBar storeId="s1" text="" disabled={false} pending={null} onPick={onPick} onClearPending={jest.fn()} />);
    expect(screen.getByRole("button", { name: /\/envio · mía/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /\/precio/ }));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "q1", material: expect.objectContaining({ id: "m1" }) }));
  });

  it("avisa el adjunto pendiente y permite quitarlo", () => {
    const onClear = jest.fn();
    render(
      <QuickRepliesBar
        storeId="s1"
        text="El polo"
        disabled={false}
        pending={{ id: "m1", kind: "photo", title: "Foto polo" }}
        onPick={jest.fn()}
        onClearPending={onClear}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Foto · Foto polo se enviará con tu mensaje");
    fireEvent.click(screen.getByRole("button", { name: "Quitar adjunto" }));
    expect(onClear).toHaveBeenCalled();
  });

  it("chips deshabilitados con la ventana cerrada; «+ Respuestas» abre el gestor", () => {
    render(<QuickRepliesBar storeId="s1" text="" disabled pending={null} onPick={jest.fn()} onClearPending={jest.fn()} />);
    expect(screen.getByRole("button", { name: /\/precio/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /Respuestas/ }));
    expect(screen.getByText("gestor abierto")).toBeInTheDocument();
  });
});
