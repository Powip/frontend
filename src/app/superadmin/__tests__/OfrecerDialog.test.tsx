/**
 * Tests: diálogo «Ofrecer» un add-on a un cliente (FEAT-37 T4-2). Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import type { FilaAddOn } from "@/lib/superadmin/addons";
import { ofrecerAddOn } from "@/services/superadminActions";
import { OfrecerDialog } from "../_components/acciones/OfrecerDialog";

jest.mock("@/services/superadminActions", () => ({ ofrecerAddOn: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const mockOfrecer = ofrecerAddOn as jest.Mock;

const FILA: FilaAddOn = { key: "courier", label: "Courier (Shalom/Olva)", icono: "🚚", code: "courier", precioMes: 49, activo: true };
const EMPRESA = "Tienda Ejemplo";
const PRELLENADO = `Hola, vimos que ${EMPRESA} podría potenciarse con ${FILA.label}. ¿Te muestro cómo funciona?`;

let uuids = 0;
beforeAll(() => {
  // jsdom no trae randomUUID; el navegador sí.
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, "0")}`,
  });
});

beforeEach(() => {
  mockOfrecer.mockReset().mockResolvedValue({ id: "o1" });
  (toast.success as jest.Mock).mockClear();
});

const pintar = (over: Partial<Parameters<typeof OfrecerDialog>[0]> = {}) => {
  const onClose = jest.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <OfrecerDialog
        empresa={EMPRESA}
        companyId="c1"
        userId="u1"
        fila={FILA}
        telefono="+51 999 888 777"
        email="dueno@ejemplo.test"
        onClose={onClose}
        {...over}
      />
    </QueryClientProvider>,
  );
  return onClose;
};

const registrar = () => fireEvent.click(screen.getByRole("button", { name: "Registrar oferta" }));

function errorHttp(status: number, data: unknown) {
  return Object.assign(new Error("Request failed"), { isAxiosError: true, response: { status, data } });
}

it("muestra el título, el recuadro y los campos con sus valores de partida", () => {
  pintar();
  expect(screen.getByText("Ofrecer: Courier (Shalom/Olva)")).toBeInTheDocument();
  expect(screen.getByText(`A: ${EMPRESA} · Oportunidad: ${FILA.label}`)).toBeInTheDocument();
  expect(screen.getByLabelText("Canal")).toHaveValue("WHATSAPP");
  expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
    "WhatsApp",
    "Email",
    "Llamada",
    "Sin descuento",
    "10 % primer mes",
    "Primer mes gratis",
  ]);
  const responsable = screen.getByLabelText("Responsable");
  expect(responsable).toHaveAttribute("placeholder", "Opcional");
  expect(responsable).toHaveAttribute("maxlength", "120");
  const mensaje = screen.getByLabelText("Mensaje");
  expect(mensaje).toHaveValue(PRELLENADO);
  expect(mensaje).toHaveAttribute("maxlength", "1000");
  expect(screen.getByLabelText("Descuento")).toHaveValue("NONE");
  expect(screen.getByText("El descuento se aplica a mano al cobrar")).toBeInTheDocument();
});

it("registraConLosDatos", async () => {
  const onClose = pintar();
  registrar();
  await waitFor(() => expect(mockOfrecer).toHaveBeenCalledTimes(1));
  expect(mockOfrecer).toHaveBeenCalledWith("u1", {
    requestId: expect.any(String),
    companyId: "c1",
    addOnCode: "courier",
    channel: "WHATSAPP",
    responsible: null,
    message: PRELLENADO,
    discount: "NONE",
  });
  expect(toast.success).toHaveBeenCalledWith("Oferta registrada");
  // No se cierra solo: queda el resultado para abrir WhatsApp o el correo.
  expect(onClose).not.toHaveBeenCalled();
});

it("manda lo que se eligió, con el responsable y el mensaje recortados", async () => {
  pintar({ companyId: null });
  fireEvent.change(screen.getByLabelText("Canal"), { target: { value: "CALL" } });
  fireEvent.change(screen.getByLabelText("Responsable"), { target: { value: "  Ana de ventas  " } });
  fireEvent.change(screen.getByLabelText("Mensaje"), { target: { value: "  Te llamo mañana.  " } });
  fireEvent.change(screen.getByLabelText("Descuento"), { target: { value: "FIRST_MONTH_FREE" } });
  registrar();
  await waitFor(() => expect(mockOfrecer).toHaveBeenCalled());
  expect(mockOfrecer).toHaveBeenCalledWith("u1", {
    requestId: expect.any(String),
    companyId: null,
    addOnCode: "courier",
    channel: "CALL",
    responsible: "Ana de ventas",
    message: "Te llamo mañana.",
    discount: "FIRST_MONTH_FREE",
  });
});

it("un responsable en blanco se manda como null", async () => {
  pintar();
  fireEvent.change(screen.getByLabelText("Responsable"), { target: { value: "   " } });
  registrar();
  await waitFor(() => expect(mockOfrecer).toHaveBeenCalled());
  expect(mockOfrecer.mock.calls[0][1].responsible).toBeNull();
});

it("despuesMuestraAbrirWhatsapp", async () => {
  pintar();
  fireEvent.change(screen.getByLabelText("Mensaje"), { target: { value: "Hola & ¿qué tal? 100% seguro" } });
  registrar();
  expect(await screen.findByText("Oferta registrada")).toBeInTheDocument();
  const enlace = screen.getByRole("link", { name: "Abrir WhatsApp" });
  expect(enlace).toHaveAttribute("href", `https://wa.me/51999888777?text=${encodeURIComponent("Hola & ¿qué tal? 100% seguro")}`);
  expect(enlace).toHaveAttribute("target", "_blank");
  expect(enlace).toHaveAttribute("rel", "noopener noreferrer");
  expect(screen.queryByRole("link", { name: "Abrir correo" })).not.toBeInTheDocument();
  // Ya no se puede registrar de nuevo ni tocar el formulario.
  expect(screen.queryByRole("button", { name: "Registrar oferta" })).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Mensaje")).not.toBeInTheDocument();
});

it("el enlace de WhatsApp usa el canal y el mensaje con que se registró", async () => {
  pintar();
  registrar();
  const enlace = await screen.findByRole("link", { name: "Abrir WhatsApp" });
  expect(enlace).toHaveAttribute("href", `https://wa.me/51999888777?text=${encodeURIComponent(PRELLENADO)}`);
});

it("whatsappConCodigoDePais: un celular peruano de 9 dígitos recibe el 51 y uno con «+» respeta su código", async () => {
  const { unmount } = render(
    <QueryClientProvider client={new QueryClient()}>
      <OfrecerDialog
        empresa={EMPRESA}
        companyId="c1"
        userId="u1"
        fila={FILA}
        telefono="987654321"
        email={null}
        onClose={jest.fn()}
      />
    </QueryClientProvider>,
  );
  registrar();
  const peruano = await screen.findByRole("link", { name: "Abrir WhatsApp" });
  expect(peruano).toHaveAttribute("href", `https://wa.me/51987654321?text=${encodeURIComponent(PRELLENADO)}`);
  unmount();

  pintar({ telefono: "+56 9 1234 5678" });
  registrar();
  const chileno = await screen.findByRole("link", { name: "Abrir WhatsApp" });
  // Antes se le quitaba el «+» y quedaba sin su código: no se puede anteponer 51 a un número que ya trae el suyo.
  expect(chileno).toHaveAttribute("href", `https://wa.me/56912345678?text=${encodeURIComponent(PRELLENADO)}`);
});

it("sinTelefonoNoHayLink", async () => {
  pintar({ telefono: null });
  registrar();
  expect(await screen.findByText("Oferta registrada")).toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Cerrar" })).toBeInTheDocument();
});

it("un teléfono sin dígitos tampoco da enlace", async () => {
  pintar({ telefono: "  -  " });
  registrar();
  expect(await screen.findByText("Oferta registrada")).toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});

it("emailMuestraMailto", async () => {
  pintar();
  fireEvent.change(screen.getByLabelText("Canal"), { target: { value: "EMAIL" } });
  registrar();
  expect(await screen.findByText("Oferta registrada")).toBeInTheDocument();
  const enlace = screen.getByRole("link", { name: "Abrir correo" });
  expect(enlace).toHaveAttribute(
    "href",
    `mailto:dueno@ejemplo.test?subject=${encodeURIComponent("Powip: Courier (Shalom/Olva)")}&body=${encodeURIComponent(PRELLENADO)}`,
  );
  expect(enlace).toHaveAttribute("target", "_blank");
  expect(enlace).toHaveAttribute("rel", "noopener noreferrer");
  expect(screen.queryByRole("link", { name: "Abrir WhatsApp" })).not.toBeInTheDocument();
});

it("con Email y sin correo no hay enlace", async () => {
  pintar({ email: null });
  fireEvent.change(screen.getByLabelText("Canal"), { target: { value: "EMAIL" } });
  registrar();
  expect(await screen.findByText("Oferta registrada")).toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});

it("con Llamada no hay enlace", async () => {
  pintar();
  fireEvent.change(screen.getByLabelText("Canal"), { target: { value: "CALL" } });
  registrar();
  expect(await screen.findByText("Oferta registrada")).toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});

it("Cerrar después de registrar cierra el diálogo", async () => {
  const onClose = pintar();
  registrar();
  fireEvent.click(await screen.findByRole("button", { name: "Cerrar" }));
  expect(onClose).toHaveBeenCalled();
});

it("mensajeVacioNoManda", () => {
  pintar();
  fireEvent.change(screen.getByLabelText("Mensaje"), { target: { value: "   " } });
  const boton = screen.getByRole("button", { name: "Registrar oferta" });
  expect(boton).toBeDisabled();
  fireEvent.click(boton);
  expect(mockOfrecer).not.toHaveBeenCalled();
});

it("sin código de add-on no se puede registrar", () => {
  pintar({ fila: { ...FILA, code: null } });
  expect(screen.getByRole("button", { name: "Registrar oferta" })).toBeDisabled();
});

it("un rechazo del backend se muestra con su texto y deja corregir", async () => {
  mockOfrecer.mockRejectedValue(errorHttp(422, { code: "ADDON_NOT_OFFERABLE" }));
  const onClose = pintar();
  registrar();
  expect(await screen.findByRole("alert")).toHaveTextContent("Ese add-on no se puede ofrecer");
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Mensaje")).toBeEnabled();
  expect(screen.queryByText("Oferta registrada")).not.toBeInTheDocument();
});

it("una falla sin respuesta clara bloquea los campos y el reintento usa el mismo requestId", async () => {
  mockOfrecer.mockRejectedValueOnce(errorHttp(503, {}));
  pintar();
  registrar();
  expect(await screen.findByRole("alert")).toHaveTextContent("No sabemos si se guardó");
  expect(screen.getByLabelText("Mensaje")).toBeDisabled();
  expect(screen.getByLabelText("Canal")).toBeDisabled();
  registrar();
  expect(await screen.findByText("Oferta registrada")).toBeInTheDocument();
  expect(mockOfrecer).toHaveBeenCalledTimes(2);
  expect(mockOfrecer.mock.calls[1][1].requestId).toBe(mockOfrecer.mock.calls[0][1].requestId);
});

it.each([
  ["ADDON_NOT_OFFERABLE", "Ese add-on no se puede ofrecer"],
  ["INVALID_OFFER_CHANNEL", "Elegí un canal de la lista"],
  ["INVALID_DISCOUNT", "Elegí un descuento de la lista"],
  ["REQUEST_ID_REUSED", "Este envío ya se usó para otro cliente"],
])("el código %s tiene su texto", async (code, texto) => {
  mockOfrecer.mockRejectedValue(errorHttp(code === "REQUEST_ID_REUSED" ? 409 : 422, { code }));
  pintar();
  registrar();
  expect(await screen.findByRole("alert")).toHaveTextContent(texto);
});
