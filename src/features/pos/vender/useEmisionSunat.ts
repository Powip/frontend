import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { toast } from "sonner";
import { toOrder } from "@/features/sales/mappers/to-order.mapper";
import type { OrderResponseDto } from "@/features/sales/dto/order.dto";
import type { Order } from "@/features/sales/models/order";
import { fetchAllSunatDocuments } from "@/features/sunat/sunat-document/utils/fetch-all-sunat-documents";
import { findActiveTaxDocument } from "@/features/sunat/sunat-document/utils/find-active-tax-document";
import { createSunatDocuments } from "@/features/sunat/sunat-document/services/create-sunat-documents.service";
import { getSunatDocument } from "@/features/sunat/sunat-document/services/get-sunat-document.service";
import { getSunatDocumentSequences } from "@/features/sunat/sunat-document-sequence/services/sunat-document-sequence.service";
import { getSunatProfiles } from "@/features/sunat/sunat-profile/services/sunat-profile.service";
import { getDefaultIssuer } from "@/features/sunat/sunat-profile/utils/issuers";
import { toSunatTaxRegime } from "@/features/sunat/sunat-profile/utils/tax-regime";
import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";
import { type PosVenta, posApi } from "@/services/posService";
import {
  aplicarResultado,
  type EmisionDeps,
  emitirComprobantePos,
  numeroTicket,
  type ResultadoEmision,
} from "../emisionSunat";

/** Pedido que creó la venta del POS, con la forma que espera el armado del comprobante. */
async function cargarPedidoPos(orderId: string): Promise<Order> {
  const { data } = await axiosAuth.get<OrderResponseDto>(`${GATEWAY.ventas}/order-header/${orderId}`);
  // Una venta sin cliente identificado llega sin `customer`: el comprobante sale sin comprador.
  const sinCliente = !data.customer;
  // order-header no trae `logs`: el mapper los exige como lista.
  const base = { ...data, items: data.items ?? [], payments: data.payments ?? [], logs: data.logs ?? [] };
  const pedido = toOrder(sinCliente ? ({ ...base, customer: {} } as unknown as OrderResponseDto) : base);
  return sinCliente ? { ...pedido, customer: undefined as unknown as Order["customer"] } : pedido;
}

export function depsEmisionReal(): EmisionDeps {
  return {
    cargarPedido: cargarPedidoPos,
    cargarSeries: getSunatDocumentSequences,
    crearDocumentos: createSunatDocuments,
    consultarDocumento: getSunatDocument,
    documentoDelPedido: async (orderId) =>
      findActiveTaxDocument((await fetchAllSunatDocuments()).filter((d) => d.orderId === orderId)),
    registrar: posApi.registrarSunat,
    esperar: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    cargarEmisor: async () => {
      const emisor = getDefaultIssuer(await getSunatProfiles());
      return { sunatProfileId: emisor?.id, taxRegime: toSunatTaxRegime(emisor?.taxRegime) };
    },
  };
}

/** Emite (o reenvía) la boleta/factura de una venta del POS y refresca las listas del POS. */
export function useEmisionSunat() {
  const qc = useQueryClient();
  return useCallback(
    async (venta: PosVenta) => {
      const resultado = await emitirComprobantePos(venta, depsEmisionReal());
      await qc.invalidateQueries({ queryKey: ["pos"] });
      return resultado;
    },
    [qc],
  );
}

/** Avisa en pantalla cómo terminó la emisión y devuelve la venta ya actualizada. */
export function avisarEmision(venta: PosVenta, r: ResultadoEmision): PosVenta {
  if (r.tipo === "SIN_PEDIDO") {
    toast.warning(r.mensaje);
  } else if (r.tipo === "EMITIDO") {
    const final = aplicarResultado(venta, r);
    if (r.estado === "ACEPTADO") {
      toast.success(`Comprobante ${numeroTicket(final).texto} aceptado por SUNAT.`);
    } else if (r.estado === "RECHAZADO") {
      toast.error(`SUNAT rechazó el comprobante. ${r.resultado.error ?? ""}`.trim());
    } else {
      toast.warning(
        `Venta registrada, pero SUNAT quedó pendiente: ${(r.resultado.error ?? "sin respuesta").replace(/\.$/, "")}. Usa «Reintentar SUNAT» en el ticket.`,
      );
    }
    if (r.registroFallo)
      toast.warning("No se pudo guardar el resultado de SUNAT en la venta. Reintenta desde el ticket.");
    return final;
  }
  return venta;
}
