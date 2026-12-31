"use client";

import { useQuery } from "@tanstack/react-query";
import { Check, Loader2, Package, Receipt, Search, Trash2, Truck } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  quotationDepartments,
  quotationSalesRegion,
} from "@/components/quotations/quotationLocations";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  type AnticipoDetalle,
  anticipoError,
  buscarCatalogo,
  type CatalogoItem,
  type ConvertirInput,
  type ConvertirRespuesta,
  convertirAnticipo,
  getVendedoras,
  type MetodoAbono,
} from "@/services/anticiposService";
import {
  ANTICIPOS_KEYS,
  btnOutline,
  btnPrimary,
  Caja,
  Campo,
  fieldCls,
  Kv,
  Nota,
  Paso,
  Segmentado,
  useAnticiposAcceso,
  useNombreUsuario,
} from "./AnticiposUi";
import { METODO_LABEL, METODOS_TIENDA, money, round2 } from "./anticiposFormat";

const CANALES: Array<{ v: string; t: string }> = [
  { v: "WHATSAPP", t: "WhatsApp" },
  { v: "INSTAGRAM", t: "Instagram" },
  { v: "FACEBOOK", t: "Facebook" },
  { v: "TIENDA_FISICA", t: "Tienda física" },
  { v: "WEB", t: "Web" },
  { v: "MARKETPLACE", t: "Marketplace" },
  { v: "OTRO", t: "Otro" },
];

interface LineaVenta {
  variante_id: string;
  nombre: string;
  variante: string | null;
  cantidad: number;
  precio: number;
  stock: number;
}

