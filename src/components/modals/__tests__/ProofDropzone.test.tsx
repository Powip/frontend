import { fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import ProofDropzone from "../ProofDropzone";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() } }));

const accept = "image/png,image/jpeg";
const png = () => new File(["x"], "captura.png", { type: "image/png" });

function setup(extra: Partial<React.ComponentProps<typeof ProofDropzone>> = {}) {
  const onFile = jest.fn();
  const validate = jest.fn(() => true);
  render(<ProofDropzone onFile={onFile} validate={validate} accept={accept} {...extra} />);
  return { onFile, validate };
}

describe("ProofDropzone", () => {
  it("toma el archivo soltado sobre la zona", () => {
    const { onFile } = setup();
    const zone = screen.getByText(/Arrastra aquí la imagen/).closest("div")!.parentElement!;
    fireEvent.drop(zone, { dataTransfer: { files: [png()], items: [] } });
    expect(onFile).toHaveBeenCalledWith(expect.objectContaining({ name: "captura.png" }));
  });

  it("avisa si lo soltado no trae archivo (p. ej. WhatsApp Web)", () => {
    const { onFile } = setup();
    const zone = screen.getByText(/Arrastra aquí la imagen/).closest("div")!.parentElement!;
    fireEvent.drop(zone, { dataTransfer: { files: [], items: [] } });
    expect(onFile).not.toHaveBeenCalled();
  });

  it("toma la imagen pegada con Ctrl+V en cualquier parte (globalPaste)", () => {
    const { onFile } = setup({ globalPaste: true });
    const event = new Event("paste", { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown };
    event.clipboardData = { files: [png()], items: [] };
    document.dispatchEvent(event);
    expect(onFile).toHaveBeenCalledWith(expect.objectContaining({ name: "captura.png" }));
  });

  it("con globalPaste, Ctrl+V con el cursor en la caja «Pegar» también toma la imagen, una sola vez", () => {
    const { onFile } = setup({ globalPaste: true });
    const caja = screen.getByRole("textbox", { name: "Pegar imagen del portapapeles" });
    fireEvent.paste(caja, { clipboardData: { files: [png()], items: [] } });
    expect(onFile).toHaveBeenCalledTimes(1);
    expect(onFile).toHaveBeenCalledWith(expect.objectContaining({ name: "captura.png" }));
  });

  it("el botón «Pegar imagen» toma la imagen del portapapeles", async () => {
    const { onFile } = setup();
    const blob = new Blob(["x"], { type: "image/png" });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { read: jest.fn().mockResolvedValue([{ types: ["image/png"], getType: jest.fn().mockResolvedValue(blob) }]) },
    });
    fireEvent.click(screen.getByRole("button", { name: /Pegar imagen/ }));
    await screen.findByRole("textbox");
    await new Promise((r) => setTimeout(r, 0));
    expect(onFile).toHaveBeenCalledWith(expect.objectContaining({ type: "image/png" }));
  });

  it("arrastre desde WhatsApp Web (solo un enlace blob:, sin archivo): avisa qué hacer", () => {
    const { onFile } = setup();
    const zone = screen.getByText(/Arrastra aquí la imagen/).closest("div")!.parentElement!;
    fireEvent.drop(zone, { dataTransfer: { files: [], items: [], getData: () => "blob:https://web.whatsapp.com/abc" } });
    expect(onFile).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Ctrl+V"));
  });

  it("no pasa el archivo si la validación falla", () => {
    const { onFile } = setup({ validate: jest.fn(() => false) });
    const zone = screen.getByText(/Arrastra aquí la imagen/).closest("div")!.parentElement!;
    fireEvent.drop(zone, { dataTransfer: { files: [png()], items: [] } });
    expect(onFile).not.toHaveBeenCalled();
  });

  it("no acepta nada si está deshabilitada", () => {
    const { onFile } = setup({ disabled: true, globalPaste: true });
    const zone = screen.getByText(/Arrastra aquí la imagen/).closest("div")!.parentElement!;
    fireEvent.drop(zone, { dataTransfer: { files: [png()], items: [] } });
    expect(onFile).not.toHaveBeenCalled();
  });
});
