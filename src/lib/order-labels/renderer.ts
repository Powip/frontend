/**
 * FEAT-40 F2 — renderer de la etiqueta de pedido (contratos §8). Módulo puro: sin DOM, sin fetch, sin estado
 * global. Devuelve el HTML de UNA etiqueta (`<div class="lbl" …>…</div>`); el CSS y las páginas los pone el
 * documento de impresión (`document.ts`).
 *
 * Picking es el port de `renderPick` del mockup (`insumos/etique.html`) con las reglas del plan F2 (Tarea 6):
 * - visibilidad de doc §7.4 (`isBlockVisible` / `isFieldVisible`): un bloque o campo que la plantilla no trae
 *   cuenta como apagado, y solo se recorren los ids de bloque de contratos §2.1 (los demás se saltan);
 * - títulos editables (`labelTitle`) y todo dato del pedido escapados con `escapePrintHtml`;
 * - montos en céntimos con `money` / `negativeMoney`; el por cobrar nunca es negativo;
 * - regla de vacío: un campo con título y sin valor no se imprime con `opts.hideEmpty`; sin él, sale «—».
 *
 * Marcado estable (lo leen los tests, el medidor falso del paginador y F3): raíz `.lbl`; cada bloque
 * `<div class="b …" data-blk="{id}">`; cada producto `.it`; cabecera de continuación `data-blk="cont-head"`;
 * pie «Continúa en etiqueta …» `.cont`; totales `.tl` / `.tl big`; banda `.band` / `.band paid` con el monto
 * en `.a`; línea de retiro del envío `data-sub="retiro"`; cada código de IMEI/serie o su aviso `.sr`.
 */
import { labelInitials, orderLabelStatus } from "@/utils/orderLabelFormat";
import { escapePrintHtml } from "@/utils/receiptUnitCodes";
import { customFieldsHtml } from "./custom";
import type { LabelRenderOrder } from "./enrich";
import { addressText, hasText, isSafeImageUrl, labelLocation, modalidadText, money, negativeMoney } from "./format";
import type { LabelSize } from "./sizes";
import { barcodeSvg, qrSvg } from "./svg";
import { labelTitle } from "./titles";
import type { LabelOrder, LabelOrderItem, LabelTemplate, LabelTipo } from "./types";
import { isBlockVisible, isFieldVisible } from "./visibility";

/** Qué parte del pedido lleva esta etiqueta: productos `items.slice(from, to)`, etiqueta `page` de `pages`. */
export interface LabelPart { from: number; to: number; page: number; pages: number; last: boolean }

/** El pedido entero en una sola etiqueta. */
export const fullPart = (order: Pick<LabelOrder, "items">): LabelPart => ({ from: 0, to: order.items.length, page: 1, pages: 1, last: true });

/** Ids de bloque de picking (contratos §2.1). */
const PICKING_BLOCKS = ["cab", "ident", "cobro", "cliente", "envio", "prod", "tot", "nota", "custom"] as const;
type PickingBlock = (typeof PICKING_BLOCKS)[number];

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

/** mm / pt con hasta 2 decimales («8.2», «138.5»). */
const num = (n: number): string => String(Math.round(n * 100) / 100);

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

function block(id: string, cls: string, inner: string, style = ""): string {
  return `<div class="${cls ? `b ${cls}` : "b"}" data-blk="${id}"${style ? ` style="${style}"` : ""}>${inner}</div>`;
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
  const mode = c.t.header_mode;
  const parts: string[] = [];
  if (on(c, "cab", "logo")) parts.push(`<div class="lg">${logoHtml(c.o)}</div>`);
  const lines: string[] = [];
  const name = mode === "razon" ? c.o.empresa?.razon : c.o.tienda?.nombre;
  if (on(c, "cab", "nombre") && hasText(name)) lines.push(`<div class="t1">${esc(name.trim())}</div>`);
  if ((on(c, "cab", "razon") || mode === "ambos") && mode !== "razon") {
    const razon = [c.o.empresa?.razon, hasText(c.o.empresa?.ruc) ? `RUC ${c.o.empresa.ruc.trim()}` : null].filter(hasText).join(" · ");
    if (razon) lines.push(`<div class="xs">${esc(razon)}</div>`);
  }
  if (lines.length) parts.push(`<div style="min-width:0">${lines.join("")}</div>`);
  return parts.length ? block("cab", "solid cab", parts.join("")) : "";
}

