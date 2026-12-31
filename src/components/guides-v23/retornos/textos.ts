import { soles } from "@/components/liquidaciones-courier/liquidationFormat";
import type { DestinoDinero, PagoNuevoEnvio, Retorno, RetornoEtiqueta, ResultadoRetorno } from "@/services/retornosService";
import type { Tono } from "../piezas";
import { plural } from "../pickupKeys";

const cent = (n: number) => Math.round(n * 100) / 100;

export const dondeSePide = (courier?: string | null) => (/shalom/i.test(courier ?? "") ? "Shalom Pro" : courier?.trim() || "el courier");

export function fechaCorta(valor?: string | null): string {
  if (!valor) return "—";
  // Una fecha sola es un día de Lima; con hora es un instante.
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) return valor.split("-").reverse().slice(0, 2).join("/");
  return new Date(valor).toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", timeZone: "America/Lima" });
}

export function haceDias(r: Pick<Retorno, "dias" | "demorado">): { texto: string; tono: Tono } {
  const dias = r.dias ?? 0;
  if (r.demorado) return { texto: `Hace ${plural(dias, "día", "días")}: reclama`, tono: "rojo" };
  return dias > 0 ? { texto: `Hace ${plural(dias, "día", "días")}`, tono: "gris" } : { texto: "Hoy", tono: "verde" };
}

export const PASOS = [
  { estado: "solicitado", titulo: "Solicitado" },
  { estado: "en_camino", titulo: "En camino" },
  { estado: "en_agencia_origen", titulo: "Llegó a tu agencia" },
  { estado: "recibido", titulo: "Recibido" },
] as const;
export const pasoActual = (r: Pick<Retorno, "estado">) => PASOS.findIndex((p) => p.estado === r.estado);

/** Lo que pagó el cliente y lo que falta. */
export function dineroCliente(r: Pick<Retorno, "dinero" | "nuevo">): { principal: string; nota: string | null } {
  const { pagado, saldo } = r.dinero;
  const conEnvio = r.nuevo && r.nuevo.monto > 0 && r.nuevo.pago !== "ok" ? ", con el nuevo envío" : "";
  return {
    principal: pagado > 0 ? soles(pagado) : "Nada",
    nota: saldo > 0 ? `debe ${soles(saldo)}${conEnvio}` : pagado > 0 ? "pagado completo" : null,
  };
}

/** Lo que debía antes de acordar el nuevo envío. */
export const saldoSinEnvio = (r: Pick<Retorno, "dinero" | "nuevo">) =>
  Math.max(0, cent(r.dinero.saldo - (r.nuevo && r.nuevo.pago !== "ok" ? r.nuevo.monto : 0)));

export function queSeHara(r: Pick<Retorno, "decision" | "nuevo" | "motivo" | "origen">): { texto: string; tono: Tono; nota: string | null } {
  if (r.decision === "anulado") return { texto: "Anulado", tono: "gris", nota: r.motivo };
  if (r.origen === "solicitud_destino") return { texto: "Se reenvía al destino correcto", tono: "azul", nota: "Pedido en Solicitudes" };
  if (r.decision !== "nuevo_envio" || !r.nuevo) return { texto: "Falta hablar con el cliente", tono: "naranja", nota: null };
  const paga = r.nuevo.monto > 0 ? `${soles(r.nuevo.monto)} ${r.nuevo.momento === "con_saldo" ? "con su saldo" : "antes de despachar"}` : "lo asume el negocio";
  return { texto: "Nuevo envío", tono: "azul", nota: [[r.nuevo.courier, r.nuevo.agencia || r.nuevo.ciudad].filter(Boolean).join(" · "), paga].filter(Boolean).join(" · ") };
}

