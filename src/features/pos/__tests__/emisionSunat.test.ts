import type { Order } from "@/features/sales/models/order";
import type { SunatDocument } from "@/features/sunat/sunat-document/models/sunat-document.model";
import type { SunatDocumentSequence } from "@/features/sunat/sunat-document-sequence/models/sunat-document-sequence";
import type { PosVenta } from "@/services/posService";
import {
  aplicarResultado,
  type EmisionDeps,
  emitirComprobantePos,
  numeroTicket,
  puedeReintentar,
  SIN_STOCK_SIN_COMPROBANTE,
} from "../emisionSunat";

jest.mock("@/lib/api", () => ({ API: { sunat: "http://sunat.test", ventas: "http://v.test" } }));
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: {} }));

const venta = (o: Partial<PosVenta> = {}): PosVenta =>
  ({
    id: "v1",
    puntoVentaId: "pv1",
    orderId: "o1",
    numero: "POS-0001",
    comprobanteTipo: "BOLETA",
    comprobanteSerie: "----",
    comprobanteNumero: 0,
    sunatEstado: "PENDIENTE",
    cliente: null,
    estado: "EMITIDA",
    ...o,
  }) as PosVenta;

const pedido = {
  id: "o1",
  taxMode: "INCLUIDO",
  billingSunatProfileId: null,
  customer: { documentType: "DNI", documentNumber: "12345678", fullName: "Ana", address: "Calle 1" },
  items: [{ id: "i1", sku: "S1", productName: "Gaseosa", quantity: 2, unitPrice: 5, discountAmount: 0 }],
  discountTotal: 0,
  shippingTotal: 0,
} as unknown as Order;

const secuencias: SunatDocumentSequence[] = [
  { companyId: "c", rucIssuer: "r", taxDocumentType: "03", series: "B001", nextCorrelative: 1, isDefault: true, posPointId: null },
  { companyId: "c", rucIssuer: "r", taxDocumentType: "03", series: "B002", nextCorrelative: 1, isDefault: false, posPointId: "pv1" },
  { companyId: "c", rucIssuer: "r", taxDocumentType: "01", series: "F001", nextCorrelative: 1, isDefault: true, posPointId: null },
];

const documento = (o: Partial<SunatDocument> = {}): SunatDocument =>
  ({ id: "d1", orderId: "o1", series: "B002", correlative: "00000007", cdrStatus: "ACCEPTED", sunatDescription: null, ...o }) as SunatDocument;

function deps(o: Partial<EmisionDeps> = {}): EmisionDeps {
  return {
    cargarPedido: jest.fn().mockResolvedValue(pedido),
    cargarSeries: jest.fn().mockResolvedValue(secuencias),
    crearDocumentos: jest.fn().mockResolvedValue({ documents: [documento()], errors: [] }),
    consultarDocumento: jest.fn().mockResolvedValue(documento()),
    documentoDelPedido: jest.fn().mockResolvedValue(null),
    registrar: jest.fn().mockImplementation(async (_id, body) => ({ ...venta(), sunatEstado: body.estado })),
    cargarEmisor: jest.fn().mockResolvedValue({ sunatProfileId: "sp1", taxRegime: "GENERAL" }),
    esperar: jest.fn().mockResolvedValue(undefined),
    ...o,
  };
}

