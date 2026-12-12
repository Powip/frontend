import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  createWhatsAppQrSession,
  disconnectWhatsAppQrSession,
  listWhatsAppQrSessions,
} from "@/features/whatsapp/api/qr.api";
import { QrConnectDialog } from "../QrConnectDialog";

jest.mock("@/features/whatsapp/api/qr.api", () => ({
  createWhatsAppQrSession: jest.fn(),
  getWhatsAppQrSession: jest.fn(),
  listWhatsAppQrSessions: jest.fn().mockResolvedValue([]),
  disconnectWhatsAppQrSession: jest.fn().mockResolvedValue(undefined),
}));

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

const session = {
  id: "qr-1",
  storeId: "store-1",
  phoneNumber: null,
  assignedUserId: null,
  assignedUserName: null,
  lastError: null,
  updatedAt: "2026-12-11T00:00:00.000Z",
};

describe("QrConnectDialog", () => {
  it("avisa que no es oficial antes de mostrar el QR y lo muestra al aceptar", async () => {
    (createWhatsAppQrSession as jest.Mock).mockResolvedValue({
      ...session,
      status: "waiting_qr",
      qrDataUrl: "data:image/png;base64,AAAA",
    });
    render(<QrConnectDialog storeId="store-1" storeName="Livii" onClose={jest.fn()} />);

    expect(screen.getByText(/no es oficial/)).toBeInTheDocument();
    expect(screen.queryByAltText(/Código QR/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /mostrar el QR/ }));

    expect(createWhatsAppQrSession).toHaveBeenCalledWith({
      storeId: "store-1",
      assignedUserId: null,
      assignedUserName: null,
    });
    expect(await screen.findByAltText(/Código QR/)).toBeInTheDocument();
  });

  it("cerrar sin vincular apaga la sesión del servidor", async () => {
    (createWhatsAppQrSession as jest.Mock).mockResolvedValue({
      ...session,
      status: "waiting_qr",
      qrDataUrl: "data:image/png;base64,AAAA",
    });
    const onClose = jest.fn();
    render(<QrConnectDialog storeId="store-1" storeName="Livii" onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: /mostrar el QR/ }));
    await screen.findByAltText(/Código QR/);

    await userEvent.keyboard("{Escape}");

    expect(disconnectWhatsAppQrSession).toHaveBeenCalledWith("qr-1");
    expect(onClose).toHaveBeenCalled();
  });

  it("un QR vencido pide volver a escanear", async () => {
    (createWhatsAppQrSession as jest.Mock).mockResolvedValue({ ...session, status: "qr_expired" });
    render(<QrConnectDialog storeId="store-1" storeName="Livii" onClose={jest.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /mostrar el QR/ }));

    expect(await screen.findByText(/Vuelve a escanear/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Generar otro QR/ })).toBeInTheDocument();
  });

  it("si esta sesión se cerró pero otra de la tienda se conectó, muestra éxito y avisa", async () => {
    (createWhatsAppQrSession as jest.Mock).mockResolvedValue({ ...session, status: "disconnected" });
    (listWhatsAppQrSessions as jest.Mock).mockResolvedValue([
      {
        ...session,
        id: "qr-2",
        phoneNumber: "51913871507",
        status: "connected",
        updatedAt: new Date(Date.now() + 1000).toISOString(),
      },
    ]);
    const onConnected = jest.fn();
    render(
      <QrConnectDialog storeId="store-1" storeName="Livii" onConnected={onConnected} onClose={jest.fn()} />,
    );
    await userEvent.click(screen.getByRole("button", { name: /mostrar el QR/ }));

    expect(await screen.findByText(/\+51913871507/)).toBeInTheDocument();
    expect(onConnected).toHaveBeenCalledTimes(1);
  });
});