export interface Requisito { ok: boolean; texto: string; rojo?: boolean }
/** §7 — lo que falta para que vuelva a Operaciones. */
export function requisitos(r: Retorno): Requisito[] {
  const base: Requisito[] = [
    { ok: r.listo.paquete, texto: "Paquete recibido" },
    r.stock === "procesando"
      ? { ok: false, texto: "Inventario lo está guardando" }
      : { ok: r.listo.producto, texto: r.listo.producto ? "Producto listo" : "Falta otro producto en buen estado" },
  ];
  if (!r.nuevo) return base;
  const monto = soles(r.nuevo.monto);
  if (r.nuevo.monto <= 0) return [...base, { ok: true, texto: "El envío lo asume el negocio" }];
  if (r.nuevo.momento === "con_saldo") return [...base, { ok: true, texto: `Envío ${monto}, lo paga con su saldo` }];
  const pago: Record<PagoNuevoEnvio, Requisito> = {
    na: { ok: true, texto: `Envío ${monto}` },
    falta: { ok: false, texto: `Falta que pague ${monto}` },
    val: { ok: false, texto: `Pago de ${monto}: Finanzas lo está validando` },
    rej: { ok: false, rojo: true, texto: `Finanzas rechazó el pago de ${monto}` },
    ok: { ok: true, texto: `Envío ${monto} pagado` },
  };
  return [...base, pago[r.nuevo.pago]];
}
/** Con un pago en marcha, el acuerdo ya no se cambia. */
export const acuerdoCerrado = (r: Pick<Retorno, "nuevo">) => r.nuevo?.pago === "val" || r.nuevo?.pago === "ok";

export function cuentaEnvio(costo: number, monto: number, gastado: number): string {
  const queda = cent(monto - costo - gastado);
  const inicio = `Ya gastaste ${soles(gastado)} en ida y retorno. El nuevo envío cuesta ${soles(costo)}.`;
  return `${inicio} ${queda < 0 ? `Asumes ${soles(-queda)} en total.` : queda > 0 ? `Te quedan ${soles(queda)}.` : "Cubre todo."}`;
}

export const DESTINOS: Record<DestinoDinero, { titulo: string; nota: (dias: number) => string }> = {
  NEGOCIO: { titulo: "Se queda en el negocio", nota: () => "Cubre los envíos y los costos fijos. Entra en Administración como pago de pedido no recogido." },
  CREDITO: { titulo: "Crédito para su próximo pedido", nota: (dias) => `Vence en ${dias} días. Se ofrece cuando vuelva a comprar.` },
  DEVOLVER: { titulo: "Devolverle una parte o todo", nota: () => "Tú decides el monto." },
};
export function resumenDinero(pagado: number, gastado: number, destino: DestinoDinero, monto: number) {
  const sale = destino === "NEGOCIO" ? 0 : monto;
  const queda = cent(pagado - gastado - sale);
  return [
    { titulo: "Pagó el cliente", valor: soles(pagado) },
    { titulo: "Envío de ida y retorno", valor: `−${soles(gastado)}` },
    ...(sale > 0 ? [{ titulo: destino === "CREDITO" ? "Crédito del cliente" : "Se le devuelve", valor: `−${soles(sale)}` }] : []),
    { titulo: queda < 0 ? "Lo que pierde el negocio" : "Queda para el negocio", valor: soles(Math.abs(queda)) },
  ];
}

export const RESULTADOS: Record<ResultadoRetorno, { texto: string; tono: Tono }> = {
  reenviado: { texto: "Nuevo envío", tono: "azul" },
  anulado: { texto: "Anulado", tono: "gris" },
  merma: { texto: "Anulado, a Merma", tono: "rojo" },
  recogido: { texto: "Lo recogió", tono: "verde" },
};
export function dineroCerrado(r: Pick<Retorno, "dinero" | "resultado" | "nuevo">): string {
  const partes = r.dinero.reversas.map((x) =>
    x.destino === "NEGOCIO" ? `${soles(x.monto)} quedó en el negocio` : x.destino === "CREDITO" ? `${soles(x.monto)} de crédito` : `${soles(x.monto)} devuelto`);
  if (partes.length) return partes.join(" · ");
  if (r.resultado === "anulado" || r.resultado === "merma") return "No pagó nada";
  const { principal, nota } = dineroCliente(r);
  return [principal === "Nada" ? "No pagó nada" : `Pagó ${principal}`, nota].filter(Boolean).join(" · ");
}

