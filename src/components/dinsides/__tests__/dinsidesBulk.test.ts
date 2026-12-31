import {
  type BulkRow,
  type BulkShared,
  autoAddressLine,
  buildBulkInput,
  buildBulkRows,
  bulkIdempotencyKey,
  callWithRetry,
  editBulkRow,
  localProblems,
  resultFromError,
  runInBatches,
  summarize,
} from "@/components/dinsides/dinsidesBulk";
import { PAYER_MESSAGE } from "@/components/dinsides/dinsidesCharge";
import { packageContent } from "@/components/dinsides/dinsidesGuide";
import { downloadMergedLabels } from "@/components/dinsides/dinsidesLabels";
import type { OrderDetail } from "@/components/modals/GuideDetailsModal";
import type { DinsidesDistrict, DinsidesUiError } from "@/services/dinsidesService";

const districts: DinsidesDistrict[] = [
  { name: "Miraflores", hasCoverage: true },
  { name: "Ancón", hasCoverage: true },
  { name: "Pachacámac", hasCoverage: false },
  { name: "Rímac", hasCoverage: true },
  { name: "Comas", hasCoverage: true },
  { name: "Callao", hasCoverage: true },
  { name: "Santiago de Surco", hasCoverage: true },
];
const shared: BulkShared = {
  servicio: "entrega",
  tamano: "estandar",
  fechaEnvio: "2026-12-21",
  recojoDireccion: "",
  recojoTurno: "",
};
const TODAY = "2026-12-19";

const order = (id: string, extra: Record<string, unknown> = {}, customer = {}) =>
  ({
    id,
    orderNumber: `P-${id}`,
    customer: {
      fullName: "Ana Díaz",
      phoneNumber: "987654321",
      district: "Miraflores",
      address: "Jr. Sol 123, frente al parque",
      dni: "12345678",
      ...customer,
    },
    payments: [],
    grandTotal: 100,
    ...extra,
  }) as unknown as OrderDetail;

const baseRow = (patch: Partial<BulkRow> = {}): BulkRow => ({
  orderId: "o1",
  contenido: "Pedido de la tienda",
  orderNumber: "P-1",
  ventaDistrito: "Miraflores",
  nombre: "Ana",
  telefono: "987654321",
  distrito: "Miraflores",
  linea: "Jr. Sol 123, frente al parque",
  saldo: 0,
  envioEnVenta: 0,
  pagaEnvio: "tienda",
  envio: "",
  motivo: "",
  metodoCobro: "no_cobrar",
  montoCobro: "",
  ventaLinea: "Jr. Sol 123, frente al parque",
  ventaProvincia: "Lima",
  autoAddress: false,
  ...patch,
});

const uiError = (patch: Partial<DinsidesUiError>): DinsidesUiError => ({
  code: null,
  message: "x",
  fields: {},
  retryAfterSeconds: null,
  existingTrackingCode: null,
  ...patch,
});

describe("filas del registro masivo", () => {
  it("un pedido repetido en la guía cuenta una sola vez", () => {
    const rows = buildBulkRows([order("a"), order("b"), order("a")], districts);
    expect(rows.map((r) => r.orderId)).toEqual(["a", "b"]);
  });

  it("celular con espacios, +51 o guiones queda en 9 dígitos y el distrito sin tildes calza", () => {
    const [row] = buildBulkRows(
      [order("a", {}, { phoneNumber: "+51 987-654 321", district: "ANCON" })],
      districts,
    );
    expect(row.telefono).toBe("987654321");
    expect(row.distrito).toBe("Ancón");
    expect(localProblems(row, shared, districts, TODAY)).toEqual({ paga: PAYER_MESSAGE });
  });

  it("distrito mal escrito: se explica cuál era y que hay que elegir otro", () => {
    const [row] = buildBulkRows([order("a", {}, { district: "Miraflorez" })], districts);
    expect(row.distrito).toBe("");
    expect(localProblems(row, shared, districts, TODAY).distrito).toMatch(/«Miraflorez».*Elige/);
  });
});

