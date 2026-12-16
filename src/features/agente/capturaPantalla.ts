/**
 * Captura lo que el usuario ve cuando algo falla, para que el Agente de IA lo revise solo:
 * avisos de error (toasts), peticiones a los servicios de Powip que fallaron y errores de la página.
 * También toma los avisos fijos que se ven en la pantalla (alertas y banners con role="alert",
 * "status" o "note", o marcados con data-agente-aviso), para que el agente pueda explicarlos.
 *
 * Privacidad: nunca guarda cuerpos de petición, tokens, montos ni datos de pago. De una respuesta
 * fallida solo toma su campo «message», limpio; de las rutas de pago no toma ni eso.
 * Se guarda en sessionStorage (solo esta pestaña) para sobrevivir a una recarga.
 */

export interface ErrorVisto {
  tipo: "aviso" | "peticion" | "pagina";
  texto: string;
  metodo?: string;
  servicio?: string;
  ruta?: string;
  estado?: number;
  haceSegundos?: number;
  /** true = pasó antes de la última recarga de la página. */
  antesDeRecargar?: boolean;
}

export interface ContextoPantalla {
  titulo?: string;
  pestanas?: string[];
  ventanas?: string[];
  /** Alertas y banners visibles en la pantalla, tal como los ve el usuario. */
  avisos?: string[];
  /** Tarjetas y contadores con cifras visibles (p. ej. «Pendientes de Envío 283»), sin montos. */
  tarjetas?: string[];
  errores: ErrorVisto[];
}

interface ErrorGuardado extends Omit<ErrorVisto, "haceSegundos" | "antesDeRecargar"> {
  /** Epoch ms. */
  en: number;
  /** Id de la carga de página en la que pasó. */
  carga: string;
}

const CLAVE = "powip-agente-errores";
const MAX_ERRORES = 15;
const VENTANA_MS = 10 * 60_000;
const PANEL_AGENTE = '[aria-label="Pau, agente IA de Powip"]';
/** Alertas y banners fijos de la pantalla. */
const SELECTOR_AVISOS = '[role="alert"], [role="status"], [role="note"], [data-agente-aviso]';
/** Lo que no es un aviso de la pantalla: toasts (ya van como errores) y el anunciador de rutas de Next. */
const NO_ES_AVISO = "[data-sonner-toaster], [data-sonner-toast], next-route-announcer, #__next-route-announcer__";
const MAX_AVISOS = 8;
/**
 * Banners de aviso sin role: muchos en Powip son un div con fondo de aviso (amber, red...), borde
 * e ícono. Se reconocen por esas clases para no tener que marcar cada uno.
 */
const FONDO_AVISO = ["amber", "red", "yellow", "orange", "rose", "blue", "sky"]
  .map((c) => `[class*="bg-${c}-50"]`)
  .join(", ");

function pareceBanner(el: Element): boolean {
  const clases = (el.getAttribute("class") ?? "").split(/\s+/);
  if (!clases.some((c) => c === "border" || /^border-(?:[a-z]+-)?\d{3}$/.test(c))) return false;
  if (!el.querySelector("svg")) return false;
  const largo = (el.textContent ?? "").trim().length;
  return largo >= 20 && largo <= 600;
}
const RUTA_PAGO = /pago|payment|yape|mercadopago|flow|tarjeta|card|checkout|culqi|niubiz|izipay/i;

/** Cada carga de página tiene su id: así se sabe qué errores son de antes de recargar. */
const CARGA_ACTUAL = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * Servicios de Powip por nombre. Next solo reemplaza process.env.NEXT_PUBLIC_* escrito literal,
 * por eso va uno por uno.
 */
