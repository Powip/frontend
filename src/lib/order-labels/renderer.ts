/**
 * FEAT-40 F2 — renderer de la etiqueta de pedido (contratos §8). Módulo puro: sin DOM, sin fetch, sin estado
 * global. Devuelve el HTML de UNA etiqueta (`<div class="lbl" …>…</div>`); el CSS y las páginas los pone el
 * documento de impresión (`document.ts`).
 *
 * Picking es el port de `renderPick` del mockup (`insumos/etique.html`) y despacho el de `renderDesp`, con las
 * reglas del plan F2 (Tareas 6 y 7):
 * - visibilidad de doc §7.4 (`isBlockVisible` / `isFieldVisible`): un bloque o campo que la plantilla no trae
 *   cuenta como apagado, y solo se recorren los ids de bloque del tipo en contratos §2.1 / §2.2 (los demás se saltan);
 * - títulos editables (`labelTitle`) y todo dato del pedido escapados con `escapePrintHtml`;
 * - montos en céntimos con `money` / `negativeMoney`; el por cobrar nunca es negativo;
 * - regla de vacío: un campo con título y sin valor no se imprime con `opts.hideEmpty`; sin él, sale «—».
 * - adenda de la auditoría: canal y medios de pago llegan como códigos y salen con su nombre («WhatsApp», «Yape»);
 *   el retiro en tienda (`modalidad: "tienda"`) no imprime dirección, referencia, ubicación ni zona, ni siquiera «—»;
 *   la referencia de la dirección solo se imprime a domicilio; la banda pagada lleva el medio del adelanto.
 *
 * Marcado estable (lo leen los tests, el medidor falso del paginador y F3): raíz `.lbl` (despacho: `.lbl.desp` con
 * un único hijo `.frame`); cada bloque
 * `<div class="b …" data-blk="{id}">`; cada producto `.it`; cabecera de continuación `data-blk="cont-head"`;
 * pie «Continúa en etiqueta …» `.cont`; totales `.tl` / `.tl big`; banda `.band` / `.band paid` con el monto
 * en `.a`; línea de retiro del envío `data-sub="retiro"`; cada código de IMEI/serie o su aviso `.sr`.
 */
import { labelInitials, orderLabelStatus } from "@/utils/orderLabelFormat";
import { escapePrintHtml } from "@/utils/receiptUnitCodes";
import { customFieldsHtml } from "./custom";
import { LABEL_CSS } from "./document";
import type { LabelRenderOrder } from "./enrich";
import {
  addressText, hasText, isSafeImageUrl, isStorePickup, labelLocation, labelZona, modalidadText, money, negativeMoney, paymentMethodName,
  salesChannelName,
} from "./format";
import { num, type LabelSize } from "./sizes";
import { barcodeSvg, qrSvg } from "./svg";
import { labelTitle } from "./titles";
import { BLOCK_TEXT_SCALE, isBlockTextSize, type LabelOrder, type LabelOrderItem, type LabelTemplate, type LabelTipo } from "./types";
import { isBlockVisible, isFieldVisible } from "./visibility";

/** Qué parte del pedido lleva esta etiqueta: productos `items.slice(from, to)`, etiqueta `page` de `pages`. */
export interface LabelPart { from: number; to: number; page: number; pages: number; last: boolean }

/** El pedido entero en una sola etiqueta. */
export const fullPart = (order: Pick<LabelOrder, "items">): LabelPart => ({ from: 0, to: order.items.length, page: 1, pages: 1, last: true });

/** Ids de bloque de picking (contratos §2.1). */
const PICKING_BLOCKS = ["cab", "ident", "cobro", "cliente", "envio", "prod", "tot", "nota", "custom"] as const;
type PickingBlock = (typeof PICKING_BLOCKS)[number];

/** Ids de bloque de despacho (contratos §2.2). */
const DESPACHO_BLOCKS = ["rem", "cour", "dest", "cobro", "ident", "pie", "custom"] as const;
type DespachoBlock = (typeof DESPACHO_BLOCKS)[number];

interface Ctx {
  tipo: LabelTipo;
  t: LabelTemplate;
  o: LabelRenderOrder;
  size: LabelSize;
  part: LabelPart;
  first: boolean;
  last: boolean;
  hideEmpty: boolean;
  hideZero: boolean;
  loc: "dpd" | "dpr";
  /** `max(0, montos.por_cobrar)`: nunca se imprime un por cobrar negativo (doc §10.3). */
  porCobrar: number;
  numero: string;
}

const esc = escapePrintHtml;
const isString = (value: string | null): value is string => value !== null;

