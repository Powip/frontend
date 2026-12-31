import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import QuickPanelSide from "@/components/ventas-chat/QuickPanelSide";
import type { QuickItem, QuickPanel } from "@/types/crmSaleProduct";

jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

const pack: QuickItem = {
  id: "pack:pk-1",
  folder: "precio",
  type: "texto",
  title: "Dúo chompas",
  subtitle: "Dúo chompas a S/ 199.00 · desde 2 unidades",
  body: "Dúo chompas a S/ 199.00",
  mediaUrl: null,
  thumbUrl: "https://img/chompa.jpg",
  wonRate: null,
  origin: "pack",
  closes: null,
};
let mockPanel: QuickPanel;
jest.mock("@/hooks/useCrmSaleProduct", () => ({
  useQuickPanel: () => ({ data: mockPanel, isLoading: false, isError: false }),
}));

describe("Respuestas rápidas · packs del producto (CRM v19, cap. 38.3)", () => {
  beforeEach(() => {
    mockPanel = {
      productId: "p-1",
      chatProductId: "p-1",
      product: { productId: "p-1", name: "Chompa", imageUrl: "https://img/chompa.jpg" },
      products: [{ productId: "p-1", name: "Chompa", imageUrl: "https://img/chompa.jpg" }],
      detectedObjectionId: null,
      counts: { todo: 1, texto: 1, imagenes: 0, videos: 0, audios: 0 },
      folders: [{ key: "precio", label: "Precio y promociones", items: [pack] }],
    };
  });

  it("el pack sale en «Precio y promociones» con la foto del producto y su texto va a la caja", async () => {
    const onText = jest.fn();
    render(
      <QuickPanelSide
        conversationId="c1"
        storeId="s1"
        opened={{ tab: "texto", from: "objeciones" }}
        big={false}
        windowOpen
        onToggleBig={jest.fn()}
        onClose={jest.fn()}
        onText={onText}
        onSendMedia={jest.fn()}
        onManage={jest.fn()}
      />,
    );
    const folder = screen.getByTestId("quick-folder-precio");
    expect(within(folder).getByText("Dúo chompas")).toBeInTheDocument();
    expect(folder.querySelector('img[src="https://img/chompa.jpg"]')).not.toBeNull();
    await userEvent.click(within(folder).getByRole("button", { name: /Enviar/ }));
    expect(onText).toHaveBeenCalledWith(pack);
    await userEvent.click(within(folder).getByRole("button", { name: "Más" }));
    expect(screen.getByRole("menuitem", { name: "Editar en Packs y promos" })).toHaveAttribute("href", "/packs-promos");
  });
});
