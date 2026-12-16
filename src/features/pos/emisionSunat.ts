import type { Order } from "@/features/sales/models/order";
import type { CreateSunatDocumentsRequestDto } from "@/features/sunat/sunat-document/dto/create-sunat-documents-request.dto";
import {
  IDENTITY_DOCUMENT_TYPES,
  SUNAT_DOCUMENT_CDR_STATUSES,
  SUNAT_DOCUMENT_TYPES,
  type SunatDocumentType,
} from "@/features/sunat/sunat-document/enums/sunat-document.enums";
import { toCreateSunatDocumentsRequestDto } from "@/features/sunat/sunat-document/mappers/to-create-sunat-documents-request-dto.mapper";
import type { SunatDocument } from "@/features/sunat/sunat-document/models/sunat-document.model";
import type { CreateSunatDocumentsResult } from "@/features/sunat/sunat-document/services/create-sunat-documents.service";
import { buildSunatDocumentFromSale } from "@/features/sunat/sunat-document/utils/build-sunat-document-from-sale";
import {
  GENERIC_EMISSION_ERROR_MESSAGE,
  getEmissionErrorMessage,
} from "@/features/sunat/sunat-document/utils/get-emission-error-message";
import { createSunatDocumentsSchema } from "@/features/sunat/sunat-document/schemas/create-sunat-documents.schema";
import type { SunatDocumentSequence } from "@/features/sunat/sunat-document-sequence/models/sunat-document-sequence";
import { resolveSeries } from "@/features/sunat/sunat-document-sequence/utils/resolve-series";
import { isNuevoRus, type SunatTaxRegime } from "@/features/sunat/sunat-profile/utils/tax-regime";
import type { PosSunatEstado, PosSunatResultado, PosVenta } from "@/services/posService";

export const SIN_STOCK_SIN_COMPROBANTE = "Sin stock: no se puede emitir boleta/factura";
const SUNAT_NO_RESPONDE = "SUNAT no respondió. La venta quedó pendiente: reintenta en un momento.";

/** Emisor que firma el comprobante (RUC). Sin perfil, ms-sunat usa el predeterminado de la empresa. */
export interface EmisorPos {
  sunatProfileId?: string;
  taxRegime?: SunatTaxRegime | null;
}

/** Todo lo externo que necesita la emisión; los tests lo sustituyen. */
export interface EmisionDeps {
  cargarPedido(orderId: string): Promise<Order>;
  cargarSeries(sunatProfileId?: string): Promise<SunatDocumentSequence[]>;
  crearDocumentos(req: CreateSunatDocumentsRequestDto): Promise<CreateSunatDocumentsResult>;
  consultarDocumento(id: string): Promise<SunatDocument>;
  /** Comprobante vigente del pedido, si SUNAT ya lo creó (respuesta perdida en un intento anterior). */
  documentoDelPedido(orderId: string): Promise<SunatDocument | null>;
  registrar(ventaId: string, body: PosSunatResultado): Promise<PosVenta>;
  /** RUC emisor predeterminado de la empresa (su régimen decide si hay IGV y si se puede facturar). */
  cargarEmisor(): Promise<EmisorPos>;
  /** Pausa entre consultas del estado (en tests es inmediata). */
  esperar(ms: number): Promise<void>;
}

/** ms-sunat responde PENDING y envía a SUNAT un instante después: se consulta cada 1 s, hasta 12 s. */
const ESPERA_MS = 1000;
const INTENTOS_ESPERA = 12;

export type ResultadoEmision =
  | { tipo: "NO_APLICA" }
  | { tipo: "SIN_PEDIDO"; mensaje: string }
  | {
      tipo: "EMITIDO";
      estado: PosSunatEstado;
      resultado: PosSunatResultado;
      /** La venta con el resultado ya guardado, o null si no se pudo guardar en ms-ventas. */
      venta: PosVenta | null;
      registroFallo: boolean;
    };

export function requiereSunat(venta: Pick<PosVenta, "comprobanteTipo">): boolean {
  return venta.comprobanteTipo === "BOLETA" || venta.comprobanteTipo === "FACTURA";
}

/** Venta que se puede (re)enviar a SUNAT: es boleta/factura y no está aceptada. */
export function puedeReintentar(venta: PosVenta): boolean {
  return (
    requiereSunat(venta) &&
    venta.estado === "EMITIDA" &&
    !!venta.orderId &&
    (venta.sunatEstado === "PENDIENTE" || venta.sunatEstado === "RECHAZADO")
  );
}

