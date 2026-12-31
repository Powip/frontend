/**
 * FEAT-40 F3 — pedido de ejemplo de la vista previa del editor cuando la empresa no tiene pedidos (o no se pudieron
 * cargar). Copia el ORD-158663 del mockup y del fixture de F2 (doc §10.1), sin tracking, oficina, código ni clave:
 * son datos ficticios y así no parece una guía real. Canal y medios de pago van como códigos, igual que los manda
 * ms-ventas (la etiqueta los rotula). A diferencia del mockup, va a domicilio (la dirección del ORD-155373) con
 * referencia y entrega programada: así «Entrega programada» y «Referencia» (que solo se imprime a domicilio) cambian
 * algo en la vista previa (auditoría, revisión final M2).
 */
import type { LabelOrder, LabelOrderItem } from "@/lib/order-labels/types";

/** Id que no puede chocar con un pedido real (los reales son uuid). */
export const FICTITIOUS_ORDER_ID = "ejemplo-ord-158663";

const chompa = (talla: "L" | "S" | "M"): LabelOrderItem => ({
  cantidad: 1,
  nombre: "Chompa Ovejera Kunca",
  variante: `Beige / ${talla}`,
  sku: `SHOIMP-9NDOY4-BEI-${talla}`,
  precio_lista: 8900,
  series: null,
});

/**
 * `storeId`: la tienda con la que se arma el encabezado (el editor pasa la primera de la sesión; null = la razón social).
 * `courier`: el courier de la variante que se está editando (F4); sin él, «Shalom» sin id.
 */
export function fictitiousSampleOrder(storeId: string | null, courier?: { id: string; name: string } | null): LabelOrder {
  return {
    id: FICTITIOUS_ORDER_ID,
    numero: "ORD-158663",
    fecha: "18/11/26",
    entrega: "20/11/26",
    estado: "PREPARADO",
    store_id: storeId,
    canal: "WHATSAPP",
    cliente: { nombre: "María Fernanda Quispe Huamán", telefono: "984111222", dni: "70123456" },
    modalidad: "domicilio",
    agencia: null,
    direccion: "Av. Caminos del Inca 1250, Dpto 302",
    distrito: "Santiago de Surco",
    provincia: "Lima",
    departamento: "Lima",
    referencia: "Frente al parque",
    courier_id: courier?.id ?? null,
    courier: courier?.name ?? "Shalom",
    almacen: "Almacén principal",
    guia: "GE-202611-02552",
    tracking: null,
    oficina: null,
    codigo_envio: null,
    clave: null,
    clave_oculta: false,
    items: [chompa("L"), chompa("S"), chompa("M")],
    unidades: 3,
    montos: { productos: 26700, descuento: 6800, envio: 0, igv: 0, total: 19900, adelanto: 3000, por_cobrar: 16900 },
    tax_mode: "INCLUIDO",
    adelanto_metodo: "YAPE",
    metodo_pago: "YAPE",
    nota: "Llamar antes de despachar.",
    asesora: "María Pérez",
  };
}

/** Texto de la opción del selector: «ORD-1 · Ana · 3 ítems» / «· 1 ítem»; el ficticio, «ORD-158663 · Pedido de ejemplo». */
export function sampleOrderLabel(order: LabelOrder): string {
  if (order.id === FICTITIOUS_ORDER_ID) return `${order.numero} · Pedido de ejemplo`;
  const n = order.items.length;
  const cliente = order.cliente.nombre.trim();
  return [order.numero, cliente, `${n} ${n === 1 ? "ítem" : "ítems"}`].filter(Boolean).join(" · ");
}
