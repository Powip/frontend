"use client";

import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { errorTexto } from "@/features/equipo/EquipoUi";
import {
  type BusinessInventoryItem,
  fetchBusinessInventoryItems,
} from "@/services/businessInventoryItemsService";
import {
  type PosCaja,
  type PosClienteVenta,
  type PosComprobante,
  type PosMetodo,
  type PosPago,
  type PosProductoConfig,
  type PosPuntoVenta,
  type PosVentaInput,
  posApi,
} from "@/services/posService";
import { fetchSaleContext } from "@/services/saleContextService";
import { POS_KEYS } from "../PosUi";
import {
  type AjustePack,
  calcularTotales,
  type LineaCarrito,
  lineaAItem,
  r2,
  r3,
  type TipoCredito,
} from "../posCalc";

export type ItemCatalogo = BusinessInventoryItem;

export const nombreItem = (i: Pick<ItemCatalogo, "productName" | "attributes">) => {
  const attrs = Object.values(i.attributes ?? {})
    .filter(Boolean)
    .join(" · ");
  return attrs ? `${i.productName} · ${attrs}` : i.productName;
};

/** Solo los atributos de la variante («Rojo · M»); si no tiene, el SKU. */
export const nombreVariante = (i: Pick<ItemCatalogo, "attributes" | "sku">) => {
  const attrs = Object.values(i.attributes ?? {})
    .filter(Boolean)
    .join(" · ");
  return attrs || i.sku;
};

export interface GrupoProducto {
  clave: string;
  productName: string;
  imageUrl?: string | null;
  variantes: ItemCatalogo[];
  precioMin: number;
  precioMax: number;
  stockTotal: number;
}

/** Una fila por producto: agrupa las variantes por productId (o por nombre si no lo trae). */
export function agruparPorProducto(items: ItemCatalogo[]): GrupoProducto[] {
  const mapa = new Map<string, GrupoProducto>();
  for (const i of items) {
    const clave = i.productId || `n:${i.productName.trim().toLowerCase()}`;
    const precio = Number(i.price) || 0;
    const stock = Number(i.availableStock) || 0;
    const g = mapa.get(clave);
    if (!g) {
      mapa.set(clave, {
        clave,
        productName: i.productName,
        imageUrl: i.imageUrl,
        variantes: [i],
        precioMin: precio,
        precioMax: precio,
        stockTotal: stock,
      });
      continue;
    }
    g.variantes.push(i);
    g.precioMin = Math.min(g.precioMin, precio);
    g.precioMax = Math.max(g.precioMax, precio);
    g.stockTotal += stock;
    if (!g.imageUrl && i.imageUrl) g.imageUrl = i.imageUrl;
  }
  return [...mapa.values()];
}

/** Almacenes de la empresa y stock por almacén. Vender usa el del punto de venta; «Buscar inventario», todos. */
export function useCatalogo(pv: PosPuntoVenta | null | undefined, todos = false) {
  const { auth } = useAuth();
  const companyId = auth?.company?.id;
  const contexto = useQuery({
    queryKey: ["pos", "contexto", companyId],
    queryFn: ({ signal }) => fetchSaleContext(companyId as string, signal),
    enabled: !!companyId,
    staleTime: 5 * 60_000,
  });
  const inventarios = useMemo(() => {
    const lista = contexto.data?.inventories ?? [];
    const propios = pv
      ? [{ id: pv.inventoryId, name: pv.inventoryName ?? "Almacén", storeId: pv.storeId }]
      : [];
    return todos ? lista.map((i) => ({ id: i.id, name: i.name, storeId: i.storeId })) : propios;
  }, [contexto.data, pv, todos]);
  const items = useQuery({
    queryKey: ["pos", "catalogo", companyId, inventarios.map((i) => i.id).join(",")],
    queryFn: ({ signal }) =>
      fetchBusinessInventoryItems({
        inventories: inventarios,
        companyId: companyId as string,
        accessToken: auth?.accessToken ?? "",
        signal,
        excludeArchived: true,
      }),
    enabled: !!companyId && inventarios.length > 0,
    staleTime: 30_000,
  });
  return { contexto, items, filas: items.data ?? [] };
}

export function useProductoConfig() {
  const q = useQuery({
    queryKey: POS_KEYS.productoConfig,
    queryFn: posApi.productoConfig,
    staleTime: 60_000,
  });
  const mapa = useMemo(() => new Map((q.data ?? []).map((c) => [c.variantId, c])), [q.data]);
  return { ...q, mapa };
}

