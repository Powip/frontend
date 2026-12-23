"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import {
  Gift,
  Layers,
  Loader2,
  Minus,
  PackagePlus,
  Paperclip,
  PauseCircle,
  Plus,
  QrCode,
  Search,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { usePacks } from "@/contexts/PacksContext";
import { errorTexto, Pastilla, Seccion } from "@/features/equipo/EquipoUi";
import { cn } from "@/lib/utils";
import { fetchClientsByCompany } from "@/services/clients.service";
import {
  type PosAcceso,
  type PosCaja,
  type PosMetodo,
  type PosProductoConfig,
  type PosPuntoVenta,
  type PosVenta,
  posApi,
} from "@/services/posService";
import { AvisoCobroPendiente, esCobroPendiente } from "../AvisoCobroPos";
import { requiereSunat } from "../emisionSunat";
import { inputCls, POS_KEYS } from "../PosUi";
import {
  COMPROBANTES,
  esQr,
  estadoCobro,
  faltaSerie,
  type LineaCarrito,
  METODOS,
  metodoLabel,
  nombreSerie,
  r2,
  r3,
  type Sugerencia,
  soles,
  sugerenciasDeCierre,
} from "../posCalc";
import {
  agruparPorProducto,
  armarVenta,
  type Carrito,
  type ItemCatalogo,
  lineaDeItem,
  type MensajePos,
  nombreItem,
  type useColaOffline,
} from "./carrito";
import {
  aceptaComprobante,
  type ComprobantePago,
  subirComprobantes,
  validarComprobante,
} from "./comprobantePago";
import { ProductoGrupo } from "./ProductoGrupo";
import { SeriesDialog } from "./SeriesDialog";
import { avisarEmision, useEmisionSunat } from "./useEmisionSunat";
import { ClienteNuevoDialog, RecetaDialog } from "./VentaModales";

interface Props {
  acceso: PosAcceso;
  pv: PosPuntoVenta;
  caja: PosCaja;
  carrito: Carrito;
  filas: ItemCatalogo[];
  cargando: boolean;
  cfg: Map<string, PosProductoConfig>;
  cola: ReturnType<typeof useColaOffline>;
  emitir: (m: MensajePos) => void;
  /** Código que llega del escáner del celular; `n` cambia con cada lectura. */
  scan: { codigo: string; n: number } | null;
  /** Cambia cuando la pantalla del cliente pide el carrito actual. */
  ping: number;
  onVenta: (v: PosVenta) => void;
  onMesaGuardada: () => void;
}

const ICONOS = { sumar: PackagePlus, pack: Layers, bundle: Layers, regalo: Gift };
const igual = (a?: string | null, b?: string) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

