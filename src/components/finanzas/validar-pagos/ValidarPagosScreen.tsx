"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, ChevronUp, Info, Landmark, Lock, Plus, Search, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { LIVE_PAYMENTS_HREF } from "@/features/live/liveService";
import {
  mensajeError,
  mensajeErrorArchivo,
  validarPagosService,
  type EstadoPago,
  type MotivoRechazo,
  type PagoFinanzas,
  type Rendicion,
} from "@/services/validarPagosService";
import {
  MENSAJE_AL_DIA,
  MENSAJE_ERROR_APROBAR,
  MENSAJE_SOLO_ADMIN_LOTE,
  MENSAJE_VACIO,
  UNDO_MS,
  agruparVouchers,
  comoVoucher,
  cuentaLabel,
  csvDownload,
  haceX,
  pideUnidadesLive,
  ORIGEN_LABEL,
  REVISION_LABEL,
  sinComprobante,
  soles,
} from "@/lib/validarPagos";
import { Detalle } from "./Detalle";
import { Lightbox, ModalLote, ModalMonto, ModalRechazo } from "./Modales";
import {
  DetalleRendicion,
  FilaRendicion,
  ModalQueCambio,
  ModalRechazoRendicion,
  PorRendirLista,
} from "./Rendiciones";
import { RegistrarPago } from "./RegistrarPago";
import { TablaHistorica } from "./Historicos";
import { Precuadre } from "./Precuadre";
import { ComprobantePerfiles } from "./ComprobantePerfiles";
import { CuentasAdmin } from "./CuentasAdmin";
import { usePaymentProofPolicy } from "@/hooks/usePaymentProofPolicy";

type Pestana = "POR_VALIDAR" | "APROBADO" | "RECHAZADO" | "PRECUADRE";

const CHIPS: { k: string; t: string; tipo: "all" | "revision" | "origen" | "anticipo"; v?: string }[] = [
  { k: "all", t: "Todos", tipo: "all" },
  { k: "coincide", t: "Todo coincide", tipo: "revision", v: "COINCIDE" },
  { k: "revisar", t: "Por revisar", tipo: "revision", v: "POR_REVISAR" },
  { k: "live", t: "POWIP Live", tipo: "origen", v: "LIVE" },
  { k: "link", t: "POWIP Link", tipo: "origen", v: "LINK" },
  { k: "pau", t: "CRM · Pau", tipo: "origen", v: "PAU" },
  { k: "anticipo", t: "Anticipos", tipo: "anticipo" },
  { k: "manual", t: "Venta manual", tipo: "origen", v: "VENDEDOR" },
];

function Kpi({ t, v, sub, alerta }: { t: string; v: string; sub?: string; alerta?: boolean }) {
  return (
    <div className={`rounded-xl border bg-white px-3 py-1.5 ${alerta ? "border-red-200 bg-red-50" : ""}`}>
      <p className="text-[11px] uppercase tracking-wide text-[#6B7280]">{t}</p>
      <p className="flex items-baseline gap-2 font-[Montserrat] text-base font-semibold leading-tight text-[#1F2937]">{v}{sub && <span className="font-[Poppins] text-xs font-normal text-[#6B7280]">{sub}</span>}</p>
    </div>
  );
}