export interface CarritoEstado {
  lineas: LineaCarrito[];
  ajustes: AjustePack[];
  descuento: number;
  /** null = cliente de mostrador. */
  cliente: PosClienteVenta | null;
  comprobante: PosComprobante;
  ruc: string;
  razonSocial: string;
  credito: TipoCredito;
  venceEn: string;
  pagos: PosPago[];
  propina: number;
  propinaMetodo: Exclude<PosMetodo, "VALE">;
  receta?: { medico: string; cmp: string; receta: string };
  origen: "VENTA" | "COTIZACION" | "MESA";
  referencia?: string;
  /** «COT-0001» o «Mesa 4»: se muestra en el banner del carrito. */
  etiqueta?: string;
  mesaId?: string;
  comensales?: number;
}

export const CARRITO_VACIO: CarritoEstado = {
  lineas: [],
  ajustes: [],
  descuento: 0,
  cliente: null,
  comprobante: "BOLETA",
  ruc: "",
  razonSocial: "",
  credito: "NO",
  venceEn: "",
  pagos: [],
  propina: 0,
  propinaMetodo: "EFECTIVO",
  origen: "VENTA",
};

export const lineaDeItem = (i: ItemCatalogo, cfg?: PosProductoConfig, qty = 1): LineaCarrito => ({
  id: i.variantId,
  variantId: i.variantId,
  inventoryItemId: i.inventoryItemId,
  productId: i.productId,
  sku: i.sku,
  nombre: nombreItem(i),
  precio: Number(i.price) || 0,
  qty,
  tipo: cfg?.pesable ? "PESABLE" : "NORMAL",
  ...(cfg?.pesable ? { unidad: cfg.unidadMedida || "kg" } : {}),
  ...(i.imageUrl ? { imageUrl: i.imageUrl } : {}),
  ...(i.trackingMode === "SERIAL" || i.trackingMode === "IMEI"
    ? { trackingMode: i.trackingMode }
    : {}),
  stock: Number(i.availableStock) || 0,
});

/** Deja en la línea solo tantas series como unidades tenga. */
const recortarSeries = (l: LineaCarrito): LineaCarrito =>
  l.unitIds && l.unitIds.length > l.qty
    ? {
        ...l,
        unitIds: l.unitIds.slice(0, Math.max(0, Math.trunc(l.qty))),
        unitCodes: l.unitCodes?.slice(0, Math.max(0, Math.trunc(l.qty))),
      }
    : l;

export function useCarrito() {
  const [e, setE] = useState<CarritoEstado>(CARRITO_VACIO);
  const set = useCallback((p: Partial<CarritoEstado>) => setE((a) => ({ ...a, ...p })), []);
  const totales = useMemo(
    () => calcularTotales(e.lineas, e.ajustes, e.descuento),
    [e.lineas, e.ajustes, e.descuento],
  );

  // Un pack aplicado deja de valer si el carrito cambia: se quitan sus ajustes y regalos.
  const agregar = useCallback(
    (linea: LineaCarrito) =>
      setE((a) => {
        const base = a.lineas.filter((l) => l.tipo !== "REGALO");
        const i = base.findIndex((l) => l.id === linea.id && l.tipo === linea.tipo);
        const lineas =
          i >= 0 && linea.tipo !== "DESPACHO"
            ? base.map((l, k) =>
                k === i
                  ? {
                      ...l,
                      qty: r3(l.qty + linea.qty),
                      ...(l.trackingMode
                        ? {
                            unitIds: [...(l.unitIds ?? []), ...(linea.unitIds ?? [])],
                            unitCodes: [...(l.unitCodes ?? []), ...(linea.unitCodes ?? [])],
                          }
                        : {}),
                    }
                  : l,
              )
            : [...base, linea];
        return { ...a, lineas, ajustes: [], pagos: [] };
      }),
    [],
  );

  const cambiarQty = useCallback(
    (id: string, qty: number) =>
      setE((a) => ({
        ...a,
        lineas: (qty > 0
          ? a.lineas.map((l) =>
              l.id === id
                ? recortarSeries({
                    ...l,
                    qty: l.tipo === "PESABLE" || l.tipo === "DESPACHO" ? r3(qty) : Math.trunc(qty),
                  })
                : l,
            )
          : a.lineas.filter((l) => l.id !== id)
        ).filter((l) => l.tipo !== "REGALO"),
        ajustes: [],
        pagos: [],
      })),
    [],
  );

  const aplicarPack = useCallback(
    (aj: AjustePack) =>
      setE((a) =>
        a.ajustes.some((x) => x.packId === aj.packId)
          ? a
          : { ...a, ajustes: [...a.ajustes, aj], pagos: [] },
      ),
    [],
  );

  /** Regalo de una promo: entra a precio 0 y la promo queda aplicada. */
  const agregarRegalo = useCallback(
    (linea: LineaCarrito, packId: string, nombre: string) =>
      setE((a) =>
        a.ajustes.some((x) => x.packId === packId)
          ? a
          : {
              ...a,
              lineas: [
                ...a.lineas,
                { ...linea, id: `regalo-${packId}`, tipo: "REGALO", precio: 0, qty: 1, packId },
              ],
              ajustes: [...a.ajustes, { packId, nombre, ahorro: 0 }],
            },
      ),
    [],
  );

  /** Series o IMEI elegidas para una línea (una por unidad). No toca packs ni pagos. */
  const ponerSeries = useCallback(
    (id: string, unidades: { id: string; code: string }[]) =>
      setE((a) => ({
        ...a,
        lineas: a.lineas.map((l) =>
          l.id === id
            ? recortarSeries({
                ...l,
                unitIds: unidades.map((u) => u.id),
                unitCodes: unidades.map((u) => u.code),
              })
            : l,
        ),
      })),
    [],
  );

  const vaciar = useCallback(() => setE(CARRITO_VACIO), []);

  return {
    e,
    set,
    setE,
    totales,
    agregar,
    cambiarQty,
    aplicarPack,
    agregarRegalo,
    ponerSeries,
    vaciar,
  };
}
export type Carrito = ReturnType<typeof useCarrito>;