export function ConvertirDialog({
  anticipo,
  onClose,
  onConvertido,
}: {
  anticipo: AnticipoDetalle | null;
  onClose: () => void;
  onConvertido: (r: ConvertirRespuesta, a: AnticipoDetalle) => void;
}) {
  const acceso = useAnticiposAcceso();
  const usuario = useNombreUsuario();
  const vendedorasQ = useQuery({
    queryKey: ANTICIPOS_KEYS.vendedoras(),
    queryFn: getVendedoras,
    enabled: !!anticipo,
  });
  const [entregaTipo, setEntregaTipo] = useState<"DELIVERY" | "RECOJO">("DELIVERY");
  const [dir, setDir] = useState("");
  const [dep, setDep] = useState("");
  const [prov, setProv] = useState("");
  const [dist, setDist] = useState("");
  const [ref, setRef] = useState("");
  const [courier, setCourier] = useState("");
  const [envio, setEnvio] = useState("0");
  const [canal, setCanal] = useState("WHATSAPP");
  const [tipoCliente, setTipoCliente] = useState<"TRADICIONAL" | "MAYORISTA">("TRADICIONAL");
  const [vendVenta, setVendVenta] = useState("");
  const [modo, setModo] = useState<"CONTRA" | "AHORA">("CONTRA");
  const [metodoSaldo, setMetodoSaldo] = useState<MetodoAbono>("EFECTIVO");
  const [libre, setLibre] = useState<LineaVenta[]>([]);
  const [qProd, setQProd] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const enviando = useRef(false);

  const id = anticipo?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: reinicia solo al abrir otro anticipo
  useEffect(() => {
    if (!anticipo) return;
    const e = anticipo.entrega;
    setEntregaTipo(e?.tipo ?? "DELIVERY");
    setDir(e?.direccion ?? "");
    setDep(e?.departamento ?? "");
    setProv(e?.provincia ?? "");
    setDist(e?.distrito ?? "");
    setRef(e?.referencia ?? "");
    setCourier("");
    setEnvio("0");
    setCanal(e?.tipo === "RECOJO" ? "TIENDA_FISICA" : "WHATSAPP");
    setTipoCliente("TRADICIONAL");
    setVendVenta(anticipo.vendedor.id ?? "");
    setModo("CONTRA");
    setLibre([]);
    setQProd("");
    setError("");
    setGuardando(false);
  }, [id]);

  // Precio del día (regla DEL_DIA) o catálogo para LIBRE.
  const necesitaHoy =
    !!anticipo && anticipo.tipo !== "LIBRE" && anticipo.reglas.precio === "DEL_DIA";
  const hoyQ = useQuery({
    queryKey: ["anticipos", "precio-hoy", id],
    enabled: necesitaHoy,
    queryFn: async () => {
      const out: Record<string, number> = {};
      if (!anticipo) return out;
      for (const l of anticipo.lineas) {
        const r = await buscarCatalogo({
          tienda_id: anticipo.store_id,
          q: l.sku || l.nombre,
          limit: 20,
        });
        const hit = r.find((x) => x.productVariantId === l.variante_id);
        if (hit) out[l.variante_id] = Number(hit.unitPrice) || 0;
      }
      return out;
    },
  });
  const qProdD = useDebounced(qProd.trim());
  const catQ = useQuery({
    queryKey: ["anticipos", "catalogo-conv", anticipo?.store_id, anticipo?.almacen?.id, qProdD],
    queryFn: () =>
      buscarCatalogo({
        tienda_id: anticipo?.store_id ?? "",
        q: qProdD || undefined,
        almacen_id: anticipo?.almacen?.id || undefined,
        limit: 30,
      }),
    enabled: !!anticipo && anticipo.tipo === "LIBRE" && qProdD.length >= 1,
  });

  const lineas: LineaVenta[] = useMemo(() => {
    if (!anticipo) return [];
    if (anticipo.tipo === "LIBRE") return libre;
    return anticipo.lineas.map((l) => ({
      variante_id: l.variante_id,
      nombre: l.nombre,
      variante: l.variante_texto,
      cantidad: l.cantidad,
      precio: necesitaHoy ? (hoyQ.data?.[l.variante_id] ?? l.precio_unitario) : l.precio_unitario,
      stock: Number.POSITIVE_INFINITY,
    }));
  }, [anticipo, libre, necesitaHoy, hoyQ.data]);

  if (!anticipo) return null;
  const a = anticipo;
  const productos = round2(lineas.reduce((s, l) => s + l.cantidad * l.precio, 0));
  const costoEnvio = entregaTipo === "RECOJO" ? 0 : Math.max(0, Number(envio) || 0);
  const total = round2(productos + costoEnvio);
  const abonado = a.avance.abonado;
  const aplica = Math.min(abonado, total);
  const saldo = round2(Math.max(0, total - abonado));
  const favor = round2(Math.max(0, abonado - total));
  const nAprob = a.abonos.filter((x) => x.estado === "APROBADO").length;
  const tipoPago =
    saldo === 0
      ? "Pagado con anticipos"
      : modo === "CONTRA"
        ? `Anticipos ${money(aplica)} · saldo ${money(saldo)} contra entrega`
        : `Anticipos ${money(aplica)} · saldo ${money(saldo)} pagado ahora`;
  const deptos = quotationDepartments;
  const provincias = deptos.find((d) => d.name === dep)?.provinces ?? [];
  const distritos = provincias.find((p) => p.name === prov)?.districts ?? [];
  const zona =
    entregaTipo === "RECOJO"
      ? "LIMA"
      : dep
        ? quotationSalesRegion({ department: dep, province: prov || dep }) === "LIMA"
          ? "LIMA"
          : "PROVINCIAS"
        : "—";
  const comps = a.comprobantes
    .filter((c) => c.tipo !== "NOTA_CREDITO" && c.tipo !== "CONSTANCIA")
    .map((c) => c.codigo);
  const cambiaVend = !!vendVenta && vendVenta !== a.vendedor.id;
  const nombreVend = (vid: string) =>
    vendedorasQ.data?.find((v) => v.id === vid)?.nombre ||
    (vid === a.vendedor.id ? a.vendedor.nombre : "") ||
    "—";

  function agregar(p: CatalogoItem) {
    setLibre((ls) => {
      const i = ls.findIndex((l) => l.variante_id === p.productVariantId);
      if (i >= 0)
        return ls.map((l, j) =>
          j === i ? { ...l, cantidad: Math.min(l.stock, l.cantidad + 1) } : l,
        );
      return [
        ...ls,
        {
          variante_id: p.productVariantId,
          nombre: p.name,
          variante: p.variant,
          cantidad: 1,
          precio: Number(p.unitPrice) || 0,
          stock: Number(p.stockAvailable) || 0,
        },
      ];
    });
    setQProd("");
  }

  async function crear() {
    if (enviando.current) return;
    if (entregaTipo === "DELIVERY" && (!dir.trim() || !dep))
      return setError("Completa dirección y departamento");
    if (entregaTipo === "DELIVERY" && !dist) return setError("Completa el distrito");
    if (!lineas.length) return setError("Elige los productos que se lleva el cliente.");
    enviando.current = true;
    setGuardando(true);
    setError("");
    const body: ConvertirInput = {
      usuario_nombre: usuario,
      ...(cambiaVend
        ? { vendedor_venta_id: vendVenta, vendedor_venta_nombre: nombreVend(vendVenta) }
        : {}),
      entrega:
        entregaTipo === "RECOJO"
          ? { tipo: "RECOJO" }
          : {
              tipo: "DELIVERY",
              direccion: dir.trim(),
              departamento: dep,
              provincia: prov || undefined,
              distrito: dist,
              referencia: ref.trim() || undefined,
            },
      ...(courier.trim() && entregaTipo === "DELIVERY" ? { courier: courier.trim() } : {}),
      costo_envio: costoEnvio,
      canal_venta: canal,
      tipo_cliente: tipoCliente,
      ...(saldo > 0
        ? { modo_saldo: modo, ...(modo === "AHORA" ? { metodo_saldo: metodoSaldo } : {}) }
        : {}),
      ...(a.tipo === "LIBRE"
        ? {
            lineas_libre: libre.map((l) => ({
              variante_id: l.variante_id,
              cantidad: l.cantidad,
              precio_unitario: round2(l.precio),
            })),
          }
        : {}),
    };
    try {
      const r = await convertirAnticipo(a.id, body);
      onConvertido(r, a);
    } catch (e) {
      setError(anticipoError(e));
    } finally {
      enviando.current = false;
      setGuardando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !guardando && onClose()}>
      <DialogContent className="flex max-h-[94vh] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-5xl">
        <div className="border-b px-6 py-4">
          <DialogHeader>
            <DialogTitle>Convertir {a.codigo} en venta</DialogTitle>
            <DialogDescription>
              Se crea la orden en Ventas › Pendientes con lo abonado como pago. Revisa y completa lo
              que falte.
            </DialogDescription>
          </DialogHeader>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
            <div className="min-w-0 space-y-4">
              {!a.avance.completa && (
                <Nota tone="warn">
                  Aún no llega a la meta: faltan <b>{money(a.avance.saldo)}</b>. Puedes convertir
                  igual y cobrar la diferencia.
                </Nota>
              )}
              {a.stock_aviso && <Nota tone="danger">{a.stock_aviso}</Nota>}
              {a.compra_confirmada && (
                <Nota tone="ok">Datos completados por el cliente desde su link.</Nota>
              )}
              {a.tipo === "LIBRE" && (
                <Caja
                  titulo={
                    <span className="inline-flex items-center gap-2">
                      <Package className="h-4 w-4 text-primary" /> ¿Qué se lleva?
                    </span>
                  }
                >
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      className={`${fieldCls} pl-9`}
                      placeholder="Buscar producto por nombre o SKU"
                      value={qProd}
                      onChange={(e) => setQProd(e.target.value)}
                      aria-label="Buscar producto para la venta"
                    />
                  </div>
                  {qProdD && (
                    <div className="mt-2 max-h-52 overflow-y-auto rounded-lg border">
                      {catQ.isLoading ? (
                        <p className="p-3 text-xs text-muted-foreground">Buscando…</p>
                      ) : catQ.data?.length ? (
                        catQ.data.map((p) => (
                          <button
                            key={p.productVariantId}
                            type="button"
                            disabled={(Number(p.stockAvailable) || 0) < 1}
                            onClick={() => agregar(p)}
                            className="flex w-full items-center justify-between gap-2 border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted disabled:opacity-50"
                          >
                            <span className="min-w-0 truncate">
                              {p.name}{" "}
                              <span className="text-xs text-muted-foreground">{p.variant}</span>
                            </span>
                            <span className="shrink-0 text-xs">
                              {Number(p.stockAvailable) || 0} und · <b>{money(p.unitPrice)}</b>
                            </span>
                          </button>
                        ))
                      ) : (
                        <p className="p-3 text-xs text-muted-foreground">Sin resultados</p>
                      )}
                    </div>
                  )}
                  <div className="mt-2 space-y-2">
                    {libre.map((l, i) => (
                      <div
                        key={l.variante_id}
                        className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"
                      >
                        <span className="min-w-0 flex-1 truncate">
                          {l.nombre}{" "}
                          <span className="text-xs text-muted-foreground">{l.variante}</span>
                        </span>
                        <Paso
                          value={l.cantidad}
                          min={1}
                          max={Math.max(1, l.stock)}
                          onChange={(v) =>
                            setLibre((ls) =>
                              ls.map((x, j) => (j === i ? { ...x, cantidad: v } : x)),
                            )
                          }
                        />
                        <span className="w-20 text-right font-semibold tabular-nums">
                          {money(l.cantidad * l.precio)}
                        </span>
                        <button
                          type="button"
                          className="rounded p-1 text-muted-foreground hover:text-red-600"
                          onClick={() => setLibre((ls) => ls.filter((_, j) => j !== i))}
                          aria-label="Quitar"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </Caja>
              )}
              <Caja
                titulo={
                  <span className="inline-flex items-center gap-2">
                    <Truck className="h-4 w-4 text-primary" /> Entrega
                  </span>
                }
              >
                <Segmentado<"DELIVERY" | "RECOJO">
                  value={entregaTipo}
                  onChange={(v) => {
                    setEntregaTipo(v);
                    if (v === "RECOJO") setCanal("TIENDA_FISICA");
                  }}
                  options={[
                    { value: "DELIVERY", label: "Envío" },
                    { value: "RECOJO", label: "Recojo en tienda" },
                  ]}
                />
                {entregaTipo === "DELIVERY" ? (
                  <div className="mt-3 space-y-3">
                    <Campo label="Dirección *">
                      <input
                        className={fieldCls}
                        value={dir}
                        maxLength={300}
                        onChange={(e) => setDir(e.target.value)}
                        aria-label="Dirección"
                      />
                    </Campo>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Campo label="Departamento *">
                        <select
                          className={fieldCls}
                          value={dep}
                          onChange={(e) => {
                            setDep(e.target.value);
                            setProv("");
                            setDist("");
                          }}
                          aria-label="Departamento"
                        >
                          <option value="">—</option>
                          {!deptos.some((d) => d.name === dep) && dep && (
                            <option value={dep}>{dep}</option>
                          )}
                          {deptos.map((d) => (
                            <option key={d.name}>{d.name}</option>
                          ))}
                        </select>
                      </Campo>
                      <Campo label="Provincia">
                        <select
                          className={fieldCls}
                          value={prov}
                          onChange={(e) => {
                            setProv(e.target.value);
                            setDist("");
                          }}
                          aria-label="Provincia"
                          disabled={!dep}
                        >
                          <option value="">—</option>
                          {!provincias.some((p) => p.name === prov) && prov && (
                            <option value={prov}>{prov}</option>
                          )}
                          {provincias.map((p) => (
                            <option key={p.name}>{p.name}</option>
                          ))}
                        </select>
                      </Campo>
                      <Campo label="Distrito *">
                        {distritos.length ? (
                          <select
                            className={fieldCls}
                            value={dist}
                            onChange={(e) => setDist(e.target.value)}
                            aria-label="Distrito"
                          >
                            <option value="">—</option>
                            {!distritos.includes(dist) && dist && (
                              <option value={dist}>{dist}</option>
                            )}
                            {distritos.map((d) => (
                              <option key={d}>{d}</option>
                            ))}
                          </select>
                        ) : (
                          <input
                            className={fieldCls}
                            value={dist}
                            onChange={(e) => setDist(e.target.value)}
                            aria-label="Distrito"
                          />
                        )}
                      </Campo>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Campo label="Referencia">
                        <input
                          className={fieldCls}
                          value={ref}
                          maxLength={200}
                          onChange={(e) => setRef(e.target.value)}
                          aria-label="Referencia"
                        />
                      </Campo>
                      <Campo label="Courier">
                        <input
                          className={fieldCls}
                          value={courier}
                          maxLength={80}
                          placeholder="Ej: motorizado propio"
                          onChange={(e) => setCourier(e.target.value)}
                          aria-label="Courier"
                        />
                      </Campo>
                      <Campo label="Costo de envío (S/)">
                        <input
                          className={fieldCls}
                          type="number"
                          min={0}
                          step="0.1"
                          value={envio}
                          onChange={(e) => setEnvio(e.target.value)}
                          aria-label="Costo de envío"
                        />
                      </Campo>
                    </div>
                    <Campo label="Zona" className="max-w-48">
                      <input
                        className={fieldCls}
                        readOnly
                        disabled
                        value={zona}
                        aria-label="Zona"
                      />
                    </Campo>
                  </div>
                ) : (
                  <Nota tone="info" className="mt-3">
                    Se entrega en tienda{a.almacen?.nombre ? ` (${a.almacen.nombre})` : ""}. Puedes
                    cobrar el saldo desde el POS.
                  </Nota>
                )}
              </Caja>
              <Caja>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Campo label="Canal de venta">
                    <select
                      className={fieldCls}
                      value={canal}
                      onChange={(e) => setCanal(e.target.value)}
                      aria-label="Canal de venta"
                    >
                      {CANALES.map((c) => (
                        <option key={c.v} value={c.v}>
                          {c.t}
                        </option>
                      ))}
                    </select>
                  </Campo>
                  <Campo label="Canal de cierre">
                    <input className={fieldCls} readOnly disabled value="Anticipo · POWIP Link" />
                  </Campo>
                  <Campo label="Tipo de cliente">
                    <select
                      className={fieldCls}
                      value={tipoCliente}
                      onChange={(e) =>
                        setTipoCliente(e.target.value as "TRADICIONAL" | "MAYORISTA")
                      }
                      aria-label="Tipo de cliente"
                    >
                      <option value="TRADICIONAL">TRADICIONAL</option>
                      <option value="MAYORISTA">MAYORISTA</option>
                    </select>
                  </Campo>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Campo label="Vendedora de la venta (comisión)">
                    <select
                      className={fieldCls}
                      value={vendVenta}
                      disabled={!a.puede.reasignar_venta && !acceso.data?.es_admin}
                      onChange={(e) => setVendVenta(e.target.value)}
                      aria-label="Vendedora de la venta"
                    >
                      {!vendedorasQ.data?.some((v) => v.id === vendVenta) && vendVenta && (
                        <option value={vendVenta}>{nombreVend(vendVenta)}</option>
                      )}
                      {vendedorasQ.data?.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.nombre}
                        </option>
                      ))}
                    </select>
                  </Campo>
                  <Campo label="Convertido por">
                    <input className={fieldCls} readOnly disabled value={usuario} />
                  </Campo>
                </div>
                {cambiaVend ? (
                  <Nota tone="warn" className="mt-3">
                    Cambiaste la vendedora (era {a.vendedor.nombre}). Queda en el historial.
                  </Nota>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">
                    La orden y su comisión (Equipo › Cuotas y comisiones) van a{" "}
                    {nombreVend(vendVenta)}.
                  </p>
                )}
              </Caja>
            </div>

            <div className="min-w-0 space-y-4">
              <Caja
                titulo={
                  <span className="inline-flex items-center gap-2">
                    <Receipt className="h-4 w-4 text-primary" /> Resumen
                  </span>
                }
              >
                <div className="space-y-1.5 text-sm">
                  {lineas.length ? (
                    lineas.map((l) => (
                      <div key={l.variante_id} className="flex justify-between gap-2">
                        <span className="min-w-0 truncate">
                          {l.cantidad} × {l.nombre}{" "}
                          <span className="text-muted-foreground">{l.variante}</span>
                        </span>
                        <span className="tabular-nums">{money(l.cantidad * l.precio)}</span>
                      </div>
                    ))
                  ) : (
                    <p className="text-muted-foreground">Elige los productos</p>
                  )}
                  {a.tipo !== "LIBRE" && (
                    <p
                      className={
                        a.reglas.precio === "CONGELADO"
                          ? "text-xs text-emerald-700"
                          : "text-xs text-amber-700"
                      }
                    >
                      {a.reglas.precio === "CONGELADO"
                        ? "Precio congelado del anticipo"
                        : hoyQ.isLoading
                          ? "Consultando precio del día…"
                          : "Precio del día (regla de la tienda)"}
                    </p>
                  )}
                  <div className="flex justify-between">
                    <span>Envío</span>
                    <span className="tabular-nums">{money(costoEnvio)}</span>
                  </div>
                  <div className="flex justify-between font-semibold">
                    <span>Total</span>
                    <span className="tabular-nums">{money(total)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700">
                    <span>− Anticipos aplicados ({nAprob})</span>
                    <span className="tabular-nums">−{money(aplica)}</span>
                  </div>
                  <div className="flex justify-between border-t pt-2 text-base font-bold">
                    <span>Saldo a cobrar</span>
                    <span className="tabular-nums" data-testid="saldo-cobrar">
                      {money(saldo)}
                    </span>
                  </div>
                </div>
                {saldo > 0 && (
                  <div className="mt-3 space-y-2">
                    <Segmentado<"CONTRA" | "AHORA">
                      value={modo}
                      onChange={setModo}
                      options={[
                        { value: "CONTRA", label: "Contra entrega" },
                        { value: "AHORA", label: "Lo paga ahora" },
                      ]}
                    />
                    {modo === "AHORA" && (
                      <select
                        className={fieldCls}
                        value={metodoSaldo}
                        onChange={(e) => setMetodoSaldo(e.target.value as MetodoAbono)}
                        aria-label="Método del saldo"
                      >
                        {METODOS_TIENDA.map((m) => (
                          <option key={m} value={m}>
                            {METODO_LABEL[m]}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}
                {favor > 0 && (
                  <Nota tone="info" className="mt-3">
                    Sobran {money(favor)}: quedan como saldo a favor del cliente.
                  </Nota>
                )}
                <div className="mt-3 space-y-1 text-xs">
                  <Kv k="Tipo de pago" v={tipoPago} />
                  <Kv k="Moneda" v="PEN" />
                </div>
              </Caja>
              <Nota tone="info">
                {a.reglas.comprobante === "ELECTRONICO" ? (
                  <>
                    El comprobante final (
                    {a.cliente.tipo_comprobante === "FACTURA" ? "factura" : "boleta"}) se emite al
                    despachar y <b>descuenta los anticipos</b>: {comps.join(", ") || "—"}.
                  </>
                ) : (
                  "Las constancias de abono se reemplazan por el comprobante electrónico de la venta completa al despachar."
                )}
              </Nota>
              <Nota tone="info">El historial y los comentarios del anticipo pasan a la orden.</Nota>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t px-6 py-3">
          {error && (
            <p className="mr-auto text-sm font-medium text-red-600" role="alert">
              {error}
            </p>
          )}
          <button type="button" className={btnOutline} onClick={onClose} disabled={guardando}>
            Cancelar
          </button>
          <button
            type="button"
            className={btnPrimary}
            onClick={crear}
            disabled={guardando || !lineas.length}
          >
            {guardando ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}{" "}
            Crear orden
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
