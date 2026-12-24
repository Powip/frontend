import type { EventoCod } from "@/services/codService";
import { fechaHora, SEGUIMIENTOS, soles } from "./codFormat";

const CAMPOS: Record<string, string> = {
  nombre: "nombre", telefono: "teléfono", dni: "DNI", departamento: "departamento", provincia: "provincia", distrito: "distrito", direccion: "dirección",
  referencia: "referencia", cantidad: "cantidad", metodo: "método de envío", courierId: "courier", courier: "courier", agencia: "agencia", agenciaId: "agencia",
  registro: "N° de registro", fechaEntrega: "fecha de entrega",
};
const METODOS: Record<string, string> = { YAPE: "Yape", PLIN: "Plin", BCP: "BCP", INTERBANK: "Interbank", TRANSFERENCIA: "Transferencia" };
export const nombreMetodo = (metodo: string) => METODOS[metodo.toUpperCase()] ?? metodo;

const unir = (...partes: (string | false | null | undefined)[]) => partes.filter(Boolean).join(" · ");

/** FEAT-43: «Gratis → Lo paga al recibir». */
function textoEnvio(envio: unknown): string | null {
  const cambio = envio as { antes: Record<string, unknown>; despues: Record<string, unknown> } | undefined;
  if (!cambio?.antes || !cambio.despues) return null;
  const texto = ({ paga, monto }: Record<string, unknown>) => {
    const cobrado = Number(monto) > 0 ? soles(Number(monto)) : "";
    return paga === "cliente" ? `lo paga al recibir${cobrado ? ` ${cobrado}` : ""}` : cobrado || (paga === "negocio" ? "gratis" : "sin definir");
  };
  return `${texto(cambio.antes)} → ${texto(cambio.despues)}`;
}

/** Lo que pasó, en una línea. Los nombres de `detalle` son los que escribe ms-ventas en `cod_order_events`. */
export function textoEvento({ tipo, detalle }: EventoCod): string {
  const d = (clave: string) => (detalle[clave] === null || detalle[clave] === undefined ? "" : String(detalle[clave]));
  const monto = (clave: string) => soles(Number(detalle[clave]) || 0);
  const campos = Array.isArray(detalle.campos) ? [...new Set(detalle.campos.map((c) => CAMPOS[String(c)] ?? String(c)))].join(", ") : "";
  switch (tipo) {
    case "creado": return "Llegó el pedido";
    case "asignado": return `Asignado a ${d("a")}${d("de") ? ` (antes, ${d("de")})` : ""}`;
    case "tomado": return "Tomó el lead";
    case "reasignado": return d("de") && d("min") ? `Reasignado: ${d("de")} no lo gestionó en ${d("min")} min → ${d("a") || "Sin asignar"}` : `Reasignado a ${d("a") || "Sin asignar"}`;
    case "estado_cambiado": return unir(d("de") ? `${d("de")} → ${d("a")}` : `Pasó a ${d("a")}`, d("motivo"), d("nota"));
    case "intento": return unir(`Intento ${d("n")}/${d("max")}`, d("a"), d("nota"));
    case "cerrado_perdido": return unir(`Cerrado sin venta: ${d("a")}`, d("intentos") && `${d("intentos")} intentos`, d("nota"));
    case "reabierto": return `Reabrió el lead${d("de") ? ` (estaba en «${d("de")}»)` : ""}`;
    case "nota": return `💬 ${d("nota")}`;
    case "dato_editado":
      if (d("producto")) return `${d("producto")}: ${campos} ${d("de")} → ${d("a")}`;
      return unir(`Cambió ${campos}`, textoEnvio(detalle.envio), d("courier"));
    case "item_agregado": return `Agregó ${d("cantidad")} × ${d("producto")} (upsell)`;
    case "item_quitado": return `Quitó ${d("cantidad")} × ${d("producto")}`;
    case "variante_cambiada": return `${d("producto")}: ${d("de")} → ${d("a")}`;
    case "pago_registrado": return unir(`Registró un pago de ${monto("monto")}`, nombreMetodo(d("metodo")), d("operacion") && `op. ${d("operacion")}`);
    case "courier_registrado": return unir(`Registrado en ${d("courier") || "el courier"}`, d("registro"));
    case "seguimiento_creado": {
      const seguimiento = SEGUIMIENTOS[d("tipo") as keyof typeof SEGUIMIENTOS];
      return unir(`Agendó: ${seguimiento?.nombre ?? "seguimiento"}`, d("venceAt") && fechaHora(d("venceAt")), d("nota"));
    }
    case "seguimiento_hecho": return "Seguimiento hecho";
    case "seguimiento_cancelado": return "Quitó el seguimiento";
    case "recordatorio_enviado": return "Le escribió por WhatsApp para recordarle el pago";
    case "confirmado": return unir(`✓ Confirmó la venta por ${monto("total")}`, d("vendedor") && `vendedor: ${d("vendedor")}`, Number(detalle.upsell) > 0 && `upsell ${monto("upsell")}`);
    case "sin_adelanto_autorizado": return `Autorizó confirmar sin adelanto: ${d("motivo")}`;
    case "anterior": return d("texto");
    default: return tipo.replace(/_/g, " ");
  }
}
