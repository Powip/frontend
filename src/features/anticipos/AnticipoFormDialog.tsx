"use client";

import { useQuery } from "@tanstack/react-query";
import { Loader2, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  type AnticipoDetalle,
  type AnticipoTipo,
  anticipoError,
  buscarCatalogo,
  buscarClientes,
  type CatalogoItem,
  type ClienteBusqueda,
  type CrearAnticipoInput,
  crearAnticipo,
  editarAnticipo,
  type Frecuencia,
  getAlmacenes,
  getReglas,
  getVendedoras,
  type MetodoAbono,
  type ReglasAnticipo,
} from "@/services/anticiposService";
import {
  ANTICIPOS_KEYS,
  Avatar,
  btnOutline,
  btnPrimary,
  Caja,
  Campo,
  fieldCls,
  Nota,
  Paso,
  Segmentado,
  useAnticiposAcceso,
  useNombreUsuario,
} from "./AnticiposUi";
import {
  calcCuotas,
  cronogramaPrevio,
  FREC_DIAS,
  FREC_LABEL,
  fecha,
  fechaLimiteSugerida,
  isoDia,
  METODO_LABEL,
  METODOS_TIENDA,
  money,
  nuevaClave,
  planTexto,
  reglaTexto,
  round2,
  TIPO_AYUDA,
  TIPO_LABEL,
  telefonoBonito,
} from "./anticiposFormat";

interface Linea {
  variante_id: string;
  nombre: string;
  variante: string | null;
  sku: string | null;
  cantidad: number;
  precio: number;
  precio_catalogo: number;
  stock: number;
  llega_en: string;
}