describe("dirección automática", () => {
  it("arma «distrito, Lima|Callao, Perú» sin repetir el distrito ni «Lima» sola", () => {
    expect(autoAddressLine("Rimac", "Rímac", "Lima")).toBe("Rímac, Lima, Perú");
    expect(autoAddressLine("Surco", "Santiago de Surco", "Lima")).toBe("Santiago de Surco, Lima, Perú");
    expect(autoAddressLine("Lima", "Comas", "Lima")).toBe("Comas, Lima, Perú");
    expect(autoAddressLine("", "Callao", "Prov. Const. del Callao")).toBe("Callao, Callao, Perú");
    expect(autoAddressLine("Mz A Lt 5", "Comas", "")).toBe("Mz A Lt 5, Comas, Lima, Perú");
    expect(autoAddressLine("Rimac", "", "Lima")).toBe("");
  });

  it("la venta sin dirección queda con la automática; la que tiene dirección, igual que antes", () => {
    const rows = buildBulkRows(
      [order("r", {}, { district: "Rimac", address: "Rimac" }), order("ok")],
      districts,
    );
    expect(rows[0]).toMatchObject({
      distrito: "Rímac",
      linea: "Rímac, Lima, Perú",
      autoAddress: true,
      ventaLinea: "Rimac",
    });
    expect(rows[1]).toMatchObject({ linea: "Jr. Sol 123, frente al parque", autoAddress: false });
    expect(localProblems(rows[0], shared, districts, TODAY).linea).toBeUndefined();
  });

  it("venta que dice solo «Lima» no se completa aunque Dinsides tenga un distrito «Lima»", () => {
    const withLima = [...districts, { name: "Lima", hasCoverage: true }];
    const [row] = buildBulkRows([order("l", {}, { district: "Lima", address: "Lima" })], withLima);
    expect(row).toMatchObject({ distrito: "Lima", linea: "Lima", autoAddress: false });
    expect(localProblems(row, shared, withLima, TODAY).linea).toBeDefined();
  });

  it("sin distrito («Lima» sola) no completa nada; al elegir el distrito, sí", () => {
    const [row] = buildBulkRows([order("l", {}, { district: "Lima", address: "" })], districts);
    expect(row).toMatchObject({ distrito: "", linea: "", autoAddress: false });
    expect(editBulkRow(row, { distrito: "Comas" })).toMatchObject({
      linea: "Comas, Lima, Perú",
      autoAddress: true,
    });
  });

  it("cambiar el distrito rehace la automática; escribirla a mano la deja fija; vaciar el distrito vuelve a la de la venta", () => {
    const auto = baseRow({
      ventaLinea: "Rimac",
      linea: "Rímac, Lima, Perú",
      distrito: "Rímac",
      autoAddress: true,
    });
    expect(editBulkRow(auto, { distrito: "Comas" })).toMatchObject({
      linea: "Comas, Lima, Perú",
      autoAddress: true,
    });
    const typed = editBulkRow(auto, { linea: "Jr. Luna 456, piso 2" });
    expect(typed).toMatchObject({ linea: "Jr. Luna 456, piso 2", autoAddress: false });
    expect(editBulkRow(typed, { distrito: "Comas" }).linea).toBe("Jr. Luna 456, piso 2");
    expect(editBulkRow(auto, { distrito: "" })).toMatchObject({ linea: "Rimac", autoAddress: false });
  });

  it("media dirección escrita a mano y cambio de distrito: su texto queda como prefijo", () => {
    const partial = baseRow({ ventaLinea: "", linea: "Mz B", distrito: "Rímac", autoAddress: false });
    expect(editBulkRow(partial, { distrito: "Comas" })).toMatchObject({
      linea: "Mz B, Comas, Lima, Perú",
      autoAddress: true,
    });
  });
});

describe("revisión local (sin llamar a Dinsides)", () => {
  it("avisa nombre vacío, celular corto o que no empieza en 9", () => {
    expect(localProblems(baseRow({ nombre: "  " }), shared, districts, TODAY).nombre).toMatch(
      /nombre/,
    );
    expect(localProblems(baseRow({ telefono: "98765" }), shared, districts, TODAY).telefono).toMatch(
      /9 números \(este tiene 5\)/,
    );
    expect(
      localProblems(baseRow({ telefono: "187654321" }), shared, districts, TODAY).telefono,
    ).toMatch(/empezar con 9/);
    expect(localProblems(baseRow({ telefono: "" }), shared, districts, TODAY).telefono).toMatch(
      /Falta/,
    );
  });

  it("celular +51 con espacios es válido", () => {
    expect(
      localProblems(baseRow({ telefono: "+51 987 654 321" }), shared, districts, TODAY),
    ).toEqual({});
  });

  it("distrito sin cobertura o fuera de la lista", () => {
    expect(
      localProblems(baseRow({ distrito: "Pachacámac" }), shared, districts, TODAY).distrito,
    ).toMatch(/sin cobertura/);
    expect(
      localProblems(baseRow({ distrito: "Marte" }), shared, districts, TODAY).distrito,
    ).toMatch(/no está en la lista/);
  });

  it("cobro contra entrega con monto 0 o vacío es error; con monto está bien", () => {
    const cod = baseRow({ saldo: 89.9, metodoCobro: "efectivo", montoCobro: "0" });
    expect(localProblems(cod, shared, districts, TODAY).monto).toMatch(/monto es 0/);
    expect(localProblems({ ...cod, montoCobro: "" }, shared, districts, TODAY).monto).toBeDefined();
    expect(localProblems({ ...cod, montoCobro: "89.90" }, shared, districts, TODAY)).toEqual({});
  });

  it("contenido vacío y fecha pasada se avisan", () => {
    const p = localProblems(baseRow({ contenido: " " }), { ...shared, fechaEnvio: "2026-12-01" }, districts, TODAY);
    expect(p.contenido).toBeDefined();
    expect(p.fecha).toMatch(/ya pasó/);
  });
});

