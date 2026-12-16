"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Link2,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  PiggyBank,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  SlidersHorizontal,
  UserRound,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import {
  type AnticipoDetalle,
  type AnticipoItem,
  anticipoError,
  type CierreTipo,
  type ComprobanteDoc,
  exportarAnticipos,
  getAnticipo,
  getReglas,
  type ListarParams,
  listarAnticipos,
  type Pestana,
} from "@/services/anticiposService";
import { AbonoDialog } from "./AbonoDialog";
import { AnticipoDetailDialog, type DetalleTab } from "./AnticipoDetailDialog";
import { AnticipoFormDialog } from "./AnticipoFormDialog";
import {
  ANTICIPOS_KEYS,
  Avatar,
  Barra,
  btnOutline,
  btnPrimary,
  btnSm,
  btnSmPrimary,
  Cargando,
  Chip,
  fieldCls,
  SinAcceso,
  useAnticiposAcceso,
} from "./AnticiposUi";
import {
  CHIP_ESTADO,
  FREC_LABEL,
  fecha,
  hintRiesgo,
  linkCliente,
  money,
  msgComprobante,
  msgEstadoCuenta,
  msgPlan,
  msgRecordatorio,
  TABS,
  TIPO_CHIP,
  TIPO_LABEL,
  telefonoBonito,
} from "./anticiposFormat";
import { CancelarDialog } from "./CancelarDialog";
import { ConvertirDialog } from "./ConvertirDialog";
import {
  ComprobanteDialog,
  EstadoCuentaDialog,
  WhatsappDialog,
  type WhatsappPedido,
} from "./DocsDialogs";
import { FichaClienteDialog } from "./FichaClienteDialog";
import { FinanzasAnticiposView, MetricasAnticiposView } from "./FinanzasPanel";
import { DatosCobroDialog, ReglasDialog } from "./ReglasDialog";

type Vista = "lista" | "finanzas" | "metricas";
type Accion =
  | { tipo: "abono"; a: AnticipoDetalle }
  | { tipo: "convertir"; a: AnticipoDetalle }
  | { tipo: "cancelar"; a: AnticipoDetalle; forzar?: CierreTipo }
  | null;

const LIMIT = 20;

