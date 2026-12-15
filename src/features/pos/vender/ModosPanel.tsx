"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, ChefHat, Loader2, PenLine, Search } from "lucide-react";
import Link from "next/link";
import { type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { errorTexto, Pastilla, Seccion } from "@/features/equipo/EquipoUi";
import { cn } from "@/lib/utils";
import {
  type PosAcceso,
  type PosCaja,
  type PosDevolucion,
  type PosDevolucionResultado,
  type PosMesa,
  type PosProductoConfig,
  type PosPuntoVenta,
  type PosRecojo,
  posApi,
} from "@/services/posService";
import { listQuotations, quotationError } from "@/services/quotationService";
import { adjustStock } from "@/services/stockAdjustmentService";
import type { Quotation } from "@/types/quotations";
import { Campo, inputCls, PinDialog, POS_KEYS, Tabla } from "../PosUi";
import { fechaHora, type LineaCarrito, r2, r3, soles } from "../posCalc";
import { CARRITO_VACIO, type Carrito, type ItemCatalogo, nombreItem, useCatalogo } from "./carrito";

const ocupado = (c: Carrito) => c.e.lineas.length > 0;
const AVISO_OCUPADO = "Termina, suspende o vacía la venta actual antes de cargar otra.";

/* ---------- Cotización ---------- */

/** Líneas de la cotización al carrito, con el precio ya descontado por línea. */
export function lineasDeCotizacion(q: Quotation, filas: ItemCatalogo[]): LineaCarrito[] {
  const stock = (variantId?: string | null) => {
    const item = variantId ? filas.find((f) => f.variantId === variantId) : undefined;
    return item ? { stock: Number(item.availableStock) || 0, sku: item.sku } : {};
  };
  return q.lines.flatMap((l, k): LineaCarrito[] => {
    const rebaja =
      l.discountMode === "pct"
        ? (l.unitPrice * (l.discountValue ?? 0)) / 100
        : l.discountMode === "amt"
          ? (l.discountValue ?? 0)
          : 0;
    const precio = r2(Math.max(0, l.unitPrice - rebaja));
    if (l.kind === "COMBO" && l.components?.length) {
      // El combo se descuenta por componente: su precio se reparte entre las unidades que lo forman.
      const unidades = l.components.reduce((s, c) => s + c.quantity, 0) || 1;
      return l.components.map((c) => ({
        id: `${c.productVariantId}-${k}`,
        variantId: c.productVariantId,
        sku: "",
        nombre: [c.name, c.variant].filter(Boolean).join(" · "),
        precio: r2(precio / unidades),
        qty: c.quantity * l.quantity,
        tipo: "NORMAL",
        ...stock(c.productVariantId),
      }));
    }
    return [
      {
        id: l.productVariantId ?? `cot-${k}`,
        ...(l.productVariantId ? { variantId: l.productVariantId } : {}),
        ...(l.productId ? { productId: l.productId } : {}),
        sku: l.sku ?? "",
        nombre: [l.name, l.variant].filter(Boolean).join(" · "),
        precio: l.isGift ? 0 : precio,
        qty: l.quantity,
        tipo: l.isGift ? "REGALO" : l.productVariantId ? "NORMAL" : "SERVICIO",
        ...(l.imageUrl ? { imageUrl: l.imageUrl } : {}),
        ...stock(l.productVariantId),
      },
    ];
  });
}

export function CotizacionPanel({
  pv,
  carrito,
  filas,
  onCargada,
}: {
  pv: PosPuntoVenta;
  carrito: Carrito;
  filas: ItemCatalogo[];
  onCargada: () => void;
}) {
  const [q, setQ] = useState("");
  const [buscado, setBuscado] = useState("");
  const lista = useQuery({
    queryKey: ["pos", "cotizaciones", pv.storeId, buscado],
    queryFn: ({ signal }) =>
      listQuotations(
        {
          storeId: pv.storeId,
          status: "PREVENTA",
          limit: 30,
          ...(buscado ? { search: buscado } : {}),
        },
        { signal },
      ),
    staleTime: 15_000,
  });
  const cargar = (c: Quotation) => {
    if (ocupado(carrito)) return toast.error(AVISO_OCUPADO);
    const lineas = lineasDeCotizacion(c, filas);
    const suma = r2(lineas.reduce((s, l) => s + (l.tipo === "REGALO" ? 0 : l.precio * l.qty), 0));
    carrito.setE({
      ...CARRITO_VACIO,
      lineas,
      // Descuentos generales de la cotización: van como descuento manual.
      descuento: r2(Math.max(0, suma - c.total)),
      cliente: {
        nombre: c.customerName,
        ...(c.customerPhone ? { telefono: c.customerPhone } : {}),
      },
      origen: "COTIZACION",
      referencia: c.id,
      etiqueta: `Cotización ${c.number}`,
    });
    if (c.approvedDeposit > 0)
      toast.warning(
        `Esta cotización ya tiene un adelanto aprobado de ${soles(c.approvedDeposit)}. Regístralo como pago por su método.`,
      );
    onCargada();
  };
  return (
    <Seccion titulo="Cobrar una cotización">
      <p className="text-sm text-muted-foreground">
        Busca una cotización abierta (PREVENTA) de tu tienda y cárgala al carrito para cobrarla. Al
        cobrar, la cotización queda como Convertida.
      </p>
      <Buscador
        valor={q}
        onValor={setQ}
        onBuscar={() => setBuscado(q.trim())}
        placeholder="N° de cotización, cliente o teléfono"
      />
      {lista.isLoading ? (
        <Cargando />
      ) : lista.isError ? (
        <p className="py-4 text-sm text-destructive">{quotationError(lista.error)}</p>
      ) : (
        <Tabla
          filas={lista.data?.data ?? []}
          clave={(c) => c.id}
          vacio="No hay cotizaciones abiertas en esta tienda."
          columnas={[
            { titulo: "Cotización", celda: (c) => <b>{c.number}</b> },
            {
              titulo: "Cliente",
              celda: (c) => `${c.customerName}${c.customerPhone ? ` · ${c.customerPhone}` : ""}`,
            },
            { titulo: "Fecha", celda: (c) => fechaHora(c.createdAt) },
            { titulo: "Productos", celda: (c) => c.lines.length, derecha: true },
            { titulo: "Total", celda: (c) => soles(c.total), derecha: true },
            {
              titulo: "",
              derecha: true,
              celda: (c) => (
                <Button size="sm" data-testid="pos-cargar-cotizacion" onClick={() => cargar(c)}>
                  Cargar al carrito
                </Button>
              ),
            },
          ]}
        />
      )}
    </Seccion>
  );
}

/* ---------- Recoger pedido ---------- */

const reducirFoto = (archivo: File) =>
  new Promise<string>((ok, mal) => {
    const img = new Image();
    const url = URL.createObjectURL(archivo);
    img.onload = () => {
      // 800 px y JPEG 0.7: la evidencia viaja como texto y el servidor acepta hasta 400 000 caracteres.
      const k = Math.min(1, 800 / Math.max(img.width, img.height));
      const lienzo = document.createElement("canvas");
      lienzo.width = Math.round(img.width * k);
      lienzo.height = Math.round(img.height * k);
      lienzo.getContext("2d")?.drawImage(img, 0, 0, lienzo.width, lienzo.height);
      URL.revokeObjectURL(url);
      ok(lienzo.toDataURL("image/jpeg", 0.7));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      mal(new Error("No se pudo leer la foto."));
    };
    img.src = url;
  });

function Firma({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const dibujando = useRef(false);
  const punto = (ev: PointerEvent<HTMLCanvasElement>) => {
    const lienzo = ev.currentTarget;
    const caja = lienzo.getBoundingClientRect();
    return {
      x: ((ev.clientX - caja.left) * lienzo.width) / caja.width,
      y: ((ev.clientY - caja.top) * lienzo.height) / caja.height,
    };
  };
  const pincel = () => {
    const ctx = ref.current?.getContext("2d");
    if (ctx) {
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.strokeStyle = "#1F2937";
    }
    return ctx;
  };
  return (
    <div className="space-y-1">
      <canvas
        ref={ref}
        width={500}
        height={140}
        data-testid="pos-firma"
        aria-label="Firma del cliente"
        className="w-full touch-none rounded-lg border bg-white"
        onPointerDown={(ev) => {
          dibujando.current = true;
          ev.currentTarget.setPointerCapture(ev.pointerId);
          const p = punto(ev);
          const ctx = pincel();
          ctx?.beginPath();
          ctx?.moveTo(p.x, p.y);
        }}
        onPointerMove={(ev) => {
          if (!dibujando.current) return;
          const p = punto(ev);
          const ctx = pincel();
          ctx?.lineTo(p.x, p.y);
          ctx?.stroke();
        }}
        onPointerUp={() => {
          if (!dibujando.current) return;
          dibujando.current = false;
          onChange(ref.current?.toDataURL("image/png") ?? null);
        }}
      />
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => {
          const lienzo = ref.current;
          lienzo?.getContext("2d")?.clearRect(0, 0, lienzo.width, lienzo.height);
          onChange(null);
        }}
      >
        Limpiar firma
      </Button>
    </div>
  );
}

function EntregaDialog({
  recojo,
  caja,
  pv,
  onClose,
}: {
  recojo: PosRecojo | null;
  caja: PosCaja;
  pv: PosPuntoVenta;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [codigo, setCodigo] = useState("");
  const [tipo, setTipo] = useState<"FOTO" | "FIRMA">("FOTO");
  const [evidencia, setEvidencia] = useState<string | null>(null);
  const [error, setError] = useState("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: limpia el formulario al abrir otro pedido
  useEffect(() => {
    setCodigo("");
    setTipo("FOTO");
    setEvidencia(null);
    setError("");
  }, [recojo?.id]);
  const entregar = useMutation({
    mutationFn: () =>
      posApi.entregarRecojo((recojo as PosRecojo).id, {
        cajaId: caja.id,
        codigo: codigo.trim(),
        evidenciaTipo: tipo,
        evidencia: evidencia as string,
      }),
    onSuccess: () => {
      toast.success(`Pedido ${recojo?.numero} entregado.`);
      qc.invalidateQueries({ queryKey: POS_KEYS.recojos(pv.id) });
      onClose();
    },
    onError: (err) => {
      const texto = errorTexto(err, "No se pudo registrar la entrega.");
      setError(
        texto.includes("código de recojo")
          ? "Código incorrecto. Verifica con el cliente antes de entregar — evita suplantaciones."
          : texto,
      );
    },
  });
  const confirmar = () => {
    if (!codigo.trim()) return setError("Escribe el código de recojo.");
    if (!evidencia)
      return setError(
        "Debes adjuntar una foto o capturar la firma del cliente antes de confirmar.",
      );
    setError("");
    entregar.mutate();
  };
  if (!recojo) return null;
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-montserrat">Entregar pedido {recojo.numero}</DialogTitle>
          <DialogDescription>
            {recojo.cliente} · {soles(recojo.total)}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {recojo.saldoPendiente > 0 && (
            <p className="rounded-lg border border-yellow-300 bg-yellow-50 p-2 text-sm text-yellow-800 dark:border-yellow-800 dark:bg-yellow-950/40 dark:text-yellow-300">
              Este pedido tiene un saldo pendiente de {soles(recojo.saldoPendiente)}. Cóbralo antes
              de entregar.
            </p>
          )}
          <ul className="space-y-1 text-sm text-foreground">
            {recojo.items.map((i) => (
              <li key={`${i.sku}-${i.nombre}`}>
                {i.cantidad} × {i.nombre}
              </li>
            ))}
          </ul>
          <Campo label="Código de recojo (pídelo al cliente)">
            <input
              data-testid="pos-recojo-codigo"
              value={codigo}
              maxLength={30}
              onChange={(ev) => {
                setCodigo(ev.target.value);
                setError("");
              }}
              className={inputCls}
            />
          </Campo>
          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">Evidencia de entrega (elige una)</p>
            <div className="flex gap-2">
              <Pastilla
                activa={tipo === "FOTO"}
                onClick={() => {
                  setTipo("FOTO");
                  setEvidencia(null);
                }}
              >
                <Camera className="mr-1 inline h-3 w-3" />
                Foto
              </Pastilla>
              <Pastilla
                activa={tipo === "FIRMA"}
                onClick={() => {
                  setTipo("FIRMA");
                  setEvidencia(null);
                }}
              >
                <PenLine className="mr-1 inline h-3 w-3" />
                Firma
              </Pastilla>
            </div>
            {tipo === "FOTO" ? (
              <>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  aria-label="Foto de la entrega"
                  onChange={(ev) => {
                    const archivo = ev.target.files?.[0];
                    if (archivo)
                      reducirFoto(archivo)
                        .then(setEvidencia)
                        .catch(() => setError("No se pudo leer la foto."));
                  }}
                  className="block w-full text-sm text-muted-foreground"
                />
                {evidencia && (
                  // biome-ignore lint/performance/noImgElement: vista previa de una foto local
                  <img
                    src={evidencia}
                    alt="Evidencia de entrega"
                    className="max-h-40 rounded-lg border"
                  />
                )}
              </>
            ) : (
              <Firma onChange={setEvidencia} />
            )}
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            data-testid="pos-recojo-confirmar"
            disabled={entregar.isPending}
            onClick={confirmar}
          >
            Confirmar entrega
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RecogerPanel({ pv, caja }: { pv: PosPuntoVenta; caja: PosCaja }) {
  const recojos = useQuery({
    queryKey: POS_KEYS.recojos(pv.id),
    queryFn: () => posApi.recojos(pv.id),
    staleTime: 15_000,
  });
  const [elegido, setElegido] = useState<PosRecojo | null>(null);
  return (
    <Seccion titulo="Pedidos listos para recoger en este punto de venta">
      {recojos.isLoading ? (
        <Cargando />
      ) : (
        <Tabla
          filas={recojos.data ?? []}
          clave={(r) => r.id}
          vacio="No hay pedidos por recoger en esta tienda."
          columnas={[
            { titulo: "Pedido", celda: (r) => <b>{r.numero}</b> },
            {
              titulo: "Cliente",
              celda: (r) => `${r.cliente}${r.telefono ? ` · ${r.telefono}` : ""}`,
            },
            {
              titulo: "Productos",
              celda: (r) => r.items.map((i) => `${i.cantidad} × ${i.nombre}`).join(", "),
            },
            { titulo: "Total", celda: (r) => soles(r.total), derecha: true },
            {
              titulo: "Saldo",
              celda: (r) =>
                r.saldoPendiente > 0 ? (
                  <Badge variant="warning">{soles(r.saldoPendiente)}</Badge>
                ) : (
                  <Badge variant="success">Pagado</Badge>
                ),
            },
            {
              titulo: "",
              derecha: true,
              celda: (r) => (
                <Button size="sm" data-testid="pos-entregar" onClick={() => setElegido(r)}>
                  Entregar
                </Button>
              ),
            },
          ]}
        />
      )}
      <EntregaDialog recojo={elegido} caja={caja} pv={pv} onClose={() => setElegido(null)} />
    </Seccion>
  );
}

/* ---------- Devolución / cambio ---------- */

const MOTIVOS_DEVOLUCION = [
  "Producto fallado",
  "Talla o modelo equivocado",
  "No era lo que esperaba",
  "Error al cobrar",
  "Otro",
];

const CANALES: Record<string, string> = {
  POS: "Punto de venta",
  TIENDA_FISICA: "Tienda física",
  WHATSAPP: "WhatsApp",
  WEB: "Web",
  SHOPIFY: "Shopify",
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  TIKTOK: "TikTok",
  LLAMADA: "Llamada",
};

function canalCompra(canal: string | null | undefined) {
  if (!canal) return "—";
  const clave = canal.trim().toUpperCase().replace(/\s+/g, "_");
  return CANALES[clave] ?? canal;
}

export function DevolucionPanel({
  caja,
  acceso,
  filas,
}: {
  caja: PosCaja;
  acceso: PosAcceso;
  filas: ItemCatalogo[];
}) {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [buscado, setBuscado] = useState("");
  const [elegida, setElegida] = useState<PosDevolucionResultado | null>(null);
  const [cantidades, setCantidades] = useState<Record<number, number>>({});
  const [tipo, setTipo] = useState<"REEMBOLSO" | "CAMBIO">("REEMBOLSO");
  const [motivo, setMotivo] = useState(MOTIVOS_DEVOLUCION[0]);
  const [pedirPin, setPedirPin] = useState(false);
  const [hecha, setHecha] = useState<(PosDevolucion & { stockOk: boolean }) | null>(null);

  const busqueda = useQuery({
    queryKey: ["pos", "devolucion-buscar", buscado],
    queryFn: () => posApi.buscarDevolucion(buscado),
    enabled: buscado.length >= 3,
    retry: false,
  });
  const elegir = (r: PosDevolucionResultado) => {
    setElegida(r);
    setCantidades({});
    setHecha(null);
  };
  const lineas = (elegida?.items ?? []).map((i) => ({
    ...i,
    queda: r3(i.cantidad - i.devuelto),
    sel: cantidades[i.indice] ?? 0,
  }));
  const monto = r2(lineas.reduce((s, l) => s + l.precioNeto * l.sel, 0));
  const conPin =
    !!elegida && (!elegida.dentroDePolitica || monto > acceso.config.montoReembolsoPin);

  const devolver = useMutation({
    mutationFn: async (pin?: string) => {
      const origen = elegida as PosDevolucionResultado;
      const d = await posApi.crearDevolucion({
        cajaId: caja.id,
        ...(origen.ventaId ? { ventaId: origen.ventaId } : { orderId: origen.orderId as string }),
        items: lineas.filter((l) => l.sel > 0).map((l) => ({ indice: l.indice, cantidad: l.sel })),
        tipo,
        motivo,
        ...(pin ? { pin } : {}),
      });
      // El stock vuelve al almacén del punto de venta con el ajuste de inventario que ya existe en Powip.
      let stockOk = true;
      for (const i of d.items.filter((x) => x.reingresa && x.variantId)) {
        const item = filas.find((f) => f.variantId === i.variantId);
        try {
          if (!item) throw new Error("fuera del almacén");
          await adjustStock({
            inventoryItemId: item.inventoryItemId,
            direction: "IN",
            quantity: i.cantidad,
            reason: "otro",
            note: `Devolución ${d.numero}`,
          });
        } catch {
          stockOk = false;
        }
      }
      if (stockOk) await posApi.marcarStockReingresado(d.id).catch(() => undefined);
      return { ...d, stockOk };
    },
    onSuccess: (d) => {
      setHecha(d);
      setElegida(null);
      qc.invalidateQueries({ queryKey: ["pos"] });
      if (!d.stockOk)
        toast.warning(
          "La devolución se registró, pero el stock no volvió solo. Reingrésalo desde Inventario.",
        );
    },
    onError: (err) => toast.error(errorTexto(err, "No se pudo registrar la devolución.")),
  });
  const confirmar = () => {
    if (monto <= 0) return toast.error("Indica cuántas unidades se devuelven.");
    if (conPin) return setPedirPin(true);
    devolver.mutate(undefined);
  };

  return (
    <Seccion titulo="Buscar venta o pedido para devolución / cambio">
      <Buscador
        valor={q}
        onValor={setQ}
        onBuscar={() => setBuscado(q.trim())}
        placeholder="Teléfono, nombre, DNI o N° de orden (POS-0001, ORD-118223)"
      />
      {buscado.length > 0 && buscado.length < 3 && (
        <p className="mt-2 text-sm text-muted-foreground">Escribe al menos 3 caracteres.</p>
      )}
      {busqueda.isFetching && <Cargando />}
      {busqueda.isError && (
        <p className="py-4 text-sm text-destructive">
          {errorTexto(busqueda.error, "No se pudo buscar.")}
        </p>
      )}

      {hecha && (
        <div
          data-testid="pos-devolucion-hecha"
          className="mt-4 rounded-lg border border-green-300 bg-green-50 p-3 text-sm text-green-900 dark:border-green-800 dark:bg-green-950/40 dark:text-green-200"
        >
          <b>
            {hecha.tipo === "CAMBIO" ? "Cambio" : "Devolución"} {hecha.numero}
          </b>{" "}
          de {hecha.referencia} por {soles(hecha.monto)} · Nota de crédito {hecha.notaCredito}
          {hecha.vale
            ? ` · Vale ${hecha.vale.codigo} por ${soles(hecha.vale.monto)} (úsalo como método de pago «Vale»)`
            : " · Reembolso en efectivo desde la caja"}
        </div>
      )}

      {!elegida && busqueda.data && !busqueda.isFetching && (
        <div className="mt-4">
          <Tabla
            filas={busqueda.data.resultados}
            clave={(r) => `${r.origen}-${r.ventaId ?? r.orderId}`}
            vacio="No se encontró una venta entregada para esa búsqueda."
            columnas={[
              { titulo: "Orden", celda: (r) => <b>{r.numero}</b> },
              {
                titulo: "Origen",
                celda: (r) => (r.origen === "POS" ? "Venta en mostrador" : "Pedido"),
              },
              { titulo: "Cliente", celda: (r) => r.cliente },
              { titulo: "Canal", celda: (r) => canalCompra(r.canal) },
              { titulo: "Fecha", celda: (r) => fechaHora(r.fecha) },
              { titulo: "Total", celda: (r) => soles(r.total), derecha: true },
              {
                titulo: "Plazo",
                celda: (r) =>
                  r.dentroDePolitica ? (
                    <Badge variant="success">Dentro del plazo</Badge>
                  ) : (
                    <Badge variant="warning">{r.dias} días · con PIN</Badge>
                  ),
              },
              {
                titulo: "",
                derecha: true,
                celda: (r) => (
                  <Button size="sm" data-testid="pos-devolucion-elegir" onClick={() => elegir(r)}>
                    Elegir
                  </Button>
                ),
              },
            ]}
          />
        </div>
      )}

      {elegida && (
        <div className="mt-4 space-y-4">
          <p className="text-sm text-foreground">
            <b>{elegida.numero}</b> · {elegida.cliente} · {fechaHora(elegida.fecha)}
            {elegida.comprobante ? ` · ${elegida.comprobante}` : ""}
          </p>
          <Tabla
            filas={lineas}
            clave={(l) => String(l.indice)}
            columnas={[
              { titulo: "Producto", celda: (l) => l.nombre },
              { titulo: "Vendido", celda: (l) => l.cantidad, derecha: true },
              { titulo: "Ya devuelto", celda: (l) => l.devuelto, derecha: true },
              { titulo: "Precio", celda: (l) => soles(l.precioNeto), derecha: true },
              {
                titulo: "A devolver",
                derecha: true,
                celda: (l) => (
                  <input
                    type="number"
                    min={0}
                    max={l.queda}
                    step={l.tipo === "PESABLE" || l.tipo === "DESPACHO" ? 0.001 : 1}
                    disabled={l.queda <= 0}
                    aria-label={`Cantidad a devolver de ${l.nombre}`}
                    data-testid="pos-devolucion-cantidad"
                    value={l.sel || ""}
                    placeholder="0"
                    onChange={(ev) =>
                      setCantidades({
                        ...cantidades,
                        [l.indice]: Math.min(l.queda, Math.max(0, Number(ev.target.value) || 0)),
                      })
                    }
                    className={cn(inputCls, "ml-auto w-24")}
                  />
                ),
              },
            ]}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">¿Qué recibe el cliente?</p>
              <div className="flex flex-wrap gap-2">
                <Pastilla activa={tipo === "REEMBOLSO"} onClick={() => setTipo("REEMBOLSO")}>
                  Reembolso en efectivo
                </Pastilla>
                <Pastilla activa={tipo === "CAMBIO"} onClick={() => setTipo("CAMBIO")}>
                  Cambio (vale para otra compra)
                </Pastilla>
              </div>
            </div>
            <Campo label="Motivo">
              <select
                value={motivo}
                onChange={(ev) => setMotivo(ev.target.value)}
                className={inputCls}
              >
                {MOTIVOS_DEVOLUCION.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </Campo>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-foreground">
              Monto: <b data-testid="pos-devolucion-monto">{soles(monto)}</b>
              {conPin && (
                <span className="text-yellow-700 dark:text-yellow-400">
                  {" "}
                  · necesita PIN de supervisor
                </span>
              )}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setElegida(null)}>
                Cancelar
              </Button>
              <Button
                data-testid="pos-devolucion-confirmar"
                disabled={devolver.isPending}
                onClick={confirmar}
              >
                {devolver.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Registrar{" "}
                {tipo === "CAMBIO" ? "cambio" : "devolución"}
              </Button>
            </div>
          </div>
        </div>
      )}
      <PinDialog
        open={pedirPin}
        detalle={
          elegida?.dentroDePolitica
            ? `El monto supera ${soles(acceso.config.montoReembolsoPin)}.`
            : `La venta pasó el plazo de ${acceso.config.diasDevolucion} días para devoluciones.`
        }
        onClose={() => setPedirPin(false)}
        onOk={(pin) => {
          setPedirPin(false);
          devolver.mutate(pin);
        }}
      />
    </Seccion>
  );
}

/* ---------- Buscar inventario ---------- */

export function InventarioPanel({ pv }: { pv: PosPuntoVenta }) {
  const { filas, items } = useCatalogo(pv, true);
  const [q, setQ] = useState("");
  const grupos = useMemo(() => {
    const mapa = new Map<
      string,
      {
        id: string;
        nombre: string;
        sku: string;
        propio: number;
        otros: Array<{ almacen: string; stock: number }>;
      }
    >();
    for (const i of filas) {
      const g = mapa.get(i.variantId) ?? {
        id: i.variantId,
        nombre: nombreItem(i),
        sku: i.sku,
        propio: 0,
        otros: [],
      };
      const stock = Number(i.availableStock) || 0;
      if (i.inventoryId === pv.inventoryId) g.propio += stock;
      else if (stock > 0) g.otros.push({ almacen: i.inventoryName, stock });
      mapa.set(i.variantId, g);
    }
    const t = q.trim().toLowerCase();
    return [...mapa.values()]
      .filter((g) => !t || g.nombre.toLowerCase().includes(t) || g.sku.toLowerCase().includes(t))
      .slice(0, 150);
  }, [filas, pv.inventoryId, q]);
  return (
    <Seccion
      titulo="Buscar en inventario"
      extra={
        <Button asChild size="sm" variant="outline">
          <Link href="/inventario/traslados">Pedir traslado</Link>
        </Button>
      }
    >
      <p className="text-sm text-muted-foreground">
        Productos asignados a este punto de venta. Si no hay stock aquí, consulta si hay en otro
        almacén de tu misma marca.
      </p>
      <div className="relative mt-3">
        <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
        <input
          aria-label="Buscar en inventario"
          placeholder="Producto o SKU"
          value={q}
          onChange={(ev) => setQ(ev.target.value)}
          className={cn(inputCls, "pl-9")}
        />
      </div>
      {items.isLoading ? (
        <Cargando />
      ) : (
        <Tabla
          filas={grupos}
          clave={(g) => g.id}
          vacio="Ningún producto coincide."
          columnas={[
            {
              titulo: "Producto",
              celda: (g) => (
                <>
                  {g.nombre} <span className="text-xs text-muted-foreground">{g.sku}</span>
                </>
              ),
            },
            {
              titulo: "Stock en tu almacén",
              celda: (g) =>
                g.propio > 0 ? <b>{g.propio}</b> : <Badge variant="error">Sin stock</Badge>,
              derecha: true,
            },
            {
              titulo: "Stock en otros almacenes",
              celda: (g) =>
                g.otros.length ? g.otros.map((o) => `${o.almacen}: ${o.stock}`).join(" · ") : "—",
            },
          ]}
        />
      )}
    </Seccion>
  );
}

/* ---------- Despacho de combustible (grifo) ---------- */

export function DespachoPanel({
  pv,
  carrito,
  filas,
  cfg,
  onAgregado,
}: {
  pv: PosPuntoVenta;
  carrito: Carrito;
  filas: ItemCatalogo[];
  cfg: Map<string, PosProductoConfig>;
  onAgregado: () => void;
}) {
  const surtidores = useQuery({
    queryKey: POS_KEYS.surtidores(pv.id),
    queryFn: () => posApi.surtidores(pv.id),
    staleTime: 60_000,
  });
  const [surtidorId, setSurtidorId] = useState("");
  const [variantId, setVariantId] = useState("");
  const [galones, setGalones] = useState("");
  const [monto, setMonto] = useState("");
  const [placa, setPlaca] = useState("");
  const [error, setError] = useState("");
  const activos = (surtidores.data ?? []).filter((s) => s.activo);
  const surtidor = activos.find((s) => s.id === surtidorId);
  const grado = surtidor?.grados.find((g) => g.variantId === variantId);
  const item = filas.find((f) => f.variantId === variantId);
  const precio = Number(item?.price) || 0;
  const stock = Number(item?.availableStock) || 0;
  const capacidad = cfg.get(variantId)?.capacidadTanque ?? null;

  const agregar = () => {
    const qty = r3(Number(galones) || 0);
    if (!surtidor || !grado || !item || qty <= 0 || qty > stock)
      return setError(
        "Selecciona surtidor, grado, y una cantidad válida dentro del stock del tanque.",
      );
    const isc = cfg.get(variantId)?.iscGalon;
    carrito.agregar({
      id: `despacho-${Date.now()}`,
      variantId,
      inventoryItemId: item.inventoryItemId,
      sku: item.sku,
      nombre: `${grado.nombre} · ${surtidor.nombre}`,
      precio,
      qty,
      tipo: "DESPACHO",
      unidad: "gal",
      ...(isc ? { iscUnitario: isc } : {}),
      surtidorId: surtidor.id,
      ...(placa.trim() ? { placa: placa.trim().toUpperCase() } : {}),
      stock,
    });
    setGalones("");
    setMonto("");
    setPlaca("");
    setError("");
    onAgregado();
  };

  if (surtidores.isLoading) return <Cargando />;
  if (!activos.length)
    return (
      <Seccion titulo="Despacho de combustible">
        <p className="text-sm text-muted-foreground">
          Este punto de venta todavía no tiene surtidores. Créalos en Punto de Venta › Puntos de
          Venta.
        </p>
      </Seccion>
    );
  return (
    <Seccion titulo="Despacho de combustible">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Campo label="Surtidor">
          <select
            data-testid="pos-surtidor"
            value={surtidorId}
            onChange={(ev) => {
              setSurtidorId(ev.target.value);
              setVariantId("");
            }}
            className={inputCls}
          >
            <option value="">Elige…</option>
            {activos.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </Campo>
        <Campo label="Grado">
          <select
            data-testid="pos-grado"
            value={variantId}
            disabled={!surtidor}
            onChange={(ev) => setVariantId(ev.target.value)}
            className={inputCls}
          >
            <option value="">Elige…</option>
            {surtidor?.grados.map((g) => (
              <option key={g.variantId} value={g.variantId}>
                {g.nombre}
              </option>
            ))}
          </select>
        </Campo>
        <Campo label="Placa del vehículo (opcional)">
          <input
            value={placa}
            maxLength={12}
            onChange={(ev) => setPlaca(ev.target.value)}
            className={inputCls}
          />
        </Campo>
        <Campo label="Galones">
          <input
            type="number"
            min={0}
            step={0.001}
            data-testid="pos-galones"
            value={galones}
            onChange={(ev) => {
              setGalones(ev.target.value);
              setMonto(precio ? String(r2((Number(ev.target.value) || 0) * precio)) : "");
            }}
            className={inputCls}
          />
        </Campo>
        <Campo label="Monto a cobrar (S/)">
          <input
            type="number"
            min={0}
            step={0.01}
            value={monto}
            onChange={(ev) => {
              setMonto(ev.target.value);
              setGalones(precio ? String(r3((Number(ev.target.value) || 0) / precio)) : "");
            }}
            className={inputCls}
          />
        </Campo>
      </div>
      {grado && (
        <p className="mt-3 text-sm text-muted-foreground">
          {item
            ? `Precio: ${soles(precio)} por galón · En tanque: ${stock} gal${capacidad ? ` de ${capacidad} (${Math.round((stock / capacidad) * 100)} %)` : ""}`
            : "Este grado no tiene stock en el almacén del punto de venta."}
        </p>
      )}
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
      <Button className="mt-4" data-testid="pos-despacho-agregar" onClick={agregar}>
        Agregar despacho a la venta actual
      </Button>
    </Seccion>
  );
}

/* ---------- Mesas (restaurante) ---------- */

export function MesasPanel({
  pv,
  carrito,
  onAbierta,
}: {
  pv: PosPuntoVenta;
  carrito: Carrito;
  onAbierta: () => void;
}) {
  const qc = useQueryClient();
  const mesas = useQuery({
    queryKey: POS_KEYS.mesas(pv.id),
    queryFn: () => posApi.mesas(pv.id),
    refetchInterval: 20_000,
  });
  const comandas = useQuery({
    queryKey: POS_KEYS.comandas(pv.id),
    queryFn: () => posApi.comandas(pv.id),
    refetchInterval: 20_000,
  });
  const [cocina, setCocina] = useState(false);
  const pendientes = (comandas.data ?? []).filter((c) => c.estado === "ENVIADA");
  const lista = useMutation({
    mutationFn: (id: string) => posApi.comandaLista(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: POS_KEYS.comandas(pv.id) });
      qc.invalidateQueries({ queryKey: POS_KEYS.mesas(pv.id) });
    },
    onError: (err) => toast.error(errorTexto(err)),
  });
  const abrir = (m: PosMesa) => {
    if (ocupado(carrito)) return toast.error(AVISO_OCUPADO);
    carrito.setE({
      ...CARRITO_VACIO,
      lineas: m.carrito as LineaCarrito[],
      origen: "MESA",
      mesaId: m.id,
      etiqueta: `Mesa ${m.numero}`,
      comensales: m.comensales || 1,
    });
    onAbierta();
  };
  return (
    <Seccion
      titulo="Mesas"
      extra={
        <Button
          size="sm"
          variant="outline"
          data-testid="pos-cocina"
          onClick={() => setCocina(true)}
        >
          <ChefHat className="h-4 w-4" /> Ver cocina ({pendientes.length} comanda(s) pendiente(s))
        </Button>
      }
    >
      <p className="text-sm text-muted-foreground">
        Toca una mesa libre para abrir una comanda nueva, o una mesa ocupada para seguir agregando
        pedidos o cobrar.
      </p>
      {mesas.isLoading ? (
        <Cargando />
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(mesas.data ?? []).map((m) => {
            const total = r2(
              (m.carrito as LineaCarrito[]).reduce(
                (s, l) => s + (l.tipo === "REGALO" ? 0 : l.precio * l.qty),
                0,
              ),
            );
            return (
              <button
                key={m.id}
                type="button"
                data-testid="pos-mesa"
                onClick={() => abrir(m)}
                className={cn(
                  "rounded-xl border p-4 text-left transition-colors hover:border-primary",
                  m.estado === "OCUPADA" ? "border-primary/40 bg-primary/5" : "bg-background",
                )}
              >
                <p className="font-montserrat text-lg font-bold text-foreground">Mesa {m.numero}</p>
                {m.estado === "OCUPADA" ? (
                  <>
                    <Badge variant="warning">Ocupada</Badge>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {m.comensales} comensal(es) · {soles(total)}
                    </p>
                  </>
                ) : (
                  <Badge variant="success">Libre</Badge>
                )}
              </button>
            );
          })}
        </div>
      )}
      <Dialog open={cocina} onOpenChange={setCocina}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-montserrat">Cocina — comandas pendientes</DialogTitle>
            <DialogDescription>
              Pedidos enviados desde las mesas. Márcalos como listos cuando salgan de cocina.
            </DialogDescription>
          </DialogHeader>
          {pendientes.length ? (
            <div className="space-y-3">
              {pendientes.map((c) => (
                <div key={c.id} className="rounded-lg border p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <b>
                      Mesa {c.mesaNumero} · {c.numero}
                    </b>
                    <Button
                      size="sm"
                      data-testid="pos-comanda-lista"
                      disabled={lista.isPending}
                      onClick={() => lista.mutate(c.id)}
                    >
                      Lista
                    </Button>
                  </div>
                  <ul className="mt-2 space-y-0.5 text-foreground">
                    {c.items.map((i) => (
                      <li key={`${i.nombre}-${i.cantidad}`}>
                        {i.cantidad} × {i.nombre}
                        {i.nota ? ` (${i.nota})` : ""}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {fechaHora(c.creadaEn)}
                    {c.userName ? ` · ${c.userName}` : ""}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="py-4 text-center text-sm text-muted-foreground">
              No hay comandas pendientes.
            </p>
          )}
        </DialogContent>
      </Dialog>
    </Seccion>
  );
}

/* ---------- Piezas comunes ---------- */

const Cargando = () => (
  <p className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
    <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
  </p>
);

function Buscador({
  valor,
  onValor,
  onBuscar,
  placeholder,
}: {
  valor: string;
  onValor: (v: string) => void;
  onBuscar: () => void;
  placeholder: string;
}) {
  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        onBuscar();
      }}
      className="mt-3 flex gap-2"
    >
      <input
        data-testid="pos-buscador"
        aria-label={placeholder}
        placeholder={placeholder}
        value={valor}
        onChange={(ev) => onValor(ev.target.value)}
        className={inputCls}
      />
      <Button type="submit">
        <Search className="h-4 w-4" /> Buscar
      </Button>
    </form>
  );
}