describe("emitirComprobantePos", () => {
  it("boleta con serie del punto: envía B002 con posPointId y guarda ACEPTADO", async () => {
    const d = deps();
    const r = await emitirComprobantePos(venta(), d);

    const enviado = (d.crearDocumentos as jest.Mock).mock.calls[0][0].documents[0];
    expect(enviado).toMatchObject({ taxDocumentType: "03", series: "B002", posPointId: "pv1", sunatProfileId: "sp1" });
    expect(d.registrar).toHaveBeenCalledWith("v1", {
      sunatDocumentId: "d1",
      serie: "B002",
      correlativo: "00000007",
      estado: "ACEPTADO",
    });
    expect(r).toMatchObject({ tipo: "EMITIDO", estado: "ACEPTADO", registroFallo: false });
  });

  describe("respuesta PENDING del POST (ms-sunat envía a SUNAT después)", () => {
    const pendiente = documento({ cdrStatus: "PENDING" as SunatDocument["cdrStatus"] });

    it("PENDING y luego ACCEPTED: espera, consulta y guarda ACEPTADO", async () => {
      const d = deps({
        crearDocumentos: jest.fn().mockResolvedValue({ documents: [pendiente], errors: [] }),
        consultarDocumento: jest
          .fn()
          .mockResolvedValueOnce(pendiente)
          .mockResolvedValueOnce(documento()),
      });
      const r = await emitirComprobantePos(venta(), d);

      expect(d.consultarDocumento).toHaveBeenCalledTimes(2);
      expect(d.consultarDocumento).toHaveBeenCalledWith("d1");
      expect(d.esperar).toHaveBeenCalledWith(1000);
      expect(d.registrar).toHaveBeenCalledTimes(1);
      expect((d.registrar as jest.Mock).mock.calls[0][1]).toMatchObject({ estado: "ACEPTADO" });
      expect(r).toMatchObject({ tipo: "EMITIDO", estado: "ACEPTADO" });
    });

    it("PENDING y luego REJECTED: guarda RECHAZADO con el motivo", async () => {
      const d = deps({
        crearDocumentos: jest.fn().mockResolvedValue({ documents: [pendiente], errors: [] }),
        consultarDocumento: jest
          .fn()
          .mockResolvedValue(documento({ cdrStatus: "REJECTED", sunatDescription: "RUC inválido" })),
      });
      const r = await emitirComprobantePos(venta(), d);

      expect(d.consultarDocumento).toHaveBeenCalledTimes(1);
      expect((d.registrar as jest.Mock).mock.calls[0][1]).toMatchObject({
        estado: "RECHAZADO",
        error: "RUC inválido",
      });
      expect(r).toMatchObject({ estado: "RECHAZADO" });
    });

    it("PENDING siempre: tras 12 s guarda PENDIENTE", async () => {
      const d = deps({
        crearDocumentos: jest.fn().mockResolvedValue({ documents: [pendiente], errors: [] }),
        consultarDocumento: jest.fn().mockResolvedValue(pendiente),
      });
      const r = await emitirComprobantePos(venta(), d);

      expect(d.esperar).toHaveBeenCalledTimes(12);
      expect(d.consultarDocumento).toHaveBeenCalledTimes(12);
      expect(d.registrar).toHaveBeenCalledTimes(1);
      expect((d.registrar as jest.Mock).mock.calls[0][1]).toMatchObject({ estado: "PENDIENTE" });
      expect(r).toMatchObject({ estado: "PENDIENTE" });
    });

    it("ACCEPTED directo: no espera ni consulta", async () => {
      const d = deps();
      await emitirComprobantePos(venta(), d);

      expect(d.esperar).not.toHaveBeenCalled();
      expect(d.consultarDocumento).not.toHaveBeenCalled();
    });
  });

  it("punto sin serie propia usa la general", async () => {
    const d = deps();
    await emitirComprobantePos(venta({ puntoVentaId: "otro" }), d);

    expect((d.crearDocumentos as jest.Mock).mock.calls[0][0].documents[0].series).toBe("B001");
  });

  it("sin pedido (sin stock) no emite", async () => {
    const d = deps();
    const r = await emitirComprobantePos(venta({ orderId: null }), d);

    expect(r).toEqual({ tipo: "SIN_PEDIDO", mensaje: SIN_STOCK_SIN_COMPROBANTE });
    expect(d.crearDocumentos).not.toHaveBeenCalled();
    expect(d.registrar).not.toHaveBeenCalled();
  });

  it("nota de venta no emite", async () => {
    const d = deps();
    expect(await emitirComprobantePos(venta({ comprobanteTipo: "NOTA_VENTA" }), d)).toEqual({ tipo: "NO_APLICA" });
    expect(d.crearDocumentos).not.toHaveBeenCalled();
  });

  it("SUNAT no responde: queda PENDIENTE con motivo y se puede reintentar", async () => {
    const d = deps({ crearDocumentos: jest.fn().mockRejectedValue(new Error("timeout")) });
    const r = await emitirComprobantePos(venta(), d);

    expect(r).toMatchObject({ tipo: "EMITIDO", estado: "PENDIENTE" });
    expect((d.registrar as jest.Mock).mock.calls[0][1]).toMatchObject({ estado: "PENDIENTE" });
    expect((d.registrar as jest.Mock).mock.calls[0][1].error).toContain("SUNAT no respondió");
    expect(puedeReintentar(venta())).toBe(true);
  });

  it("error de negocio de ms-sunat: PENDIENTE con el texto claro", async () => {
    const d = deps({
      crearDocumentos: jest.fn().mockResolvedValue({
        documents: [],
        errors: [{ orderId: "o1", error: { code: "SUNAT_PROFILE_INACTIVE", message: "x" } }],
      }),
    });
    const r = await emitirComprobantePos(venta(), d);

    expect(r).toMatchObject({ estado: "PENDIENTE", resultado: { error: "El RUC elegido está inactivo y no puede emitir." } });
  });

  it("sin ninguna serie: PENDIENTE con «No hay serie para este comprobante» y no envía", async () => {
    const d = deps({ cargarSeries: jest.fn().mockResolvedValue([]) });
    const r = await emitirComprobantePos(venta(), d);

    expect(r).toMatchObject({ estado: "PENDIENTE", resultado: { error: "No hay serie para este comprobante" } });
    expect(d.crearDocumentos).not.toHaveBeenCalled();
  });

  it("CDR rechazado se guarda RECHAZADO con el motivo", async () => {
    const d = deps({
      crearDocumentos: jest.fn().mockResolvedValue({
        documents: [documento({ cdrStatus: "REJECTED", sunatDescription: "RUC inválido" })],
        errors: [],
      }),
    });
    const r = await emitirComprobantePos(venta(), d);

    expect(r).toMatchObject({ estado: "RECHAZADO", resultado: { error: "RUC inválido" } });
  });

  it("reintento con comprobante ya creado: solo consulta, no crea otro", async () => {
    const d = deps();
    const r = await emitirComprobantePos(venta({ sunatDocumentId: "d1" }), d);

    expect(d.consultarDocumento).toHaveBeenCalledWith("d1");
    expect(d.crearDocumentos).not.toHaveBeenCalled();
    expect(r).toMatchObject({ estado: "ACEPTADO" });
  });

  it("reintento tras PENDIENTE sin documento vuelve a enviar y acepta", async () => {
    const crear = jest
      .fn()
      .mockRejectedValueOnce(new Error("caído"))
      .mockResolvedValueOnce({ documents: [documento()], errors: [] });
    const d = deps({ crearDocumentos: crear });

    expect(await emitirComprobantePos(venta(), d)).toMatchObject({ estado: "PENDIENTE" });
    expect(await emitirComprobantePos(venta(), d)).toMatchObject({ estado: "ACEPTADO" });
    expect(crear).toHaveBeenCalledTimes(2);
  });

  it("si ms-sunat dice que el pedido ya tiene comprobante, lo toma en vez de duplicar", async () => {
    const d = deps({
      crearDocumentos: jest.fn().mockResolvedValue({
        documents: [],
        errors: [{ orderId: "o1", error: { code: "SUNAT_ORDER_ALREADY_HAS_DOCUMENT", message: "x" } }],
      }),
      documentoDelPedido: jest.fn().mockResolvedValue(documento()),
    });

    expect(await emitirComprobantePos(venta(), d)).toMatchObject({ estado: "ACEPTADO" });
  });

  it("si ms-ventas no guarda el resultado, avisa registroFallo y la pantalla lo aplica igual", async () => {
    const d = deps({ registrar: jest.fn().mockRejectedValue(new Error("500")) });
    const r = await emitirComprobantePos(venta(), d);

    expect(r).toMatchObject({ registroFallo: true, venta: null });
    expect(aplicarResultado(venta(), r)).toMatchObject({ sunatEstado: "ACEPTADO", sunatSerie: "B002" });
  });

  it("factura: usa RUC y razón social de la venta y la serie F", async () => {
    const d = deps({
      cargarPedido: jest.fn().mockResolvedValue({ ...pedido, customer: { ...pedido.customer, address: "Av. Fiscal 1" } }),
    });
    await emitirComprobantePos(
      venta({
        comprobanteTipo: "FACTURA",
        cliente: { ruc: "20123456789", razonSocial: "ACME SAC" } as PosVenta["cliente"],
      }),
      d,
    );

    expect((d.crearDocumentos as jest.Mock).mock.calls[0][0].documents[0]).toMatchObject({
      taxDocumentType: "01",
      series: "F001",
      customer: { name: "ACME SAC", identityDocumentNumber: "20123456789", address: "Av. Fiscal 1" },
    });
  });

  it("factura sin dirección fiscal: PENDIENTE con mensaje claro, no envía", async () => {
    const d = deps({
      cargarPedido: jest.fn().mockResolvedValue({ ...pedido, customer: { ...pedido.customer, address: "" } }),
    });
    const r = await emitirComprobantePos(
      venta({ comprobanteTipo: "FACTURA", cliente: { ruc: "20123456789", razonSocial: "ACME SAC" } as PosVenta["cliente"] }),
      d,
    );

    expect(r).toMatchObject({ estado: "PENDIENTE", resultado: { error: "La factura necesita la dirección fiscal del cliente." } });
    expect(d.crearDocumentos).not.toHaveBeenCalled();
  });
});

