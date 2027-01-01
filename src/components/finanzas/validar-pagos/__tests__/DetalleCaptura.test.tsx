import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import type { PagoFinanzas } from "@/services/validarPagosService";
import { Detalle } from "../Detalle";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => false }));

const chequeo = (estado: string) => estado;
const pago = (captura: string): PagoFinanzas =>
  ({
    id: "p-1", estado: "POR_VALIDAR", orderId: "o-1", orderNumber: "ORD-1", cliente: "Ana", canal: null, vendedor: null,
    origen: "LIVE", tipo: "PAGO", metodo: "YAPE", entidad: null, cuentaId: null, cuenta: null, nroOperacion: "123456",
    monto: 80, montoComprobante: 80, comprobanteUrl: null, nota: null, fechaPago: null, subidoEn: "2026-12-28T15:00:00.000Z",
    subidoPor: null, minutos: 5, antiguo: false, validadoEn: null, validadoPor: null, motivoRechazo: null, enLote: false,
    revision: "COINCIDE", repetido: false,
    chequeos: { monto: chequeo("SIN_REVISAR"), fecha: chequeo("SIN_REVISAR"), destino: chequeo("SIN_REVISAR"), autenticidad: chequeo("SIN_REVISAR"), nroOperacion: chequeo("OK"), captura: chequeo(captura) },
    pedido: { total: 80, pagadoValidado: 0, saldoSiApruebas: 0, estado: null }, apruebaEnLote: false, esLive: true,
  }) as unknown as PagoFinanzas;

const abrir = (captura: string) =>
  render(<Detalle pago={pago(captura)} isAdmin puedeValidar ocupado={false} onAprobar={jest.fn()} onRechazar={jest.fn()} onCorregir={jest.fn()} onAmpliar={jest.fn()} onRevertir={jest.fn()} />);

describe("Detalle del pago · tarjeta «Captura repetida»", () => {
  it.each([
    ["OK", "✓ Captura nueva"],
    ["ROJO", "✕ Esta captura ya se usó"],
    ["NO_COMPARADA", "– No se comparó"],
    ["SIN_REVISAR", "– Sin captura"],
  ])("estado %s muestra «%s»", (captura, texto) => {
    abrir(captura);
    expect(screen.getByText(texto)).toBeInTheDocument();
  });
});

describe("Detalle del pago · tarjetas de chequeos en el panel angosto", () => {
  it("las 6 tarjetas van en una grilla que se adapta al ancho y sus textos parten línea", () => {
    abrir("OK");
    const grilla = screen.getByTestId("chequeos");
    expect(grilla.children).toHaveLength(6);
    expect(grilla.className).toContain("auto-fit");
    expect(grilla.className).not.toContain("grid-cols-3");
    for (const tarjeta of Array.from(grilla.children)) {
      expect(tarjeta.className).toContain("min-w-0");
      expect(tarjeta.querySelector("p")?.className).toContain("break-words");
    }
  });
});
