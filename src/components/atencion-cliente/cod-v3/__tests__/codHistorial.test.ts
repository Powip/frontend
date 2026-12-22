import { textoEvento } from "../codHistorial";

const texto = (tipo: string, detalle: Record<string, unknown> = {}) => textoEvento({ tipo, detalle, quien: null, at: "2026-12-22T15:00:00Z" });

describe("historial de la ficha", () => {
  it.each([
    ["creado", {}, "Llegó el pedido"],
    ["asignado", { a: "Nicol" }, "Asignado a Nicol"],
    ["asignado", { a: "Nicol", de: "Rosa" }, "Asignado a Nicol (antes, Rosa)"],
    ["estado_cambiado", { de: "Por confirmar", a: "Contactado", nota: "llama a las 5" }, "Por confirmar → Contactado · llama a las 5"],
    ["intento", { a: "No contesta", n: 2, max: 3 }, "Intento 2/3 · No contesta"],
    ["cerrado_perdido", { a: "Sin respuesta", intentos: 3 }, "Cerrado sin venta: Sin respuesta · 3 intentos"],
    ["nota", { nota: "vive al fondo" }, "💬 vive al fondo"],
    ["dato_editado", { campos: ["dni", "direccion"] }, "Cambió DNI, dirección"],
    ["dato_editado", { campos: ["cantidad"], producto: "Casaca", de: 1, a: 2 }, "Casaca: cantidad 1 → 2"],
    ["item_agregado", { producto: "Gorra", cantidad: 2, precio: 39 }, "Agregó 2 × Gorra (upsell)"],
    ["variante_cambiada", { producto: "Casaca", de: "M", a: "L" }, "Casaca: M → L"],
    ["pago_registrado", { monto: 30, metodo: "YAPE", operacion: "778812" }, "Registró un pago de S/ 30.00 · Yape · op. 778812"],
    ["courier_registrado", { courier: "Shalom", registro: "SH-1", campos: ["registro"] }, "Registrado en Shalom · SH-1"],
    ["seguimiento_creado", { tipo: "pago", venceAt: "2026-12-23T00:00:00Z", nota: "yapea al salir" }, "Agendó: Seguimiento de pago · 22/12 19:00 · yapea al salir"],
    ["confirmado", { vendedor: "Nicol", total: 189, upsell: 39 }, "✓ Confirmó la venta por S/ 189.00 · vendedor: Nicol · upsell S/ 39.00"],
    ["sin_adelanto_autorizado", { motivo: "Recurrente" }, "Autorizó confirmar sin adelanto: Recurrente"],
    ["anterior", { texto: "Pidió otra talla" }, "Pidió otra talla"],
  ])("%s %j", (tipo, detalle, esperado) => { expect(texto(tipo, detalle)).toBe(esperado); });

  it("un evento que no conoce se lee igual", () => { expect(texto("algo_nuevo")).toBe("algo nuevo"); });
});
