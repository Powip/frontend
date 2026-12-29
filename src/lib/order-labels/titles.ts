/**
 * FEAT-40 F2 — títulos editables de la etiqueta (contratos §3). Módulo puro. Mismas claves y orden que
 * `LABEL_TITLE_KEYS` de ms-courier, con las de la adenda de la auditoría (punto 5): `ident.entrega`,
 * `cliente.referencia` y `dest.referencia`. El editor los lista en este orden.
 *
 * El texto por defecto vive aquí (no en ms-courier): la plantilla solo guarda
 * los que el negocio cambió, en `config.labels`, con clave `"bloque.clave"`.
 */
import type { LabelTipo } from "./types";

export const DEFAULT_TITLES: Record<LabelTipo, Record<string, string>> = {
  picking: {
    "ident.fecha": "Creado",
    "ident.entrega": "Entrega",
    "cobro.pend": "POR COBRAR CONTRA ENTREGA",
    "cobro.paid": "PAGADO · NO COBRAR",
    "cobro.metodo": "PAGO",
    "cobro.adelanto": "Adelanto ya pagado",
    "cliente.nombre": "Cliente",
    "cliente.telefono": "Tel",
    "cliente.dni": "DNI",
    "cliente.dir": "Dir",
    "cliente.agencia": "Agencia",
    "cliente.referencia": "Ref",
    "cliente.canal": "Canal",
    "envio.courier": "Courier",
    "envio.almacen": "Almacén",
    "envio.tracking": "Tracking",
    "envio.oficina": "Oficina",
    "envio.codigo": "Código",
    "envio.clave": "Clave",
    "prod.titulo": "Preparar / picking",
    "prod.resumen": "Total a preparar",
    "tot.sub": "Productos",
    "tot.desc": "Descuento",
    "tot.envio": "Envío",
    "tot.igv": "IGV",
    "tot.total": "Total",
    "tot.adelanto": "Adelanto pagado",
    "tot.cobrar": "Por cobrar",
    "nota.nota": "Nota",
  },
  despacho: {
    "rem.tag": "Remite",
    "cour.courier": "Courier",
    "cour.zona": "Zona",
    "cour.oficina": "Oficina",
    "cour.codigo": "Código",
    "cour.clave": "Clave",
    "dest.nombre": "Destinatario",
    "dest.dni": "DNI",
    "dest.telefono": "Teléfono",
    "dest.agencia": "Agencia",
    "dest.referencia": "Ref",
    "cobro.pend": "COBRAR AL ENTREGAR",
    "cobro.paid": "PAGADO · NO COBRAR",
    "ident.numero": "Pedido",
    "ident.guia": "Guía",
    "ident.tracking": "Tracking",
    "pie.powip": "Generado por POWIP",
  },
};

/**
 * Título de `key` ("bloque.clave"): el que escribió el negocio y, si está vacío
 * o en blanco (o no lo escribió), el de POWIP. Una clave que no existe da `""`.
 * Devuelve el texto sin escapar: quien lo imprime lo pasa por `escapePrintHtml`.
 */
export function labelTitle(tipo: LabelTipo, labels: Record<string, string> | undefined, key: string): string {
  const own = labels && Object.prototype.hasOwnProperty.call(labels, key) ? labels[key] : undefined;
  const trimmed = typeof own === "string" ? own.trim() : "";
  if (trimmed) return trimmed;
  const defaults = DEFAULT_TITLES[tipo];
  return Object.prototype.hasOwnProperty.call(defaults, key) ? defaults[key] : "";
}