export function ValidarPagosScreen() {
  const qc = useQueryClient();
  const router = useRouter();
  const [pestana, setPestana] = useState<Pestana>("POR_VALIDAR");
  const [cuenta, setCuenta] = useState<string>("");
  const [chip, setChip] = useState("all");
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);
  const [q, setQ] = useState("");
  const [qDeb, setQDeb] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [exportando, setExportando] = useState(false);
  const exportandoRef = useRef(false);
  const [page, setPage] = useState(1);
  const [selId, setSelId] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [rechazando, setRechazando] = useState<PagoFinanzas | null>(null);
  const [corrigiendo, setCorrigiendo] = useState<PagoFinanzas | null>(null);
  const [lote, setLote] = useState(false);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [registrar, setRegistrar] = useState(false);
  const [cuentasAbierto, setCuentasAbierto] = useState(false);
  const [perfilesAbierto, setPerfilesAbierto] = useState(false);
  const { canEdit: puedeAjustarComprobante } = usePaymentProofPolicy();
  const guiasV23 = useGuiasV23();
  // Con la versión 2.3, el efectivo de una ruta se valida junto, con el comprobante del repartidor.
  const conRendiciones = guiasV23 ? (1 as const) : undefined;
  const [rendId, setRendId] = useState<string | null>(null);
  const [rendRechazo, setRendRechazo] = useState<Rendicion | null>(null);
  const [rendMonto, setRendMonto] = useState<Rendicion | null>(null);
  const [queCambio, setQueCambio] = useState(false);

  useEffect(() => { const t = setTimeout(() => setQDeb(q), 300); return () => clearTimeout(t); }, [q]);

  const yo = useQuery({ queryKey: ["vp-yo"], queryFn: validarPagosService.yo, staleTime: 60_000 });
  const isAdmin = !!yo.data?.isAdmin;
  const puedeValidar = !!yo.data?.canValidate;

  const chipDef = CHIPS.find((c) => c.k === chip) ?? CHIPS[0];
  const filtros = useMemo(() => ({
    estado: (pestana === "PRECUADRE" ? "POR_VALIDAR" : pestana) as EstadoPago,
    cuenta: pestana === "POR_VALIDAR" && cuenta ? cuenta : undefined,
    revision: pestana === "POR_VALIDAR" && chipDef.tipo === "revision" ? chipDef.v : undefined,
    origen: pestana === "POR_VALIDAR" && chipDef.tipo === "origen" ? chipDef.v : undefined,
    q: qDeb || undefined,
    desde: pestana === "APROBADO" || pestana === "RECHAZADO" ? desde || undefined : undefined,
    hasta: pestana === "APROBADO" || pestana === "RECHAZADO" ? hasta || undefined : undefined,
    page: pestana === "POR_VALIDAR" ? undefined : page,
    rendiciones: pestana === "POR_VALIDAR" ? conRendiciones : undefined,
  }), [pestana, cuenta, chipDef, qDeb, desde, hasta, page, conRendiciones]);

  const lista = useQuery({
    queryKey: ["vp-lista", filtros],
    queryFn: () => validarPagosService.lista(filtros),
    enabled: pestana !== "PRECUADRE" && yo.isSuccess,
    refetchInterval: pestana === "POR_VALIDAR" ? 30_000 : false,
  });
  const resumen = useQuery({ queryKey: ["vp-resumen", conRendiciones], queryFn: () => validarPagosService.resumen(conRendiciones), enabled: yo.isSuccess, refetchInterval: 30_000 });
  const rendQ = useQuery({
    queryKey: ["vp-rendiciones"],
    queryFn: validarPagosService.rendiciones,
    enabled: guiasV23 && yo.isSuccess,
    refetchInterval: pestana === "POR_VALIDAR" ? 30_000 : false,
  });
  const cuentasQ = useQuery({ queryKey: ["vp-cuentas"], queryFn: validarPagosService.cuentas, enabled: yo.isSuccess });
  const avisos = useQuery({ queryKey: ["vp-avisos"], queryFn: validarPagosService.avisos, enabled: yo.isSuccess, refetchInterval: 60_000 });

  const items = useMemo(() => {
    const base = agruparVouchers(lista.data?.items ?? []);
    return pestana === "POR_VALIDAR" && chipDef.tipo === "anticipo" ? base.filter((i) => i.tipo === "ANTICIPO") : base;
  }, [lista.data, pestana, chipDef]);

  // Selección: si no existe en la lista, toma la primera.
  useEffect(() => {
    if (pestana === "PRECUADRE") return;
    // En un voucher la fila es la de cualquiera de sus pagos: se conserva la selección del grupo.
    if (!items.find((i) => i.id === selId)) {
      const grupo = items.find((i) => i.voucher?.pedidos.some((o) => o.pagoId === selId));
      setSelId(grupo?.id ?? items[0]?.id ?? null);
    }
  }, [items, selId, pestana]);

  // Las rendiciones no tienen cuenta ni revisión: salen con «Todos» y responden a la búsqueda.
  const buscado = qDeb.trim().toLowerCase();
  const coincideRuta = (f: { driverName: string; courierName: string; guideNumber: string | null; linkLabel: string }, pedidos = "") =>
    `${f.driverName} ${f.courierName} ${f.guideNumber ?? ""} ${f.linkLabel} ${pedidos}`.toLowerCase().includes(buscado);
  const verRendiciones = guiasV23 && pestana === "POR_VALIDAR" && chip === "all" && !cuenta;
  const rendiciones = verRendiciones
    ? (rendQ.data?.items ?? []).filter((x) => coincideRuta(x, x.orders.map((o) => o.orderNumber).join(" ")))
    : [];
  const porRendir = verRendiciones ? (rendQ.data?.porRendir ?? []).filter((x) => coincideRuta(x)) : [];
  const rend = rendiciones.find((x) => x.id === rendId) ?? (items.length === 0 && !lista.isLoading ? rendiciones[0] : undefined) ?? null;

  const det = useQuery({
    queryKey: ["vp-det", selId],
    queryFn: () => validarPagosService.detalle(selId as string),
    enabled: !!selId && pestana !== "PRECUADRE",
  });
  const actual = det.data && det.data.id === selId ? comoVoucher(det.data) : items.find((i) => i.id === selId) ?? null;

  const refrescar = useCallback(() => {
    qc.invalidateQueries({ queryKey: ["vp-lista"] });
    qc.invalidateQueries({ queryKey: ["vp-resumen"] });
    qc.invalidateQueries({ queryKey: ["vp-rendiciones"] });
    qc.invalidateQueries({ queryKey: ["vp-det"] });
    qc.invalidateQueries({ queryKey: ["vp-avisos"] });
    qc.invalidateQueries({ queryKey: ["vp-precuadre"] });
  }, [qc]);

  // Avisos: rechazos a la vendedora y pagos viejos. Cada aviso se muestra una sola vez.
  const vistos = useRef<Set<string>>(new Set());
  useEffect(() => {
    const a = avisos.data;
    if (!a) return;
    a.rechazos.forEach((r) => {
      if (!vistos.current.has(r.id)) { vistos.current.add(r.id); toast.error(r.texto, { duration: 8000 }); }
    });
    if (a.textoPendientesViejos && !vistos.current.has("viejos:" + a.pendientesViejos)) {
      vistos.current.add("viejos:" + a.pendientesViejos);
      toast.warning(a.textoPendientesViejos, { duration: 8000 });
    }
  }, [avisos.data]);

  const siguienteDe = (id: string) => {
    const i = items.findIndex((x) => x.id === id);
    return items[i + 1]?.id ?? items[i - 1]?.id ?? null;
  };

  const aprobar = useCallback(async (p: PagoFinanzas) => {
    if (ocupado) return;
    setOcupado(true);
    const sig = siguienteDe(p.id);
    try {
      await validarPagosService.aprobar(p.id);
      setSelId(sig);
      refrescar();
      toast.success(`Aprobado ${soles(p.monto)} · ${p.orderNumber}`, {
        duration: UNDO_MS,
        action: isAdmin && !p.esLive
          ? { label: "Deshacer", onClick: () => validarPagosService.revertir(p.id).then(() => { refrescar(); toast.message("Aprobación deshecha."); }).catch((e) => toast.error(mensajeError(e, "No se pudo deshacer."))) }
          : undefined,
      });
    } catch (e) {
      if (pideUnidadesLive(e)) {
        toast.error(mensajeError(e, MENSAJE_ERROR_APROBAR), {
          duration: 10000,
          action: { label: "Ir a POWIP Live", onClick: () => router.push(LIVE_PAYMENTS_HREF) },
        });
      } else {
        toast.error(mensajeError(e, MENSAJE_ERROR_APROBAR));
      }
    } finally {
      setOcupado(false);
    }
  }, [ocupado, isAdmin, refrescar, items, router]); // eslint-disable-line react-hooks/exhaustive-deps

  const rechazar = async (motivo: MotivoRechazo, nota: string) => {
    if (!rechazando) return;
    setOcupado(true);
    try {
      const sig = siguienteDe(rechazando.id);
      await validarPagosService.rechazar(rechazando.id, motivo, nota || undefined);
      toast.success(rechazando.esLive ? "Pago rechazado." : "Pago rechazado. Se avisó a la vendedora.");
      setRechazando(null); setSelId(sig); refrescar();
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo rechazar. Intenta de nuevo."));
    } finally { setOcupado(false); }
  };

  const corregir = async (monto: number, motivo: string) => {
    if (!corrigiendo) return;
    setOcupado(true);
    try {
      await validarPagosService.corregirMonto(corrigiendo.id, monto, motivo);
      toast.success(`Monto corregido a ${soles(monto)}.`);
      setCorrigiendo(null); refrescar();
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo corregir el monto."));
    } finally { setOcupado(false); }
  };

  const revertir = async (p: PagoFinanzas) => {
    setOcupado(true);
    try {
      const r = await validarPagosService.revertir(p.id);
      toast.success(r.avisoClave ? "Vuelve a por validar. Ojo: la clave de recojo ya pudo haberse entregado." : "Vuelve a por validar.");
      refrescar();
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo revertir."));
    } finally { setOcupado(false); }
  };

  const montoRendicion = useMemo(() => (rendMonto ? { monto: rendMonto.amount } : null), [rendMonto]);
  const enRendicion = async (accion: () => Promise<unknown>, listo: string, error: string) => {
    if (ocupado) return;
    setOcupado(true);
    try {
      await accion();
      toast.success(listo);
      setRendRechazo(null); setRendMonto(null); setRendId(null);
    } catch (e) {
      toast.error(mensajeError(e, error));
    } finally {
      setOcupado(false);
      refrescar();
    }
  };

  const enLote = useMemo(() => (pestana === "POR_VALIDAR" ? items.filter((i) => i.apruebaEnLote) : []), [items, pestana]);
  const confirmarLote = async () => {
    setOcupado(true);
    try {
      const r = await validarPagosService.aprobarLote(enLote.map((i) => i.id));
      setLote(false); refrescar();
      const total = r.aprobados.reduce((s, a) => s + a.monto, 0);
      // Un pago de POWIP Live aprobado no se revierte desde aquí: el «Deshacer» solo cubre los demás.
      const idsLive = new Set(enLote.filter((i) => i.esLive).map((i) => i.id));
      const deshacibles = r.aprobados.filter((a) => !idsLive.has(a.id));
      toast.success(`${r.aprobados.length} pagos aprobados · ${soles(total)}`, {
        duration: UNDO_MS,
        action: deshacibles.length > 0
          ? { label: "Deshacer", onClick: async () => { await Promise.allSettled(deshacibles.map((a) => validarPagosService.revertir(a.id))); refrescar(); toast.message("Aprobación masiva deshecha."); } }
          : undefined,
      });
      if (r.fallidos.length) toast.warning(`${r.fallidos.length} no se pudieron aprobar y siguen por validar.`);
    } catch (e) {
      toast.error(mensajeError(e, MENSAJE_ERROR_APROBAR));
    } finally { setOcupado(false); }
  };

  // Baja TODOS los pagos de la pestaña que coinciden con lo que se ve (búsqueda y fechas), no solo la página.
  const exportar = async () => {
    if (exportandoRef.current) return;
    exportandoRef.current = true;
    setExportando(true);
    try {
      const estado = pestana === "RECHAZADO" ? "RECHAZADO" : "APROBADO";
      const archivo = await validarPagosService.exportar({ estado, q: qDeb || undefined, desde: desde || undefined, hasta: hasta || undefined });
      if (!archivo) { toast.info("No hay pagos para exportar con estos filtros."); return; }
      csvDownload(archivo, `pagos-${estado === "RECHAZADO" ? "rechazados" : "validados"}-${new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" })}.xlsx`);
    } catch (e) { toast.error(await mensajeErrorArchivo(e, "No se pudo exportar. Inténtalo de nuevo.")); }
    finally { exportandoRef.current = false; setExportando(false); }
  };

  // Teclado: A aprueba, R rechaza, ↑↓ mueven. Se ignora al escribir o con un modal abierto.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t?.closest("input, textarea, select, [role=dialog]") || e.ctrlKey || e.metaKey || e.altKey) return;
      if (pestana !== "POR_VALIDAR" || lightbox !== null || !actual || rend) return;
      const i = items.findIndex((x) => x.id === actual.id);
      if (e.key === "ArrowDown" && items[i + 1]) { setSelId(items[i + 1].id); e.preventDefault(); }
      if (e.key === "ArrowUp" && items[i - 1]) { setSelId(items[i - 1].id); e.preventDefault(); }
      if (!puedeValidar) return;
      if ((e.key === "a" || e.key === "A") && !actual.repetido) aprobar(actual);
      if (e.key === "r" || e.key === "R") setRechazando(actual);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [pestana, lightbox, actual, rend, items, puedeValidar, aprobar]);

  const cambiarPestana = (p: Pestana) => { setPestana(p); setPage(1); setQ(""); setDesde(""); setHasta(""); setSelId(null); };

  if (yo.isLoading) return <div className="p-6 text-sm text-[#6B7280]">Cargando…</div>;
  if (yo.isError) {
    return <div className="p-6 text-sm text-red-700">No tienes permiso para esta acción.</div>;
  }

  const r = resumen.data;
  const rendTotal = (rendQ.data?.items ?? []).reduce((s, x) => s + x.amount, 0);
  const rendCantidad = rendQ.data?.items.length ?? 0;
  const porValidar = (r?.porValidar.cantidad ?? 0) + rendCantidad;
  const tabs: { k: Pestana; t: string; extra?: string }[] = [
    { k: "POR_VALIDAR", t: "Por validar", extra: r ? String(porValidar) : undefined },
    { k: "APROBADO", t: "Validados" },
    { k: "RECHAZADO", t: "Rechazados" },
    ...(isAdmin ? [{ k: "PRECUADRE" as Pestana, t: "Precuadre" }] : []),
  ];

  // En histórico, bajo lg la pantalla crece y se desplaza: filtros, lista, paginación y ficha van uno debajo de otro.
  const historico = pestana === "APROBADO" || pestana === "RECHAZADO";

  return (
    <div className={`flex flex-col gap-3 p-4 ${historico ? "min-h-[calc(100vh-64px)] lg:h-[calc(100vh-64px)] lg:min-h-0" : "h-[calc(100vh-64px)] min-h-0"}`} data-testid="validar-pagos">
      <div className="flex flex-wrap items-center gap-2">
        <div>
          <h1 className="font-[Montserrat] text-xl font-semibold text-[#1F2937]">Validar pagos</h1>
          <p className="text-xs text-muted-foreground">Comprobantes de todos los canales: ventas, POWIP Live, POWIP Link, CRM · Pau y anticipos de leads.{guiasV23 && " También lo que rinden los repartidores."}</p>
        </div>
        <nav className="ml-4 flex gap-1 rounded-xl bg-[#C0DDDE]/40 p-1" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.k}
              role="tab"
              aria-selected={pestana === t.k}
              onClick={() => cambiarPestana(t.k)}
              data-testid={`tab-${t.k.toLowerCase()}`}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium ${pestana === t.k ? "bg-[#4C2FB5] text-white" : "text-[#1F2937] hover:bg-white/60"}`}
            >
              {t.k === "PRECUADRE" && <Lock className="mr-1 inline size-3" />}{t.t}{t.extra ? ` · ${t.extra}` : ""}
            </button>
          ))}
        </nav>
        <span className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2">
          <span className="rounded-full bg-gray-100 px-2 py-1 text-xs text-[#6B7280]" data-testid="ia-sin-conectar">IA sin conectar</span>
          {guiasV23 && <Button size="sm" variant="outline" onClick={() => setQueCambio(true)}><Info /> Qué cambió</Button>}
          {isAdmin && <Button size="sm" variant="outline" onClick={() => setCuentasAbierto(true)} data-testid="btn-cuentas"><Landmark /> Cuentas</Button>}
          {puedeAjustarComprobante && <Button size="sm" variant="outline" onClick={() => setPerfilesAbierto(true)} data-testid="btn-comprobante-perfiles"><ShieldCheck /> Comprobante por perfil</Button>}
          <Button size="sm" onClick={() => setRegistrar(true)} data-testid="btn-registrar"><Plus /> Registrar pago</Button>
        </span>
      </div>

      {pestana === "POR_VALIDAR" && (
        <>
          <div className="grid grid-cols-4 gap-2" data-testid="kpis">
            <Kpi t="Por validar" v={soles((r?.porValidar.total ?? 0) + rendTotal)} sub={`${porValidar} pagos`} />
            <Kpi t="El más antiguo" v={r && r.porValidar.cantidad ? haceX(r.masAntiguoMinutos) : "—"} alerta={!!r && r.masAntiguoMinutos >= r.umbralMinutos} sub={r && r.masDe4h ? `${r.masDe4h} con más de 4 h` : undefined} />
            <Kpi t="Nº repetido" v={String(r?.repetidos ?? 0)} alerta={!!r && r.repetidos > 0} />
            <Kpi t="Validados hoy" v={soles(r?.validadosHoy.total)} sub={`${r?.validadosHoy.cantidad ?? 0} pagos`} />
          </div>

          <div className="rounded-xl border bg-white">
            <div className="flex items-center gap-3 px-3 py-1.5">
              <button className="flex items-center gap-1 text-xs font-medium text-[#6B7280]" onClick={() => setFiltrosAbiertos((v) => !v)} data-testid="toggle-filtros">
                Filtros {filtrosAbiertos ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
              </button>
              <span className="truncate text-xs text-[#6B7280]">{cuenta ? 'Cuenta elegida' : 'Todas las cuentas'} · {chipDef.t}{qDeb ? ` · «${qDeb}»` : ''}</span>
              <span className="ml-auto">
                {isAdmin ? (
                  <Button size="sm" disabled={enLote.length === 0} onClick={() => setLote(true)} data-testid="btn-lote">
                    Aprobar {enLote.length} que coinciden · {soles(enLote.reduce((s, i) => s + i.monto, 0))}
                  </Button>
                ) : (
                  <span className="text-xs text-[#6B7280]" data-testid="nota-sin-lote">{MENSAJE_SOLO_ADMIN_LOTE}</span>
                )}
              </span>
            </div>
            {filtrosAbiertos && (
              <div className="space-y-2 border-t px-3 py-2">
                <div className="flex items-center gap-2">
                  <span className="shrink-0 text-xs font-medium text-[#6B7280]">Revisa por cuenta</span>
                  <div className="flex gap-2 overflow-x-auto pb-1" data-testid="chips-cuenta">
                    <button onClick={() => setCuenta("")} className={`shrink-0 rounded-full border px-3 py-1 text-xs ${cuenta === "" ? "border-[#156588] bg-[#156588] text-white" : "bg-white"}`}>Todas</button>
                    {(r?.cuentas ?? []).map((c) => (
                      <button key={c.id ?? "sin"} onClick={() => setCuenta(c.id ?? "SIN_CUENTA")} className={`shrink-0 rounded-full border px-3 py-1 text-xs ${cuenta === (c.id ?? "SIN_CUENTA") ? "border-[#156588] bg-[#156588] text-white" : "bg-white"}`}>
                        {c.nombre} · {c.cantidad} · {soles(c.deberiaLlegar)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {CHIPS.map((c) => (
                    <button key={c.k} onClick={() => setChip(c.k)} data-testid={`chip-${c.k}`} className={`rounded-full border px-3 py-1 text-xs ${chip === c.k ? "border-[#4C2FB5] bg-[#4C2FB5] text-white" : "bg-white"}`}>{c.t}</button>
                  ))}
                  <div className="relative ml-auto">
                    <Search className="absolute left-2 top-1.5 size-4 text-[#6B7280]" />
                    <input className="h-8 w-56 rounded-md border pl-8 pr-2 text-sm" placeholder="Pedido, cliente o Nº de operación" value={q} onChange={(e) => setQ(e.target.value)} data-testid="buscar" />
                  </div>
                </div>
              </div>
            )}
          </div>

        </>
      )}

      {pestana === "POR_VALIDAR" && (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(400px,42%)_minmax(0,1fr)] gap-3">
          <div className="min-h-0 overflow-y-auto rounded-xl border bg-white" data-testid="lista-pagos">
            {lista.isLoading && <p className="p-4 text-sm text-[#6B7280]">Cargando…</p>}
            <PorRendirLista filas={porRendir} />
            {rendiciones.map((x) => (
              <FilaRendicion key={x.id} rendicion={x} elegida={rend?.id === x.id} onElegir={() => setRendId(x.id)} />
            ))}
            {!lista.isLoading && items.length === 0 && rendiciones.length === 0 && (
              <p className="p-6 text-center text-sm text-[#6B7280]" data-testid="vacio">
                {porValidar === 0 ? MENSAJE_AL_DIA : MENSAJE_VACIO}
              </p>
            )}
            {items.map((p) => (
              <button
                key={p.id}
                onClick={() => { setRendId(null); setSelId(p.id); }}
                data-testid="fila-pago"
                className={`flex w-full items-start gap-2 border-b px-3 py-2 text-left hover:bg-gray-50 ${!rend && selId === p.id ? "bg-[#4C2FB5]/5 ring-1 ring-inset ring-[#4C2FB5]" : ""}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-[#1F2937]">{p.cliente}</span>
                    <span className={`shrink-0 rounded-full border px-2 text-[11px] ${REVISION_LABEL[p.revision].clase}`}>{REVISION_LABEL[p.revision].texto}</span>
                    {sinComprobante(p) && <span className="shrink-0 rounded-full border border-amber-300 bg-amber-50 px-2 text-[11px] text-amber-800" data-testid="chip-sin-comprobante">Sin comprobante</span>}
                  </span>
                  <span className="block truncate text-xs text-[#6B7280]">
                    {p.orderNumber} · {ORIGEN_LABEL[p.origen]} · {cuentaLabel(p)}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-semibold text-[#1F2937]">{soles(p.monto)}</span>
                  <span className={`block text-xs ${p.antiguo ? "font-medium text-red-700" : "text-[#6B7280]"}`}>{haceX(p.minutos)}</span>
                </span>
              </button>
            ))}
          </div>
          <div className="min-h-0 overflow-hidden rounded-xl border bg-white">
            {rend ? (
              <DetalleRendicion
                rendicion={rend}
                puedeValidar={puedeValidar}
                ocupado={ocupado}
                onAprobar={() => enRendicion(() => validarPagosService.aprobarRendicion(rend.id), `Aprobado ${soles(rend.amount)} · ${rend.driverName}`, MENSAJE_ERROR_APROBAR)}
                onRechazar={() => setRendRechazo(rend)}
                onCorregir={() => setRendMonto(rend)}
              />
            ) : actual ? (
              <Detalle
                pago={actual}
                isAdmin={isAdmin}
                puedeValidar={puedeValidar}
                ocupado={ocupado}
                onAprobar={() => aprobar(actual)}
                onRechazar={() => setRechazando(actual)}
                onCorregir={() => setCorrigiendo(actual)}
                onAmpliar={() => setLightbox(Math.max(0, items.findIndex((i) => i.id === actual.id)))}
                onRevertir={() => revertir(actual)}
              />
            ) : (
              <p className="p-6 text-center text-sm text-[#6B7280]">Elige un pago para ver el detalle.</p>
            )}
          </div>
        </div>
      )}

      {(pestana === "APROBADO" || pestana === "RECHAZADO") && (
        <div className="grid min-h-0 grid-cols-[minmax(0,1fr)] gap-3 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
          <TablaHistorica
            tipo={pestana}
            items={items}
            total={lista.data?.total ?? 0}
            page={page}
            pageSize={lista.data?.pageSize ?? 50}
            isAdmin={isAdmin}
            puedeValidar={puedeValidar}
            q={q}
            setQ={setQ}
            desde={desde}
            hasta={hasta}
            setDesde={setDesde}
            setHasta={setHasta}
            exportando={exportando}
            setPage={setPage}
            onAbrir={(p) => setSelId(p.id)}
            onRevertir={revertir}
            onExportar={exportar}
          />
          <div className="min-h-0 overflow-hidden rounded-xl border bg-white">
            {actual ? (
              <Detalle pago={actual} isAdmin={isAdmin} puedeValidar={puedeValidar} ocupado={ocupado} onAprobar={() => undefined} onRechazar={() => undefined} onCorregir={() => undefined} onAmpliar={() => setLightbox(Math.max(0, items.findIndex((i) => i.id === actual.id)))} onRevertir={() => revertir(actual)} />
            ) : (
              <p className="p-6 text-center text-sm text-[#6B7280]">Elige un pago para ver el detalle.</p>
            )}
          </div>
        </div>
      )}

      {pestana === "PRECUADRE" && isAdmin && <Precuadre cuentas={cuentasQ.data ?? []} />}

      <ModalRechazo pago={rechazando} abierto={!!rechazando} ocupado={ocupado} onCerrar={() => setRechazando(null)} onConfirmar={rechazar} />
      <ModalMonto pago={corrigiendo} abierto={!!corrigiendo} ocupado={ocupado} onCerrar={() => setCorrigiendo(null)} onConfirmar={corregir} />
      <ModalRechazoRendicion
        rendicion={rendRechazo}
        ocupado={ocupado}
        onCerrar={() => setRendRechazo(null)}
        onConfirmar={(motivo) => rendRechazo && enRendicion(() => validarPagosService.rechazarRendicion(rendRechazo.id, motivo), "Rendición rechazada. El monto vuelve a quedar por rendir.", "No se pudo rechazar. Intenta de nuevo.")}
      />
      <ModalMonto
        pago={montoRendicion}
        abierto={!!rendMonto}
        ocupado={ocupado}
        guardar="Aprobar con este monto"
        onCerrar={() => setRendMonto(null)}
        onConfirmar={(monto, nota) => rendMonto && enRendicion(() => validarPagosService.aprobarRendicion(rendMonto.id, { monto, nota }), `Aprobado ${soles(monto)} · ${rendMonto.driverName}`, MENSAJE_ERROR_APROBAR)}
      />
      <ModalQueCambio abierto={queCambio} onCerrar={() => setQueCambio(false)} />
      <ModalLote
        pagos={enLote}
        aviso={Math.max(0, items.length - enLote.length)}
        adminNombre={yo.data?.nombre ?? ""}
        abierto={lote}
        ocupado={ocupado}
        onCerrar={() => setLote(false)}
        onConfirmar={confirmarLote}
      />
      {lightbox !== null && (
        <Lightbox
          pagos={items}
          indice={lightbox}
          setIndice={setLightbox}
          puedeValidar={puedeValidar}
          onCerrar={() => setLightbox(null)}
          onAprobarSiguiente={async (p) => {
            await aprobar(p);
            setLightbox((i) => (i !== null && i < items.length - 1 ? i : null));
          }}
        />
      )}
      <RegistrarPago
        abierto={registrar}
        onCerrar={() => setRegistrar(false)}
        isAdmin={isAdmin}
        usuario={yo.data?.nombre ?? ""}
        rol={yo.data?.rol ?? ""}
        cuentas={cuentasQ.data ?? []}
        onRegistrado={refrescar}
      />
      {puedeAjustarComprobante && perfilesAbierto && <ComprobantePerfiles abierto={perfilesAbierto} onCerrar={() => setPerfilesAbierto(false)} />}
      {isAdmin && <CuentasAdmin abierto={cuentasAbierto} onCerrar={() => setCuentasAbierto(false)} cuentas={cuentasQ.data ?? []} onCambio={() => { qc.invalidateQueries({ queryKey: ["vp-cuentas"] }); refrescar(); }} />}
    </div>
  );
}