function ident(c: Ctx): string {
  if (!c.first) return "";
  const w = c.size.w_mm;
  const qr = on(c, "ident", "qr") ? qrSvg(c.o.qr_url, Math.min(15, w * 0.15)) : "";
  const bc = on(c, "ident", "barras") ? barcodeSvg(c.numero, Math.min(60, w * 0.62), Math.min(8, w * 0.08)) : "";
  const info: string[] = [];
  if (on(c, "ident", "numero") && c.numero) info.push(`<div class="num">${esc(c.numero)}</div>`);
  if (on(c, "ident", "fecha")) {
    const fecha = shown(c, c.o.fecha);
    if (fecha !== null) info.push(`<div class="t2">${title(c, "ident.fecha")}: <b>${fecha}</b></div>`);
  }
  const estado = on(c, "ident", "estado") ? orderLabelStatus(c.o.estado) : "";
  if (hasText(estado)) info.push(`<div class="stt">${esc(estado)}</div>`);
  if (!qr && !bc && !info.length) return "";
  const top = qr || info.length ? `<div class="ident">${qr ? `<div class="qr">${qr}</div>` : ""}<div>${info.join("")}</div></div>` : "";
  const bars = bc ? `<div class="bc">${bc}<div class="bt">${esc(c.numero)}</div></div>` : "";
  return block("ident", "", top + bars);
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
    const metodo = shown(c, c.o.metodo_pago?.toUpperCase());
    if (metodo !== null) label += `<br>${paid ? "" : `${title(c, "cobro.metodo")}: `}${metodo}`;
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
  const direccion = on(c, "cliente", "direccion")
    ? titled(c, c.o.modalidad === "agencia" ? "cliente.agencia" : "cliente.dir", addressText(c.o))
    : null;
  if (direccion) left.push(`<div>${direccion}</div>`);

  const right: string[] = [];
  if (on(c, "cliente", "ubicacion")) {
    if (hasText(c.o.distrito)) right.push(`<div class="zchip">${esc(c.o.distrito.trim())}</div>`);
    const lugar = labelLocation(c.o, c.loc);
    if (hasText(lugar)) right.push(`<div class="xs" style="margin-top:.5mm">${esc(lugar)}</div>`);
  }
  if (on(c, "cliente", "canal")) {
    const canal = shown(c, c.o.canal);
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
  // La agencia sale UNA vez (doc §10.2): la oficina igual a la agencia se omite solo si el bloque Cliente
  // de verdad imprime la agencia; si no (dirección o Cliente apagados), la oficina es el único lugar donde sale.
  const agenciaImpresa = isBlockVisible(c.t, "cliente") && on(c, "cliente", "direccion")
    && c.o.modalidad === "agencia" && hasText(addressText(c.o));
  const oficinaRepetida = agenciaImpresa && hasText(c.o.oficina) && folded(c.o.oficina) === folded(c.o.agencia);
  const retiro = [
    on(c, "envio", "tracking") ? titled(c, "envio.tracking", c.o.tracking) : null,
    on(c, "envio", "oficina") && !oficinaRepetida ? titled(c, "envio.oficina", c.o.oficina) : null,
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
  const n = c.o.items.length;
  const unidades = Number.isFinite(c.o.unidades) ? c.o.unidades : 0;
  return block("prod", "",
    `${c.first ? `<div class="k" style="margin-bottom:.6mm">${title(c, "prod.titulo")}</div>` : ""}`
    + items.map((item) => itemRow(c, item)).join("")
    + (resumen
      ? `<div class="xs" style="font-weight:700;margin-top:.6mm">${title(c, "prod.resumen")}: ${n} ${n === 1 ? "ítem" : "ítems"} · ${esc(unidades)} ${unidades === 1 ? "unidad" : "unidades"}</div>`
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
  const metodo = hasText(c.o.adelanto_metodo) ? ` (${esc(c.o.adelanto_metodo.trim())})` : "";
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
  html += visibleBlocks(c.t, PICKING_BLOCKS).map((id) => PICKING[id](c)).join("");
  if (!c.last) html += `<div class="cont">Continúa en etiqueta ${esc(c.part.page + 1)}/${esc(c.part.pages)}</div>`;
  return root("lbl", c.size, html);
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
 */
export function renderLabel(tipo: LabelTipo, template: LabelTemplate, order: LabelRenderOrder, size: LabelSize, part: LabelPart): string {
  if (tipo !== "picking") throw new Error(`renderLabel: la etiqueta «${tipo}» todavía no está implementada`);
  return renderPicking(context(tipo, template, order, size, part));
}