const MENSAJES_DATOS: Record<string, string> = {
  "Address is required for invoices": "La factura necesita la dirección fiscal del cliente.",
  "Document number is required": "Falta el documento del cliente (obligatorio desde S/ 700 o en factura).",
  "Document type is required": "Falta el tipo de documento del cliente.",
  "Customer name is required": "Falta el nombre del cliente.",
  "La factura requiere el RUC del cliente": "La factura requiere el RUC del cliente.",
};

function estadoDeDocumento(documento: SunatDocument): PosSunatEstado {
  switch (documento.cdrStatus) {
    case SUNAT_DOCUMENT_CDR_STATUSES.ACCEPTED:
    case SUNAT_DOCUMENT_CDR_STATUSES.ACCEPTED_WITH_OBSERVATION:
      return "ACEPTADO";
    case SUNAT_DOCUMENT_CDR_STATUSES.REJECTED:
      return "RECHAZADO";
    default:
      return "PENDIENTE";
  }
}

function resultadoDeDocumento(documento: SunatDocument): PosSunatResultado {
  const estado = estadoDeDocumento(documento);
  return {
    sunatDocumentId: documento.id,
    serie: documento.series,
    correlativo: documento.correlative,
    estado,
    ...(estado === "RECHAZADO"
      ? { error: documento.sunatDescription ?? "SUNAT rechazó el comprobante." }
      : estado === "PENDIENTE"
        ? { error: "SUNAT aún no confirma el comprobante." }
        : {}),
  };
}

/** Arma el comprobante a partir del pedido que creó el POS; el tipo lo manda lo elegido en caja. */
export function armarDocumentoPos(
  venta: PosVenta,
  pedido: Order,
  serie: string,
  tipo: SunatDocumentType,
  emisor: EmisorPos,
) {
  const base = buildSunatDocumentFromSale(pedido, { taxRegime: emisor.taxRegime });
  const esFactura = tipo === SUNAT_DOCUMENT_TYPES.INVOICE;

  // El constructor decide el tipo por el documento del cliente del pedido; en el POS manda lo elegido en caja.
  let customer = base.customer;
  if (esFactura) {
    const ruc = venta.cliente?.ruc;
    customer = {
      name: venta.cliente?.razonSocial ?? customer?.name,
      identityDocumentType: IDENTITY_DOCUMENT_TYPES.RUC,
      identityDocumentNumber: ruc ?? customer?.identityDocumentNumber,
      countryCode: customer?.countryCode,
      address: customer?.address ?? pedido.customer?.address,
    };
  } else if (customer) {
    // La boleta no lleva dirección: es un dato de envío que el cliente no autorizó a imprimir.
    customer = { ...customer, address: undefined };
  }

  return {
    ...base,
    taxDocumentType: tipo,
    series: serie,
    customer,
    ...(emisor.sunatProfileId ? { sunatProfileId: emisor.sunatProfileId } : {}),
  };
}

async function guardar(
  deps: EmisionDeps,
  venta: PosVenta,
  resultado: PosSunatResultado,
): Promise<ResultadoEmision> {
  let guardada: PosVenta | null = null;
  try {
    guardada = await deps.registrar(venta.id, resultado);
  } catch {
    guardada = null;
  }
  return {
    tipo: "EMITIDO",
    estado: resultado.estado,
    resultado,
    venta: guardada,
    registroFallo: guardada === null,
  };
}

/**
 * Emite (o reenvía) la boleta/factura de una venta del POS y guarda el resultado en la venta.
 * - Nota de venta: no hace nada.
 * - Sin pedido (venta sin stock): no emite.
 * - Falla o no responde SUNAT: la venta queda PENDIENTE con el motivo; se puede reintentar.
 * - Reintento: si la venta ya tiene comprobante en ms-sunat, solo consulta su estado (no crea otro).
 */
