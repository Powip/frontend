import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import { audioProblem, formatSeconds, MAX_AUDIO_BYTES, pickRecordingMime, SendAudioButton } from "../SendAudioButton";
import { sendAudioMessage } from "@/services/crmService";

jest.mock("@/services/crmService", () => ({
  sendAudioMessage: jest.fn(async () => ({ id: "m-aud", conversationId: "c1", type: "audio" })),
  crmError: (e: Error) => ({ message: e.message }),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

function renderButton(disabled = false, channel: "whatsapp" | "messenger" | "instagram" = "whatsapp") {
  const client = new QueryClient();
  const ui = (conversationId: string) => (
    <QueryClientProvider client={client}>
      <SendAudioButton conversationId={conversationId} channel={channel} disabled={disabled} />
    </QueryClientProvider>
  );
  const view = render(ui("c1"));
  return { ...view, changeChat: (id: string) => view.rerender(ui(id)) };
}

/** Micrófono falso: cada permiso queda pendiente hasta que la prueba lo concede. */
function mockMicrophone() {
  const requests: Array<() => Promise<void>> = [];
  const tracks: Array<{ stop: jest.Mock }> = [];
  const recorders: FakeRecorder[] = [];
  const getUserMedia = jest.fn(
    () =>
      new Promise((resolve) => {
        requests.push(async () => {
          const track = { stop: jest.fn() };
          tracks.push(track);
          await act(async () => resolve({ getTracks: () => [track] }));
        });
      }),
  );
  class FakeRecorder {
    static isTypeSupported = () => true;
    state = "inactive";
    mimeType = "audio/ogg;codecs=opus";
    ondataavailable: ((e: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    constructor() {
      recorders.push(this);
    }
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
    }
    /** El navegador entrega los datos y `onstop` después de `stop()`. */
    async flush() {
      await act(async () => {
        this.ondataavailable?.({ data: new Blob(["voz"]) });
        this.onstop?.();
      });
    }
  }
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
  Object.defineProperty(global, "MediaRecorder", { configurable: true, value: FakeRecorder });
  return { getUserMedia, requests, tracks, recorders };
}

const openDialog = () => fireEvent.click(screen.getByRole("button", { name: "Enviar audio" }));
const clickRecord = () => fireEvent.click(screen.getByRole("button", { name: "Grabar" }));
const clickCancel = () => fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

describe("SendAudioButton", () => {
  beforeAll(() => {
    (URL as unknown as { createObjectURL: () => string }).createObjectURL = () => "blob:test";
    (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => undefined;
  });

  it("acepta audios de hasta 16 MB y rechaza lo que no es audio", () => {
    expect(audioProblem({ type: "audio/mpeg", size: 10, name: "a.mp3" })).toBeNull();
    expect(audioProblem({ type: "", size: 10, name: "nota.opus" })).toBeNull();
    expect(audioProblem({ type: "image/jpeg", size: 10, name: "a.jpg" })).toMatch(/MP3, M4A, MP4 u OGG/);
    // Un .mp4 de solo audio suele llegar como video/mp4: Instagram lo acepta.
    expect(audioProblem({ type: "video/mp4", size: 10, name: "nota.mp4" }, "instagram")).toBeNull();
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

  it("en Instagram no deja grabar, pero sí enviar un archivo MP3, M4A o MP4", async () => {
    renderButton(false, "instagram");
    openDialog();
    expect(screen.queryByRole("button", { name: /Grabar/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Elegir archivo" })).toBeEnabled();
    const input = screen.getByTestId("send-audio-input");
    expect(input.getAttribute("accept")).not.toMatch(/ogg|opus|webm/);

    fireEvent.change(input, { target: { files: [new File(["x"], "nota.ogg", { type: "audio/ogg" })] } });
    expect(toast.error).toHaveBeenCalledWith("Instagram solo acepta audios MP3, M4A o MP4.");
    expect(screen.queryByTestId("send-audio-preview")).not.toBeInTheDocument();

    fireEvent.change(input, { target: { files: [new File(["x"], "nota.m4a", { type: "audio/x-m4a" })] } });
    expect(await screen.findByTestId("send-audio-preview")).toBeInTheDocument();
  });

  it("sí lo muestra en Messenger", () => {
    renderButton(false, "messenger");
    expect(screen.getByRole("button", { name: "Enviar audio" })).toBeInTheDocument();
  });

  describe("con micrófono", () => {
    afterEach(() => {
      delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
      delete (global as unknown as { MediaRecorder?: unknown }).MediaRecorder;
    });

    it("graba, detiene, suelta el micrófono y deja el audio listo", async () => {
      const mic = mockMicrophone();
      renderButton();
      openDialog();
      clickRecord();
      await mic.requests[0]();
      fireEvent.click(screen.getByRole("button", { name: /Detener/ }));
      await mic.recorders[0].flush();
      expect(mic.tracks[0].stop).toHaveBeenCalled();
      expect(screen.getByTestId("send-audio-preview")).toBeInTheDocument();
    });

    it.each(["constructor", "start"])("si falla %s del grabador, suelta el micrófono y deja reintentar", async (where) => {
      const mic = mockMicrophone();
      const Base = global.MediaRecorder as unknown as new () => { start(): void };
      class Broken extends Base {
        constructor() {
          super();
          if (where === "constructor") throw new Error("NotSupportedError");
        }
        start() {
          throw new Error("InvalidStateError");
        }
      }
      Object.assign(Broken, { isTypeSupported: () => true });
      Object.defineProperty(global, "MediaRecorder", { configurable: true, value: Broken });
      renderButton();
      openDialog();
      clickRecord();
      await mic.requests[0]();
      expect(mic.tracks[0].stop).toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalledWith("No se pudo iniciar la grabación. Elige un archivo.");
      clickRecord();
      expect(mic.getUserMedia).toHaveBeenCalledTimes(2);
    });

    it("si se cierra mientras pide permiso, suelta el micrófono y no graba", async () => {
      const mic = mockMicrophone();
      renderButton();
      openDialog();
      clickRecord();
      clickCancel();
      await mic.requests[0]();
      expect(mic.tracks[0].stop).toHaveBeenCalled();
      expect(mic.recorders).toHaveLength(0);
    });

    it("si se cambia de chat mientras pide permiso, suelta el micrófono y no graba", async () => {
      const mic = mockMicrophone();
      const view = renderButton();
      openDialog();
      clickRecord();
      view.changeChat("c2");
      await mic.requests[0]();
      expect(mic.tracks[0].stop).toHaveBeenCalled();
      expect(mic.recorders).toHaveLength(0);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("doble clic en Grabar pide un solo micrófono", async () => {
      const mic = mockMicrophone();
      renderButton();
      openDialog();
      clickRecord();
      clickRecord();
      expect(mic.getUserMedia).toHaveBeenCalledTimes(1);
      await mic.requests[0]();
      expect(mic.recorders).toHaveLength(1);
    });

    it("al cancelar mientras graba, el audio no reaparece al reabrir", async () => {
      const mic = mockMicrophone();
      renderButton();
      openDialog();
      clickRecord();
      await mic.requests[0]();
      clickCancel();
      await mic.recorders[0].flush();
      openDialog();
      expect(mic.tracks[0].stop).toHaveBeenCalled();
      expect(screen.queryByTestId("send-audio-preview")).not.toBeInTheDocument();
    });
  });

  it("queda deshabilitado con la respuesta bloqueada", () => {
    renderButton(true);
    expect(screen.getByRole("button", { name: "Enviar audio" })).toBeDisabled();
  });
});