const uuid = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      });

/** Arma el cuerpo de POST /pos/ventas. El servidor recalcula totales, pagos y vuelto. */
export function armarVenta(c: Carrito, caja: PosCaja): PosVentaInput {
  const { e, totales } = c;
  return {
    clientUuid: uuid(),
    cajaId: caja.id,
    comprobante: e.comprobante,
    ...(e.comprobante === "FACTURA" ? { ruc: e.ruc, razonSocial: e.razonSocial } : {}),
    ...(e.cliente ? { cliente: e.cliente } : {}),
    items: e.lineas.map(lineaAItem),
    ...(totales.ahorro > 0
      ? { ahorroPacks: totales.ahorro, packsAplicados: e.ajustes.map((a) => a.packId) }
      : {}),
    ...(totales.descuento > 0 ? { descuento: totales.descuento } : {}),
    pagos: e.pagos
      .filter((p) => p.monto > 0)
      .map((p) => ({
        metodo: p.metodo,
        monto: r2(p.monto),
        ...(p.valeCodigo ? { valeCodigo: p.valeCodigo } : {}),
      })),
    ...(e.credito !== "NO" ? { credito: { tipo: e.credito, venceEn: e.venceEn } } : {}),
    ...(e.propina > 0 ? { propina: { monto: r2(e.propina), metodo: e.propinaMetodo } } : {}),
    ...(e.receta ? { receta: e.receta } : {}),
    ...(e.mesaId ? { mesaId: e.mesaId } : {}),
    origen: e.origen,
    ...(e.referencia ? { referencia: e.referencia } : {}),
  };
}

/* ---------- Ventas sin conexión: se guardan en este navegador y se envían al volver la red ---------- */

const COLA = "powip-pos-cola-offline";
/** Ventas sin conexión que el servidor rechazó: se guardan aparte para que la caja las vea y decida. */
const RECHAZADAS = "powip-pos-cola-rechazadas";

export interface VentaRechazada {
  venta: PosVentaInput;
  motivo: string;
  rechazadaEn: string;
}

const leerLista = <T,>(clave: string): T[] => {
  try {
    const valor = JSON.parse(localStorage.getItem(clave) ?? "[]");
    return Array.isArray(valor) ? valor : [];
  } catch {
    return [];
  }
};
const guardarLista = (clave: string, lista: unknown[]) => {
  try {
    localStorage.setItem(clave, JSON.stringify(lista));
  } catch {
    // Sin almacenamiento local no hay cola; la venta ya se avisó como no enviada.
  }
};
const leerCola = () => leerLista<PosVentaInput>(COLA);
const guardarCola = (cola: PosVentaInput[]) => guardarLista(COLA, cola);
const leerRechazadas = () => leerLista<VentaRechazada>(RECHAZADAS);
const guardarRechazadas = (lista: VentaRechazada[]) => guardarLista(RECHAZADAS, lista);

/**
 * Sin respuesta, sesión vencida, permiso, límite de pedidos o falla del servidor: la venta sigue en la cola y se
 * reintenta. Solo un rechazo del servidor sobre la venta misma (datos, stock, caja cerrada…) la saca de la cola.
 */
export function esRechazoDefinitivo(error: unknown): boolean {
  const status = (error as { response?: { status?: number } }).response?.status;
  if (!status) return false;
  if (status === 401 || status === 403 || status === 408 || status === 429) return false;
  return status >= 400 && status < 500;
}

