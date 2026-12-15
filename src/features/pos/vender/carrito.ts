"use client";

import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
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
export function armarVenta(c: Carrito, caja: PosCaja, pin?: string): PosVentaInput {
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
    ...(pin ? { pin } : {}),
  };
}

/* ---------- Ventas sin conexión: se guardan en este navegador y se envían al volver la red ---------- */

const COLA = "powip-pos-cola-offline";
const leerCola = (): PosVentaInput[] => {
  try {
    return JSON.parse(localStorage.getItem(COLA) ?? "[]");
  } catch {
    return [];
  }
};
const guardarCola = (cola: PosVentaInput[]) => {
  try {
    localStorage.setItem(COLA, JSON.stringify(cola));
  } catch {
    // Sin almacenamiento local no hay cola; la venta ya se avisó como no enviada.
  }
};

export function useColaOffline(onSincronizada: () => void) {
  const [pendientes, setPendientes] = useState(0);
  const [enLinea, setEnLinea] = useState(true);

  const sincronizar = useCallback(async () => {
    let cola = leerCola();
    for (const venta of [...cola]) {
      try {
        await posApi.crearVenta(venta);
        cola = cola.filter((v) => v.clientUuid !== venta.clientUuid);
        guardarCola(cola);
      } catch (error) {
        // Sin respuesta = sigue sin red: se reintenta luego. Con respuesta = el servidor la rechazó y no se reintenta sola.
        if (!(error as { response?: unknown }).response) break;
        cola = cola.filter((v) => v.clientUuid !== venta.clientUuid);
        guardarCola(cola);
      }
    }
    setPendientes(cola.length);
    onSincronizada();
  }, [onSincronizada]);

  useEffect(() => {
    setPendientes(leerCola().length);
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

  return { pendientes, enLinea, encolar, sincronizar };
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
