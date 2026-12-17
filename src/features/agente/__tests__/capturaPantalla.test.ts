/**
 * @jest-environment jsdom
 */
process.env.NEXT_PUBLIC_API_VENTAS = "http://ventas.test/api";
process.env.NEXT_PUBLIC_API_COURIER = "http://courier.test";
process.env.NEXT_PUBLIC_API_AGENTE = "http://agente.test";

import {
  avisosVisibles,
  borrarErrores,
  contextoPantalla,
  erroresRecientes,
  instalarCaptura,
  limpiar,
  mensajeDeCuerpo,
  registrarError,
  servicioDe,
  tarjetasVisibles,
} from "../capturaPantalla";

describe("capturaPantalla", () => {
  beforeEach(() => {
    borrarErrores();
    document.body.innerHTML = "";
    document.title = "";
  });

  it("limpia montos, tokens, correos y números largos", () => {
    const t = limpiar(
      "Total S/ 150.00 token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc de ana@x.com tel 987654321",
    );
    expect(t).not.toMatch(/150/);
    expect(t).not.toMatch(/eyJ/);
    expect(t).not.toMatch(/ana@x\.com/);
    expect(t).not.toMatch(/987654321/);
  });

  it("reconoce el servicio y quita la query; ignora al agente y a sitios externos", () => {
    expect(servicioDe("http://ventas.test/api/order-header/manual/abc/receipt?token=1")).toEqual({
      servicio: "ventas",
      ruta: "/order-header/manual/abc/receipt",
    });
    expect(servicioDe("http://courier.test/shipping-guides/1")?.servicio).toBe("envios");
    expect(servicioDe("http://agente.test/agente/mensaje")).toBeNull();
    expect(servicioDe("https://google.com/x")).toBeNull();
  });

  it("del cuerpo de error toma solo el mensaje", () => {
    expect(mensajeDeCuerpo('{"message":"Service Unavailable","total":150,"card":"4111"}')).toBe(
      "Service Unavailable",
    );
    expect(mensajeDeCuerpo({ message: ["a", "b"] })).toBe("a; b");
    expect(mensajeDeCuerpo("<html>")).toBe("");
  });

  it("guarda errores, ignora repetidos y los da del más nuevo al más viejo", () => {
    registrarError({ tipo: "aviso", texto: "No se pudo cargar la guía" }, 1_000);
    registrarError({ tipo: "aviso", texto: "No se pudo cargar la guía" }, 2_000);
    registrarError(
      { tipo: "peticion", texto: "", servicio: "ventas", ruta: "/x", estado: 503 },
      5_000,
    );
    const lista = erroresRecientes(11_000);
    expect(lista).toHaveLength(2);
    expect(lista[0]).toMatchObject({ tipo: "peticion", estado: 503, haceSegundos: 6 });
    expect(lista[1]).toMatchObject({ tipo: "aviso", haceSegundos: 10 });
    expect(lista[0].antesDeRecargar).toBeUndefined();
    expect(JSON.parse(sessionStorage.getItem("powip-agente-errores") ?? "[]")).toHaveLength(2);
  });

  it("olvida errores de más de 10 minutos", () => {
    registrarError({ tipo: "aviso", texto: "viejo" }, 0);
    expect(erroresRecientes(11 * 60_000)).toHaveLength(0);
  });

  it("describe la pantalla sin incluir el panel del agente", () => {
    document.title = "Powip";
    document.body.innerHTML = `
      <h1>Guías</h1>
      <div role="tab" aria-selected="true">Guías Activas</div>
      <div role="dialog"><h2>Detalles de Guía</h2></div>
      <section role="dialog" aria-label="Pau, agente IA de Powip"><h1>Agente</h1></section>`;
    const c = contextoPantalla();
    expect(c.titulo).toBe("Powip · Guías");
    expect(c.pestanas).toEqual(["Guías Activas"]);
    expect(c.ventanas).toEqual(["Detalles de Guía"]);
    expect(c.errores).toEqual([]);
  });

  it("captura XHR fallidos y avisos de error en pantalla", async () => {
    // Sin red real: send no hace nada; la captura envuelve a este send.
    jest.spyOn(XMLHttpRequest.prototype, "send").mockImplementation(function noop() {});
    const quitar = instalarCaptura();
    const xhr = new XMLHttpRequest();
    xhr.open("GET", "http://ventas.test/api/order-header/manual/abc/receipt");
    // Simula una respuesta 503 y el fin de la petición.
    Object.defineProperty(xhr, "status", { value: 503 });
    Object.defineProperty(xhr, "responseText", { value: '{"message":"Service Unavailable"}' });
    xhr.send();
    xhr.dispatchEvent(new Event("loadend"));

    const aviso = document.createElement("li");
    aviso.setAttribute("data-sonner-toast", "");
    aviso.setAttribute("data-type", "error");
    aviso.innerHTML = '<div data-title="">No se pudo cargar la información de la guía</div>';
    document.body.appendChild(aviso);
    await new Promise((r) => setTimeout(r, 0));

    const errores = erroresRecientes();
    expect(errores.map((e) => e.tipo).sort()).toEqual(["aviso", "peticion"]);
    expect(errores.find((e) => e.tipo === "peticion")).toMatchObject({
      servicio: "ventas",
      ruta: "/order-header/manual/abc/receipt",
      estado: 503,
      texto: "Service Unavailable",
      metodo: "GET",
    });
    quitar();
    jest.restoreAllMocks();
  });
  it("toma las alertas y banners visibles, con el RUC, sin toasts ni el chat", () => {
    document.body.innerHTML = `
      <div role="alert"><p>Desactivamos 1 RUC por falta de pago.</p><div role="status">EMPRESA PRUEBA LOCAL S.A.C. · RUC 20123456789</div><button>Pagar y reactivar</button></div>
      <div role="status">Tienes 3 pedidos sin guía</div>
      <div role="status">Tienes 3 pedidos sin guía</div>
      <div role="alert" hidden>Aviso oculto que no se ve</div>
      <div style="display:none"><div role="note">Otro aviso que no se ve</div></div>
      <ol data-sonner-toaster><li data-sonner-toast role="status">No se pudo guardar el pedido</li></ol>
      <section aria-label="Pau, agente IA de Powip"><div role="alert">Aviso dentro del chat</div></section>
      <p id="__next-route-announcer__" role="alert">Facturación</p>
      <div role="status">ok</div>`;
    const avisos = avisosVisibles();
    expect(avisos).toHaveLength(2);
    expect(avisos[0]).toContain("Desactivamos 1 RUC por falta de pago.");
    expect(avisos[0]).toContain("RUC 20123456789");
    expect(avisos[0]).toContain("Pagar y reactivar");
    expect(avisos[1]).toBe("Tienes 3 pedidos sin guía");
    expect(contextoPantalla().avisos).toEqual(avisos);
  });

  it("los avisos no llevan montos ni números largos que no son RUC", () => {
    document.body.innerHTML = `<div role="alert">Debes S/ 150.00, llama al 987654321</div>`;
    const [aviso] = avisosVisibles();
    expect(aviso).not.toMatch(/150|987654321/);
  });

  it("reconoce banners de aviso sin role por su fondo, borde e ícono", () => {
    document.body.innerHTML = `
      <div class="flex rounded-xl border border-amber-300 bg-amber-50 p-3"><svg></svg><p><b>2</b> guía(s) llevan más de 24h en estado Creada sin aprobarse.</p></div>
      <span class="rounded bg-red-50 px-2"><svg></svg>Sin stock</span>
      <div class="bg-blue-50 p-4">Tarjeta sin borde ni ícono con texto largo de relleno</div>`;
    expect(avisosVisibles()).toEqual(["2 guía(s) llevan más de 24h en estado Creada sin aprobarse."]);
  });

  it("toma las tarjetas con cifras, sin montos, sin tablas ni filtros", () => {
    document.body.innerHTML = `
      <main>
        <div class="rounded-xl border bg-card"><div><h3>Pendientes de Envío</h3></div><div><div>283</div><p>Ventas por regularizar</p></div></div>
        <div class="rounded-xl border bg-card"><h3>Facturado este mes</h3><div>S/ 49.00</div></div>
        <div class="rounded-lg border"><select><option>Hoy 1</option></select></div>
        <table><tr><td class="rounded border">Fila 1</td></tr></table>
        <div class="rounded-xl border">Sin cifras aquí</div>
      </main>`;
    const t = tarjetasVisibles();
    expect(t[0]).toMatch(/Pendientes de Envío\s?283\s?Ventas por regularizar/);
    expect(t[1]).toContain("[monto]");
    expect(t.join(" ")).not.toMatch(/49|Fila 1|Hoy 1/);
    expect(t).toHaveLength(2);
  });

  it("separa las líneas de cada tarjeta con « · »", () => {
    document.body.innerHTML = `<main><div class="rounded-xl border bg-card">Sin enviar al courier 5 4 sin aprobar</div></main>`;
    const tarjeta = document.querySelector("main div") as HTMLElement;
    Object.defineProperty(tarjeta, "innerText", { value: "Sin enviar al courier\n5\n4 sin aprobar · 1 sin registrar" });
    expect(tarjetasVisibles()).toEqual(["Sin enviar al courier · 5 · 4 sin aprobar · 1 sin registrar"]);
  });

  it("máximo 8 avisos", () => {
    document.body.innerHTML = Array.from({ length: 12 }, (_, i) => `<div role="status">Aviso número ${i}</div>`).join("");
    expect(avisosVisibles()).toHaveLength(8);
  });
});