describe("qué lleva cada paquete", () => {
  const items = (n: number, name = "Polo") =>
    Array.from({ length: n }, (_, i) => ({ productName: `${name} ${i + 1}`, sku: "", quantity: 1, unitPrice: 1 }));

  it("sale de los productos de cada venta, con variante y cantidad", () => {
    const rows = buildBulkRows(
      [
        order("a", { items: [{ productName: "Polo", quantity: 2, attributes: { color: "Negro", talla: "M" } }, { productName: "Gorra", quantity: 1 }] }),
        order("b", { items: [] }),
      ],
      districts,
    );
    expect(rows.map((r) => r.contenido)).toEqual(["Polo (Negro/M) x2, Gorra x1", "Pedido de la tienda"]);
    expect(buildBulkInput(rows[0], shared, null).contenido).toBe("Polo (Negro/M) x2, Gorra x1");
  });

  it("nunca pasa de 200 letras y dice cuántos productos faltan", () => {
    const many = packageContent({ items: items(40) });
    expect(many.length).toBeLessThanOrEqual(200);
    const [, shown, rest] = many.match(/^(.*) y (\d+) más$/)!;
    expect(shown.split(", ").length + Number(rest)).toBe(40);
    const long = packageContent({ items: items(3, "x".repeat(250)) });
    expect(long).toHaveLength(200);
    expect(long).toMatch(/… y 2 más$/);
  });
});

describe("cuerpo del envío y llave de registro", () => {
  it("manda el pedido, la referencia y el celular limpio; sin cobro manda monto 0", () => {
    const input = buildBulkInput(baseRow({ telefono: "+51 987 654 321" }), shared, "M-1");
    expect(input).toMatchObject({
      orderId: "o1",
      referenciaExterna: "P-1",
      marca: "M-1",
      telefono: "987654321",
      metodoCobro: "no_cobrar",
      montoCobro: 0,
      direccion: { distrito: "Miraflores" },
    });
  });

  it("la llave es la misma si se repite y cambia si cambian los datos", () => {
    const a = buildBulkInput(baseRow(), shared, null);
    const b = buildBulkInput(baseRow(), shared, null);
    const c = buildBulkInput(baseRow({ telefono: "987000111" }), shared, null);
    expect(bulkIdempotencyKey(a)).toBe(bulkIdempotencyKey(b));
    expect(bulkIdempotencyKey(a)).not.toBe(bulkIdempotencyKey(c));
    expect(bulkIdempotencyKey(a).length).toBeLessThanOrEqual(64);
  });
});

describe("errores de Dinsides en español simple", () => {
  it("asocia el campo de Dinsides con la columna de la tabla", () => {
    const r = resultFromError(
      uiError({
        code: "VALIDACION",
        message: "Dinsides no aceptó el envío.",
        fields: { "destinatario.telefono": ["Teléfono inválido."], "direccion.distrito": ["No existe."] },
      }),
      "error",
    );
    expect(r.state).toBe("error");
    expect(r.fields).toEqual({ telefono: "Teléfono inválido.", distrito: "No existe." });
    expect(r.message).toContain("Teléfono inválido.");
  });

  it("pedido que ya tiene envío: lo dice con el código", () => {
    const r = resultFromError(
      uiError({ code: "already_registered", existingTrackingCode: "DIN-77" }),
      "fallo",
    );
    expect(r.message).toBe("Este pedido ya tiene el envío DIN-77.");
  });
});

