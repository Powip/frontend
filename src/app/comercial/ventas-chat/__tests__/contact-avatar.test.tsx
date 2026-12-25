import { act, render, screen, waitFor } from "@testing-library/react";
import { ContactAvatar, clearContactPhotoCache } from "@/components/ventas-chat/ContactAvatar";
import { getContactPhoto } from "@/services/crmService";

jest.mock("@/services/crmService", () => ({ getContactPhoto: jest.fn() }));

const getPhoto = getContactPhoto as jest.Mock;
const URL_V1 = "/crm/conversations/c1/photo?v=1";

beforeEach(() => {
  clearContactPhotoCache();
  getPhoto.mockReset();
  Object.assign(URL, { createObjectURL: jest.fn(() => "blob:foto"), revokeObjectURL: jest.fn() });
});

describe("ContactAvatar", () => {
  it("sin foto muestra las iniciales y no pide nada", () => {
    render(<ContactAvatar photoUrl={null} label="Ana Pérez" />);
    expect(screen.getByTestId("contact-avatar")).toHaveTextContent("AP");
    expect(screen.getByTestId("contact-avatar")).toHaveAttribute("data-photo", "no");
    expect(getPhoto).not.toHaveBeenCalled();
  });

  it("con foto muestra la imagen cuando baja, y mientras tanto las iniciales", async () => {
    let resolve!: (b: Blob) => void;
    getPhoto.mockReturnValue(new Promise<Blob>((r) => (resolve = r)));
    const { container } = render(<ContactAvatar photoUrl={URL_V1} label="Ana Pérez" />);
    expect(screen.getByTestId("contact-avatar")).toHaveTextContent("AP");
    await act(async () => resolve(new Blob(["x"], { type: "image/jpeg" })));
    await waitFor(() => expect(screen.getByTestId("contact-avatar")).toHaveAttribute("data-photo", "yes"));
    expect(container.querySelector("img")).toHaveAttribute("src", "blob:foto");
    expect(getPhoto).toHaveBeenCalledWith(URL_V1);
  });

  it("si la foto no baja, deja las iniciales como hoy", async () => {
    getPhoto.mockRejectedValue(new Error("404"));
    render(<ContactAvatar photoUrl={URL_V1} label="Ana Pérez" />);
    await waitFor(() => expect(getPhoto).toHaveBeenCalled());
    expect(screen.getByTestId("contact-avatar")).toHaveTextContent("AP");
    expect(screen.getByTestId("contact-avatar")).toHaveAttribute("data-photo", "no");
  });

  it("pintar el mismo contacto otra vez no repite la petición", async () => {
    getPhoto.mockResolvedValue(new Blob(["x"], { type: "image/jpeg" }));
    const first = render(<ContactAvatar photoUrl={URL_V1} label="Ana" />);
    await waitFor(() => expect(screen.getByTestId("contact-avatar")).toHaveAttribute("data-photo", "yes"));
    first.unmount();
    render(<ContactAvatar photoUrl={URL_V1} label="Ana" />);
    await waitFor(() => expect(screen.getByTestId("contact-avatar")).toHaveAttribute("data-photo", "yes"));
    expect(getPhoto).toHaveBeenCalledTimes(1);
  });

  it("una foto nueva (otra versión) se pide de nuevo", async () => {
    getPhoto.mockResolvedValue(new Blob(["x"], { type: "image/jpeg" }));
    const { rerender } = render(<ContactAvatar photoUrl={URL_V1} label="Ana" />);
    await waitFor(() => expect(getPhoto).toHaveBeenCalledTimes(1));
    rerender(<ContactAvatar photoUrl="/crm/conversations/c1/photo?v=2" label="Ana" />);
    await waitFor(() => expect(getPhoto).toHaveBeenCalledTimes(2));
  });
});
