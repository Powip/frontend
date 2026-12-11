import {
  aplicarPagos,
  calcularTotales,
  estadoCobro,
  type LineaCarrito,
  rangoAnterior,
  soloFecha,
  totalConteo,
  variacionPct,
} from "../posCalc";

const linea = (extra: Partial<LineaCarrito>): LineaCarrito => ({
  id: "l1",
  sku: "SKU",
  nombre: "Producto",
  precio: 100,
  qty: 1,
  tipo: "NORMAL",
  ...extra,
});

describe("Punto de Venta · cálculos del carrito", () => {
  it("el precio ya incluye IGV: 118 = 100 de base + 18 de IGV", () => {
    const t = calcularTotales([linea({ precio: 59, qty: 2 })], [], 0);
    expect(t).toMatchObject({ subtotal: 118, gravada: 100, igv: 18, total: 118, unidades: 2 });
  });

  it("el regalo no suma al total ni a las unidades", () => {
    const t = calcularTotales(
      [linea({ precio: 50 }), linea({ id: "r", tipo: "REGALO", precio: 30 })],
      [],
      0,
    );
    expect(t.total).toBe(50);
    expect(t.unidades).toBe(1);
  });

  it("pack y descuento manual nunca dejan el total en negativo", () => {
    const t = calcularTotales(
      [linea({ precio: 100 })],
      [{ packId: "p", nombre: "Pack", ahorro: 30 }],
      500,
    );
    expect(t).toMatchObject({ ahorro: 30, descuento: 70, total: 0 });
  });

  it("combustible: el ISC sale de la base antes del IGV", () => {
    const t = calcularTotales(
      [linea({ tipo: "DESPACHO", precio: 18, qty: 10, iscUnitario: 1.18 })],
      [],
      0,
    );
    expect(t.isc).toBe(11.8);
    expect(t.gravada + t.igv + t.isc).toBeCloseTo(t.total, 2);
  });
});

describe("Punto de Venta · cobro", () => {
  it("solo el efectivo da vuelto", () => {
    expect(aplicarPagos([{ metodo: "EFECTIVO", monto: 100 }], 80)).toEqual({
      pagado: 80,
      falta: 0,
      vuelto: 20,
    });
    expect(aplicarPagos([{ metodo: "YAPE", monto: 100 }], 80)).toEqual({
      pagado: 80,
      falta: 0,
      vuelto: 0,
    });
  });

  it("pago mixto: primero lo que no es efectivo", () => {
    const pagos = [
      { metodo: "EFECTIVO" as const, monto: 50 },
      { metodo: "TARJETA" as const, monto: 40 },
    ];
    expect(aplicarPagos(pagos, 80)).toEqual({ pagado: 80, falta: 0, vuelto: 10 });
  });

  it("al contado no deja cobrar si falta plata", () => {
    const e = estadoCobro(80, [{ metodo: "EFECTIVO", monto: 50 }], "NO", false);
    expect(e.listo).toBe(false);
    expect(e.falta).toBe(30);
  });

  it("crédito con adelanto: pide un adelanto menor al total", () => {
    expect(estadoCobro(80, [], "ADELANTO", false).listo).toBe(false);
    expect(estadoCobro(80, [{ metodo: "EFECTIVO", monto: 30 }], "ADELANTO", false).listo).toBe(
      true,
    );
    expect(estadoCobro(80, [], "TODO", false).listo).toBe(true);
  });

  it("un QR sin confirmar bloquea el cobro", () => {
    expect(estadoCobro(80, [{ metodo: "YAPE", monto: 80 }], "NO", true).listo).toBe(false);
  });

  it("arqueo: suma billetes y monedas contados", () => {
    expect(totalConteo({ "100": 2, "20": 1, "0.5": 3, "0.1": 2 })).toBe(221.7);
  });

  it("una fecha sola no se atrasa un día al mostrarla en hora de Lima", () => {
    expect(soloFecha("2027-01-10")).toBe("10/01/2027");
    expect(soloFecha("2026-12-11T03:00:00.000Z")).toBe("10/12/2026");
  });
});

describe("comparación con el periodo anterior", () => {
  it("toma el mismo número de días justo antes del rango", () => {
    expect(rangoAnterior({ desde: "2026-12-04", hasta: "2026-12-10" })).toEqual({
      desde: "2026-11-27",
      hasta: "2026-12-03",
    });
    expect(rangoAnterior({ desde: "2026-12-10", hasta: "2026-12-10" })).toEqual({
      desde: "2026-12-09",
      hasta: "2026-12-09",
    });
    expect(rangoAnterior({ desde: "2026-12-10" })).toBeNull();
  });

  it("no inventa una variación cuando antes no hubo ventas", () => {
    expect(variacionPct(150, 100)).toBe(50);
    expect(variacionPct(80, 100)).toBe(-20);
    expect(variacionPct(80, 0)).toBeNull();
  });
});
