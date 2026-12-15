import { LABEL_CSS } from "@/lib/order-labels/document";
import { createIframeMeasurer } from "@/lib/order-labels/measure";

afterEach(() => document.querySelectorAll('iframe[data-order-labels="measure"]').forEach((frame) => frame.remove()));

it("mide en un iframe oculto con el mismo CSS y una tolerancia de 1", () => {
  const m = createIframeMeasurer();
  const frame = document.querySelector<HTMLIFrameElement>('iframe[data-order-labels="measure"]')!;
  expect(frame.getAttribute("aria-hidden")).toBe("true");
  const win = frame.contentWindow as Window & typeof globalThis;
  expect(frame.contentDocument!.doctype?.name).toBe("html"); // modo estándar, igual que el documento impreso
  expect(frame.contentDocument!.querySelector("style")!.textContent).toContain(LABEL_CSS);
  for (const prop of ["scrollHeight", "clientHeight"] as const) {
    Object.defineProperty(win.HTMLElement.prototype, prop, { configurable: true, get(this: HTMLElement) { return Number(this.dataset[prop === "scrollHeight" ? "sh" : "ch"] ?? 0); } });
  }
  expect(m.overflows('<div class="lbl" data-sh="101" data-ch="100"></div>')).toBe(false);
  expect(m.overflows('<div class="lbl" data-sh="102" data-ch="100"></div>')).toBe(true);
  m.dispose();
  expect(document.querySelector('iframe[data-order-labels="measure"]')).toBeNull();
  expect(() => m.overflows("<div></div>")).toThrow();
});

it("reutiliza un solo iframe fuera de la vista y sin foco para todas las mediciones", () => {
  const m = createIframeMeasurer();
  const frames = () => document.querySelectorAll<HTMLIFrameElement>('iframe[data-order-labels="measure"]');
  const frame = frames()[0];
  expect(frame.getAttribute("tabindex")).toBe("-1");
  expect(frame.style.visibility).toBe("hidden");
  expect(frame.style.position).toBe("fixed");
  expect(frame.style.left).toBe("-10000px");
  expect(frame.style.width).toBe("300mm"); // más ancho que cualquier etiqueta (A4 1 por hoja: 190 mm; medida propia: ≤ 210 mm)
  for (let i = 0; i < 50; i++) m.overflows(`<div class="lbl">${i}</div>`);
  expect(frames()).toHaveLength(1);
  expect(frame.contentDocument!.body.children).toHaveLength(1); // cada medición reemplaza la anterior
  expect(frame.contentDocument!.body.textContent).toBe("49");
  expect(m.overflows("")).toBe(false); // sin etiqueta no hay nada que desborde
  m.dispose();
  m.dispose(); // cerrar dos veces no rompe
  expect(frames()).toHaveLength(0);
  expect(() => m.overflows("<div></div>")).toThrow("El medidor de etiquetas ya se cerró");
});

it("el iframe de medición nace con sandbox «allow-same-origin»: el padre escribe y mide, pero no corre ningún script", () => {
  const append = jest.spyOn(document.body, "appendChild");
  let sandboxAlInsertar: string | null | undefined;
  append.mockImplementation(function (this: HTMLElement, node) {
    sandboxAlInsertar = (node as unknown as Element).getAttribute("sandbox");
    return Node.prototype.appendChild.call(this, node) as typeof node;
  });
  try {
    const m = createIframeMeasurer();
    const frame = document.querySelector<HTMLIFrameElement>('iframe[data-order-labels="measure"]')!;
    expect(sandboxAlInsertar).toBe("allow-same-origin"); // antes de insertarlo: el sandbox vale para el documento que se escribe
    expect(frame.getAttribute("sandbox")).toBe("allow-same-origin");
    expect(frame.getAttribute("aria-hidden")).toBe("true"); // el medidor conserva aria-hidden (nunca recibe foco)
    expect(m.overflows('<div class="lbl">x</div>')).toBe(false); // el padre sigue pudiendo escribir y medir
    expect(frame.contentDocument!.body.textContent).toBe("x");
    m.dispose();
  } finally {
    append.mockRestore();
  }
});

it("si alguien saca el iframe de la página, no mide en falso (sin layout todo «entraría»)", () => {
  const m = createIframeMeasurer();
  document.querySelector('iframe[data-order-labels="measure"]')!.remove();
  expect(() => m.overflows('<div class="lbl"></div>')).toThrow("El medidor de etiquetas ya se cerró");
  m.dispose();
});