function useDebounced<T>(v: T, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

function Kpi({
  icon,
  titulo,
  valor,
  pie,
  tone,
  onClick,
  title,
  testId,
}: {
  icon: React.ReactNode;
  titulo: string;
  valor: React.ReactNode;
  pie: React.ReactNode;
  tone?: "warn";
  onClick?: () => void;
  title?: string;
  testId?: string;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      title={title}
      data-testid={testId}
      className={cn(
        "flex items-center gap-3 rounded-2xl border bg-card p-4 text-left",
        onClick && "transition hover:border-primary/40 hover:shadow-sm",
        tone === "warn" && "border-amber-200 bg-amber-50/50",
      )}
    >
      <span
        className={cn(
          "rounded-xl p-2.5",
          tone === "warn" ? "bg-amber-100 text-amber-700" : "bg-primary/10 text-primary",
        )}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{titulo}</p>
        <p className="text-2xl font-semibold tabular-nums">{valor}</p>
        <p className="truncate text-[11px] text-muted-foreground">{pie}</p>
      </div>
    </Tag>
  );
}

/** Comercial › Anticipos: lista, KPIs y todos los diálogos del módulo. */
/** Celdas de la tabla: más justas a 1366, holgadas desde 2xl. */
const CELDA = "px-2 py-3 2xl:px-3";

export function AnticiposPage() {
  const acceso = useAnticiposAcceso();
  if (acceso.isLoading) return <Cargando texto="Revisando acceso…" />;
  if (!acceso.data?.acceso) return <SinAcceso />;
  return <AnticiposContenido />;
}

function AnticiposContenido() {
  const { auth, selectedStoreId, setSelectedStore } = useAuth();
  const qc = useQueryClient();
  const router = useRouter();
  const sp = useSearchParams();
  const stores = auth?.company?.stores ?? [];
  const tiendaNombre = stores.find((s) => s.id === selectedStoreId)?.name ?? "";

  const [vista, setVista] = useState<Vista>("lista");
  const [tab, setTab] = useState<Pestana>("activos");
  const [busca, setBusca] = useState("");
  const [vendedor, setVendedor] = useState("");
  const [page, setPage] = useState(1);
  const q = useDebounced(busca.replace(/\s+/g, " ").trim());

  // Diálogos
  const [form, setForm] = useState<{ open: boolean; editar?: AnticipoDetalle | null }>({
    open: false,
  });
  const [detalle, setDetalle] = useState<{ id: string; tab?: DetalleTab } | null>(null);
  const [accion, setAccion] = useState<Accion>(null);
  const [wa, setWa] = useState<WhatsappPedido | null>(null);
  const [comp, setComp] = useState<{ a: AnticipoItem; abonoId: string } | null>(null);
  const [estado, setEstado] = useState<string | null>(null);
  const [reglasOpen, setReglasOpen] = useState(false);
  const [cobroOpen, setCobroOpen] = useState(false);
  const [ficha, setFicha] = useState<{ open: boolean; tel?: string | null }>({ open: false });
  const [cargandoId, setCargandoId] = useState<string | null>(null);
  const [exportando, setExportando] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: vuelve a la página 1 cuando cambia un filtro
  useEffect(() => setPage(1), [tab, q, vendedor, selectedStoreId]);

  // Enlaces profundos: /anticipos?id=<uuid>&tab=abo · ?nuevo=1 · ?tab=meta · ?ficha[=tel]
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo al entrar
  useEffect(() => {
    const id = sp.get("id");
    const t = sp.get("tab");
    if (id) setDetalle({ id, tab: t === "abo" || t === "his" ? t : "res" });
    else if (t && TABS.some((x) => x.id === t)) setTab(t as Pestana);
    if (sp.get("nuevo") === "1") setForm({ open: true });
    if (sp.has("ficha")) setFicha({ open: true, tel: sp.get("ficha") || null });
  }, []);

  const params: ListarParams = useMemo(
    () => ({
      tab,
      q: q || undefined,
      vendedor_id: vendedor || undefined,
      tienda_id: selectedStoreId ?? undefined,
      page,
      limit: LIMIT,
    }),
    [tab, q, vendedor, selectedStoreId, page],
  );
  const lista = useQuery({
    queryKey: ANTICIPOS_KEYS.lista(params),
    queryFn: ({ signal }) => listarAnticipos(params, signal),
    enabled: !!selectedStoreId && vista === "lista",
    placeholderData: keepPreviousData,
  });

  const reglas = useQuery({
    queryKey: ANTICIPOS_KEYS.reglas(selectedStoreId),
    queryFn: () => getReglas(selectedStoreId as string),
    enabled: !!selectedStoreId,
    staleTime: 60_000,
  });

  const refrescar = useCallback(() => qc.invalidateQueries({ queryKey: ANTICIPOS_KEYS.all }), [qc]);

  /** Trae el detalle completo antes de abrir un diálogo que lo necesita. */
  const conDetalle = useCallback(
    async (id: string, fn: (a: AnticipoDetalle) => void) => {
      setCargandoId(id);
      try {
        const a = await qc.fetchQuery({
          queryKey: ANTICIPOS_KEYS.detalle(id),
          queryFn: () => getAnticipo(id),
          staleTime: 0,
        });
        fn(a);
      } catch (e) {
        toast.error(anticipoError(e));
      } finally {
        setCargandoId(null);
      }
    },
    [qc],
  );

  const abrirWa = useCallback(
    (a: AnticipoItem & { link?: string }, tipo: "PLAN" | "RECORDATORIO" | "ESTADO_CUENTA") => {
      const link = linkCliente(a);
      const texto =
        tipo === "RECORDATORIO"
          ? msgRecordatorio(a, link, tiendaNombre)
          : tipo === "ESTADO_CUENTA"
            ? msgEstadoCuenta(a, link, tiendaNombre)
            : msgPlan(a, link, tiendaNombre);
      setWa({ anticipo: a, tipo, texto });
    },
    [tiendaNombre],
  );

  const copiarLink = async (a: AnticipoItem & { link?: string }) => {
    try {
      await navigator.clipboard.writeText(linkCliente(a));
      toast.success("Link copiado");
    } catch {
      toast.error("No se pudo copiar el link");
    }
  };

  const exportar = async () => {
    setExportando(true);
    try {
      const blob = await exportarAnticipos({ ...params, page: undefined, limit: undefined });
      const url = URL.createObjectURL(blob);
      const el = document.createElement("a");
      el.href = url;
      el.download = `anticipos-${new Date().toISOString().slice(0, 10)}.xlsx`;
      el.click();
      URL.revokeObjectURL(url);
      toast.success("Exportado a Excel");
    } catch (e) {
      toast.error(anticipoError(e));
    } finally {
      setExportando(false);
    }
  };

  const data = lista.data;
  const k = data?.kpis;
  const cnt = data?.contadores;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const riesgoDias = reglas.data?.reglas.riesgo_dias;
  const hint =
    tab === "riesgo" ? hintRiesgo(riesgoDias ?? 7) : TABS.find((t) => t.id === tab)?.hint;

  const acciones = {
    onEditar: (a: AnticipoDetalle) => setForm({ open: true, editar: a }),
    onAbonar: (a: AnticipoDetalle) => setAccion({ tipo: "abono", a }),
    onConvertir: (a: AnticipoDetalle) => setAccion({ tipo: "convertir", a }),
    onCancelar: (a: AnticipoDetalle, forzar?: CierreTipo) =>
      setAccion({ tipo: "cancelar", a, forzar }),
    onWhatsapp: (a: AnticipoDetalle, tipo: "PLAN" | "RECORDATORIO") => abrirWa(a, tipo),
    onEstadoCuenta: (a: AnticipoDetalle) => setEstado(a.id),
    onComprobante: (a: AnticipoDetalle, abonoId: string) => setComp({ a, abonoId }),
  };

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-5 p-4 md:p-6">
      {/* Cabecera */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <PiggyBank className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold tracking-tight">Anticipos</h1>
          </div>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            Tus clientes abonan de a pocos. Cada abono lleva su comprobante y, al llegar a la meta,
            lo conviertes en venta.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            Tienda
            <select
              aria-label="Tienda"
              className="h-10 min-w-44 rounded-md border bg-background px-3 text-sm text-foreground"
              value={selectedStoreId ?? ""}
              onChange={(e) => setSelectedStore(e.target.value)}
            >
              <option value="" disabled>
                Selecciona una tienda
              </option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={cn(btnOutline, "h-10")}
            disabled={!selectedStoreId}
            onClick={() => setReglasOpen(true)}
          >
            <SlidersHorizontal className="h-4 w-4" /> Reglas de anticipos
          </button>
          <button
            type="button"
            className={cn(btnOutline, "h-10")}
            disabled={!selectedStoreId}
            onClick={() => setCobroOpen(true)}
          >
            <Wallet className="h-4 w-4" /> Datos de cobro
          </button>
          <button
            type="button"
            className={cn(btnPrimary, "h-10")}
            disabled={!selectedStoreId}
            onClick={() => setForm({ open: true })}
            data-testid="nuevo-anticipo"
          >
            <Plus className="h-4 w-4" /> Nuevo anticipo
          </button>
        </div>
      </div>

      {/* Vistas del módulo */}
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="inline-flex rounded-lg border bg-muted/40 p-1"
          role="tablist"
          aria-label="Vista"
        >
          {(
            [
              ["lista", "Anticipos", PiggyBank],
              ["finanzas", "Finanzas", Receipt],
              ["metricas", "Métricas", BarChart3],
            ] as const
          ).map(([v, t, Icon]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={vista === v}
              onClick={() => setVista(v)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium",
                vista === v
                  ? "bg-background text-primary shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="h-3.5 w-3.5" /> {t}
            </button>
          ))}
        </div>
        <button type="button" className={btnSm} onClick={() => setFicha({ open: true })}>
          <UserRound className="h-3.5 w-3.5" /> Ficha de cliente
        </button>
      </div>

      {!selectedStoreId ? (
        <p className="rounded-2xl border bg-card p-12 text-center text-sm text-muted-foreground">
          Selecciona una tienda para ver sus anticipos.
        </p>
      ) : vista === "finanzas" ? (
        <FinanzasAnticiposView
          storeId={selectedStoreId}
          onVer={(id, t) => setDetalle({ id, tab: t })}
        />
      ) : vista === "metricas" ? (
        <MetricasAnticiposView storeId={selectedStoreId} />
      ) : (
        <>
          {/* KPIs */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi
              icon={<PiggyBank className="h-5 w-5" />}
              titulo="Dinero en custodia"
              valor={k ? money(k.custodia) : "—"}
              pie={`${cnt?.activos ?? 0} anticipos vivos · no es ingreso aún`}
              title="Lo abonado y validado de anticipos aún no convertidos. Es dinero del cliente: va a flujo de caja, no al P&L hasta entregar."
              testId="kpi-custodia"
            />
            <Kpi
              icon={<Receipt className="h-5 w-5" />}
              titulo="Abonos por validar"
              valor={k?.por_validar.cantidad ?? 0}
              pie={`${money(k?.por_validar.monto ?? 0)} reportados por clientes`}
              tone={k?.por_validar.cantidad ? "warn" : undefined}
              onClick={() => setTab("activos")}
              testId="kpi-por-validar"
            />
            <Kpi
              icon={<CheckCircle2 className="h-5 w-5" />}
              titulo="Meta alcanzada"
              valor={k?.meta_alcanzada ?? 0}
              pie="listos para convertir en venta"
              onClick={() => setTab("meta")}
              testId="kpi-meta"
            />
            <Kpi
              icon={<AlertTriangle className="h-5 w-5" />}
              titulo="En riesgo"
              valor={k?.en_riesgo ?? 0}
              pie={`abonado este mes: ${money(k?.aprobados_30d ?? 0)}`}
              tone={k?.en_riesgo ? "warn" : undefined}
              onClick={() => setTab("riesgo")}
              testId="kpi-riesgo"
            />
          </div>

          <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
            {/* Pestañas */}
            <div
              className="flex flex-wrap gap-1 border-b px-3 pt-3"
              role="tablist"
              aria-label="Estado de anticipos"
            >
              {TABS.map((t) => {
                const n = cnt?.[t.id] ?? 0;
                const hot = (t.id === "riesgo" || t.id === "meta") && n > 0;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === t.id}
                    data-testid={`tab-${t.id}`}
                    onClick={() => setTab(t.id)}
                    className={cn(
                      "-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium",
                      tab === t.id
                        ? "border-primary text-primary"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {t.label}
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums",
                        hot
                          ? "bg-amber-100 text-amber-800"
                          : tab === t.id
                            ? "bg-primary/10 text-primary"
                            : "bg-muted text-muted-foreground",
                      )}
                    >
                      {n}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Barra */}
            <div className="flex flex-wrap items-center gap-2 border-b p-3">
              <div className="relative min-w-56 flex-1 sm:max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  className={cn(fieldCls, "pl-9")}
                  placeholder="Buscar por cliente, teléfono o N° de anticipo…"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  data-testid="buscar"
                />
              </div>
              <select
                className={cn(fieldCls, "w-52")}
                value={vendedor}
                onChange={(e) => setVendedor(e.target.value)}
                aria-label="Vendedora"
              >
                <option value="">Todas las vendedoras</option>
                {(data?.vendedoras ?? []).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.nombre}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={btnOutline}
                title="Actualizar"
                aria-label="Actualizar"
                onClick={refrescar}
              >
                <RefreshCw className={cn("h-4 w-4", lista.isFetching && "animate-spin")} />
              </button>
              <button
                type="button"
                className={btnOutline}
                title="Exportar a Excel"
                aria-label="Exportar a Excel"
                disabled={exportando}
                onClick={exportar}
              >
                {exportando ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
              </button>
              {hint && (
                <span className="min-w-0 flex-1 text-xs text-muted-foreground xl:text-right">
                  {hint}
                </span>
              )}
            </div>

            {/* Tabla */}
            {lista.isLoading ? (
              <Cargando />
            ) : lista.isError ? (
              <p className="p-10 text-center text-sm text-red-600">{anticipoError(lista.error)}</p>
            ) : !data?.items.length ? (
              <div className="p-14 text-center">
                <PiggyBank className="mx-auto h-10 w-10 text-muted-foreground/50" />
                <p className="mt-3 font-semibold">Todavía no hay anticipos aquí</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Crea un anticipo con cliente, producto (o monto) y su plan de abonos.
                </p>
                <button
                  type="button"
                  className={cn(btnPrimary, "mt-4")}
                  onClick={() => setForm({ open: true })}
                >
                  <Plus className="h-4 w-4" /> Nuevo anticipo
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1000px] text-sm" data-testid="tabla-anticipos">
                  <thead className="bg-muted/30 text-left text-xs text-muted-foreground">
                    <tr>
                      {[
                        "N° Anticipo",
                        "Cliente / Teléfono",
                        "Producto",
                        "Meta",
                        "Abonado",
                        "Próximo abono",
                        "Estado",
                        "Fecha / Vendedora",
                      ].map((h) => (
                        <th
                          key={h}
                          className={cn(CELDA, "font-medium", h === "Abonado" && "min-w-[120px]")}
                        >
                          {h}
                        </th>
                      ))}
                      <th className={cn(CELDA, "text-right font-medium")}>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((a) => (
                      <Fila
                        key={a.id}
                        a={a}
                        cargando={cargandoId === a.id}
                        onVer={(t) => setDetalle({ id: a.id, tab: t })}
                        onAbono={() => conDetalle(a.id, acciones.onAbonar)}
                        onConvertir={() => conDetalle(a.id, acciones.onConvertir)}
                        onEditar={() => conDetalle(a.id, acciones.onEditar)}
                        onCancelar={() => conDetalle(a.id, (d) => acciones.onCancelar(d))}
                        onWhatsapp={() =>
                          abrirWa(
                            a,
                            a.estado_visible.pestana === "riesgo" ? "RECORDATORIO" : "PLAN",
                          )
                        }
                        onCopiar={() => copiarLink(a)}
                        onEstado={() => setEstado(a.id)}
                        onFicha={() => setFicha({ open: true, tel: a.cliente.telefono })}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Paginador */}
            <div className="flex items-center justify-between gap-2 border-t px-4 py-3 text-sm text-muted-foreground">
              <span>
                {data?.total ?? 0} anticipo{data?.total === 1 ? "" : "s"}
              </span>
              <span className="flex items-center gap-2">
                <button
                  type="button"
                  className={btnSm}
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Anterior
                </button>
                {page} / {totalPages}
                <button
                  type="button"
                  className={btnSm}
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Siguiente
                </button>
              </span>
            </div>
          </div>
        </>
      )}

      {/* ---------- Diálogos ---------- */}
      {selectedStoreId && (
        <AnticipoFormDialog
          open={form.open}
          storeId={selectedStoreId}
          tiendaNombre={tiendaNombre}
          editar={form.editar ?? null}
          onClose={() => setForm({ open: false })}
          onGuardado={({ anticipo, enviarWhatsapp }) => {
            setForm({ open: false });
            refrescar();
            if (enviarWhatsapp) abrirWa(anticipo, "PLAN");
            else setDetalle({ id: anticipo.id });
          }}
        />
      )}
      <AnticipoDetailDialog
        anticipoId={detalle?.id ?? null}
        tabInicial={detalle?.tab}
        onClose={() => setDetalle(null)}
        acciones={acciones}
      />
      <AbonoDialog
        anticipo={accion?.tipo === "abono" ? accion.a : null}
        onClose={() => setAccion(null)}
        onGuardado={({ abonoId, anticipo }) => {
          setAccion(null);
          refrescar();
          setComp({ a: anticipo, abonoId });
        }}
      />
      <ConvertirDialog
        anticipo={accion?.tipo === "convertir" ? accion.a : null}
        onClose={() => setAccion(null)}
        onConvertido={(r) => {
          setAccion(null);
          setDetalle(null);
          refrescar();
          toast.success(`Orden ${r.orden} creada`, {
            action: {
              label: "Ver en Ventas",
              onClick: () => router.push(`/ventas?orderId=${encodeURIComponent(r.orden_id)}`),
            },
          });
        }}
      />
      <CancelarDialog
        anticipo={accion?.tipo === "cancelar" ? accion.a : null}
        forzar={accion?.tipo === "cancelar" ? accion.forzar : undefined}
        onClose={() => setAccion(null)}
        onCancelado={() => {
          setAccion(null);
          refrescar();
        }}
      />
      <WhatsappDialog pedido={wa} onClose={() => setWa(null)} />
      <ComprobanteDialog
        anticipo={comp?.a ?? null}
        abonoId={comp?.abonoId ?? null}
        onClose={() => setComp(null)}
        onWhatsapp={(doc: ComprobanteDoc) => {
          if (!comp) return;
          const a = {
            ...comp.a,
            avance: { ...comp.a.avance, abonado: doc.avance.abonado, saldo: doc.avance.saldo },
          };
          setWa({
            anticipo: comp.a,
            tipo: "COMPROBANTE",
            texto: msgComprobante(a, doc.link || linkCliente(comp.a), tiendaNombre, {
              numero: doc.abono.numero,
              monto: doc.abono.monto,
              codigo: doc.comprobante?.codigo ?? doc.abono.constancia,
            }),
          });
          setComp(null);
        }}
      />
      <EstadoCuentaDialog
        anticipoId={estado}
        onClose={() => setEstado(null)}
        onWhatsapp={(a) => {
          setEstado(null);
          abrirWa(a, "ESTADO_CUENTA");
        }}
      />
      <ReglasDialog
        open={reglasOpen}
        storeId={selectedStoreId}
        tiendaNombre={tiendaNombre}
        onClose={() => setReglasOpen(false)}
      />
      <DatosCobroDialog
        open={cobroOpen}
        storeId={selectedStoreId}
        onClose={() => setCobroOpen(false)}
      />
      <FichaClienteDialog
        open={ficha.open}
        telefonoInicial={ficha.tel}
        onClose={() => setFicha({ open: false })}
        onVer={(id) => setDetalle({ id })}
        onAbonar={(id) => {
          setFicha({ open: false });
          void conDetalle(id, acciones.onAbonar);
        }}
      />
    </div>
  );
}

function Fila({
  a,
  cargando,
  onVer,
  onAbono,
  onConvertir,
  onEditar,
  onCancelar,
  onWhatsapp,
  onCopiar,
  onEstado,
  onFicha,
}: {
  a: AnticipoItem;
  cargando: boolean;
  onVer: (t?: DetalleTab) => void;
  onAbono: () => void;
  onConvertir: () => void;
  onEditar: () => void;
  onCancelar: () => void;
  onWhatsapp: () => void;
  onCopiar: () => void;
  onEstado: () => void;
  onFicha: () => void;
}) {
  const av = a.avance;
  const viva = a.estado === "ACTIVO";
  const ev = a.estado_visible;
  const px = a.proxima_cuota;
  const primera = a.lineas[0];

  let principal: React.ReactNode = null;
  if (ev.codigo === "POR_VALIDAR")
    principal = (
      <button type="button" className={btnSmPrimary} onClick={() => onVer("abo")}>
        <CheckCircle2 className="h-3.5 w-3.5" /> Validar
      </button>
    );
  else if (viva && ev.pestana === "meta")
    principal = (
      <button type="button" className={btnSmPrimary} disabled={cargando} onClick={onConvertir}>
        <ArrowRight className="h-3.5 w-3.5" /> Convertir
      </button>
    );
  else if (viva)
    principal = (
      <button
        type="button"
        className={btnSmPrimary}
        disabled={cargando}
        onClick={onAbono}
        data-testid="fila-abono"
      >
        <Plus className="h-3.5 w-3.5" /> Abono
      </button>
    );
  else if (a.estado === "CONVERTIDO" && a.orden)
    principal = (
      <Link href={`/ventas?orderId=${encodeURIComponent(a.orden.id)}`} className={btnSm}>
        {a.orden.numero}
      </Link>
    );

  return (
    <tr className="border-t align-top hover:bg-muted/20" data-testid={`fila-${a.codigo}`}>
      <td className={CELDA}>
        <button
          type="button"
          className="font-semibold text-primary hover:underline"
          onClick={() => onVer()}
        >
          {a.codigo}
        </button>
        <div className="mt-1">
          <Chip className={TIPO_CHIP[a.tipo]}>
            {a.tipo === "PRODUCTO" ? "En stock" : TIPO_LABEL[a.tipo]}
          </Chip>
        </div>
      </td>
      <td className={cn(CELDA, "max-w-[160px] 2xl:max-w-[200px]")}>
        <button
          type="button"
          className="block max-w-full truncate text-left font-semibold hover:text-primary"
          onClick={onFicha}
          title="Ver ficha del cliente"
        >
          {a.cliente.nombre}
        </button>
        <span className="block text-xs text-muted-foreground">
          {telefonoBonito(a.cliente.telefono)}
        </span>
      </td>
      <td className={cn(CELDA, "max-w-[190px]")}>
        {a.tipo === "LIBRE" ? (
          <span className="text-muted-foreground">Elige al final</span>
        ) : (
          <span className="line-clamp-2">
            {primera?.nombre ?? a.producto_resumen}
            {a.lineas.length > 1 && (
              <span className="text-muted-foreground"> +{a.lineas.length - 1}</span>
            )}
          </span>
        )}
        {a.tipo === "PREVENTA" && primera?.llega_en ? (
          <span className="block text-xs text-muted-foreground">
            Llega {fecha(primera.llega_en)}
          </span>
        ) : a.tipo === "PRODUCTO" && a.stock_reservado ? (
          <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
            <CheckCircle2 className="h-3 w-3" /> Stock reservado
          </span>
        ) : a.tipo === "PRODUCTO" && viva ? (
          <span className="mt-0.5 block text-[11px] text-muted-foreground">Sin reserva aún</span>
        ) : null}
      </td>
      <td className={CELDA}>
        <b className="whitespace-nowrap">{money(av.meta)}</b>
        <span className="block text-xs text-muted-foreground">
          {a.frecuencia === "LIBRE"
            ? "Abonos libres"
            : `${a.n_cuotas ?? "—"} abonos · ${FREC_LABEL[a.frecuencia].toLowerCase()}`}
        </span>
      </td>
      <td className={CELDA}>
        <div className="flex justify-between text-xs">
          <b className="text-sm">{money(av.abonado)}</b>
          <span className="text-muted-foreground">{av.pct}%</span>
        </div>
        <Barra className="mt-1.5" pct={av.pct} tone={av.completa ? "emerald" : "primary"} />
        {av.por_validar > 0 ? (
          <span className="mt-1 block text-[11px] font-medium text-amber-700">
            + {money(av.por_validar)} por validar
          </span>
        ) : av.saldo > 0 && viva ? (
          <span className="mt-1 block text-[11px] text-muted-foreground">
            Faltan {money(av.saldo)}
          </span>
        ) : null}
      </td>
      <td className={cn(CELDA, "whitespace-nowrap")}>
        {!viva || av.completa ? (
          <span className="text-muted-foreground">—</span>
        ) : a.frecuencia === "LIBRE" ? (
          <span className="text-muted-foreground">Libre</span>
        ) : px ? (
          <>
            {money(Math.min(px.monto, av.saldo))}
            <span
              className={cn(
                "block text-xs",
                px.estado === "ATRASADO" ? "font-medium text-red-600" : "text-muted-foreground",
              )}
            >
              {px.estado === "ATRASADO" ? "Atrasado · " : ""}
              {fecha(px.fecha)}
            </span>
          </>
        ) : (
          "—"
        )}
      </td>
      <td className={cn(CELDA, "min-w-[100px] max-w-[130px]")}>
        <Chip className={cn(CHIP_ESTADO[ev.codigo], "whitespace-normal")}>{ev.chip}</Chip>
      </td>
      <td className={cn(CELDA, "whitespace-nowrap")}>
        {fecha(a.created_at, true)}
        <span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Avatar nombre={a.vendedor.nombre} className="h-5 w-5 text-[9px]" />
          <span className="max-w-[100px] truncate 2xl:max-w-[130px]">
            {a.vendedor.nombre ?? "—"}
          </span>
        </span>
      </td>
      <td className={CELDA}>
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            className={btnSm}
            onClick={() => onVer()}
            aria-label="Ver"
            title="Ver detalle"
          >
            <Eye className="h-3.5 w-3.5" /> <span className="hidden 2xl:inline">Ver</span>
          </button>
          {principal}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="rounded-md p-1.5 text-muted-foreground hover:bg-muted"
                aria-label={`Más acciones ${a.codigo}`}
                data-testid={`menu-${a.codigo}`}
              >
                {cargando ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <MoreHorizontal className="h-4 w-4" />
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onSelect={() => onVer()}>
                <Eye className="mr-2 h-4 w-4" /> Ver detalle
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onWhatsapp}>
                <MessageCircle className="mr-2 h-4 w-4" /> Enviar por WhatsApp
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onCopiar}>
                <Link2 className="mr-2 h-4 w-4" /> Copiar link del cliente
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onEstado}>
                <FileText className="mr-2 h-4 w-4" /> Estado de cuenta (PDF)
              </DropdownMenuItem>
              {viva && (
                <>
                  <DropdownMenuItem onSelect={onAbono}>
                    <Wallet className="mr-2 h-4 w-4" /> Registrar abono
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={onConvertir}>
                    <ArrowRight className="mr-2 h-4 w-4" /> Convertir a venta
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={onEditar}>
                    <Pencil className="mr-2 h-4 w-4" /> Editar
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={onCancelar}
                    className="text-red-600 focus:text-red-600"
                  >
                    <X className="mr-2 h-4 w-4" /> Cancelar / devolver
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </td>
    </tr>
  );
}