export function useColaOffline(onSincronizada: () => void) {
  const [pendientes, setPendientes] = useState(0);
  const [rechazadas, setRechazadas] = useState<VentaRechazada[]>([]);
  const [enLinea, setEnLinea] = useState(true);
  const enviando = useRef(false);
  // El aviso a la pantalla va por referencia: un callback nuevo en cada render no debe recrear el sincronizador.
  const avisar = useRef(onSincronizada);
  avisar.current = onSincronizada;

  const sincronizar = useCallback(async () => {
    // Dos «online» seguidos o «Enviar ahora» durante un envío no deben mandar la misma venta dos veces a la vez.
    if (enviando.current) return;
    enviando.current = true;
    let cola = leerCola();
    const nuevas: VentaRechazada[] = [];
    try {
      for (const venta of [...cola]) {
        try {
          await posApi.crearVenta(venta);
          cola = cola.filter((v) => v.clientUuid !== venta.clientUuid);
          guardarCola(cola);
        } catch (error) {
          if (!esRechazoDefinitivo(error)) break;
          // El servidor la rechazó: no se reintenta sola, pero tampoco se borra sin avisar.
          const rechazo = {
            venta,
            motivo: errorTexto(error, "El servidor rechazó la venta."),
            rechazadaEn: new Date().toISOString(),
          };
          nuevas.push(rechazo);
          guardarRechazadas([
            ...leerRechazadas().filter((r) => r.venta.clientUuid !== venta.clientUuid),
            rechazo,
          ]);
          cola = cola.filter((v) => v.clientUuid !== venta.clientUuid);
          guardarCola(cola);
        }
      }
    } finally {
      enviando.current = false;
    }
    setPendientes(cola.length);
    setRechazadas(leerRechazadas());
    if (nuevas.length)
      toast.error(
        nuevas.length === 1
          ? `Una venta guardada sin conexión no se pudo registrar: ${nuevas[0].motivo}`
          : `${nuevas.length} ventas guardadas sin conexión no se pudieron registrar. Revísalas en el aviso rojo.`,
        { duration: 15000 },
      );
    avisar.current();
  }, []);

  useEffect(() => {
    setPendientes(leerCola().length);
    setRechazadas(leerRechazadas());
    setEnLinea(navigator.onLine);
    const on = () => {
      setEnLinea(true);
      void sincronizar();
    };
    const off = () => setEnLinea(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, [sincronizar]);

  const encolar = useCallback((venta: PosVentaInput) => {
    const cola = [
      ...leerCola(),
      { ...venta, origen: "OFFLINE" as const, vendidaEn: new Date().toISOString() },
    ];
    guardarCola(cola);
    setPendientes(cola.length);
  }, []);

  /** Devuelve la venta rechazada a la cola (por ejemplo, tras abrir la caja o reponer stock) y la reenvía. */
  const reintentar = useCallback(
    (clientUuid: string) => {
      const lista = leerRechazadas();
      const item = lista.find((r) => r.venta.clientUuid === clientUuid);
      if (!item) return;
      guardarRechazadas(lista.filter((r) => r.venta.clientUuid !== clientUuid));
      const cola = [...leerCola().filter((v) => v.clientUuid !== clientUuid), item.venta];
      guardarCola(cola);
      setPendientes(cola.length);
      setRechazadas(leerRechazadas());
      if (navigator.onLine) void sincronizar();
    },
    [sincronizar],
  );

  /** La caja decide no registrar esa venta (ya la cobró de otra forma o la anuló con el cliente). */
  const descartar = useCallback((clientUuid: string) => {
    guardarRechazadas(leerRechazadas().filter((r) => r.venta.clientUuid !== clientUuid));
    setRechazadas(leerRechazadas());
  }, []);

  return { pendientes, rechazadas, enLinea, encolar, sincronizar, reintentar, descartar };
}

/* ---------- Pantalla del cliente y escáner del celular: mismo navegador, por BroadcastChannel ---------- */

export const CANAL_POS = "powip-pos";
export type MensajePos =
  | {
      tipo: "carrito";
      tienda: string;
      lineas: Array<{ nombre: string; qty: number; total: number }>;
      total: number;
      qr: { metodo: string; monto: number } | null;
    }
  | { tipo: "scan"; codigo: string }
  /** La pantalla del cliente recién abierta pide el carrito actual. */
  | { tipo: "listo" };

export function useCanal(onMensaje?: (m: MensajePos) => void) {
  const canal = useRef<BroadcastChannel | null>(null);
  const escucha = useRef(onMensaje);
  escucha.current = onMensaje;
  // El canal se crea en el efecto: en desarrollo React monta dos veces y un canal cerrado ya no envía.
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const c = new BroadcastChannel(CANAL_POS);
    c.onmessage = (ev) => escucha.current?.(ev.data as MensajePos);
    canal.current = c;
    return () => {
      canal.current = null;
      c.close();
    };
  }, []);
  return useCallback((m: MensajePos) => canal.current?.postMessage(m), []);
}
