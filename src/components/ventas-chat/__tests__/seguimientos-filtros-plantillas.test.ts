import { templateMatches } from "../SeguimientosView";
import type { FollowupRule, Template } from "@/types/crm";

const tpl = (name: string, status = "APPROVED") => ({ name, status, language: "es", category: "UTILITY" }) as unknown as Template;
const rules = [{ templateName: "seguimiento_24h" }] as unknown as FollowupRule[];

describe("filtros de plantillas en Seguimientos", () => {
  it("separa por uso y marca las que requieren atención", () => {
    const venta = tpl("seguimiento_24h");
    const cod = tpl("confirmar_pedido_link");
    const envio = tpl("pedido_enviado");
    const rechazada = tpl("promo_x", "REJECTED");
    expect(templateMatches(venta, "ventas", rules)).toBe(true);
    expect(templateMatches(envio, "ventas", rules)).toBe(false);
    expect(templateMatches(cod, "cod", rules)).toBe(true);
    expect(templateMatches(envio, "notificaciones", rules)).toBe(true);
    expect(templateMatches(cod, "notificaciones", rules)).toBe(false);
    expect(templateMatches(rechazada, "att", rules)).toBe(true);
    expect(templateMatches(venta, "att", rules)).toBe(false);
    expect(templateMatches(rechazada, "all", rules)).toBe(true);
  });
});