function servicios(): { nombre: string; base: string }[] {
  const lista: [string, string | undefined][] = [
    ["ventas", process.env.NEXT_PUBLIC_API_VENTAS],
    ["envios", process.env.NEXT_PUBLIC_API_COURIER],
    ["productos", process.env.NEXT_PUBLIC_API_PRODUCTOS],
    ["empresa", process.env.NEXT_PUBLIC_API_COMPANY],
    ["clientes", process.env.NEXT_PUBLIC_API_CLIENTES],
    ["integraciones", process.env.NEXT_PUBLIC_API_INTEGRATIONS],
    ["inventario", process.env.NEXT_PUBLIC_API_INVENTORY],
    ["sunat", process.env.NEXT_PUBLIC_API_SUNAT],
    ["usuarios", process.env.NEXT_PUBLIC_API_USERS],
    ["suscripcion", process.env.NEXT_PUBLIC_API_SUBS],
    ["socios", process.env.NEXT_PUBLIC_API_PARTNERS],
    ["crm", process.env.NEXT_PUBLIC_API_CRM],
  ];
  return lista
    .map(([nombre, base]) => ({ nombre, base: (base ?? "").replace(/\/+$/, "") }))
    .filter((s) => /^https?:\/\//.test(s.base))
    .sort((a, b) => b.base.length - a.base.length);
}

function urlAgente(): string {
  return (process.env.NEXT_PUBLIC_API_AGENTE ?? "").replace(/\/+$/, "");
}

/** Quita montos, tokens, correos y números largos. ms-agente limpia otra vez. */
export function limpiar(valor: unknown, max = 200): string {
  if (typeof valor !== "string") return "";
  return valor
    .replace(/eyJ[\w-]{8,}\.[\w-]{8,}(?:\.[\w-]+)?/g, "[token]")
    .replace(
      /\b(bearer|token|password|clave|secret|authorization)\b\s*[:=]?\s*\S+/gi,
      "[dato oculto]",
    )
    .replace(/(S\/\.?|US\$|\$|PEN|USD|soles?)\s?\d[\d.,]*/gi, "[monto]")
    .replace(/\b\d{1,3}(?:[.,]\d{3})*[.,]\d{2}\b/g, "[monto]")
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[correo]")
    // El RUC se deja: el usuario pregunta por él y es de su propio negocio.
    .replace(/(?<!RUC:?\s?)\b\d{9,}\b/g, "[número]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** Servicio y ruta (sin dominio ni query) de una URL de Powip, o null si no es de Powip. */
export function servicioDe(url: string): { servicio: string; ruta: string } | null {
  let u: URL;
  try {
    u = new URL(url, typeof window !== "undefined" ? window.location.href : "http://localhost");
  } catch {
    return null;
  }
  const limpia = `${u.origin}${u.pathname}`;
  const agente = urlAgente();
  if (agente && limpia.startsWith(agente)) return null;
  for (const s of servicios()) {
    if (limpia === s.base || limpia.startsWith(`${s.base}/`)) {
      return { servicio: s.nombre, ruta: limpia.slice(s.base.length) || "/" };
    }
  }
  // Rutas /api propias del frontend (no los archivos de Next).
  if (
    typeof window !== "undefined" &&
    u.origin === window.location.origin &&
    u.pathname.startsWith("/api/")
  ) {
    return { servicio: "frontend", ruta: u.pathname };
  }
  return null;
}

/** Mensaje corto de una respuesta de error, sin nada más del cuerpo. */
export function mensajeDeCuerpo(cuerpo: unknown): string {
  let dato = cuerpo;
  if (typeof dato === "string") {
    try {
      dato = JSON.parse(dato);
    } catch {
      return "";
    }
  }
  if (!dato || typeof dato !== "object") return "";
  const o = dato as { message?: unknown; error?: unknown };
  const m = Array.isArray(o.message)
    ? o.message.filter((x) => typeof x === "string").join("; ")
    : o.message;
  return limpiar(typeof m === "string" ? m : typeof o.error === "string" ? o.error : "", 160);
}

let errores: ErrorGuardado[] = [];
let cargado = false;

function leer() {
  if (cargado) return;
  cargado = true;
  try {
    const raw = window.sessionStorage.getItem(CLAVE);
    const lista = raw ? (JSON.parse(raw) as ErrorGuardado[]) : [];
    errores = Array.isArray(lista)
      ? lista.filter((e) => e && typeof e.en === "number").slice(-MAX_ERRORES)
      : [];
  } catch {
    errores = [];
  }
}

function guardar() {
  try {
    window.sessionStorage.setItem(CLAVE, JSON.stringify(errores));
  } catch {
    /* sin almacenamiento: queda solo en memoria */
  }
}

/** Registra un error visto. Ignora repetidos en menos de 3 s. */
export function registrarError(
  e: Omit<ErrorVisto, "haceSegundos" | "antesDeRecargar">,
  ahora = Date.now(),
) {
  if (typeof window === "undefined") return;
  leer();
  const texto = limpiar(e.texto, 200);
  const nuevo: ErrorGuardado = {
    tipo: e.tipo,
    texto,
    metodo: e.metodo ? e.metodo.toUpperCase().slice(0, 8) : undefined,
    servicio: e.servicio,
    ruta: e.ruta ? e.ruta.slice(0, 200) : undefined,
    estado: e.estado,
    en: ahora,
    carga: CARGA_ACTUAL,
  };
  const repetido = errores.some(
    (x) =>
      x.tipo === nuevo.tipo &&
      x.texto === nuevo.texto &&
      x.ruta === nuevo.ruta &&
      ahora - x.en < 3_000,
  );
  if (repetido) return;
  errores = [...errores.filter((x) => ahora - x.en < VENTANA_MS), nuevo].slice(-MAX_ERRORES);
  guardar();
}

/** Errores de los últimos 10 minutos, el más nuevo primero. */
export function erroresRecientes(ahora = Date.now()): ErrorVisto[] {
  if (typeof window === "undefined") return [];
  leer();
  return errores
    .filter((e) => ahora - e.en < VENTANA_MS)
    .reverse()
    .map(({ en, carga, ...e }) => ({
      ...e,
      haceSegundos: Math.max(0, Math.round((ahora - en) / 1000)),
      antesDeRecargar: carga !== CARGA_ACTUAL || undefined,
    }));
}

/** Para pruebas. */
export function borrarErrores() {
  errores = [];
  cargado = true;
  try {
    window.sessionStorage.removeItem(CLAVE);
  } catch {
    /* nada */
  }
}

function fueraDelAgente(el: Element): boolean {
  return !el.closest(PANEL_AGENTE);
}

function textoDe(el: Element | null, max = 120): string {
  return limpiar(el?.textContent ?? "", max);
}

function oculto(el: Element): boolean {
  if (el.closest('[hidden], [aria-hidden="true"]')) return true;
  for (let x: Element | null = el; x; x = x.parentElement) {
    const estilo = window.getComputedStyle(x);
    if (estilo.display === "none" || estilo.visibility === "hidden") return true;
  }
  return false;
}

/** Alertas y banners visibles fuera del chat, sin repetidos ni anidados. */
export function avisosVisibles(max = MAX_AVISOS): string[] {
  if (typeof document === "undefined") return [];
  const candidatos = [
    ...Array.from(document.querySelectorAll(SELECTOR_AVISOS)),
    ...Array.from(document.querySelectorAll(FONDO_AVISO)).filter(pareceBanner),
  ].filter(
    (el) => fueraDelAgente(el) && !el.closest(NO_ES_AVISO) && !oculto(el),
  );
  // Si un aviso está dentro de otro, vale el de afuera (trae el texto completo).
  const externos = candidatos.filter(
    (el) => !candidatos.some((otro) => otro !== el && otro.contains(el)),
  );
  const textos = externos
    .map((el) => limpiar((el as HTMLElement).innerText ?? el.textContent ?? "", 300))
    .filter((t) => t.length >= 8);
  return Array.from(new Set(textos)).slice(0, max);
}

const MAX_TARJETAS = 12;
/** Tarjetas de resumen: cajas redondeadas con borde o sombra. */
const SELECTOR_TARJETAS = 'main [class*="rounded"]';
/** Lo que no es una tarjeta de cifras: tablas, listas desplegables, menús y tooltips. */
const NO_ES_TARJETA = 'table, [role="table"], [role="grid"], [role="listbox"], [role="menu"], [role="tooltip"], select, nav';

function pareceTarjeta(el: Element): boolean {
  const clases = el.getAttribute("class") ?? "";
  if (!/(^|\s)(border|shadow(-\w+)?|bg-card)(\s|$)/.test(clases)) return false;
  if (el.closest(NO_ES_TARJETA) || el.querySelector("select, input, textarea, table")) return false;
  const texto = (el.textContent ?? "").replace(/\s+/g, " ").trim();
  return texto.length >= 4 && texto.length <= 90 && /\d/.test(texto);
}

/** Une las líneas visibles de un elemento con « · ». */
function lineas(texto: string): string {
  return texto
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .join(" · ");
}

/** Tarjetas y contadores con cifras que el usuario ve (los montos se ocultan con limpiar). */
export function tarjetasVisibles(max = MAX_TARJETAS): string[] {
  if (typeof document === "undefined") return [];
  const candidatas = Array.from(document.querySelectorAll(SELECTOR_TARJETAS)).filter(
    (el) => fueraDelAgente(el) && pareceTarjeta(el) && !oculto(el),
  );
  const externas = candidatas.filter(
    (el) => !candidatas.some((otra) => otra !== el && otra.contains(el)),
  );
  const textos = externas
    // Cada línea de la tarjeta va separada por « · »: «Sin enviar · 5 · 4 sin aprobar» no se confunde con «5 4».
    .map((el) => limpiar(lineas((el as HTMLElement).innerText ?? el.textContent ?? ""), 100))
    .filter((t) => /\d/.test(t.replace(/\[monto\]|\[número\]/g, "")) || t.includes("[monto]"));
  return Array.from(new Set(textos)).slice(0, max);
}

/** Título, pestañas activas, ventanas abiertas, avisos y cifras visibles, y errores recientes. */
export function contextoPantalla(ahora = Date.now()): ContextoPantalla {
  if (typeof document === "undefined") return { errores: [] };
  const h1 = Array.from(document.querySelectorAll("h1")).find(fueraDelAgente) ?? null;
  const titulo = [limpiar(document.title, 80), textoDe(h1, 80)].filter(Boolean).join(" · ");
  const pestanas = Array.from(
    document.querySelectorAll(
      '[role="tab"][aria-selected="true"], [role="tab"][data-state="active"]',
    ),
  )
    .filter(fueraDelAgente)
    .map((el) => textoDe(el, 60))
    .filter(Boolean);
  const ventanas = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"]'))
    .filter((el) => fueraDelAgente(el) && !el.querySelector(PANEL_AGENTE))
    .map((el) => {
      const id = el.getAttribute("aria-labelledby");
      const etiqueta = id
        ? document.getElementById(id)
        : el.querySelector("h1, h2, h3, [data-dialog-title]");
      return textoDe(etiqueta, 120) || limpiar(el.getAttribute("aria-label") ?? "", 120);
    })
    .filter(Boolean);
  return {
    titulo: titulo || undefined,
    pestanas: Array.from(new Set(pestanas)).slice(0, 8),
    ventanas: Array.from(new Set(ventanas)).slice(0, 6),
    avisos: avisosVisibles(),
    tarjetas: tarjetasVisibles(),
    errores: erroresRecientes(ahora),
  };
}

let instalada = false;

/**
 * Empieza a escuchar fallas: XHR (axios), fetch, avisos de sonner y errores de la página.
 * Es idempotente: el chat vive en el layout y se instala una sola vez por carga.
 */
export function instalarCaptura(): () => void {
  if (typeof window === "undefined" || instalada) return () => {};
  instalada = true;
  leer();

  // 1) XHR: lo usa axios en toda la app.
  const proto = window.XMLHttpRequest.prototype;
  const openOriginal = proto.open;
  const sendOriginal = proto.send;
  type XhrConDatos = XMLHttpRequest & {
    __agente?: { metodo: string; url: string; abortado?: boolean };
  };
  proto.open = function (
    this: XhrConDatos,
    metodo: string,
    url: string | URL,
    ...resto: unknown[]
  ) {
    this.__agente = { metodo: String(metodo), url: String(url) };
    return (openOriginal as (...a: unknown[]) => void).call(this, metodo, url, ...resto);
  } as typeof proto.open;
  proto.send = function (this: XhrConDatos, cuerpo?: Document | XMLHttpRequestBodyInit | null) {
    const datos = this.__agente;
    if (datos) {
      this.addEventListener("abort", () => {
        datos.abortado = true;
      });
      this.addEventListener("loadend", () => {
        if (datos.abortado) return;
        const status = this.status;
        if (status > 0 && status < 400) return;
        const destino = servicioDe(datos.url);
        if (!destino) return;
        let texto = "";
        if (!RUTA_PAGO.test(destino.ruta)) {
          try {
            texto = mensajeDeCuerpo(
              this.responseType === "json" ? this.response : this.responseText,
            );
          } catch {
            texto = "";
          }
        }
        registrarError({
          tipo: "peticion",
          texto,
          metodo: datos.metodo,
          ...destino,
          estado: status || undefined,
        });
      });
    }
    return sendOriginal.call(this, cuerpo);
  };

  // 2) fetch.
  const fetchOriginal = window.fetch;
  if (typeof fetchOriginal === "function") {
    window.fetch = async (entrada: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
      const metodo = init?.method ?? (entrada instanceof Request ? entrada.method : "GET");
      try {
        const res = await fetchOriginal(entrada, init);
        if (!res.ok) {
          const destino = servicioDe(url);
          if (destino) {
            const texto = RUTA_PAGO.test(destino.ruta)
              ? ""
              : mensajeDeCuerpo(
                  await res
                    .clone()
                    .text()
                    .catch(() => ""),
                );
            registrarError({ tipo: "peticion", texto, metodo, ...destino, estado: res.status });
          }
        }
        return res;
      } catch (error) {
        const abortado = error instanceof DOMException && error.name === "AbortError";
        const destino = abortado ? null : servicioDe(url);
        if (destino) registrarError({ tipo: "peticion", texto: "", metodo, ...destino });
        throw error;
      }
    };
  }

  // 3) Avisos de error de sonner que el usuario ve.
  const vistos = new WeakSet<Element>();
  const revisarAvisos = () => {
    for (const el of Array.from(
      document.querySelectorAll(
        '[data-sonner-toast][data-type="error"], [data-sonner-toast][data-type="warning"]',
      ),
    )) {
      if (vistos.has(el)) continue;
      vistos.add(el);
      const titulo = el.querySelector("[data-title]")?.textContent ?? el.textContent ?? "";
      if (titulo.trim()) registrarError({ tipo: "aviso", texto: titulo });
    }
  };
  const observador = new MutationObserver(revisarAvisos);
  observador.observe(document.body, { childList: true, subtree: true });

  // 4) Errores de la página.
  const alError = (e: ErrorEvent) => {
    const m = e.message || "";
    if (!m || /ResizeObserver loop/i.test(m)) return;
    registrarError({ tipo: "pagina", texto: m });
  };
  const alRechazo = (e: PromiseRejectionEvent) => {
    const r = e.reason as { message?: unknown; isAxiosError?: boolean } | undefined;
    // Los fallos de axios ya quedan como petición.
    if (!r || r.isAxiosError) return;
    const m = typeof r.message === "string" ? r.message : typeof r === "string" ? r : "";
    if (m) registrarError({ tipo: "pagina", texto: m });
  };
  window.addEventListener("error", alError);
  window.addEventListener("unhandledrejection", alRechazo);

  return () => {
    proto.open = openOriginal;
    proto.send = sendOriginal;
    if (typeof fetchOriginal === "function") window.fetch = fetchOriginal;
    observador.disconnect();
    window.removeEventListener("error", alError);
    window.removeEventListener("unhandledrejection", alRechazo);
    instalada = false;
  };
}