export interface FormResultado {
  anticipo: AnticipoDetalle;
  enviarWhatsapp: boolean;
}

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function AnticipoFormDialog({
  open,
  storeId,
  tiendaNombre,
  editar,
  onClose,
  onGuardado,
}: {
  open: boolean;
  storeId: string;
  tiendaNombre?: string | null;
  editar?: AnticipoDetalle | null;
  onClose: () => void;
  onGuardado: (r: FormResultado) => void;
}) {
  const acceso = useAnticiposAcceso();
  const usuario = useNombreUsuario();
  const esAdmin = !!acceso.data?.es_admin;
  const tienda = editar?.store_id || storeId;

  const reglasQ = useQuery({
    queryKey: ANTICIPOS_KEYS.reglas(tienda),
    queryFn: () => getReglas(tienda),
    enabled: open && !!tienda && !editar,
  });
  const reglas: ReglasAnticipo | undefined = editar?.reglas ?? reglasQ.data?.reglas;
  const vendedorasQ = useQuery({
    queryKey: ANTICIPOS_KEYS.vendedoras(),
    queryFn: getVendedoras,
    enabled: open,
  });
  const almacenesQ = useQuery({
    queryKey: ANTICIPOS_KEYS.almacenes(tienda),
    queryFn: () => getAlmacenes(tienda),
    enabled: open && !!tienda,
  });

  // ---- Estado del formulario ----
  const [clienteId, setClienteId] = useState<string | undefined>();
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [doc, setDoc] = useState("");
  const [vendedorId, setVendedorId] = useState("");
  const [tipo, setTipo] = useState<AnticipoTipo>("PRODUCTO");
  const [almacenId, setAlmacenId] = useState("");
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [metaLibre, setMetaLibre] = useState("");
  const [frecuencia, setFrecuencia] = useState<Frecuencia>("SEMANAL");
  const [nCuotas, setNCuotas] = useState(4);
  const [fechaLimite, setFechaLimite] = useState("");
  const [fechaTocada, setFechaTocada] = useState(false);
  const [primer, setPrimer] = useState(false);
  const [primerMonto, setPrimerMonto] = useState("");
  const [primerMetodo, setPrimerMetodo] = useState<MetodoAbono>("EFECTIVO");
  const [primerOp, setPrimerOp] = useState("");
  const [nota, setNota] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const enviando = useRef(false);
  const clave = useRef(nuevaClave());

  // Carga inicial (crear o editar)
  useEffect(() => {
    if (!open) return;
    clave.current = nuevaClave();
    setError("");
    setGuardando(false);
    if (editar) {
      setClienteId(editar.cliente.id ?? undefined);
      setNombre(editar.cliente.nombre);
      setTelefono(editar.cliente.telefono);
      setDoc(editar.cliente.doc ?? "");
      setVendedorId(editar.vendedor.id ?? "");
      setTipo(editar.tipo);
      setAlmacenId(editar.almacen?.id ?? "");
      setLineas(
        editar.lineas.map((l) => ({
          variante_id: l.variante_id,
          nombre: l.nombre,
          variante: l.variante_texto,
          sku: l.sku,
          cantidad: l.cantidad,
          precio: l.precio_unitario,
          precio_catalogo: l.precio_catalogo_al_crear ?? l.precio_unitario,
          stock: Number.POSITIVE_INFINITY,
          llega_en: l.llega_en ? l.llega_en.slice(0, 10) : "",
        })),
      );
      setMetaLibre(editar.meta_libre != null ? String(editar.meta_libre) : "");
      setFrecuencia(editar.frecuencia);
      setNCuotas(editar.n_cuotas ?? 4);
      setFechaLimite(editar.fecha_limite.slice(0, 10));
      setFechaTocada(true);
      setPrimer(false);
      setNota(editar.nota_interna ?? "");
    } else {
      setClienteId(undefined);
      setNombre("");
      setTelefono("");
      setDoc("");
      setVendedorId(acceso.data?.usuario_id ?? "");
      setTipo("PRODUCTO");
      setAlmacenId("");
      setLineas([]);
      setMetaLibre("");
      setFrecuencia("SEMANAL");
      setNCuotas(4);
      setFechaLimite("");
      setFechaTocada(false);
      setPrimer(false);
      setPrimerMonto("");
      setPrimerMetodo("EFECTIVO");
      setPrimerOp("");
      setNota("");
    }
  }, [open, editar, acceso.data?.usuario_id]);

  useEffect(() => {
    if (open && !almacenId && tipo === "PRODUCTO" && almacenesQ.data?.length)
      setAlmacenId(almacenesQ.data[0].id);
  }, [open, almacenId, tipo, almacenesQ.data]);

  // ---- Cálculos ----
  const meta = useMemo(
    () =>
      tipo === "LIBRE"
        ? round2(Number(metaLibre) || 0)
        : round2(lineas.reduce((s, l) => s + l.cantidad * (Number(l.precio) || 0), 0)),
    [tipo, metaLibre, lineas],
  );
  const plazoMax = reglas?.plazo_max_dias ?? 120;
  const esLibreFrec = frecuencia === "LIBRE";
  const cuotas = esLibreFrec ? [] : calcCuotas(meta, nCuotas);
  const cuota = cuotas[0] ?? null;
  const base = editar ? new Date(editar.created_at) : new Date();
  useEffect(() => {
    if (!open || fechaTocada) return;
    setFechaLimite(isoDia(fechaLimiteSugerida(tipo, frecuencia, nCuotas, plazoMax)));
  }, [open, fechaTocada, tipo, frecuencia, nCuotas, plazoMax]);
  const crono = cronogramaPrevio(frecuencia, nCuotas, meta, base);
  const rt = reglas ? reglaTexto(reglas) : null;
  const docLimpio = doc.replace(/\D/g, "");
  const esFactura = docLimpio.length === 11;
  const vendedoraNombre =
    vendedorasQ.data?.find((v) => v.id === vendedorId)?.nombre ||
    (vendedorId === acceso.data?.usuario_id ? usuario : editar?.vendedor.nombre || "");

  // ---- Búsquedas ----
  const [qCliente, setQCliente] = useState("");
  const qClienteD = useDebounced(qCliente.trim());
  const clientesQ = useQuery({
    queryKey: ["anticipos", "buscar-clientes", tienda, qClienteD],
    queryFn: () => buscarClientes(tienda, qClienteD),
    enabled: open && qClienteD.length >= 2,
  });
  const [qProd, setQProd] = useState("");
  const qProdD = useDebounced(qProd.trim());
  const catalogoQ = useQuery({
    queryKey: ["anticipos", "catalogo", tienda, tipo === "PRODUCTO" ? almacenId : "", qProdD],
    queryFn: () =>
      buscarCatalogo({
        tienda_id: tienda,
        q: qProdD || undefined,
        almacen_id: tipo === "PRODUCTO" ? almacenId || undefined : undefined,
        limit: 30,
      }),
    enabled: open && tipo !== "LIBRE" && (tipo !== "PRODUCTO" || !!almacenId) && qProdD.length >= 1,
  });

  function elegirCliente(c: ClienteBusqueda) {
    setClienteId(c.id);
    setNombre(c.name);
    setTelefono((c.phone || "").replace(/\D/g, "").replace(/^51(?=\d{9}$)/, ""));
    if (c.documentNumber) setDoc(c.documentNumber);
    setQCliente("");
  }
  function agregar(p: CatalogoItem) {
    setLineas((ls) => {
      const i = ls.findIndex((l) => l.variante_id === p.productVariantId);
      if (i >= 0)
        return ls.map((l, j) => (j === i ? { ...l, cantidad: Math.min(999, l.cantidad + 1) } : l));
      return [
        ...ls,
        {
          variante_id: p.productVariantId,
          nombre: p.name,
          variante: p.variant || null,
          sku: p.sku,
          cantidad: 1,
          precio: Number(p.unitPrice) || 0,
          precio_catalogo: Number(p.unitPrice) || 0,
          stock: tipo === "PRODUCTO" ? Number(p.stockAvailable) || 0 : Number.POSITIVE_INFINITY,
          llega_en: "",
        },
      ];
    });
    setQProd("");
  }

  // ---- Guardar ----
  function faltantes() {
    const f: string[] = [];
    if (nombre.trim().length < 2) f.push("nombre");
    if (telefono.replace(/\D/g, "").replace(/^51(?=\d{9}$)/, "").length !== 9)
      f.push("teléfono de 9 dígitos");
    if (tipo !== "LIBRE" && !lineas.length) f.push("al menos un producto");
    if (tipo === "LIBRE" && !(meta > 0)) f.push("monto meta");
    if (!editar && primer && !(Number(primerMonto) > 0)) f.push("monto del primer abono");
    return f;
  }
  async function guardar(enviarWhatsapp: boolean) {
    if (enviando.current) return;
    const f = faltantes();
    if (f.length) return setError(`Falta: ${f.join(", ")}`);
    if (docLimpio && docLimpio.length !== 8 && docLimpio.length !== 11)
      return setError("El DNI tiene 8 dígitos y el RUC 11.");
    if (tipo === "PRODUCTO" && !almacenId) return setError("Elige el almacén.");
    if (editar && meta + 0.001 < editar.avance.abonado)
      return setError(
        `La nueva meta (${money(meta)}) no puede ser menor a lo ya abonado (${money(editar.avance.abonado)})`,
      );
    enviando.current = true;
    setGuardando(true);
    setError("");
    const body: CrearAnticipoInput = {
      tienda_id: tienda,
      vendedor_id: vendedorId || acceso.data?.usuario_id || "",
      vendedor_nombre: vendedoraNombre || undefined,
      registrado_por_nombre: usuario,
      cliente: {
        nombre: nombre.trim(),
        telefono: telefono.replace(/\D/g, ""),
        ...(docLimpio ? { doc: docLimpio } : {}),
        ...(clienteId ? { cliente_id: clienteId } : {}),
      },
      tipo,
      ...(tipo === "PRODUCTO" && almacenId ? { almacen_id: almacenId } : {}),
      ...(tipo !== "LIBRE"
        ? {
            lineas: lineas.map((l) => ({
              variante_id: l.variante_id,
              cantidad: l.cantidad,
              precio_unitario: round2(Number(l.precio) || 0),
              ...(tipo === "PREVENTA" && l.llega_en ? { llega_en: l.llega_en } : {}),
            })),
          }
        : { meta_libre: meta }),
      frecuencia,
      ...(esLibreFrec ? {} : { n_cuotas: nCuotas }),
      ...(fechaLimite ? { fecha_limite: fechaLimite } : {}),
      ...(nota.trim() ? { nota_interna: nota.trim() } : {}),
    };
    try {
      let r: AnticipoDetalle;
      if (editar) {
        const { tienda_id: _t, tipo: _tp, registrado_por_nombre: _r, ...resto } = body;
        r = await editarAnticipo(editar.id, {
          ...resto,
          nota_interna: nota.trim(),
          registrado_por_nombre: usuario,
        });
      } else {
        r = await crearAnticipo({
          ...body,
          ...(primer
            ? {
                primer_abono: {
                  monto: round2(Number(primerMonto)),
                  metodo: primerMetodo,
                  ...(primerOp.trim() ? { n_operacion: primerOp.trim() } : {}),
                },
              }
            : {}),
          idempotency_key: clave.current,
        });
      }
      onGuardado({ anticipo: r, enviarWhatsapp });
    } catch (e) {
      setError(anticipoError(e));
    } finally {
      enviando.current = false;
      setGuardando(false);
    }
  }

  if (!open) return null;
  const almacenNombre = almacenesQ.data?.find((a) => a.id === almacenId)?.name;
  return (
    <Dialog open onOpenChange={(o) => !o && !guardando && onClose()}>
      <DialogContent className="max-h-[94vh] overflow-y-auto rounded-2xl p-0 sm:max-w-6xl">
        <div className="sticky top-0 z-10 border-b bg-background px-6 py-4">
          <DialogHeader>
            <DialogTitle>
              {editar ? `Editar anticipo · ${editar.codigo}` : "Nuevo anticipo"}
            </DialogTitle>
            <DialogDescription>
              Cliente, qué quiere comprar y cómo va a abonar. El cliente sigue su avance y abona
              desde su link.
            </DialogDescription>
          </DialogHeader>
        </div>
        <div className="grid gap-4 px-6 pb-2 lg:grid-cols-[1.35fr_1fr]">
          <div className="min-w-0 space-y-4">
            {/* Cliente */}
            <Caja titulo="Cliente">
              <div className="relative mb-3">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  className={`${fieldCls} pl-9`}
                  placeholder="Buscar cliente existente por nombre o teléfono"
                  value={qCliente}
                  onChange={(e) => setQCliente(e.target.value)}
                  aria-label="Buscar cliente"
                />
                {qClienteD.length >= 2 && qCliente && (
                  <div className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border bg-popover shadow-lg">
                    {clientesQ.isLoading ? (
                      <p className="p-3 text-xs text-muted-foreground">Buscando…</p>
                    ) : clientesQ.data?.length ? (
                      clientesQ.data.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                          onClick={() => elegirCliente(c)}
                        >
                          <Avatar nombre={c.name} />
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{c.name}</span>
                            <span className="block text-xs text-muted-foreground">
                              {telefonoBonito(c.phone)}
                              {c.documentNumber ? ` · ${c.documentNumber}` : ""}
                            </span>
                          </span>
                        </button>
                      ))
                    ) : (
                      <p className="p-3 text-xs text-muted-foreground">Sin resultados</p>
                    )}
                  </div>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo label="Nombre completo *">
                  <input
                    className={fieldCls}
                    placeholder="Ej: María Quispe"
                    value={nombre}
                    maxLength={160}
                    onChange={(e) => setNombre(e.target.value)}
                    aria-label="Nombre completo"
                  />
                </Campo>
                <Campo label="Teléfono *">
                  <div className="flex gap-2">
                    <select
                      className={cn(fieldCls, "w-32 shrink-0")}
                      aria-label="País"
                      defaultValue="51"
                    >
                      <option value="51">Perú (+51)</option>
                    </select>
                    <input
                      className={cn(fieldCls, "min-w-0 flex-1")}
                      placeholder="987 654 321"
                      inputMode="numeric"
                      value={telefono}
                      onChange={(e) => setTelefono(e.target.value)}
                      aria-label="Teléfono"
                    />
                  </div>
                </Campo>
                <Campo label="Vendedora *">
                  <select
                    className={fieldCls}
                    value={vendedorId}
                    disabled={!esAdmin && !(editar?.puede.cambiar_vendedora ?? false)}
                    onChange={(e) => setVendedorId(e.target.value)}
                    aria-label="Vendedora"
                  >
                    {!vendedorasQ.data?.some((v) => v.id === vendedorId) && vendedorId && (
                      <option value={vendedorId}>{vendedoraNombre || usuario}</option>
                    )}
                    {vendedorasQ.data?.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.nombre}
                        {v.id === acceso.data?.usuario_id ? " (tú)" : ""}
                      </option>
                    ))}
                  </select>
                </Campo>
                <Campo label="Registrado por">
                  <input
                    className={fieldCls}
                    readOnly
                    disabled
                    value={
                      editar
                        ? editar.creado_por.nombre || "—"
                        : `${usuario} · ${acceso.data?.rol ?? ""}`
                    }
                    aria-label="Registrado por"
                  />
                </Campo>
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">
                {esAdmin
                  ? "La venta y la comisión se atribuyen a la vendedora al convertir."
                  : "Como asesora, el anticipo queda a tu nombre."}
              </p>
              <Campo
                className="mt-3"
                label={
                  <>
                    DNI o RUC{" "}
                    <span className="font-normal">
                      (para sus comprobantes; si no lo pones, el cliente lo completa en su link)
                    </span>
                  </>
                }
              >
                <input
                  className={fieldCls}
                  placeholder="8 dígitos DNI · 11 dígitos RUC → factura"
                  inputMode="numeric"
                  maxLength={11}
                  value={doc}
                  onChange={(e) => setDoc(e.target.value.replace(/\D/g, ""))}
                  aria-label="DNI o RUC"
                />
              </Campo>
            </Caja>

            {/* Para qué abona */}
            <Caja titulo="¿Para qué abona?">
              <Segmentado<AnticipoTipo>
                value={tipo}
                disabled={!!editar}
                onChange={(t) => {
                  setTipo(t);
                  setLineas([]);
                }}
                options={(["PRODUCTO", "PREVENTA", "LIBRE"] as AnticipoTipo[]).map((t) => ({
                  value: t,
                  label: TIPO_LABEL[t],
                }))}
              />
              <p className="mt-2 text-xs text-muted-foreground">{TIPO_AYUDA[tipo]}</p>
              {tipo === "LIBRE" ? (
                <Campo className="mt-3 max-w-60" label="Monto meta (S/) *">
                  <input
                    className={fieldCls}
                    type="number"
                    min={1}
                    step="0.1"
                    value={metaLibre}
                    onChange={(e) => setMetaLibre(e.target.value)}
                    aria-label="Monto meta"
                  />
                </Campo>
              ) : (
                <div className="mt-3 space-y-3">
                  {tipo === "PRODUCTO" && (
                    <Campo label="Almacén *" className="max-w-sm">
                      <select
                        className={fieldCls}
                        value={almacenId}
                        onChange={(e) => setAlmacenId(e.target.value)}
                        aria-label="Almacén"
                      >
                        <option value="">Elige un almacén</option>
                        {almacenesQ.data?.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </Campo>
                  )}
                  <Campo label="Buscar producto por nombre o SKU">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <input
                        className={`${fieldCls} pl-9`}
                        placeholder="Buscar en tu catálogo…"
                        value={qProd}
                        onChange={(e) => setQProd(e.target.value)}
                        aria-label="Buscar producto"
                        disabled={tipo === "PRODUCTO" && !almacenId}
                      />
                    </div>
                  </Campo>
                  {qProdD && (
                    <div className="max-h-56 overflow-y-auto rounded-lg border">
                      {catalogoQ.isLoading ? (
                        <p className="p-3 text-xs text-muted-foreground">Buscando…</p>
                      ) : catalogoQ.data?.length ? (
                        catalogoQ.data.map((p) => {
                          const sinStock =
                            tipo === "PRODUCTO" && (Number(p.stockAvailable) || 0) < 1;
                          return (
                            <button
                              key={p.productVariantId}
                              type="button"
                              disabled={sinStock}
                              onClick={() => agregar(p)}
                              className="flex w-full items-center justify-between gap-2 border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <span className="min-w-0">
                                <span className="block truncate font-medium">{p.name}</span>
                                <span className="block truncate text-xs text-muted-foreground">
                                  {[p.variant, p.sku].filter(Boolean).join(" · ")}
                                </span>
                              </span>
                              <span className="flex shrink-0 items-center gap-2">
                                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">
                                  {tipo === "PRODUCTO"
                                    ? `${Number(p.stockAvailable) || 0} und`
                                    : "por llegar"}
                                </span>
                                <span className="font-semibold">{money(p.unitPrice)}</span>
                              </span>
                            </button>
                          );
                        })
                      ) : (
                        <p className="p-3 text-xs text-muted-foreground">Sin resultados</p>
                      )}
                    </div>
                  )}
                  {tipo === "PREVENTA" && (
                    <p className="text-[11px] text-muted-foreground">
                      Productos aún no tiene una marca de «preventa»: elige el producto y escribe su
                      fecha estimada de llegada.
                    </p>
                  )}
                  {lineas.length ? (
                    <div className="space-y-2">
                      {lineas.map((l, i) => (
                        <div
                          key={l.variante_id}
                          className="grid grid-cols-[minmax(0,1fr)_auto_7rem_5.5rem_auto] items-center gap-2 rounded-lg border px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">{l.nombre}</p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {[l.variante, l.sku].filter(Boolean).join(" · ")}
                            </p>
                            {tipo === "PREVENTA" && (
                              <label className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                                Llega aprox.
                                <input
                                  type="date"
                                  className="rounded border px-1 py-0.5 text-[11px]"
                                  value={l.llega_en}
                                  onChange={(e) =>
                                    setLineas((ls) =>
                                      ls.map((x, j) =>
                                        j === i ? { ...x, llega_en: e.target.value } : x,
                                      ),
                                    )
                                  }
                                  aria-label="Fecha de llegada"
                                />
                              </label>
                            )}
                          </div>
                          <Paso
                            value={l.cantidad}
                            min={1}
                            max={Math.min(
                              999,
                              Number.isFinite(l.stock) ? Math.max(1, l.stock) : 999,
                            )}
                            onChange={(v) =>
                              setLineas((ls) =>
                                ls.map((x, j) => (j === i ? { ...x, cantidad: v } : x)),
                              )
                            }
                          />
                          <input
                            className={`${fieldCls} px-2 text-right`}
                            type="number"
                            min={0}
                            step="0.1"
                            value={l.precio}
                            title="Precio del anticipo (puedes dar precio de preventa)"
                            aria-label="Precio del anticipo"
                            onChange={(e) =>
                              setLineas((ls) =>
                                ls.map((x, j) =>
                                  j === i ? { ...x, precio: Number(e.target.value) } : x,
                                ),
                              )
                            }
                          />
                          <span className="text-right text-sm font-semibold tabular-nums">
                            {money(l.cantidad * (Number(l.precio) || 0))}
                          </span>
                          <button
                            type="button"
                            className="rounded p-1 text-muted-foreground hover:bg-red-50 hover:text-red-600"
                            onClick={() => setLineas((ls) => ls.filter((_, j) => j !== i))}
                            aria-label="Quitar producto"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                      <p className="text-[11px] text-muted-foreground">
                        Precio del anticipo (puedes dar precio de preventa).
                      </p>
                    </div>
                  ) : (
                    <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                      Agrega un producto para comenzar.
                    </p>
                  )}
                </div>
              )}
            </Caja>

            {/* Plan */}
            <Caja titulo="Plan de abonos">
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo label="Frecuencia sugerida" className="sm:col-span-2">
                  <Segmentado<Frecuencia>
                    value={frecuencia}
                    onChange={setFrecuencia}
                    options={(["SEMANAL", "QUINCENAL", "MENSUAL", "LIBRE"] as Frecuencia[]).map(
                      (f) => ({
                        value: f,
                        label:
                          f === "LIBRE" ? FREC_LABEL[f] : `${FREC_LABEL[f]} · ${FREC_DIAS[f]} d`,
                      }),
                    )}
                  />
                </Campo>
                {!esLibreFrec && (
                  <>
                    <Campo label="N° de abonos">
                      <Paso value={nCuotas} min={2} max={24} onChange={setNCuotas} />
                    </Campo>
                    <Campo label="Cuota sugerida">
                      <input
                        className={fieldCls}
                        readOnly
                        disabled
                        value={cuota != null ? money(cuota) : "—"}
                        aria-label="Cuota sugerida"
                      />
                    </Campo>
                  </>
                )}
                <Campo label="Fecha límite">
                  <input
                    type="date"
                    className={fieldCls}
                    value={fechaLimite}
                    min={isoDia(new Date())}
                    max={isoDia(new Date(base.getTime() + plazoMax * 86_400_000))}
                    onChange={(e) => {
                      setFechaLimite(e.target.value);
                      setFechaTocada(true);
                    }}
                    aria-label="Fecha límite"
                  />
                </Campo>
              </div>
              {(esLibreFrec || tipo === "LIBRE") && reglas && (
                <p className="mt-2 text-xs text-muted-foreground">
                  El cliente abona cuando quiera (mínimo {money(reglas.abono_min)} por abono).
                </p>
              )}
              {reglas && (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Plazo máximo de la tienda: {reglas.plazo_max_dias} días.
                  {reglas.recordatorio
                    ? ` POWIP le recuerda por WhatsApp ${reglas.recordatorio_dias} día${reglas.recordatorio_dias === 1 ? "" : "s"} antes de cada abono.`
                    : ""}
                </p>
              )}
            </Caja>

            {!editar && (
              <Caja titulo="Primer abono (opcional, si paga hoy)">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={primer}
                    onChange={(e) => setPrimer(e.target.checked)}
                    className="h-4 w-4 accent-[#4C2FB5]"
                  />
                  Registrar el primer abono ahora
                </label>
                {primer && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <Campo label="Monto (S/) *">
                      <input
                        className={fieldCls}
                        type="number"
                        min={0}
                        step="0.1"
                        value={primerMonto}
                        onChange={(e) => setPrimerMonto(e.target.value)}
                        aria-label="Monto del primer abono"
                      />
                    </Campo>
                    <Campo label="Método">
                      <select
                        className={fieldCls}
                        value={primerMetodo}
                        onChange={(e) => setPrimerMetodo(e.target.value as MetodoAbono)}
                        aria-label="Método del primer abono"
                      >
                        {METODOS_TIENDA.map((m) => (
                          <option key={m} value={m}>
                            {METODO_LABEL[m]}
                          </option>
                        ))}
                      </select>
                    </Campo>
                    <Campo label="N° de operación" hint="Opcional en efectivo">
                      <input
                        className={fieldCls}
                        value={primerOp}
                        maxLength={40}
                        onChange={(e) => setPrimerOp(e.target.value)}
                        aria-label="N° de operación del primer abono"
                      />
                    </Campo>
                    <p className="text-[11px] text-muted-foreground sm:col-span-3">
                      Queda aprobado por quien lo registra y se emite su comprobante al guardar.
                    </p>
                  </div>
                )}
              </Caja>
            )}

            <Caja titulo="Nota interna (opcional)">
              <textarea
                className={`${fieldCls} min-h-16`}
                placeholder="Solo visible para tu equipo"
                maxLength={1000}
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                aria-label="Nota interna"
              />
            </Caja>
          </div>

          {/* Columna lateral */}
          <aside className="min-w-0 space-y-4 lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-4">
              <p className="text-xs text-muted-foreground">Meta del anticipo</p>
              <p
                className="font-montserrat text-3xl font-bold text-primary"
                data-testid="meta-preview"
              >
                {money(meta)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {planTexto(frecuencia, esLibreFrec ? null : nCuotas, cuota)}
                {fechaLimite ? ` · hasta ${fecha(`${fechaLimite}T12:00:00-05:00`, true)}` : ""}
              </p>
              {editar && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Ya abonado: {money(editar.avance.abonado)}
                </p>
              )}
            </div>
            {crono.length > 0 && (
              <Caja titulo="Cronograma sugerido">
                <div className="space-y-1 text-xs">
                  {crono.map((c) => (
                    <div key={c.numero} className="flex justify-between">
                      <span className="text-muted-foreground">
                        Abono {c.numero} · {fecha(c.fecha)}
                      </span>
                      <span className="font-medium tabular-nums">{money(c.monto)}</span>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Es una guía: el cliente puede abonar más o antes.
                </p>
              </Caja>
            )}
            {reglas && (
              <Caja titulo="Comprobante de cada abono">
                {reglas.comprobante === "ELECTRONICO" ? (
                  <>
                    <p className="text-xs">
                      {esFactura ? "Factura" : "Boleta"} electrónica de anticipo (serie{" "}
                      {esFactura ? "F001" : "B001"}). Al convertir, el comprobante final descuenta
                      los anticipos.
                    </p>
                    {!esFactura && !docLimpio && meta > 700 && (
                      <Nota tone="warn" className="mt-2">
                        Para boletas mayores a S/700 SUNAT pide DNI del cliente. Pídelo ahora o el
                        cliente lo completa en su link.
                      </Nota>
                    )}
                  </>
                ) : (
                  <p className="text-xs">
                    Constancia de abono (PDF con QR al link). El comprobante electrónico se emite al
                    convertir en venta.
                  </p>
                )}
              </Caja>
            )}
            {rt && (
              <Caja titulo="Reglas que aplican">
                <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                  <li>{rt.precio}</li>
                  {tipo === "PRODUCTO" && <li>{rt.stock}</li>}
                  <li>{rt.desiste}</li>
                  <li>{rt.vence}</li>
                  <li>Abono mínimo {money(reglas?.abono_min)}</li>
                </ul>
              </Caja>
            )}
            <Caja titulo="Vendedora">
              <div className="mb-2 flex items-center gap-2">
                <Avatar nombre={vendedoraNombre} />
                <span className="text-sm font-medium">{vendedoraNombre || "—"}</span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Aparece en la lista, en el link del cliente (&quot;te atiende&quot;) y en cada
                comprobante. Al convertir, la orden y su comisión van a su nombre.
              </p>
              <p className="mt-2 text-[11px] text-muted-foreground">
                Reglas: las define el negocio en Reglas de anticipos. Este anticipo guarda una copia
                al crearse.
              </p>
              {tipo === "PRODUCTO" && almacenNombre && (
                <p className="mt-2 text-[11px] text-muted-foreground">Almacén: {almacenNombre}</p>
              )}
              {tiendaNombre && (
                <p className="text-[11px] text-muted-foreground">Tienda: {tiendaNombre}</p>
              )}
            </Caja>
          </aside>
        </div>
        <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 border-t bg-background px-6 py-3">
          {error && (
            <p className="mr-auto text-sm font-medium text-red-600" role="alert">
              {error}
            </p>
          )}
          <button type="button" className={btnOutline} onClick={onClose} disabled={guardando}>
            Cancelar
          </button>
          {editar ? (
            <button
              type="button"
              className={btnPrimary}
              onClick={() => guardar(false)}
              disabled={guardando}
            >
              {guardando && <Loader2 className="h-4 w-4 animate-spin" />} Guardar cambios
            </button>
          ) : (
            <>
              <button
                type="button"
                className={btnOutline}
                onClick={() => guardar(false)}
                disabled={guardando}
              >
                Guardar anticipo
              </button>
              <button
                type="button"
                className={btnPrimary}
                onClick={() => guardar(true)}
                disabled={guardando}
              >
                {guardando && <Loader2 className="h-4 w-4 animate-spin" />} Guardar y enviar por
                WhatsApp
              </button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