describe("tandas y esperas", () => {
  const noSleep = () => Promise.resolve();

  it("procesa todo en tandas sin pasar el máximo de llamadas a la vez", async () => {
    let active = 0;
    let peak = 0;
    const seen: number[] = [];
    const pauses: number[] = [];
    await runInBatches(
      Array.from({ length: 25 }, (_, i) => i),
      async (n) => {
        active++;
        peak = Math.max(peak, active);
        await Promise.resolve();
        seen.push(n);
        active--;
      },
      {
        concurrency: 2,
        batchSize: 10,
        batchPauseMs: 1000,
        shouldStop: () => false,
        sleepFn: async (ms) => {
          pauses.push(ms);
        },
      },
    );
    expect(seen.sort((a, b) => a - b)).toHaveLength(25);
    expect(peak).toBeLessThanOrEqual(2);
    expect(pauses).toEqual([1000, 1000]);
  });

  it("al pausar no empieza más pedidos", async () => {
    let stop = false;
    const seen: number[] = [];
    await runInBatches(
      [1, 2, 3, 4, 5, 6],
      async (n) => {
        seen.push(n);
        if (n === 2) stop = true;
      },
      { concurrency: 1, batchSize: 3, batchPauseMs: 0, shouldStop: () => stop, sleepFn: noSleep },
    );
    expect(seen).toEqual([1, 2]);
  });

  it("si Dinsides pide esperar, espera lo que dice y reintenta con la misma llamada", async () => {
    const waits: number[] = [];
    const call = jest
      .fn()
      .mockRejectedValueOnce({
        isAxiosError: true,
        response: { status: 429, headers: {}, data: { code: "LIMITE_POR_MINUTO", retryAfterSeconds: 12, message: "Espera" } },
      })
      .mockResolvedValueOnce("ok");
    const out = await callWithRetry(call, {
      sleepFn: async (ms) => {
        waits.push(ms);
      },
    });
    expect(out).toEqual({ value: "ok" });
    expect(call).toHaveBeenCalledTimes(2);
    expect(waits).toEqual([12_000]);
  });

  it("un error de datos no se reintenta", async () => {
    const call = jest.fn().mockRejectedValue({
      isAxiosError: true,
      response: { status: 422, headers: {}, data: { code: "VALIDACION", message: "Mal dato" } },
    });
    const out = await callWithRetry(call, { sleepFn: noSleep });
    expect("error" in out && out.error.code).toBe("VALIDACION");
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("deja de reintentar tras 4 intentos", async () => {
    const call = jest.fn().mockRejectedValue({
      isAxiosError: true,
      response: { status: 409, headers: {}, data: { code: "IDEMPOTENCIA_EN_CURSO", message: "En curso" } },
    });
    const out = await callWithRetry(call, { sleepFn: noSleep });
    expect("error" in out).toBe(true);
    expect(call).toHaveBeenCalledTimes(4);
  });
});

describe("resumen", () => {
  it("cuenta registrados, errores, listos y sin revisar", () => {
    const rows = ["a", "b", "c", "d", "e"].map((id) => baseRow({ orderId: id }));
    expect(
      summarize(rows, {
        a: { state: "registrado" },
        b: { state: "error" },
        c: { state: "fallo" },
        d: { state: "listo" },
      }),
    ).toEqual({ total: 5, registrados: 1, conError: 2, listos: 1, sinRevisar: 1 });
  });
});

describe("etiquetas en un solo PDF", () => {
  it("junta las que bajan y avisa cuál falló", async () => {
    const { PDFDocument } = await import("pdf-lib");
    const onePage = async () => {
      const doc = await PDFDocument.create();
      doc.addPage();
      return new Blob([new Uint8Array(await doc.save())], { type: "application/pdf" });
    };
    const progress: number[] = [];
    const out = await downloadMergedLabels(
      ["A", "B", "C"],
      async (code) => {
        if (code === "B") throw new Error("boom");
        return onePage();
      },
      async () => {
        throw new Error("todo o nada");
      },
      (done) => progress.push(done),
    );
    expect(out.ok).toEqual(["A", "C"]);
    expect(out.failed.map((f) => f.trackingCode)).toEqual(["B"]);
    expect(progress).toHaveLength(3);
    const reader = new FileReader();
    const bytes = await new Promise<ArrayBuffer>((resolve) => {
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.readAsArrayBuffer(out.blob as Blob);
    });
    const merged = await PDFDocument.load(bytes);
    expect(merged.getPageCount()).toBe(2);
  });

  it("sin ninguna etiqueta no entrega PDF", async () => {
    const fail = async () => {
      throw new Error("x");
    };
    const out = await downloadMergedLabels(["A"], fail, fail);
    expect(out.blob).toBeNull();
  });

  it("pide de a 50 en un solo PDF y no baja ninguna suelta", async () => {
    const { PDFDocument } = await import("pdf-lib");
    const doc = await PDFDocument.create();
    doc.addPage();
    const bytes = new Uint8Array(await doc.save());
    const single = jest.fn();
    const group = jest.fn(async (_codes: string[]) => new Blob([bytes]));
    const codes = Array.from({ length: 120 }, (_, i) => `C${i}`);
    const progress: number[] = [];
    const out = await downloadMergedLabels(codes, single, group, (done) => progress.push(done));
    expect(group.mock.calls.map(([list]) => list.length)).toEqual([50, 50, 20]);
    expect(single).not.toHaveBeenCalled();
    expect(out.ok).toEqual(codes);
    expect(progress).toEqual([50, 100, 120]);
  });
});