export async function emitirComprobantePos(
  venta: PosVenta,
  deps: EmisionDeps,
): Promise<ResultadoEmision> {
  if (!requiereSunat(venta)) return { tipo: "NO_APLICA" };
  if (!venta.orderId) return { tipo: "SIN_PEDIDO", mensaje: SIN_STOCK_SIN_COMPROBANTE };

  try {
    // 1. Ya hay comprobante (intento anterior): solo se pregunta cómo quedó.
    if (venta.sunatDocumentId) {
      return await guardar(
        deps,
        venta,
        resultadoDeDocumento(await deps.consultarDocumento(venta.sunatDocumentId)),
      );
    }

    // 2. Serie del punto + armado del comprobante.
    const emisor = await deps.cargarEmisor();
    const tipo =
      venta.comprobanteTipo === "FACTURA"
        ? SUNAT_DOCUMENT_TYPES.INVOICE
        : SUNAT_DOCUMENT_TYPES.SALES_RECEIPT;
    if (tipo === SUNAT_DOCUMENT_TYPES.INVOICE && isNuevoRus(emisor.taxRegime)) {
      return await guardar(deps, venta, {
        estado: "PENDIENTE",
        error: "Un emisor Nuevo RUS no puede emitir facturas: emite boleta.",
      });
    }
    const pedido = await deps.cargarPedido(venta.orderId);
    const sunatProfileId = pedido.billingSunatProfileId ?? emisor.sunatProfileId;
    const series = await deps.cargarSeries(sunatProfileId);
    const { series: serie } = resolveSeries(series, tipo, venta.puntoVentaId);
    const documento = armarDocumentoPos(venta, pedido, serie, tipo, {
      ...emisor,
      sunatProfileId,
    });

    const validacion = createSunatDocumentsSchema.safeParse({ documents: [documento] });
    if (!validacion.success) {
      const mensaje = validacion.error.issues[0]?.message ?? "";
      return await guardar(deps, venta, {
        estado: "PENDIENTE",
        error: MENSAJES_DATOS[mensaje] ?? `Datos incompletos para SUNAT: ${mensaje}`,
      });
    }

    // 3. Envío. posPointId le dice a ms-sunat de qué punto sale (y qué serie corresponde).
    const request = toCreateSunatDocumentsRequestDto(validacion.data);
    const respuesta = await deps.crearDocumentos({
      documents: request.documents.map((d) => ({ ...d, posPointId: venta.puntoVentaId })),
    });

    const [fallo] = respuesta.errors;
    const [creado] = respuesta.documents;
    if (creado) {
      let resultado = resultadoDeDocumento(creado);
      for (let i = 0; i < INTENTOS_ESPERA && resultado.estado === "PENDIENTE"; i++) {
        await deps.esperar(ESPERA_MS);
        try {
          resultado = resultadoDeDocumento(await deps.consultarDocumento(creado.id));
        } catch {
          // Falla puntual de red: se sigue esperando; el reintento manual cubre lo demás.
        }
      }
      return await guardar(deps, venta, resultado);
    }

    // El comprobante ya existía (respuesta perdida antes): se toma ese, no se crea otro.
    if (fallo?.error.code === "SUNAT_ORDER_ALREADY_HAS_DOCUMENT") {
      const existente = await deps.documentoDelPedido(venta.orderId);
      if (existente) return await guardar(deps, venta, resultadoDeDocumento(existente));
    }
    return await guardar(deps, venta, {
      estado: "PENDIENTE",
      error: fallo ? getEmissionErrorMessage(fallo) : GENERIC_EMISSION_ERROR_MESSAGE,
    });
  } catch (error) {
    console.error("[POS] Emisión SUNAT falló:", error);
    const mensaje =
      error instanceof Error && error.name === "NoSeriesError" ? error.message : SUNAT_NO_RESPONDE;
    return await guardar(deps, venta, { estado: "PENDIENTE", error: mensaje });
  }
}

/** Número que ve el cliente: el de SUNAT cuando está aceptado; si no, el provisional del POS. */
export function numeroTicket(venta: PosVenta): { texto: string; provisional: boolean } {
  if (venta.sunatEstado === "ACEPTADO" && venta.sunatSerie && venta.sunatCorrelativo) {
    return {
      texto: `${venta.sunatSerie}-${String(venta.sunatCorrelativo).padStart(8, "0")}`,
      provisional: false,
    };
  }
  if (requiereSunat(venta)) return { texto: venta.numero, provisional: true };
  return {
    texto: `${venta.comprobanteSerie}-${String(venta.comprobanteNumero).padStart(8, "0")}`,
    provisional: false,
  };
}

/** La venta tal como queda tras guardar el resultado (si ms-ventas no contestó, se aplica en pantalla). */
export function aplicarResultado(venta: PosVenta, r: ResultadoEmision): PosVenta {
  if (r.tipo !== "EMITIDO") return venta;
  if (r.venta) return r.venta;
  const { estado, sunatDocumentId, serie, correlativo, error } = r.resultado;
  return {
    ...venta,
    sunatEstado: estado,
    sunatDocumentId: sunatDocumentId ?? venta.sunatDocumentId ?? null,
    sunatSerie: serie ?? venta.sunatSerie ?? null,
    sunatCorrelativo: correlativo ?? venta.sunatCorrelativo ?? null,
    sunatError: error ?? null,
  };
}
