import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MesaItem } from "@/services/atencionClienteService";

jest.mock("@/hooks/useCcMesa", () => ({ useCcMesa: jest.fn() }));
jest.mock("@/hooks/useCrmOrderPanel", () => ({ useStorePolicy: jest.fn() }));

import { useCcMesa } from "@/hooks/useCcMesa";
import { useStorePolicy } from "@/hooks/useCrmOrderPanel";
import { ABRIR_MESA_EVENTO, MesaOrderBanner, mesaHref, textoAvisoMesa } from "../MesaOrderBanner";

const item = (over: Partial<MesaItem> = {}): MesaItem =>
  ({
    grupo: "llamar",
    faltan: [],
    adelanto: { estado: "no", monto: 0 },
    envio: "domicilio",
    agencia: null,
    dni: "12345678",
    order: { id: "o1", storeId: "s1" },
    ...over,
  }) as unknown as MesaItem;

function setup(
  items: MesaItem[],
  policy: { depositEnabled?: boolean; depositAmount?: number } | null = {
    depositEnabled: true,
    depositAmount: 25,
  },
) {
  jest.mocked(useCcMesa).mockReturnValue({ data: { items } } as never);
  jest
    .mocked(useStorePolicy)
    .mockReturnValue(
      (policy
        ? { data: policy, isSuccess: true, isLoading: false }
        : { data: undefined, isSuccess: false, isLoading: false }) as never,
    );
  const onOpenMesa = jest.fn();
  render(<MesaOrderBanner orderId="o1" storeId="s1" onOpenMesa={onOpenMesa} />);
  return onOpenMesa;
}

beforeEach(() => jest.clearAllMocks());

describe("textoAvisoMesa", () => {
  it("primero los datos, luego el adelanto", () => {
    expect(textoAvisoMesa(item({ faltan: ["DNI", "Departamento"] }), 25)).toBe(
      "Para confirmar falta: DNI, Departamento.",
    );
    expect(textoAvisoMesa(item(), 25)).toBe("Falta el adelanto.");
    expect(textoAvisoMesa(item({ adelanto: { estado: "pagado", monto: 25 } }), 25)).toBe(
      "Listo para confirmar.",
    );
    expect(textoAvisoMesa(item(), 0)).toBe("Listo para confirmar.");
  });

  it("sin la política de la tienda no afirma nada del adelanto", () => {
    expect(textoAvisoMesa(item(), null)).toBe("");
  });
});

describe("MesaOrderBanner", () => {
  it("muestra qué falta y abre la Mesa con ese pedido", async () => {
    const onOpenMesa = setup([item({ faltan: ["DNI"] })]);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Gestión por WhatsApp. Para confirmar falta: DNI.",
    );
    const alAbrir = jest.fn();
    window.addEventListener(ABRIR_MESA_EVENTO, alAbrir);
    await userEvent.click(screen.getByRole("button", { name: /Abrir en la mesa de trabajo/ }));
    expect(onOpenMesa).toHaveBeenCalledWith("/atencion-cliente?vista=mesa&pedido=o1");
    // Gestión CC ya abierta: la URL cambia sin volver a montar la página; el evento le dice qué pedido abrir.
    expect((alAbrir.mock.calls[0][0] as CustomEvent<string>).detail).toBe("o1");
    window.removeEventListener(ABRIR_MESA_EVENTO, alAbrir);
  });

  it("con adelanto pagado dice «Listo para confirmar.»", () => {
    setup([item({ adelanto: { estado: "pagado", monto: 30 } })]);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Gestión por WhatsApp. Listo para confirmar.",
    );
  });

  it("si el pedido no está en la cola de la Mesa no muestra nada", () => {
    setup([]);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("el enlace codifica el id", () => {
    expect(mesaHref("a b")).toBe("/atencion-cliente?vista=mesa&pedido=a%20b");
  });
});
