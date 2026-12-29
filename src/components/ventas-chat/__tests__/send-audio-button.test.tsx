import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import { audioProblem, formatSeconds, MAX_AUDIO_BYTES, pickRecordingMime, SendAudioButton } from "../SendAudioButton";
import { sendAudioMessage } from "@/services/crmService";

jest.mock("@/services/crmService", () => ({
  sendAudioMessage: jest.fn(async () => ({ id: "m-aud", conversationId: "c1", type: "audio" })),
  crmError: (e: Error) => ({ message: e.message }),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

function renderButton(disabled = false) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <SendAudioButton conversationId="c1" disabled={disabled} />
    </QueryClientProvider>,
  );
}

describe("SendAudioButton", () => {
  beforeAll(() => {
    (URL as unknown as { createObjectURL: () => string }).createObjectURL = () => "blob:test";
    (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => undefined;
  });

  it("acepta audios de hasta 16 MB y rechaza lo que no es audio", () => {
    expect(audioProblem({ type: "audio/mpeg", size: 10, name: "a.mp3" })).toBeNull();
    expect(audioProblem({ type: "", size: 10, name: "nota.opus" })).toBeNull();
    expect(audioProblem({ type: "image/jpeg", size: 10, name: "a.jpg" })).toMatch(/MP3, M4A u OGG/);
    expect(audioProblem({ type: "audio/ogg", size: MAX_AUDIO_BYTES + 1, name: "a.ogg" })).toMatch(/16 MB/);
  });

  it("graba en OGG si el navegador puede; si no, en WebM (Chrome) o MP4 (Safari)", () => {
    expect(pickRecordingMime((m) => m === "audio/ogg;codecs=opus" || m === "audio/webm")).toBe("audio/ogg;codecs=opus");
    expect(pickRecordingMime((m) => m.startsWith("audio/webm"))).toBe("audio/webm;codecs=opus");
    expect(pickRecordingMime((m) => m === "audio/mp4")).toBe("audio/mp4");
    expect(pickRecordingMime(() => false)).toBe("");
    expect(formatSeconds(75)).toBe("1:15");
  });

  it("elige un archivo de audio, lo escucha y lo envía", async () => {
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Enviar audio" }));
    const file = new File([new Uint8Array([0x49, 0x44, 0x33])], "promo.mp3", { type: "audio/mpeg" });
    fireEvent.change(screen.getByTestId("send-audio-input"), { target: { files: [file] } });

    expect(await screen.findByTestId("send-audio-preview")).toBeInTheDocument();
    const sendButtons = screen.getAllByRole("button", { name: "Enviar audio" });
    fireEvent.click(sendButtons[sendButtons.length - 1]);

    await waitFor(() => expect(sendAudioMessage).toHaveBeenCalledWith("c1", file));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Audio enviado"));
  });

  it("avisa si el navegador no puede grabar", async () => {
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Enviar audio" }));
    fireEvent.click(await screen.findByRole("button", { name: /Grabar/ }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Este navegador no puede grabar audio. Elige un archivo."),
    );
  });

  it("queda deshabilitado con la respuesta bloqueada", () => {
    renderButton(true);
    expect(screen.getByRole("button", { name: "Enviar audio" })).toBeDisabled();
  });
});