/** Con crédito o devolución y un comprobante emitido va una nota de crédito. */
export const pideNota = (r: Pick<Retorno, "dinero">) => r.dinero.reversas.some((x) => x.destino !== "NEGOCIO");
/** Facturación abre la nota con el pedido elegido; `queda` = lo que se quedó en el negocio. */
export function enlaceNota(r: Pick<Retorno, "orderId" | "dinero">): string {
  const sale = r.dinero.reversas.reduce((s, x) => s + (x.destino === "NEGOCIO" ? 0 : x.monto), 0);
  return `/facturacion?nota=${encodeURIComponent(r.orderId)}&queda=${Math.max(0, cent(r.dinero.pagado - sale)).toFixed(2)}`;
}

const nombreCorto = (r: Pick<Retorno, "cliente">) => r.cliente?.trim().split(/\s+/)[0];
/** §13 — mensajes al cliente. Se pueden editar antes de enviar y nunca llevan la clave. */
export function mensajeEscribirle(r: Pick<Retorno, "cliente" | "nuevo" | "costos">): string {
  const nombre = nombreCorto(r);
  // Sin acuerdo todavía, lo más cercano es lo que costó la ida.
  const monto = r.nuevo?.monto ?? r.costos.nuevo ?? r.costos.ida;
  return `Hola${nombre ? ` ${nombre}` : ""}, tu pedido no se recogió a tiempo y está volviendo a nuestra tienda. ¿Quieres que te lo enviemos otra vez?${monto ? ` El nuevo envío cuesta ${soles(monto)}.` : ""} Si ya no lo deseas, dinos para cerrarlo.`;
}
export function mensajeCobrarle(r: Pick<Retorno, "cliente" | "nuevo">): string {
  const nombre = nombreCorto(r);
  const lugar = r.nuevo?.agencia || r.nuevo?.ciudad || "tu dirección";
  return `Hola${nombre ? ` ${nombre}` : ""}, para enviarte otra vez tu pedido a ${lugar} falta el pago del nuevo envío: ${soles(r.nuevo?.monto ?? 0)}. Cuando lo hagas, mándanos la captura por aquí.`;
}

/** Etiqueta en las listas: en qué va el retorno, o qué se pagó por el reenvío. */
export function etiquetaRetorno(r: RetornoEtiqueta): string | null {
  if (r.resultado === "reenviado") return `${r.nroEnvio}.º envío${r.monto ? `: ${r.pagado === false ? "debe" : "pagó"} ${soles(r.monto)} de envío` : ""}`;
  if (r.resultado || r.estado === "cancelado") return null;
  if (r.estado === "por_pedir") return `Falta pedir el retorno en ${dondeSePide(r.courier)}`;
  return r.estado === "recibido" ? "Volvió a la tienda, por resolver" : "Retorno pedido";
}

/** Aviso del pedido: en qué va el retorno. */
export function avisoPedido(r: Retorno): { titulo: string; detalle: string; cerrado: boolean } {
  if (r.resultado) {
    const titulo = r.resultado === "reenviado" ? `${r.nroEnvio + 1}.º envío: el anterior no se recogió`
      : r.resultado === "recogido" ? "El cliente lo recogió" : "Pedido anulado: nadie lo recogió";
    return { titulo, detalle: r.resultado === "reenviado" && r.nuevo && r.nuevo.monto > 0 ? `El cliente ${r.nuevo.pago === "ok" ? "pagó" : "paga"} ${soles(r.nuevo.monto)} de envío.` : dineroCerrado(r), cerrado: true };
  }
  if (r.estado === "por_pedir") return { titulo: "Falta pedir el retorno", detalle: `Pídelo en ${dondeSePide(r.courier)} y confírmalo en Por recoger.`, cerrado: false };
  const decision = queSeHara(r);
  const detalle = [r.estado === "recibido" ? null : PASOS[pasoActual(r)]?.titulo, [decision.texto, decision.nota].filter(Boolean).join(": ")].filter(Boolean).join(" · ");
  return { titulo: r.estado === "recibido" ? "El paquete volvió a la tienda" : `Retorno pedido el ${fechaCorta(r.solicitud.fecha)}`, detalle, cerrado: false };
}
