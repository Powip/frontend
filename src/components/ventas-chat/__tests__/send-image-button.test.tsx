import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { addImages, imageProblem, MAX_IMAGE_BYTES, SendImageButton } from "../SendImageButton";
import { sendImageMessage } from "@/services/crmService";

jest.mock("@/services/crmService", () => ({
  sendImageMessage: jest.fn(async () => ({ id: "m-img", conversationId: "c1", type: "image" })),
  crmError: (e: Error & { code?: string }) => ({ message: e.message, code: e.code }),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

describe("SendImageButton", () => {
  beforeAll(() => {
    (URL as unknown as { createObjectURL: () => string }).createObjectURL = () => "blob:test";
    (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => undefined;
  });

  it("acepta solo JPG, PNG o WebP de hasta 5 MB", () => {
    expect(imageProblem({ type: "image/png", size: 10 })).toBeNull();
    expect(imageProblem({ type: "image/gif", size: 10 })).toMatch(/JPG, PNG o WebP/);
    expect(imageProblem({ type: "image/jpeg", size: MAX_IMAGE_BYTES + 1 })).toMatch(/5 MB/);
  });

  it("muestra la vista previa y envía la foto con su pie", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SendImageButton conversationId="c1" />
      </QueryClientProvider>,
    );
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], "polo.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByTestId("send-image-input"), { target: { files: [file] } });

    expect(await screen.findByAltText("polo.jpg")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Pie de foto"), { target: { value: "Polo Aura" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar foto" }));

    await waitFor(() => expect(sendImageMessage).toHaveBeenCalledWith("c1", file, "Polo Aura"));
  });

  it("junta varias fotos, descarta las que no sirven y corta en 10", () => {
    const jpg = (name: string) => new File([new Uint8Array([1])], name, { type: "image/jpeg" });
    const gif = new File([new Uint8Array([1])], "a.gif", { type: "image/gif" });
    const { files, problems } = addImages([jpg("1.jpg")], [jpg("2.jpg"), gif, jpg("3.jpg")]);
    expect(files.map((f) => f.name)).toEqual(["1.jpg", "2.jpg", "3.jpg"]);
    expect(problems).toEqual(["a.gif: Solo se envían fotos JPG, PNG o WebP."]);
    const many = Array.from({ length: 12 }, (_, i) => jpg(`${i}.jpg`));
    const capped = addImages([], many);
    expect(capped.files).toHaveLength(10);
    expect(capped.problems).toEqual(["Máximo 10 fotos por envío."]);
  });

  it("envía 4 fotos de golpe, en orden, con el texto solo en la primera", async () => {
    (sendImageMessage as jest.Mock).mockClear();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SendImageButton conversationId="c1" />
      </QueryClientProvider>,
    );
    const files = ["a", "b", "c", "d"].map(
      (n) => new File([new Uint8Array([0xff, 0xd8, 0xff])], `${n}.jpg`, { type: "image/jpeg" }),
    );
    fireEvent.change(screen.getByTestId("send-image-input"), { target: { files } });

    expect(await screen.findByText("Enviar 4 fotos", { selector: "h2" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Quitar c.jpg" }));
    fireEvent.change(screen.getByLabelText("Pie de foto"), { target: { value: "Colección nueva" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar 3 fotos" }));

    await waitFor(() => expect(sendImageMessage).toHaveBeenCalledTimes(3));
    expect((sendImageMessage as jest.Mock).mock.calls).toEqual([
      ["c1", files[0], "Colección nueva"],
      ["c1", files[1], ""],
      ["c1", files[3], ""],
    ]);
  });

  it("deja en la ventana las fotos que fallaron para reintentar", async () => {
    const mock = sendImageMessage as jest.Mock;
    mock.mockClear();
    mock
      .mockResolvedValueOnce({ id: "m1" })
      .mockRejectedValueOnce(new Error("WhatsApp no aceptó la foto"))
      .mockResolvedValueOnce({ id: "m3" });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SendImageButton conversationId="c1" />
      </QueryClientProvider>,
    );
    const files = ["a", "b", "c"].map((n) => new File([new Uint8Array([1])], `${n}.jpg`, { type: "image/jpeg" }));
    fireEvent.change(screen.getByTestId("send-image-input"), { target: { files } });
    fireEvent.click(await screen.findByRole("button", { name: "Enviar 3 fotos" }));

    await waitFor(() => expect(mock).toHaveBeenCalledTimes(3));
    expect(await screen.findByText("Enviar foto", { selector: "h2" })).toBeInTheDocument();
    expect(screen.getByAltText("b.jpg")).toBeInTheDocument();
  });

  it("si se llega al límite de envíos, no intenta las demás y las deja para reintentar", async () => {
    const mock = sendImageMessage as jest.Mock;
    mock.mockClear();
    const limit = Object.assign(new Error("Espera 12 s y vuelve a intentar."), { code: "WHATSAPP_RATE_LIMIT" });
    mock.mockResolvedValueOnce({ id: "m1" }).mockRejectedValueOnce(limit);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SendImageButton conversationId="c1" />
      </QueryClientProvider>,
    );
    const files = ["a", "b", "c", "d"].map((n) => new File([new Uint8Array([1])], `${n}.jpg`, { type: "image/jpeg" }));
    fireEvent.change(screen.getByTestId("send-image-input"), { target: { files } });
    fireEvent.click(await screen.findByRole("button", { name: "Enviar 4 fotos" }));

    await waitFor(() => expect(mock).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Enviar 3 fotos", { selector: "h2" })).toBeInTheDocument();
    expect(screen.getByAltText("d.jpg")).toBeInTheDocument();
    expect(screen.getByAltText("b.jpg")).toBeInTheDocument();
    expect(screen.getByAltText("c.jpg")).toBeInTheDocument();
  });

  it("queda deshabilitado con la ventana cerrada", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SendImageButton conversationId="c1" disabled />
      </QueryClientProvider>,
    );
    expect(screen.getByRole("button", { name: "Enviar foto" })).toBeDisabled();
  });
});