describe("numeroTicket", () => {
  it("PENDIENTE muestra el número provisional", () => {
    expect(numeroTicket(venta())).toEqual({ texto: "POS-0001", provisional: true });
  });

  it("ACEPTADO muestra serie-correlativo de SUNAT", () => {
    expect(numeroTicket(venta({ sunatEstado: "ACEPTADO", sunatSerie: "B002", sunatCorrelativo: "7" }))).toEqual({
      texto: "B002-00000007",
      provisional: false,
    });
  });

  it("nota de venta mantiene su serie propia", () => {
    expect(
      numeroTicket(venta({ comprobanteTipo: "NOTA_VENTA", comprobanteSerie: "N001", comprobanteNumero: 5, sunatEstado: "NO_APLICA" })).texto,
    ).toBe("N001-00000005");
  });
});

describe("puedeReintentar", () => {
  it("solo boleta/factura con pedido y no aceptada", () => {
    expect(puedeReintentar(venta())).toBe(true);
    expect(puedeReintentar(venta({ sunatEstado: "RECHAZADO" }))).toBe(true);
    expect(puedeReintentar(venta({ sunatEstado: "ACEPTADO" }))).toBe(false);
    expect(puedeReintentar(venta({ orderId: null }))).toBe(false);
    expect(puedeReintentar(venta({ comprobanteTipo: "NOTA_VENTA", sunatEstado: "NO_APLICA" }))).toBe(false);
    expect(puedeReintentar(venta({ estado: "ANULADA" }))).toBe(false);
  });
});