/** Título de la clave «bloque.clave», ya escapado. */
const title = (c: Ctx, key: string): string => esc(labelTitle(c.tipo, c.t.config?.labels, key));

const on = (c: Ctx, block: string, field: string): boolean => isFieldVisible(c.t, block, field);

/** Regla de vacío: el valor escapado; vacío → «—» sin `hideEmpty`, `null` (no se imprime) con `hideEmpty`. */
function shown(c: Ctx, value: string | null | undefined): string | null {
  if (hasText(value)) return esc(value.trim());
  return c.hideEmpty ? null : "—";
}

/** «<b>Título:</b> valor» con la regla de vacío. */
function titled(c: Ctx, key: string, value: string | null | undefined): string | null {
  const v = shown(c, value);
  return v === null ? null : `<b>${title(c, key)}:</b> ${v}`;
}

/** Clave de retiro: la oculta por pago pendiente nunca muestra el valor; sin clave cuenta como vacía. */
function claveText(c: Ctx, key: string): string | null {
  if (c.o.clave_oculta === true) return `<b>${title(c, key)}</b> oculta (pago pendiente)`;
  return titled(c, key, c.o.clave);
}

/** Recortado, con los espacios de adentro unidos y en minúsculas: para comparar oficina y agencia. */
const folded = (value: string | null | undefined): string => (value ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("es");

/** Logo de la tienda → logo de la empresa → iniciales de la tienda (contratos §5/§8). Solo URLs seguras. */
function logoHtml(o: LabelRenderOrder): string {
  const url = [o.tienda?.logo_url, o.empresa?.logo_url].find(isSafeImageUrl);
  return url ? `<img src="${esc(url)}" alt="">` : esc(labelInitials(o.tienda?.nombre));
}

/** Nombre del encabezado (picking) o del remitente (despacho): la razón social en modo «razon»; si no, la tienda. */
function headerName(c: Ctx): string | null {
  const name = c.t.header_mode === "razon" ? c.o.empresa?.razon : c.o.tienda?.nombre;
  return hasText(name) ? name.trim() : null;
}

/** La razón social va debajo del nombre con su campo o en «ambos»; en «razon» ya es el nombre y no se repite. */
const showsRazon = (c: Ctx, blockId: "cab" | "rem"): boolean =>
  (on(c, blockId, "razon") || c.t.header_mode === "ambos") && c.t.header_mode !== "razon";

/**
 * La agencia sale UNA vez (doc §10.2): la oficina igual a la agencia se omite solo si el bloque del cliente
 * (`cliente` en picking, `dest` en despacho) de verdad imprime la agencia; si no (dirección o bloque apagados),
 * la oficina es el único lugar donde sale.
 */
function oficinaRepetida(c: Ctx, blockId: "cliente" | "dest"): boolean {
  const agenciaImpresa = isBlockVisible(c.t, blockId) && on(c, blockId, "direccion")
    && c.o.modalidad === "agencia" && hasText(addressText(c.o));
  return agenciaImpresa && hasText(c.o.oficina) && folded(c.o.oficina) === folded(c.o.agencia);
}

/** «1 ítem» / «3 ítems». */
const itemCount = (n: number): string => `${n} ${n === 1 ? "ítem" : "ítems"}`;
const unitCount = (o: LabelRenderOrder): number => (Number.isFinite(o.unidades) ? o.unidades : 0);

/** Bloque de identificación: QR y datos lado a lado y, debajo, el Code128 con el número. `""` si no hay nada. */
function identBlock(c: Ctx, qr: string, bc: string, info: string[]): string {
  if (!qr && !bc && !info.length) return "";
  const top = qr || info.length ? `<div class="ident">${qr ? `<div class="qr">${qr}</div>` : ""}<div>${info.join("")}</div></div>` : "";
  const bars = bc ? `<div class="bc">${bc}<div class="bt">${esc(c.numero)}</div></div>` : "";
  return block("ident", "", top + bars);
}

function block(id: string, cls: string, inner: string, style = ""): string {
  return `<div class="${cls ? `b ${cls}` : "b"}" data-blk="${id}"${style ? ` style="${style}"` : ""}>${inner}</div>`;
}

/**
 * Tamaño del texto del bloque (`size` l/xl de la plantilla): multiplica el `font-size` del bloque (en em, así crece todo lo
 * de adentro: tracking, guía, ítems…) y marca `data-sz`. Sin `size` devuelve el HTML tal cual (idéntico al de siempre).
 * QR, código de barras, logo y casilla van en mm y no cambian.
 */
/**
 * `font-size` (em) que el bloque ya trae por sus clases (`.t2` .82em en la nota, `.ft` .74em en el pie) y no en línea.
 * Si el `style` del bloque lo reemplazara sin contar esto, el texto crecería ×1.69 en vez de ×1.25. Se lee de LABEL_CSS
 * (regla `.lbl .clase{…font-size:Nem…}`, la última gana) para que no se desfase del estilo real. Sin regla: 1.
 */
function classFontEm(classes: string): number {
  const set = new Set(classes.split(/\s+/).filter(Boolean));
  let em = 1;
  for (const [, cls, size] of LABEL_CSS.matchAll(/\.lbl \.([\w-]+)\{[^}]*?font-size:([\d.]+)em/g)) {
    if (set.has(cls)) em = Number(size);
  }
  return em;
}
const BLOCK_OPEN = /^<div class="([^"]*)" data-blk="([^"]+)"(?: style="([^"]*)")?>/;
function sized(c: Ctx, id: string, html: string): string {
  if (!html) return html;
  const blocks: unknown = c.t.config?.blocks;
  const cfg = Array.isArray(blocks) ? blocks.find((b: { id?: unknown }) => b?.id === id) : undefined;
  const size: unknown = cfg?.size;
  if (!isBlockTextSize(size)) return html;
  const m = BLOCK_OPEN.exec(html);
  if (!m) return html;
  const base = /font-size:([\d.]+)em/.exec(m[3] ?? "");
  // 3 decimales: con 2, .74em × 1.25 daba .93em (×1.257) en vez de .925em.
  const em = Math.round((base ? Number(base[1]) : classFontEm(m[1])) * BLOCK_TEXT_SCALE[size] * 1000) / 1000;
  const rest = (m[3] ?? "").replace(/font-size:[\d.]+em;?/, "");
  const style = `${rest}${rest && !rest.endsWith(";") ? ";" : ""}font-size:${em}em`;
  return `<div class="${m[1]}" data-blk="${m[2]}" data-sz="${size}" style="${style}">${html.slice(m[0].length)}`;
}

function root(cls: string, size: LabelSize, inner: string): string {
  const height = size.h_mm == null ? "" : `height:${num(size.h_mm)}mm;`;
  return `<div class="${cls}" style="width:${num(size.w_mm)}mm;${height}padding:${num(size.pad_mm)}mm;font-size:${num(size.font_pt)}pt">${inner}</div>`;
}

/** Los bloques de la plantilla, en su orden, que son de `known` y se ven (cada id una sola vez). */
function visibleBlocks<K extends string>(template: LabelTemplate, known: readonly K[]): K[] {
  const blocks = Array.isArray(template.config?.blocks) ? template.config.blocks : [];
  const seen = new Set<string>();
  const out: K[] = [];
  for (const b of blocks) {
    const id: unknown = b?.id;
    if (typeof id !== "string" || seen.has(id) || !(known as readonly string[]).includes(id)) continue;
    seen.add(id);
    if (isBlockVisible(template, id)) out.push(id as K);
  }
  return out;
}

/* ---------- Picking ---------- */

function cab(c: Ctx): string {
  if (!c.first) return "";
  const parts: string[] = [];
  if (on(c, "cab", "logo")) parts.push(`<div class="lg">${logoHtml(c.o)}</div>`);
  const lines: string[] = [];
  const name = on(c, "cab", "nombre") ? headerName(c) : null;
  if (name) lines.push(`<div class="t1">${esc(name)}</div>`);
  if (showsRazon(c, "cab")) {
    const razon = [c.o.empresa?.razon, hasText(c.o.empresa?.ruc) ? `RUC ${c.o.empresa.ruc.trim()}` : null].filter(hasText).join(" · ");
    if (razon) lines.push(`<div class="xs">${esc(razon)}</div>`);
  }
  if (lines.length) parts.push(`<div style="min-width:0">${lines.join("")}</div>`);
  return parts.length ? block("cab", "solid cab", parts.join("")) : "";
}

/** «Creado: <b>dd/mm/aa</b>» o «Entrega: <b>dd/mm/aa</b>» con la regla de vacío; `null` si no se imprime. */
function identDate(c: Ctx, field: "fecha" | "entrega"): string | null {
  if (!on(c, "ident", field)) return null;
  const value = shown(c, c.o[field]);
  return value === null ? null : `${title(c, `ident.${field}`)}: <b>${value}</b>`;
}

/** FEAT-44: «CAMBIO de ORD-xxxx» en el pedido vinculado y, si hay recojo, qué se entrega y qué se recoge. No depende de la plantilla: quien reparte tiene que verlo. */
function cambioLine(c: Ctx): string {
  const x = c.o.cambio;
  if (!x) return "";
  const lado = (titulo: string, productos?: string[]) => (productos?.length ? `<div class="t2">${titulo}: <b>${esc(productos.join(", "))}</b></div>` : "");
  const lados = x.recoge?.length ? lado("Entrega", x.entrega) + lado("Recoge", x.recoge) : "";
  return `<div class="t2"><b>${esc(x.tipo)}</b> de ${esc(x.origen)}</div>${lados}`;
}

function ident(c: Ctx): string {
  if (!c.first) return "";
  const w = c.size.w_mm;
  const qr = on(c, "ident", "qr") ? qrSvg(c.o.qr_url, Math.min(15, w * 0.15)) : "";
  const bc = on(c, "ident", "barras") ? barcodeSvg(c.numero, Math.min(60, w * 0.62), Math.min(8, w * 0.08)) : "";
  const info: string[] = [];
  if (on(c, "ident", "numero") && c.numero) info.push(`<div class="num">${esc(c.numero)}</div>`);
  const cambio = cambioLine(c);
  if (cambio) info.push(cambio);
  // La entrega programada va junto a «Creado», en la misma línea (como la etiqueta de hoy).
  const fechas = [identDate(c, "fecha"), identDate(c, "entrega")].filter(isString).join(" · ");
  if (fechas) info.push(`<div class="t2">${fechas}</div>`);
  const estado = on(c, "ident", "estado") ? orderLabelStatus(c.o.estado) : "";
  if (hasText(estado)) info.push(`<div class="stt">${esc(estado)}</div>`);
  return identBlock(c, qr, bc, info);
}

/** Desde la etiqueta 2, arriba de todo: número y «Continuación n/N», aunque Identificación esté apagado. */
function contHead(c: Ctx): string {
  return block("cont-head", "",
    `<div style="display:flex;justify-content:space-between;align-items:center"><div class="num" style="font-size:1.3em">${esc(c.numero)}</div><div class="k">Continuación ${esc(c.part.page)}/${esc(c.part.pages)}</div></div>`);
}

function cobro(c: Ctx): string {
  if (!c.first || !on(c, "cobro", "monto")) return "";
  const paid = c.porCobrar === 0;
  let label = paid ? title(c, "cobro.paid") : title(c, "cobro.pend");
  if (on(c, "cobro", "metodo")) {
    if (paid) {
      // Pagado: el medio del adelanto debajo, sin «PAGO:» (mockup L500); sin medio no sale nada (tampoco «—»).
      const medio = paymentMethodName(c.o.adelanto_metodo);
      if (medio !== null) label += `<br>${esc(medio.toUpperCase())}`;
    } else {
      const metodo = shown(c, paymentMethodName(c.o.metodo_pago)?.toUpperCase());
      if (metodo !== null) label += `<br>${title(c, "cobro.metodo")}: ${metodo}`;
    }
  }
  if (!paid && on(c, "cobro", "adelanto") && c.o.montos.adelanto > 0) {
    label += `<br><span style="font-weight:400">${title(c, "cobro.adelanto")}: ${money(c.o.montos.adelanto)}</span>`;
  }
  return block("cobro", "", `<div class="band${paid ? " paid" : ""}"><div class="l">${label}</div><div class="a">${money(c.porCobrar)}</div></div>`);
}

function cliente(c: Ctx): string {
  if (!c.first) return "";
  const left: string[] = [];
  const nombre = on(c, "cliente", "nombre") ? titled(c, "cliente.nombre", c.o.cliente?.nombre) : null;
  if (nombre) left.push(`<div>${nombre}</div>`);
  const contacto = [
    on(c, "cliente", "telefono") ? titled(c, "cliente.telefono", c.o.cliente?.telefono) : null,
    on(c, "cliente", "dni") ? titled(c, "cliente.dni", c.o.cliente?.dni) : null,
  ].filter(isString).join(" · ");
  if (contacto) left.push(`<div>${contacto}</div>`);
  // Retiro en tienda: la dirección del cliente no es destino; ni dirección, ni referencia, ni ubicación (tampoco «—»).
  const tienda = isStorePickup(c.o);
  const direccion = on(c, "cliente", "direccion") && !tienda
    ? titled(c, c.o.modalidad === "agencia" ? "cliente.agencia" : "cliente.dir", addressText(c.o))
    : null;
  if (direccion) left.push(`<div>${direccion}</div>`);
  // La referencia es de la casa del cliente: solo a domicilio (en una agencia no es el destino).
  const referencia = on(c, "cliente", "referencia") && c.o.modalidad === "domicilio" ? titled(c, "cliente.referencia", c.o.referencia) : null;
  if (referencia) left.push(`<div>${referencia}</div>`);

  const right: string[] = [];
  if (on(c, "cliente", "ubicacion") && !tienda) {
    if (hasText(c.o.distrito)) right.push(`<div class="zchip">${esc(c.o.distrito.trim())}</div>`);
    const lugar = labelLocation(c.o, c.loc);
    if (hasText(lugar)) right.push(`<div class="xs" style="margin-top:.5mm">${esc(lugar)}</div>`);
  }
  if (on(c, "cliente", "canal")) {
    const canal = shown(c, salesChannelName(c.o.canal));
    if (canal !== null) right.push(`<div class="xs">${title(c, "cliente.canal")}: ${canal}</div>`);
  }
  if (!left.length && !right.length) return "";
  const leftHtml = `<div style="display:flex;flex-direction:column;gap:.5mm">${left.join("")}</div>`;
  // Sin columna derecha no va `.two`: su regla de «última columna» dejaría la izquierda al 42 % y alineada a la derecha.
  return right.length
    ? block("cliente", "two t2", `${leftHtml}<div>${right.join("")}</div>`, "font-size:.9em")
    : block("cliente", "t2", leftHtml, "font-size:.9em");
}

function envio(c: Ctx): string {
  if (!c.first) return "";
  const linea1 = [
    on(c, "envio", "courier") ? titled(c, "envio.courier", c.o.courier) : null,
    on(c, "envio", "modalidad") ? modalidadText(c.o) : null,
    on(c, "envio", "almacen") ? titled(c, "envio.almacen", c.o.almacen) : null,
  ].filter(isString).join(" · ");
  const retiro = [
    on(c, "envio", "tracking") ? titled(c, "envio.tracking", c.o.tracking) : null,
    on(c, "envio", "oficina") && !oficinaRepetida(c, "cliente") ? titled(c, "envio.oficina", c.o.oficina) : null,
    on(c, "envio", "codigo") ? titled(c, "envio.codigo", c.o.codigo_envio) : null,
    on(c, "envio", "clave") ? claveText(c, "envio.clave") : null,
  ].filter(isString).join(" · ");
  if (!linea1 && !retiro) return "";
  return block("envio", "t2", `${linea1 ? `<div>${linea1}</div>` : ""}${retiro ? `<div class="xs" data-sub="retiro">${retiro}</div>` : ""}`, "font-size:.86em");
}

/** Un código de IMEI/serie por línea debajo del producto, y el aviso si lo hay. */
function seriesHtml(series: LabelOrderItem["series"]): string {
  if (!series) return "";
  const codigos = Array.isArray(series.codigos) ? series.codigos.filter(hasText) : [];
  const rows = codigos.map((codigo) => `<div class="xs sr">${esc(series.rotulo)}: ${esc(codigo.trim())}</div>`);
  if (hasText(series.aviso)) rows.push(`<div class="xs sr">${esc(series.aviso.trim())}</div>`);
  return rows.join("");
}

function itemRow(c: Ctx, item: LabelOrderItem): string {
  const sku = on(c, "prod", "sku") ? shown(c, item.sku) : null;
  const sub = [
    on(c, "prod", "variante") && hasText(item.variante) ? esc(item.variante.trim()) : null,
    sku === null ? null : `SKU: ${sku}`,
  ].filter(isString).join(" · ");
  const series = on(c, "prod", "series") ? seriesHtml(item.series) : "";
  return `<div class="it">${on(c, "prod", "check") ? '<div class="ck"></div>' : ""}`
    + `${on(c, "prod", "cantidad") ? `<div class="q">${esc(item.cantidad)}<small>und</small></div>` : ""}`
    + `<div class="in"><b>${esc(item.nombre)}</b>${sub ? `<div class="xs">${sub}</div>` : ""}${series}</div>`
    + `${on(c, "prod", "precio") ? `<div class="pr t2">${money(item.cantidad * item.precio_lista)}</div>` : ""}</div>`;
}

function prod(c: Ctx): string {
  const items = c.o.items.slice(c.part.from, c.part.to);
  const resumen = c.last && on(c, "prod", "resumen");
  if (!items.length && !resumen) return "";
  const unidades = unitCount(c.o);
  return block("prod", "",
    `${c.first ? `<div class="k" style="margin-bottom:.6mm">${title(c, "prod.titulo")}</div>` : ""}`
    + items.map((item) => itemRow(c, item)).join("")
    + (resumen
      ? `<div class="xs" style="font-weight:700;margin-top:.6mm">${title(c, "prod.resumen")}: ${itemCount(c.o.items.length)} · ${esc(unidades)} ${unidades === 1 ? "unidad" : "unidades"}</div>`
      : ""));
}

function tot(c: Ctx): string {
  if (!c.last) return "";
  const m = c.o.montos;
  const rows: string[] = [];
  const line = (field: string, label: string, cents: number, opts: { big?: boolean; negative?: boolean } = {}) => {
    if (!on(c, "tot", field)) return;
    const zero = !Number.isFinite(cents) || Math.round(cents) === 0;
    if (c.hideZero && zero && !opts.big) return;
    rows.push(`<div class="${opts.big ? "tl big" : "tl"}"><span>${label}</span><span>${opts.negative ? negativeMoney(cents) : money(cents)}</span></div>`);
  };
  line("sub", title(c, "tot.sub"), m.productos);
  line("desc", title(c, "tot.desc"), m.descuento, { negative: true });
  line("envio", title(c, "tot.envio"), m.envio);
  // IGV incluido: se rotula para que no parezca sumado al total (design §3.4).
  line("igv", c.o.tax_mode === "INCLUIDO" && m.igv > 0 ? `${title(c, "tot.igv")} (incluido)` : title(c, "tot.igv"), m.igv);
  line("total", title(c, "tot.total"), m.total, { big: true });
  const medio = paymentMethodName(c.o.adelanto_metodo);
  const metodo = medio !== null ? ` (${esc(medio)})` : "";
  line("adelanto", `${title(c, "tot.adelanto")}${metodo}`, m.adelanto, { negative: true });
  line("cobrar", title(c, "tot.cobrar"), c.porCobrar, { big: true });
  return rows.length ? block("tot", "", rows.join("")) : "";
}

function nota(c: Ctx): string {
  if (!c.last || !on(c, "nota", "nota")) return "";
  const value = shown(c, c.o.nota);
  return value === null ? "" : block("nota", "t2", `<b>${title(c, "nota.nota")}:</b> ${value}`);
}

function custom(c: Ctx): string {
  if (!c.last) return "";
  const html = customFieldsHtml(c.t, c.o);
  return html ? block("custom", "", html) : "";
}

const PICKING: Record<PickingBlock, (c: Ctx) => string> = { cab, ident, cobro, cliente, envio, prod, tot, nota, custom };

function renderPicking(c: Ctx): string {
  let html = c.first ? "" : contHead(c);
  html += visibleBlocks(c.t, PICKING_BLOCKS).map((id) => sized(c, id, PICKING[id](c))).join("");
  if (!c.last) html += `<div class="cont">Continúa en etiqueta ${esc(c.part.page + 1)}/${esc(c.part.pages)}</div>`;
  return root("lbl", c.size, html);
}

/* ---------- Despacho ---------- */

/** Logo y nombre como el encabezado de picking; debajo, razón social (+ RUC en «ambos»), dirección y teléfono. */
function rem(c: Ctx): string {
  const e = c.o.empresa;
  const razon = showsRazon(c, "rem")
    ? [e?.razon, c.t.header_mode === "ambos" && hasText(e?.ruc) ? `RUC ${e.ruc.trim()}` : null].filter(hasText).join(" · ")
    : "";
  const sub = [razon, on(c, "rem", "direccion") ? e?.direccion : null, on(c, "rem", "telefono") ? e?.telefono : null]
    .filter(hasText).map((s) => s.trim()).join(" · ");
  const logo = on(c, "rem", "logo") ? `<div class="lg">${logoHtml(c.o)}</div>` : "";
  const name = on(c, "rem", "nombre") ? headerName(c) : null;
  if (!logo && !name && !sub) return "";
  return block("rem", "cab",
    `${logo}<div style="flex:1;min-width:0">${name ? `<div class="t1" style="font-size:1.2em">${esc(name)}</div>` : ""}${sub ? `<div class="xs">${esc(sub)}</div>` : ""}</div>`
    + `<div class="k" style="align-self:flex-start">${title(c, "rem.tag")}</div>`);
}

/**
 * Izquierda: courier, modalidad y una línea por oficina, código y clave. Derecha: zona (Lima / Provincias) y distrito,
 * salvo en un retiro en tienda (no hay zona de courier).
 */
function cour(c: Ctx): string {
  const left: string[] = [];
  if (on(c, "cour", "courier")) {
    const courier = shown(c, c.o.courier);
    if (courier !== null) left.push(`<div class="k">${title(c, "cour.courier")}</div><div class="mid">${courier}</div>`);
  }
  if (on(c, "cour", "modalidad")) left.push(`<div class="xs" style="font-weight:700">${esc(modalidadText(c.o))}</div>`);
  const retiro = [
    on(c, "cour", "oficina") && !oficinaRepetida(c, "dest") ? titled(c, "cour.oficina", c.o.oficina) : null,
    on(c, "cour", "codigo") ? titled(c, "cour.codigo", c.o.codigo_envio) : null,
    on(c, "cour", "clave") ? claveText(c, "cour.clave") : null,
  ].filter(isString);
  for (const line of retiro) left.push(`<div class="xs">${line}</div>`);

  const right: string[] = [];
  if (on(c, "cour", "zona") && !isStorePickup(c.o)) {
    const zona = shown(c, labelZona(c.o));
    if (zona !== null) right.push(`<div class="k">${title(c, "cour.zona")}</div><div class="mid">${zona}</div>`);
    if (hasText(c.o.distrito)) right.push(`<div class="xs" style="font-weight:700">${esc(c.o.distrito.trim())}</div>`);
  }
  const cols = [left, right].filter((col) => col.length).map((col) => `<div>${col.join("")}</div>`);
  return cols.length ? block("cour", cols.length === 2 ? "grid2" : "", cols.join("")) : "";
}

/**
 * Nombre grande, DNI y teléfono medianos, y la agencia o dirección y la ubicación en negrita (doc §10.2); entre las dos,
 * la referencia de la dirección, solo a domicilio. Un retiro en tienda no lleva dirección, referencia ni ubicación.
 */
function dest(c: Ctx): string {
  const rows: string[] = [];
  const tienda = isStorePickup(c.o);
  if (on(c, "dest", "nombre")) {
    const nombre = shown(c, c.o.cliente?.nombre);
    if (nombre !== null) rows.push(`<div class="k">${title(c, "dest.nombre")}</div><div class="big">${nombre}</div>`);
  }
  const dni = on(c, "dest", "dni") ? shown(c, c.o.cliente?.dni) : null;
  const telefono = on(c, "dest", "telefono") ? shown(c, c.o.cliente?.telefono) : null;
  if (dni !== null || telefono !== null) {
    rows.push(`<div style="display:flex;justify-content:space-between;margin-top:1mm">`
      + (dni !== null ? `<div><div class="k">${title(c, "dest.dni")}</div><div class="mid">${dni}</div></div>` : "<div></div>")
      + (telefono !== null ? `<div style="text-align:right"><div class="k">${title(c, "dest.telefono")}</div><div class="mid">${telefono}</div></div>` : "")
      + "</div>");
  }
  if (on(c, "dest", "direccion") && !tienda) {
    const direccion = shown(c, addressText(c.o));
    const agencia = c.o.modalidad === "agencia" ? `${title(c, "dest.agencia")}: ` : "";
    if (direccion !== null) rows.push(`<div class="t2" style="font-weight:700;margin-top:1mm">${agencia}${direccion}</div>`);
  }
  if (on(c, "dest", "referencia") && c.o.modalidad === "domicilio") {
    const referencia = titled(c, "dest.referencia", c.o.referencia);
    if (referencia !== null) rows.push(`<div class="t2">${referencia}</div>`);
  }
  if (on(c, "dest", "ubicacion") && !tienda) {
    const lugar = shown(c, labelLocation(c.o, c.loc));
    if (lugar !== null) rows.push(`<div class="t2" style="font-weight:700">${lugar}</div>`);
  }
  return rows.length ? block("dest", "", rows.join("")) : "";
}

/**
 * Banda del monto que cobra el courier; el método (sin título, con su nombre en mayúsculas) solo si el pedido lo tiene.
 * Pagado: el medio del adelanto, como en picking (mockup L541).
 */
function despCobro(c: Ctx): string {
  if (!on(c, "cobro", "monto")) return "";
  const paid = c.porCobrar === 0;
  const medio = on(c, "cobro", "metodo") ? paymentMethodName(paid ? c.o.adelanto_metodo : c.o.metodo_pago) : null;
  const metodo = medio !== null ? `<br>${esc(medio.toUpperCase())}` : "";
  return block("cobro", "", `<div class="band${paid ? " paid" : ""}"><div class="l">${title(c, paid ? "cobro.paid" : "cobro.pend")}${metodo}</div><div class="a">${money(c.porCobrar)}</div></div>`);
}

function despIdent(c: Ctx): string {
  const w = c.size.w_mm;
  const qr = on(c, "ident", "qr") ? qrSvg(c.o.qr_url, Math.min(22, w * 0.22)) : "";
  const bc = on(c, "ident", "barras") ? barcodeSvg(c.numero, Math.min(66, w * 0.68), Math.min(12, w * 0.12)) : "";
  const strong = (inner: string) => `<div class="t2" style="font-weight:700">${inner}</div>`;
  const info: string[] = [];
  if (on(c, "ident", "numero")) {
    const numero = shown(c, c.numero);
    if (numero !== null) info.push(`<div class="k">${title(c, "ident.numero")}</div><div class="num">${numero}</div>`);
  }
  const cambio = cambioLine(c);
  if (cambio) info.push(cambio);
  if (on(c, "ident", "guia")) {
    const guia = hasText(c.o.guia) ? esc(c.o.guia.trim()) : c.hideEmpty ? null : "— (aún sin guía)";
    if (guia !== null) info.push(strong(`${title(c, "ident.guia")} ${guia}`));
  }
  if (on(c, "ident", "items")) info.push(strong(`${itemCount(c.o.items.length)} · ${esc(unitCount(c.o))} und`));
  if (on(c, "ident", "tracking")) {
    const tracking = shown(c, c.o.tracking);
    if (tracking !== null) {
      // «Tracking grande» (apagado por defecto): el tracking como el Nº de pedido, para el courier que lee ese dato.
      info.push(on(c, "ident", "tracking_grande")
        ? `<div class="k">${title(c, "ident.tracking")}</div><div class="num" style="overflow-wrap:anywhere">${tracking}</div>`
        : strong(`${title(c, "ident.tracking")} ${tracking}`));
    }
  }
  return identBlock(c, qr, bc, info);
}

/** «◆ Generado por POWIP» y el link de seguimiento sin `https://`; sin landing (`qr_url` vacío) no hay link. */
function pie(c: Ctx): string {
  const firma = on(c, "pie", "powip") ? `◆ ${title(c, "pie.powip")}` : "";
  const link = on(c, "pie", "seguimiento") && hasText(c.o.qr_url) ? esc(c.o.qr_url.trim().replace(/^https?:\/\//i, "")) : "";
  return firma || link ? block("pie", "ft", `<span>${firma}</span><span>${link}</span>`) : "";
}

const DESPACHO: Record<DespachoBlock, (c: Ctx) => string> = { rem, cour, dest, cobro: despCobro, ident: despIdent, pie, custom };

function renderDespacho(c: Ctx): string {
  const html = visibleBlocks(c.t, DESPACHO_BLOCKS).map((id) => sized(c, id, DESPACHO[id](c))).join("");
  return root("lbl desp", c.size, `<div class="frame">${html}</div>`);
}

/* ---------- API ---------- */

function context(tipo: LabelTipo, template: LabelTemplate, order: LabelRenderOrder, size: LabelSize, part: LabelPart): Ctx {
  const opts = template.config?.opts;
  const porCobrar = order.montos.por_cobrar;
  return {
    tipo, t: template, o: order, size, part,
    first: part.page <= 1,
    last: part.last,
    hideEmpty: opts?.hideEmpty === true,
    hideZero: opts?.hideZero === true,
    loc: opts?.loc === "dpr" ? "dpr" : "dpd",
    porCobrar: Number.isFinite(porCobrar) ? Math.max(0, Math.round(porCobrar)) : 0,
    numero: hasText(order.numero) ? order.numero.trim() : "",
  };
}

/**
 * HTML de una etiqueta (`<div class="lbl" style="width:…mm;height:…mm;padding:…mm;font-size:…pt">…</div>`, sin
 * `height` en papel de alto automático) para la parte `part` del pedido. Picking: la etiqueta 1 lleva encabezado,
 * identificación, cobro, cliente y envío; las siguientes, la cabecera de continuación; la última, el resumen, los
 * totales, la nota y los campos propios; las que no son la última terminan en «Continúa en etiqueta n/N».
 * Despacho (`<div class="lbl desp" …><div class="frame">…</div></div>`) es siempre una sola etiqueta con el
 * pedido entero: ignora `part`.
 */
export function renderLabel(tipo: LabelTipo, template: LabelTemplate, order: LabelRenderOrder, size: LabelSize, part: LabelPart): string {
  if (tipo === "despacho") return renderDespacho(context(tipo, template, order, size, fullPart(order)));
  return renderPicking(context(tipo, template, order, size, part));
}