export function VentaPanel({
  pv,
  caja,
  carrito,
  filas,
  cargando,
  cfg,
  cola,
  emitir,
  scan,
  ping,
  onVenta,
  onMesaGuardada,
}: Props) {
  const { auth } = useAuth();
  const qc = useQueryClient();
  const { packs } = usePacks();
  const { e, set, totales } = carrito;
  const [q, setQ] = useState("");
  const [categoria, setCategoria] = useState("");
  const [buscandoCliente, setBuscandoCliente] = useState(false);
  const [qCliente, setQCliente] = useState("");
  const [nuevoCliente, setNuevoCliente] = useState(false);
  const [recetaPara, setRecetaPara] = useState<ItemCatalogo | null>(null);
  const [qr, setQr] = useState<{ metodo: PosMetodo; monto: number } | null>(null);
  const [vale, setVale] = useState<string | null>(null);
  /** Línea del carrito a la que se le eligen series o IMEI. */
  const [seriesDe, setSeriesDe] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [enviandoSunat, setEnviandoSunat] = useState(false);
  const [cobroPendiente, setCobroPendiente] = useState(false);
  // Comprobantes opcionales por fila de pago (el archivo no se guarda con la venta: se sube después de cobrar).
  const [comprobantes, setComprobantes] = useState<Record<number, ComprobantePago | undefined>>({});
  const baseMesa = useRef<LineaCarrito[]>([]);
  const archivoRef = useRef<HTMLInputElement>(null);
  const [subiendoPara, setSubiendoPara] = useState<number | null>(null);

  const companyId = auth?.company?.id;
  const clientes = useQuery({
    queryKey: ["pos", "clientes", companyId],
    queryFn: () => fetchClientsByCompany(companyId as string),
    enabled: !!companyId && (buscandoCliente || e.comprobante === "FACTURA"),
    staleTime: 60_000,
  });
  const promos = useQuery({
    queryKey: POS_KEYS.promos,
    queryFn: posApi.promosPuntosVenta,
    staleTime: 60_000,
  });

  // Combustible se vende por «Despacho» e insumos no se venden: no salen como botones.
  const vendibles = useMemo(
    () =>
      filas.filter((i) => !cfg.get(i.variantId)?.esCombustible && !cfg.get(i.variantId)?.esInsumo),
    [filas, cfg],
  );
  const categorias = useMemo(
    () => [...new Set(vendibles.map((i) => i.category).filter(Boolean))] as string[],
    [vendibles],
  );
  const visibles = useMemo(() => {
    const t = q.trim().toLowerCase();
    return vendibles
      .filter((i) => !categoria || i.category === categoria)
      .filter(
        (i) =>
          !t ||
          nombreItem(i).toLowerCase().includes(t) ||
          i.sku.toLowerCase().includes(t) ||
          (i.companySku ?? "").toLowerCase().includes(t),
      )
      .slice(0, 120);
  }, [vendibles, q, categoria]);

  const grupos = useMemo(() => agruparPorProducto(visibles), [visibles]);

  const agregarItem = (i: ItemCatalogo) => {
    if (cfg.get(i.variantId)?.requiereReceta && !e.receta) return setRecetaPara(i);
    meterLinea(lineaDeItem(i, cfg.get(i.variantId)));
  };
  /** Un producto con serie o IMEI abre de una vez la ventana para elegir la unidad. */
  const meterLinea = (linea: LineaCarrito) => {
    carrito.agregar(linea);
    if (linea.trackingMode) setSeriesDe(linea.id);
  };
  const lineaSeries = e.lineas.find((l) => l.id === seriesDe && l.trackingMode) ?? null;
  const seriesUsadas = useMemo(
    () => new Set(e.lineas.filter((l) => l.id !== seriesDe).flatMap((l) => l.unitIds ?? [])),
    [e.lineas, seriesDe],
  );
  const agregarPorCodigo = (codigo: string) => {
    const item = vendibles.find((i) => igual(i.sku, codigo) || igual(i.companySku, codigo));
    if (!item) return toast.error(`Código «${codigo}» no encontrado en este punto de venta.`);
    agregarItem(item);
    setQ("");
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: solo reacciona a una lectura nueva
  useEffect(() => {
    if (scan) agregarPorCodigo(scan.codigo);
  }, [scan?.n]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: guarda lo que la mesa ya tenía al cargarla
  useEffect(() => {
    baseMesa.current = e.mesaId ? e.lineas : [];
  }, [e.mesaId]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `ping` fuerza el reenvío a la pantalla del cliente
  useEffect(() => {
    emitir({
      tipo: "carrito",
      tienda: pv.nombre,
      lineas: e.lineas.map((l) => ({
        nombre: l.nombre,
        qty: l.qty,
        total: l.tipo === "REGALO" ? 0 : r2(l.precio * l.qty),
      })),
      total: totales.total,
      qr: qr ? { metodo: metodoLabel(qr.metodo), monto: qr.monto } : null,
    });
  }, [emitir, pv.nombre, e.lineas, totales.total, qr, ping]);

  const puntosPorPromo = useMemo(
    () => Object.fromEntries((promos.data ?? []).map((p) => [p.promoId, p.puntoVentaIds])),
    [promos.data],
  );
  const sugerencias = useMemo(
    () =>
      sugerenciasDeCierre(
        packs,
        e.lineas,
        e.ajustes.map((a) => a.packId),
        { storeId: pv.storeId, puntoVentaId: pv.id, puntosPorPromo },
      ),
    [packs, e.lineas, e.ajustes, pv.storeId, pv.id, puntosPorPromo],
  );
  const aplicarSugerencia = (s: Sugerencia, regalo?: number) => {
    const a = s.accion;
    if (!a) return;
    if (a.tipo === "aplicar")
      return carrito.aplicarPack({ packId: s.packId, nombre: a.nombre, ahorro: a.ahorro });
    if (a.tipo === "sumar") {
      const linea = e.lineas.find(
        (l) =>
          l.tipo !== "REGALO" &&
          (a.productId
            ? l.productId === a.productId
            : l.nombre.toLowerCase().startsWith(a.productKey.toLowerCase())),
      );
      return linea && carrito.cambiarQty(linea.id, linea.qty + a.faltan);
    }
    if (a.tipo === "agregar") {
      for (const f of a.faltantes) {
        const item = vendibles.find((i) =>
          f.variantId
            ? i.variantId === f.variantId
            : f.productId
              ? i.productId === f.productId
              : igual(i.productName, f.productKey),
        );
        if (item) agregarItem(item);
        else toast.error(`«${f.nombre}» no está en el almacén de este punto de venta.`);
      }
      return;
    }
    const g = a.regalos[regalo ?? 0];
    if (g)
      carrito.agregarRegalo(
        {
          id: g.variantId,
          variantId: g.variantId,
          inventoryItemId: g.inventoryItemId,
          sku: g.sku,
          nombre: g.nombre,
          precio: 0,
          qty: 1,
          tipo: "REGALO",
        },
        s.packId,
        s.titulo,
      );
  };

  const cobro = estadoCobro(totales.total, e.pagos, e.credito, !!qr);
  const agregarPago = (metodo: PosMetodo) => {
    if (cobro.falta <= 0) return toast.info("El total ya está cubierto.");
    if (esQr(metodo)) return setQr({ metodo, monto: cobro.falta });
    if (metodo === "VALE") return setVale("");
    set({ pagos: [...e.pagos, { metodo, monto: e.credito === "ADELANTO" ? 0 : cobro.falta }] });
  };
  // Sin pagos no hay comprobantes; si cambia el método de una fila, su comprobante ya no aplica.
  useEffect(() => {
    setComprobantes((prev) => {
      const sig = Object.fromEntries(
        Object.entries(prev).filter(([k, c]) => c && e.pagos[Number(k)]?.metodo === c.metodo),
      );
      return Object.keys(sig).length === Object.keys(prev).length ? prev : sig;
    });
  }, [e.pagos]);
  const quitarPago = (k: number) => {
    setComprobantes((prev) =>
      Object.fromEntries(
        Object.entries(prev)
          .filter(([i]) => Number(i) !== k)
          .map(([i, c]) => [Number(i) > k ? Number(i) - 1 : Number(i), c]),
      ),
    );
    set({ pagos: e.pagos.filter((_x, j) => j !== k) });
  };
  const elegirComprobante = (archivo: File | undefined) => {
    const k = subiendoPara;
    setSubiendoPara(null);
    if (!archivo || k === null) return;
    const falla = validarComprobante(archivo);
    if (falla) return toast.error(falla);
    const metodo = e.pagos[k]?.metodo;
    if (metodo) setComprobantes((prev) => ({ ...prev, [k]: { metodo, archivo } }));
  };
  const usarVale = useMutation({
    mutationFn: () => posApi.vale((vale ?? "").trim().toUpperCase()),
    onSuccess: (v) => {
      if (v.saldo <= 0) return toast.error("Ese vale ya no tiene saldo.");
      set({
        pagos: [
          ...e.pagos,
          { metodo: "VALE", monto: r2(Math.min(v.saldo, cobro.falta)), valeCodigo: v.codigo },
        ],
      });
      setVale(null);
    },
    onError: (err) => toast.error(errorTexto(err, "Vale no encontrado.")),
  });

  const suspender = useMutation({
    mutationFn: () =>
      posApi.suspender({
        puntoVentaId: pv.id,
        cajaId: caja.id,
        etiqueta: (
          e.cliente?.nombre ||
          e.etiqueta ||
          `${e.lineas.length} producto(s) · ${soles(totales.total)}`
        ).slice(0, 120),
        carrito: e,
      }),
    onSuccess: () => {
      toast.success("Venta retenida. Retómala desde «Retenidas».");
      carrito.vaciar();
      qc.invalidateQueries({ queryKey: POS_KEYS.suspendidas(pv.id) });
    },
    onError: (err) => toast.error(errorTexto(err, "No se pudo retener la venta.")),
  });

  const guardarMesa = useMutation({
    mutationFn: async (cocina: boolean) => {
      const mesaId = e.mesaId as string;
      if (cocina) {
        // A cocina va solo lo que se agregó desde la última vez.
        const nuevos = e.lineas
          .map((l) => ({
            nombre: l.nombre,
            cantidad: r3(l.qty - (baseMesa.current.find((b) => b.id === l.id)?.qty ?? 0)),
          }))
          .filter((i) => i.cantidad > 0);
        if (nuevos.length) await posApi.enviarComanda(mesaId, nuevos);
      }
      await posApi.guardarMesa(mesaId, {
        estado: e.lineas.length ? "OCUPADA" : "LIBRE",
        comensales: e.comensales ?? 1,
        carrito: e.lineas,
      });
    },
    onSuccess: (_r, cocina) => {
      toast.success(cocina ? "Pedido enviado a cocina." : "Mesa guardada.");
      carrito.vaciar();
      qc.invalidateQueries({ queryKey: POS_KEYS.mesas(pv.id) });
      qc.invalidateQueries({ queryKey: POS_KEYS.comandas(pv.id) });
      onMesaGuardada();
    },
    onError: (err) => toast.error(errorTexto(err, "No se pudo guardar la mesa.")),
  });

  const validar = () => {
    if (!e.lineas.length) return "Agrega productos a la venta.";
    const sinSerie = faltaSerie(e.lineas);
    if (sinSerie) return sinSerie;
    if (e.comprobante === "FACTURA" && (!/^\d{11}$/.test(e.ruc) || e.razonSocial.trim().length < 2))
      return "La factura necesita RUC de 11 dígitos y razón social.";
    if (e.credito !== "NO" && !e.cliente?.id)
      return "La venta al crédito necesita un cliente identificado (Buscar o Nuevo).";
    if (e.credito !== "NO" && !e.venceEn) return "Indica la fecha de vencimiento de la deuda.";
    if (!cobro.listo) return cobro.texto || "Completa el pago.";
    return "";
  };

  const emitirSunat = useEmisionSunat();
  const enviar = async () => {
    const body = armarVenta(carrito, caja);
    const encolar = () => {
      // Sin red no se puede confirmar que el IMEI o la serie sigan libres: otra caja pudo venderla y, al sincronizar,
      // la venta se rechazaría cuando el cliente ya se fue con el producto.
      if (body.items.some((i) => i.unitIds?.length))
        return void toast.error(
          "Sin conexión no se puede vender un producto con IMEI o serie. Espera a que vuelva la red para cobrar.",
        );
      cola.encolar(body);
      toast.warning(
        "Sin conexión: la venta quedó guardada en este equipo y se enviará al volver la red.",
      );
      carrito.vaciar();
    };
    const proofs = Object.fromEntries(
      Object.entries(comprobantes).filter(([k, c]) => c && e.pagos[Number(k)]?.metodo === c.metodo),
    );
    if (!cola.enLinea) {
      if (Object.keys(proofs).length)
        toast.warning(
          "Sin conexión: los comprobantes no se envían. Súbelos luego desde el pedido.",
        );
      return encolar();
    }
    setEnviando(true);
    try {
      const venta = await posApi.crearVenta(body);
      setCobroPendiente(false);
      carrito.vaciar();
      if (Object.keys(proofs).length) {
        if (venta.orderId)
          void subirComprobantes(venta.orderId, venta.pagos, proofs).then((n) =>
            n
              ? toast.warning(`${n} comprobante(s) no se pudieron subir. Súbelos desde el pedido.`)
              : toast.success("Comprobante guardado."),
          );
        else toast.warning("Esta venta no creó pedido: el comprobante no se guardó.");
      }
      // Boleta/factura: se emite en SUNAT con la serie del punto. Si falla, la venta queda PENDIENTE.
      let final = venta;
      if (requiereSunat(venta)) {
        setEnviandoSunat(true);
        try {
          final = avisarEmision(venta, await emitirSunat(venta));
        } finally {
          setEnviandoSunat(false);
        }
      }
      qc.invalidateQueries({ queryKey: ["pos"] });
      onVenta(final);
    } catch (error) {
      if (!isAxiosError(error) || !error.response) return encolar();
      if (esCobroPendiente(error)) setCobroPendiente(true);
      // Otra caja vendió la serie elegida: la lista se vuelve a pedir al abrir la ventana.
      qc.invalidateQueries({ queryKey: ["pos", "series"] });
      const mensaje = errorTexto(error, "No se pudo registrar la venta.");
      // Si el servidor no deja vender sin stock, se explica cómo habilitarlo.
      if (error.response.status === 409 && mensaje.startsWith("Sin stock suficiente"))
        return toast.error(
          `${mensaje} Para vender sin stock, activa «Permitir vender con stock 0» en la configuración del POS.`,
        );
      toast.error(mensaje);
    } finally {
      setEnviando(false);
    }
  };
  const cobrar = () => {
    const falla = validar();
    if (falla) return toast.error(falla);
    void enviar();
  };

  const encontrados = useMemo(() => {
    const t = qCliente.trim().toLowerCase();
    if (t.length < 2) return [];
    return (clientes.data ?? [])
      .filter(
        (c) =>
          c.fullName.toLowerCase().includes(t) ||
          (c.phoneNumber ?? "").includes(t) ||
          (c.documentNumber ?? "").includes(t),
      )
      .slice(0, 6);
  }, [clientes.data, qCliente]);
  const ponerRuc = (ruc: string) => {
    const conocido =
      ruc.length === 11 ? (clientes.data ?? []).find((c) => c.documentNumber === ruc) : undefined;
    set({ ruc, ...(conocido ? { razonSocial: conocido.fullName } : {}) });
  };

  const titulo = "text-xs font-semibold uppercase tracking-wide text-muted-foreground";
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
      <Seccion>
        <form
          onSubmit={(ev) => {
            ev.preventDefault();
            const codigo = q.trim();
            if (!codigo) return;
            const exacto = vendibles.find(
              (i) => igual(i.sku, codigo) || igual(i.companySku, codigo),
            );
            if (exacto) return agregarPorCodigo(codigo);
            if (visibles.length === 1) {
              agregarItem(visibles[0]);
              return setQ("");
            }
            if (!visibles.length)
              toast.error(`Código «${codigo}» no encontrado en este punto de venta.`);
          }}
          className="relative"
        >
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
          <input
            // biome-ignore lint/a11y/noAutofocus: el lector de código de barras escribe aquí
            autoFocus
            data-testid="pos-buscar"
            aria-label="Buscar o escanear código de barras"
            placeholder="Buscar o escanear código de barras..."
            value={q}
            onChange={(ev) => setQ(ev.target.value)}
            className={cn(inputCls, "pl-9")}
          />
        </form>
        {categorias.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Pastilla activa={!categoria} onClick={() => setCategoria("")}>
              Todas
            </Pastilla>
            {categorias.map((c) => (
              <Pastilla key={c} activa={categoria === c} onClick={() => setCategoria(c)}>
                {c}
              </Pastilla>
            ))}
          </div>
        )}
        {cargando ? (
          <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando productos…
          </p>
        ) : visibles.length ? (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {grupos.map((g) => (
              <ProductoGrupo
                key={g.clave}
                grupo={g}
                cfg={cfg}
                abierto={grupos.length === 1 && !!q.trim()}
                onElegir={agregarItem}
              />
            ))}
          </div>
        ) : (
          <p className="mt-6 text-sm text-muted-foreground">
            {filas.length
              ? "Ningún producto coincide con la búsqueda."
              : `El almacén «${pv.inventoryName ?? ""}» no tiene productos todavía.`}
          </p>
        )}
      </Seccion>

      <Seccion
        titulo="Venta actual"
        extra={
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!e.lineas.length || suspender.isPending || !!e.mesaId}
              onClick={() => suspender.mutate()}
            >
              <PauseCircle className="h-4 w-4" /> Suspender
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!e.lineas.length && !e.etiqueta}
              onClick={carrito.vaciar}
            >
              Vaciar
            </Button>
          </div>
        }
        className="h-fit"
      >
        <div className="space-y-4">
          {e.etiqueta && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 p-2 text-sm">
              <b className="text-primary">{e.etiqueta}</b>
              {e.mesaId ? (
                <>
                  <label className="flex items-center gap-1 text-xs text-muted-foreground">
                    Comensales
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={e.comensales ?? 1}
                      onChange={(ev) =>
                        set({
                          comensales: Math.min(
                            99,
                            Math.max(0, Math.trunc(Number(ev.target.value) || 0)),
                          ),
                        })
                      }
                      className={cn(inputCls, "h-7 w-14")}
                    />
                  </label>
                  <Button
                    size="sm"
                    className="ml-auto"
                    disabled={guardarMesa.isPending}
                    onClick={() => guardarMesa.mutate(true)}
                  >
                    Enviar a cocina
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={guardarMesa.isPending}
                    onClick={() => guardarMesa.mutate(false)}
                  >
                    Guardar mesa
                  </Button>
                </>
              ) : (
                <span className="text-xs text-muted-foreground">
                  Al cobrar, la cotización queda como Convertida.
                </span>
              )}
            </div>
          )}

          <div className="space-y-2">
            <p className={titulo}>Cliente</p>
            {e.cliente ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border p-2 text-sm">
                <span className="min-w-0 truncate">
                  <b>{e.cliente.nombre}</b>
                  <span className="text-xs text-muted-foreground">
                    {e.cliente.documento ? ` · ${e.cliente.documento}` : ""}
                    {e.cliente.telefono ? ` · ${e.cliente.telefono}` : ""}
                  </span>
                </span>
                <button
                  type="button"
                  aria-label="Quitar cliente"
                  onClick={() => set({ cliente: null })}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  <Pastilla activa={!buscandoCliente} onClick={() => setBuscandoCliente(false)}>
                    Mostrador
                  </Pastilla>
                  <Pastilla activa={buscandoCliente} onClick={() => setBuscandoCliente(true)}>
                    Buscar
                  </Pastilla>
                  <Pastilla activa={false} onClick={() => setNuevoCliente(true)}>
                    <UserPlus className="mr-1 inline h-3 w-3" />
                    Nuevo
                  </Pastilla>
                </div>
                {buscandoCliente && (
                  <div className="space-y-1">
                    <input
                      aria-label="Buscar cliente"
                      placeholder="Teléfono, nombre o documento"
                      value={qCliente}
                      onChange={(ev) => setQCliente(ev.target.value)}
                      className={inputCls}
                    />
                    {clientes.isLoading && (
                      <p className="text-xs text-muted-foreground">Cargando clientes…</p>
                    )}
                    {encontrados.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          set({
                            cliente: {
                              id: c.id,
                              nombre: c.fullName,
                              ...(c.documentNumber ? { documento: c.documentNumber } : {}),
                              ...(c.phoneNumber ? { telefono: c.phoneNumber } : {}),
                              ...(c.email ? { email: c.email } : {}),
                            },
                          });
                          setQCliente("");
                          setBuscandoCliente(false);
                        }}
                        className="block w-full rounded-md border px-2 py-1.5 text-left text-sm hover:bg-muted/50"
                      >
                        {c.fullName}{" "}
                        <span className="text-xs text-muted-foreground">
                          {c.phoneNumber ?? c.documentNumber ?? ""}
                        </span>
                      </button>
                    ))}
                    {qCliente.trim().length >= 2 && !clientes.isLoading && !encontrados.length && (
                      <p className="text-xs text-muted-foreground">
                        Sin coincidencias. Usa «Nuevo».
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="space-y-2">
            <p className={titulo}>Comprobante</p>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(COMPROBANTES) as Array<keyof typeof COMPROBANTES>).map((c) => (
                <Pastilla
                  key={c}
                  activa={e.comprobante === c}
                  onClick={() => set({ comprobante: c })}
                >
                  {COMPROBANTES[c]}
                </Pastilla>
              ))}
            </div>
            {e.comprobante === "FACTURA" && (
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  aria-label="RUC"
                  placeholder="RUC (11 dígitos)"
                  inputMode="numeric"
                  maxLength={11}
                  value={e.ruc}
                  onChange={(ev) => ponerRuc(ev.target.value.replace(/\D/g, ""))}
                  className={inputCls}
                />
                <input
                  aria-label="Razón social"
                  placeholder="Razón social"
                  maxLength={150}
                  value={e.razonSocial}
                  onChange={(ev) => set({ razonSocial: ev.target.value })}
                  className={inputCls}
                />
              </div>
            )}
          </div>

          <div className="space-y-2">
            <p className={titulo}>¿Venta al crédito?</p>
            <div className="flex flex-wrap gap-2">
              <Pastilla activa={e.credito === "NO"} onClick={() => set({ credito: "NO" })}>
                No (contado)
              </Pastilla>
              <Pastilla
                activa={e.credito === "TODO"}
                onClick={() => set({ credito: "TODO", pagos: [] })}
              >
                Sí — todo a crédito
              </Pastilla>
              <Pastilla
                activa={e.credito === "ADELANTO"}
                onClick={() => set({ credito: "ADELANTO", pagos: [] })}
              >
                Sí — con adelanto
              </Pastilla>
            </div>
            {e.credito !== "NO" && (
              <label className="block text-xs text-muted-foreground">
                Fecha de vencimiento de la deuda
                <input
                  type="date"
                  value={e.venceEn}
                  onChange={(ev) => set({ venceEn: ev.target.value })}
                  className={cn(inputCls, "mt-1")}
                />
              </label>
            )}
          </div>

          <div data-testid="pos-carrito">
            {e.lineas.length ? (
              e.lineas.map((l) => {
                const decimal = l.tipo === "PESABLE" || l.tipo === "DESPACHO";
                return (
                  <div key={l.id} className="flex items-center gap-2 border-b py-2 last:border-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{l.nombre}</p>
                      <p className="text-xs text-muted-foreground">
                        {l.tipo === "REGALO"
                          ? "Regalo de la promo"
                          : `${soles(l.precio)}${l.unidad ? ` / ${l.unidad}` : ""}`}
                        {l.placa ? ` · placa ${l.placa}` : ""}
                        {l.tipo === "NORMAL" && l.stock !== undefined && l.qty > l.stock && (
                          <span className="text-destructive"> · stock {l.stock}</span>
                        )}
                      </p>
                      {l.trackingMode && (
                        <button
                          type="button"
                          data-testid="pos-elegir-serie"
                          onClick={() => setSeriesDe(l.id)}
                          className={cn(
                            "mt-0.5 max-w-full truncate text-left text-xs font-medium underline-offset-2 hover:underline",
                            (l.unitIds?.length ?? 0) < l.qty
                              ? "text-destructive"
                              : "text-[#4C2FB5]",
                          )}
                        >
                          {l.unitCodes?.length
                            ? `${nombreSerie(l) === "IMEI" ? "IMEI" : "Serie"}: ${l.unitCodes.join(", ")}`
                            : `Elegir ${nombreSerie(l)}`}
                          {(l.unitIds?.length ?? 0) < l.qty
                            ? ` · faltan ${l.qty - (l.unitIds?.length ?? 0)}`
                            : ""}
                        </button>
                      )}
                    </div>
                    {l.tipo === "REGALO" ? (
                      <Badge variant="success">Gratis</Badge>
                    ) : decimal ? (
                      <input
                        type="number"
                        min={0}
                        step={0.001}
                        aria-label={`Cantidad de ${l.nombre}`}
                        value={l.qty}
                        onChange={(ev) => carrito.cambiarQty(l.id, Number(ev.target.value) || 0)}
                        className={cn(inputCls, "h-8 w-20")}
                      />
                    ) : (
                      <div className="flex items-center gap-1">
                        <Button
                          size="icon-sm"
                          variant="outline"
                          aria-label={`Quitar una unidad de ${l.nombre}`}
                          onClick={() => carrito.cambiarQty(l.id, l.qty - 1)}
                        >
                          <Minus className="h-3 w-3" />
                        </Button>
                        <span className="w-6 text-center text-sm font-semibold">{l.qty}</span>
                        <Button
                          size="icon-sm"
                          variant="outline"
                          aria-label={`Sumar una unidad de ${l.nombre}`}
                          onClick={() => carrito.cambiarQty(l.id, l.qty + 1)}
                        >
                          <Plus className="h-3 w-3" />
                        </Button>
                      </div>
                    )}
                    <span className="w-20 text-right text-sm font-semibold">
                      {soles(l.tipo === "REGALO" ? 0 : l.precio * l.qty)}
                    </span>
                    <button
                      type="button"
                      aria-label={`Quitar ${l.nombre}`}
                      onClick={() => carrito.cambiarQty(l.id, 0)}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Agrega productos para empezar la venta.
              </p>
            )}
          </div>

          {sugerencias.length > 0 && (
            <div className="space-y-2 rounded-lg border border-accent/30 bg-accent/5 p-3">
              <p className={titulo}>Sugerencias para cerrar</p>
              {sugerencias.map((s) => {
                const Icono = ICONOS[s.icono];
                return (
                  <div key={s.packId} className="flex items-start gap-2 text-sm">
                    <Icono className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-foreground">{s.titulo}</p>
                      <p className="text-xs text-muted-foreground">{s.detalle}</p>
                      {s.accion?.tipo === "regalo" && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {s.accion.regalos.map((g, k) => (
                            <Button
                              key={g.variantId}
                              size="sm"
                              variant="outline"
                              onClick={() => aplicarSugerencia(s, k)}
                            >
                              {g.nombre}
                            </Button>
                          ))}
                        </div>
                      )}
                    </div>
                    {s.accion && s.accion.tipo !== "regalo" && (
                      <Button size="sm" variant="outline" onClick={() => aplicarSugerencia(s)}>
                        {s.accion.tipo === "agregar" ? "Agregar" : s.accion.texto}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <label className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
            Descuento manual: S/
            <input
              type="number"
              min={0}
              step={0.01}
              data-testid="pos-descuento"
              value={e.descuento || ""}
              placeholder="0.00"
              onChange={(ev) =>
                set({ descuento: Math.max(0, r2(Number(ev.target.value) || 0)), pagos: [] })
              }
              className={cn(inputCls, "w-28")}
            />
          </label>

          <div className="space-y-1 rounded-lg border bg-muted/30 p-3 text-sm">
            <Linea label="Subtotal productos" valor={soles(totales.subtotal)} />
            {totales.ahorro > 0 && (
              <Linea label="Ahorros (packs/regalos)" valor={`− ${soles(totales.ahorro)}`} />
            )}
            {totales.descuento > 0 && (
              <Linea label="Descuento manual" valor={`− ${soles(totales.descuento)}`} />
            )}
            <Linea label="Op. gravada" valor={soles(totales.gravada)} />
            {totales.isc > 0 && (
              <Linea label="ISC combustibles (ref.)" valor={soles(totales.isc)} />
            )}
            <Linea label="IGV (18%)" valor={soles(totales.igv)} />
            <div className="flex justify-between border-t pt-2 font-montserrat text-lg font-bold text-foreground">
              <span>Total</span>
              <span data-testid="pos-total">{soles(totales.total)}</span>
            </div>
          </div>

          {pv.rubro === "RESTAURANTE" && (
            <div className="space-y-2">
              <p className={titulo}>Propina (opcional)</p>
              <div className="flex flex-wrap items-center gap-2">
                <Pastilla activa={!e.propina} onClick={() => set({ propina: 0 })}>
                  Sin propina
                </Pastilla>
                {[10, 15, 20].map((p) => (
                  <Pastilla
                    key={p}
                    activa={e.propina > 0 && e.propina === r2((totales.total * p) / 100)}
                    onClick={() => set({ propina: r2((totales.total * p) / 100) })}
                  >
                    {p}%
                  </Pastilla>
                ))}
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  aria-label="Monto de propina"
                  placeholder="0.00"
                  value={e.propina || ""}
                  onChange={(ev) => set({ propina: Math.max(0, r2(Number(ev.target.value) || 0)) })}
                  className={cn(inputCls, "w-24")}
                />
                <select
                  aria-label="Método de la propina"
                  value={e.propinaMetodo}
                  onChange={(ev) =>
                    set({ propinaMetodo: ev.target.value as Exclude<PosMetodo, "VALE"> })
                  }
                  className={cn(inputCls, "w-auto")}
                >
                  {METODOS.filter((m) => m.id !== "VALE").map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {e.credito !== "TODO" && (
            <div className="space-y-2">
              <p className={titulo}>Método de pago</p>
              <div className="grid grid-cols-3 gap-2">
                {METODOS.map((m) => (
                  <Button
                    key={m.id}
                    size="sm"
                    variant="outline"
                    data-testid={`pos-pago-${m.id}`}
                    disabled={!e.lineas.length || !!qr}
                    onClick={() => agregarPago(m.id)}
                  >
                    {m.label}
                  </Button>
                ))}
              </div>
              {vale !== null && (
                <form
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    if (vale.trim()) usarVale.mutate();
                  }}
                  className="flex gap-2"
                >
                  <input
                    aria-label="Código del vale"
                    placeholder="Código del vale"
                    value={vale}
                    onChange={(ev) => setVale(ev.target.value)}
                    maxLength={20}
                    className={inputCls}
                  />
                  <Button type="submit" size="sm" disabled={!vale.trim() || usarVale.isPending}>
                    Aplicar
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setVale(null)}>
                    Cancelar
                  </Button>
                </form>
              )}
              {qr && (
                <div className="flex items-center gap-3 rounded-lg border border-secondary/30 bg-secondary/5 p-3">
                  <QrCode className="h-14 w-14 shrink-0 text-secondary" />
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-semibold text-foreground">
                      {metodoLabel(qr.metodo)} · {soles(qr.monto)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Muestra el QR de tu local y confirma cuando llegue el pago.
                    </p>
                    <div className="mt-2 flex gap-2">
                      <Button
                        size="sm"
                        data-testid="pos-qr-confirmar"
                        onClick={() => {
                          set({ pagos: [...e.pagos, { metodo: qr.metodo, monto: qr.monto }] });
                          setQr(null);
                        }}
                      >
                        Confirmar pago recibido
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setQr(null)}>
                        Cancelar
                      </Button>
                    </div>
                  </div>
                </div>
              )}
              <input
                ref={archivoRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                data-testid="pos-comprobante-archivo"
                className="sr-only"
                tabIndex={-1}
                onChange={(ev) => {
                  elegirComprobante(ev.target.files?.[0]);
                  ev.target.value = "";
                }}
              />
              {e.pagos.map((p, k) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: los pagos no tienen id y solo se agregan o quitan
                <div key={k} className="flex items-center gap-2 text-sm">
                  <span className="flex-1 text-foreground">
                    {metodoLabel(p.metodo)}
                    {p.valeCodigo ? ` ${p.valeCodigo}` : ""}
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={0.01}
                    aria-label={`Monto en ${metodoLabel(p.metodo)}`}
                    data-testid="pos-pago-monto"
                    readOnly={p.metodo === "VALE"}
                    value={p.monto || ""}
                    placeholder="0.00"
                    onChange={(ev) =>
                      set({
                        pagos: e.pagos.map((x, j) =>
                          j === k
                            ? { ...x, monto: Math.max(0, r2(Number(ev.target.value) || 0)) }
                            : x,
                        ),
                      })
                    }
                    className={cn(inputCls, "w-28")}
                  />
                  {aceptaComprobante(p.metodo) &&
                    (comprobantes[k] ? (
                      <span
                        data-testid="pos-comprobante-nombre"
                        className="flex max-w-[9rem] items-center gap-1 truncate text-xs text-muted-foreground"
                      >
                        <Paperclip className="h-3 w-3 shrink-0" />
                        <span className="truncate">{comprobantes[k]?.archivo.name}</span>
                        <button
                          type="button"
                          aria-label="Quitar comprobante"
                          onClick={() => setComprobantes((prev) => ({ ...prev, [k]: undefined }))}
                          className="hover:text-destructive"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        data-testid="pos-comprobante-subir"
                        onClick={() => {
                          setSubiendoPara(k);
                          archivoRef.current?.click();
                        }}
                      >
                        <Paperclip className="h-3 w-3" /> Subir comprobante
                      </Button>
                    ))}
                  <button
                    type="button"
                    aria-label="Quitar pago"
                    onClick={() => quitarPago(k)}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {cobro.texto && (
            <p
              data-testid="pos-estado-cobro"
              className={cn(
                "text-sm font-medium",
                cobro.listo
                  ? "text-green-700 dark:text-green-400"
                  : "text-yellow-700 dark:text-yellow-400",
              )}
            >
              {cobro.texto}
            </p>
          )}
          {cobroPendiente && <AvisoCobroPendiente />}
          <Button
            size="lg"
            className="w-full"
            data-testid="pos-cobrar"
            disabled={!e.lineas.length || enviando}
            onClick={cobrar}
          >
            {enviando && <Loader2 className="h-4 w-4 animate-spin" />}{" "}
            {enviandoSunat ? "Enviando a SUNAT…" : "Cobrar y emitir comprobante"}
          </Button>
          {!cola.enLinea && (
            <p className="text-center text-xs text-yellow-700 dark:text-yellow-400">
              Sin conexión: las ventas se guardan en este equipo.
            </p>
          )}
        </div>
      </Seccion>

      <RecetaDialog
        producto={recetaPara}
        onClose={() => setRecetaPara(null)}
        onOk={(receta) => {
          set({ receta });
          if (recetaPara) meterLinea(lineaDeItem(recetaPara, cfg.get(recetaPara.variantId)));
          setRecetaPara(null);
        }}
      />
      <ClienteNuevoDialog
        open={nuevoCliente}
        onClose={() => setNuevoCliente(false)}
        onCreado={(c) =>
          set({
            cliente: {
              id: c.id,
              nombre: c.fullName,
              ...(c.documentNumber ? { documento: c.documentNumber } : {}),
              ...(c.phoneNumber ? { telefono: c.phoneNumber } : {}),
              ...(c.email ? { email: c.email } : {}),
            },
          })
        }
      />
      <SeriesDialog
        linea={lineaSeries}
        inventoryId={pv.inventoryId}
        usadas={seriesUsadas}
        onGuardar={(unidades) => lineaSeries && carrito.ponerSeries(lineaSeries.id, unidades)}
        onClose={() => setSeriesDe(null)}
      />
    </div>
  );
}

const Linea = ({ label, valor }: { label: string; valor: string }) => (
  <div className="flex justify-between gap-2 text-muted-foreground">
    <span>{label}</span>
    <span>{valor}</span>
  </div>
);
