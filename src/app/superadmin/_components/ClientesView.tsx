"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PanelNoDisponible, PanelSkeleton } from "@/components/panel-control/PanelStates";
import { Pagination } from "@/components/ui/pagination";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatSoles } from "@/features/panel-control/shared/utils/format";
import { useConEspera } from "@/hooks/useConEspera";
import { useAdminClients, useSuperadminCompanies, useUsersSummary } from "@/hooks/useSuperadminData";
import { useClienteFicha, useClientesPagina } from "@/hooks/useSuperadminListas";
import { ESPERA_FILTRO_URL_MS, useFiltrosUrl } from "@/hooks/useFiltrosUrl";
import { diaCorto, haceTexto, limaDay } from "@/lib/superadmin/fechas";
import { blockProblem, fullName, gatewayLabel } from "@/lib/superadmin/model";
import { descargarTabla } from "@/lib/superadmin/excel";
import type {
  AdminInsightsFicha,
  ChipClientes,
  FuenteInsights,
  InsightsFilterCounts,
  InsightsRow,
  OrdenClientes,
  ParamsClientes,
  UsoClientes,
} from "@/lib/superadmin/types";
import { AdminTable, type ColumnaTabla, type OrdenTabla } from "@/app/administracion/_components/ui";
import { cn } from "@/lib/utils";
import { getClientesPagina } from "@/services/superadminListas";
import { ClienteFicha } from "./ClienteFicha";
import { NuevaEmpresaModal } from "./NuevaEmpresaModal";
import {
  BotonExcel,
  Definicion,
  ESTADO_CLIENTE,
  ESTADO_USO,
  EstadoCliente,
  EstadoUso,
  Pastilla,
  PastillaConRazones,
} from "./ui";

// FEAT-37 — Clientes (tanda-1-diseno §6.2): una fila por empresa más las de quienes pagaron sin empresa. T5-1 (regla de
// oro): las filas, sus estados, sus señales y la cuenta de cada chip llegan calculados en `admin/insights`. T5-7: el
// servidor filtra, busca, ordena y pagina (de a 25); acá se piden la página y la ficha, y se pintan. Los filtros, la
// búsqueda, el orden y la página viven en la URL.

type ClientRow = InsightsRow;
type Uso = "todas" | UsoClientes;

const POR_PAGINA = 25;

/** Id del filtro que también usa el aviso «N empresas sin acceso siguen conectadas» del Resumen (`?filtro=`). */
const FILTRO_CONECTADA_SIN_ACCESO = "conectada-sin-acceso";

/** Los chips. Qué filas entran en cada uno y su cuenta (`filterCounts`) lo decide el servidor. */
const FILTROS: { id: ChipClientes; label: string; integraciones?: boolean }[] = [
  { id: "todos", label: "Todos" },
  { id: "pagan", label: "Pagan" },
  { id: "mora", label: "En mora" },
  { id: "se-fueron", label: "Se fueron" },
  { id: "sin-plan", label: "Sin plan" },
  { id: "cortesia", label: "Cortesía" },
  { id: "sin-empresa", label: "Sin empresa" },
  { id: "sin-canal", label: "Sin canal" },
  { id: "suspendidas", label: "Suspendidas" },
  // Plan 18 F2: lo que cortaría INTEGRATIONS_ENFORCEMENT. Sin el bloque de integraciones el chip no se muestra y un enlace
  // a este filtro se ve como «Todos» (el servidor tampoco lo aplica).
  { id: FILTRO_CONECTADA_SIN_ACCESO, label: "Conectada y sin acceso", integraciones: true },
  { id: "en-riesgo", label: "En riesgo" },
  { id: "con-oportunidad", label: "Con oportunidad" },
];
// Filtros que solo se abren desde un enlace (los avisos de «Qué atender hoy»): no tienen chip fijo; mientras están activos
// aparece uno con su cuenta y una ✕ para quitarlo.
const FILTROS_DE_ENLACE: { id: ChipClientes; label: string; integraciones?: boolean }[] = [
  { id: "renovacion-apagada", label: "Renovación apagada" },
  { id: "baja-programada", label: "Baja programada" },
];

const USOS: { id: Uso; label: string }[] = [
  { id: "todas", label: "Todo uso" },
  { id: "activa", label: "Activa" },
  { id: "fria", label: "Fría" },
  { id: "abandonada", label: "Abandonada" },
  { id: "recibe-sin-uso", label: "Recibe pedidos y nadie entra" },
];

/** Las columnas que el servidor sabe ordenar (las mismas `id` de la tabla). */
const ORDENES: OrdenClientes[] = [
  "empresa",
  "estado",
  "senales",
  "plan",
  "mrr",
  "vence",
  "pago",
  "uso",
  "ingreso",
  "trabajados",
  "integraciones",
];
const esOrden = (valor: string): valor is OrdenClientes => (ORDENES as string[]).includes(valor);

/**
 * Las fuentes que el backend no pudo leer y que Clientes avisa, con lo que se pierde. `subscriptions` nunca llega en
 * ERROR (si cae, cae la respuesta entera); las integraciones tienen su propia franja; `sunatProblems` solo sirve al Resumen.
 */
const FUENTES_CLIENTES: { fuente: FuenteInsights; nombre: string; consecuencia: string; riesgo?: boolean }[] = [
  { fuente: "companies", nombre: "empresas", consecuencia: "esas columnas dicen «sin datos»" },
  { fuente: "users", nombre: "usuarios", consecuencia: "esas columnas dicen «sin datos»", riesgo: true },
  { fuente: "usage", nombre: "uso", consecuencia: "esas columnas dicen «sin datos»", riesgo: true },
  { fuente: "sunat", nombre: "comprobantes de SUNAT", consecuencia: "el aviso de riesgo cuenta sin esa regla" },
];

function planYAddOns(r: ClientRow): string {
  if (!r.client?.plan) return "—";
  const extras = r.client.addOns.map((a) => a.name);
  if (r.client.extraRucs.length > 0) extras.push(`${r.client.extraRucs.length} RUC extra`);
  return [r.client.plan, ...extras].join(" + ");
}

function trabajadosTexto(r: ClientRow): string {
  if (!r.companyId) return "—";
  if (!r.usage) return "sin datos";
  const u = r.usage;
  const flecha = u.worked > u.workedPrev ? " ▲" : u.worked < u.workedPrev ? " ▼" : "";
  return `${u.worked}${flecha}${r.receivesNobodyEnters ? ` · recibe ${u.created + u.leads}` : ""}`;
}

const ultimoIngresoTexto = (r: ClientRow, now: Date): string => (r.signInKnown ? haceTexto(r.lastSignInAt, now) : "sin datos");

const nombresIntegraciones = (r: ClientRow): string => (r.integrations ?? []).map((i) => i.name).join(", ");

/** Lo mismo que dice la pantalla: «Ninguna» si el servicio respondió sin nada, «sin datos» si no llegó. */
const integracionesParaExcel = (r: ClientRow): string =>
  r.integrations === null ? "sin datos" : r.integrations.length === 0 ? "Ninguna" : nombresIntegraciones(r);

/** La cuenta de un chip tal como la manda el backend; null = le falta una fuente: «—», nunca un cero inventado. */
const cuenta = (conteos: InsightsFilterCounts, id: ChipClientes): number | string => {
  const n = conteos[id];
  return typeof n === "number" ? n : "—";
};

/** Lo que de la lista vive en la URL. Un filtro nuevo es una clave más acá. `ficha` no es un filtro: es la empresa con la que
 * llega un enlace de otra pantalla (el buscador global de la barra superior: `?ficha=<key>`). Abrirla desde la lista no
 * escribe la URL; cerrar una que llegó por enlace sí la quita, para que el mismo enlace se pueda volver a abrir. */
const CLAVES_URL = ["filtro", "uso", "exentas", "q", "pagina", "orden", "dir", "ficha"] as const;

const estadoHttp = (error: unknown): number | undefined => (error as { response?: { status?: number } } | null)?.response?.status;

/**
 * La ficha cuando todavía no hay fila que mostrar: cargando, el cliente no existe (404), falta la fuente de empresas (503)
 * u otra falla. Con la fila, la pinta `ClienteFicha`.
 */
function FichaSinFila({
  consulta,
  onClose,
}: {
  consulta: { isError: boolean; error: unknown; isFetching: boolean; refetch: () => unknown };
  onClose: () => void;
}) {
  const estado = consulta.isError ? estadoHttp(consulta.error) : undefined;
  const titulo = !consulta.isError
    ? "Cargando la ficha…"
    : estado === 404
      ? "No existe ese cliente"
      : estado === 401 || estado === 403
        ? "Tu cuenta no tiene permiso para ver este cliente"
        : "No se pudo leer la ficha";
  const reintentar = consulta.isError && estado !== 404 && estado !== 401 && estado !== 403;
  return (
    <Sheet open onOpenChange={(abrir) => !abrir && onClose()}>
      <SheetContent className="w-full overflow-y-auto bg-pc-card text-pc-text sm:max-w-xl">
        <SheetHeader>
          <SheetTitle className="text-lg font-bold text-pc-text">{titulo}</SheetTitle>
          <SheetDescription className="text-[13px] text-pc-text-muted">
            {estado === 404
              ? "El enlace puede ser viejo o el cliente ya no está en el panel."
              : consulta.isError
                ? "El resto del panel sigue funcionando."
                : "Un momento."}
          </SheetDescription>
        </SheetHeader>
        {estado === 503 && (
          <p className="mt-3 rounded-xl border border-pc-bad/30 bg-pc-bad-soft p-3 text-[12px] text-pc-bad">
            No se pudo leer empresas: la ficha de esta empresa no se puede armar ahora.
          </p>
        )}
        {reintentar && (
          <button
            type="button"
            onClick={() => void consulta.refetch()}
            disabled={consulta.isFetching}
            className="mt-3 rounded-lg border border-pc-border px-3 py-1.5 text-[12px] font-semibold outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary disabled:opacity-50"
          >
            Reintentar
          </button>
        )}
      </SheetContent>
    </Sheet>
  );
}

export function ClientesView({ now: nowProp }: { now?: Date }) {
  const [now] = useState(() => nowProp ?? new Date());
  const params = useSearchParams();

  // La ficha muestra el canal (y su lista), el teléfono, las tiendas y el cuestionario de la empresa: datos que el backend no
  // agrega. No frenan la lista; sin ellos esas líneas dicen «—».
  const clients = useAdminClients();
  const companies = useSuperadminCompanies();
  const users = useUsersSummary();

  const { valores, cambiar } = useFiltrosUrl(CLAVES_URL, { conEspera: ["q"], ruta: "/superadmin/clientes" });
  // Un valor desconocido en la URL (un enlace viejo) se ve como «Todos» / «Todo uso» y no se manda: el servidor lo
  // rechazaría.
  const filtroDeEnlace = FILTROS_DE_ENLACE.find((f) => f.id === valores.filtro) ?? null;
  const filtroPedido = filtroDeEnlace ?? FILTROS.find((f) => f.id === valores.filtro) ?? FILTROS[0];
  const uso: Uso = USOS.some((u) => u.id === valores.uso) ? (valores.uso as Uso) : "todas";
  const soloExentas = valores.exentas === "1";
  const busqueda = valores.q;
  // Lo que se ve en la caja cambia con cada tecla; al servidor va cuando se deja de escribir (como la URL).
  const busquedaPedida = useConEspera(busqueda.trim(), ESPERA_FILTRO_URL_MS);
  const pagina = Math.max(1, Number.parseInt(valores.pagina, 10) || 1);
  const orden: OrdenTabla | null = esOrden(valores.orden)
    ? { id: valores.orden, dir: valores.dir === "asc" ? "asc" : "desc" }
    : null;
  // Se guarda la clave y no una copia: después de una acción la ficha se vuelve a pedir y muestra la fila nueva.
  const [abiertaKey, setAbiertaKey] = useState<string | null>(params?.get("ficha") ?? null);
  // Estando ya en Clientes, otro `?ficha=` (una nueva búsqueda global) no vuelve a montar la vista: la ficha sigue a la URL.
  const fichaDeEnlace = valores.ficha;
  useEffect(() => {
    if (fichaDeEnlace) setAbiertaKey(fichaDeEnlace);
  }, [fichaDeEnlace]);
  const cerrarFicha = () => {
    setAbiertaKey(null);
    if (fichaDeEnlace) cambiar({ ficha: null });
  };
  const [nuevaEmpresa, setNuevaEmpresa] = useState(false);
  const [exportando, setExportando] = useState(false);

  const pedido: ParamsClientes = {
    page: pagina,
    pageSize: POR_PAGINA,
    filtro: filtroPedido.id === "todos" ? null : filtroPedido.id,
    uso: uso === "todas" ? null : uso,
    exentas: soloExentas,
    q: busquedaPedida,
    sort: (orden?.id as OrdenClientes | undefined) ?? null,
    dir: orden?.dir ?? "desc",
  };
  const insights = useClientesPagina(pedido);
  const data = insights.data;
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const empresaPorId = useMemo(() => new Map((companies.data ?? []).map((c) => [c.id, c])), [companies.data]);

  // La ficha se pide por su clave. Si la fila está en la página que se ve, se muestra en el acto con esos datos (con las
  // empresas del dueño que están en la página) mientras llega la del servidor.
  const filaDeLaPagina = abiertaKey ? rows.find((r) => r.key === abiertaKey) : undefined;
  const fichaConocida = useMemo<AdminInsightsFicha | undefined>(() => {
    if (!data || !filaDeLaPagina) return undefined;
    const delDueño = filaDeLaPagina.ownerId ? rows.filter((r) => r.ownerId === filaDeLaPagina.ownerId && r.companyId) : [];
    return {
      generatedAt: data.generatedAt,
      today: data.today,
      sources: data.sources,
      thresholds: data.thresholds,
      riskHelp: data.riskHelp,
      row: filaDeLaPagina,
      ownerCompanies: delDueño.map((r) => ({ key: r.key, companyId: r.companyId as string, name: r.name })),
    };
  }, [data, rows, filaDeLaPagina]);
  const ficha = useClienteFicha(abiertaKey, fichaConocida);
  const abierta = abiertaKey ? (ficha.data?.row ?? null) : null;
  // Las empresas del dueño de la ficha abierta: «Cortar ahora» pide elegir cuál si tiene más de una. `ClienteFicha` solo lee
  // de cada una `companyId`, `name`, `exempt` y `suspended`; el backend no manda la exención ni la suspensión de las otras:
  // salen de la página si están en ella (si no, no se avisa que sigue entrando).
  const empresasDelDueño = useMemo<ClientRow[]>(() => {
    if (!abierta) return [];
    return (ficha.data?.ownerCompanies ?? []).map((e) => {
      const conocida = e.key === abierta.key ? abierta : rows.find((r) => r.key === e.key);
      return {
        ...abierta,
        key: e.key,
        companyId: e.companyId,
        name: e.name,
        exempt: conocida?.exempt ?? false,
        suspended: conocida?.suspended ?? false,
      };
    });
  }, [abierta, ficha.data?.ownerCompanies, rows]);

  // Una página que quedó más allá del final (otro filtro, menos clientes) vuelve a la última que existe.
  const total = data?.meta?.total;
  const vieja = insights.isPlaceholderData;
  useEffect(() => {
    if (total === undefined || vieja) return;
    const ultima = Math.max(1, Math.ceil(total / POR_PAGINA));
    if (pagina > ultima) cambiar({ pagina: ultima > 1 ? String(ultima) : null });
  }, [total, vieja, pagina, cambiar]);

  if (insights.isError && !data) {
    return (
      <PanelNoDisponible
        titulo={
          blockProblem(insights.error) === "permiso"
            ? "Tu cuenta no tiene permiso para ver los clientes"
            : "No se pudo leer la lista de clientes"
        }
        mensaje="El resto del panel sigue funcionando."
        onRetry={() => void insights.refetch()}
        reintentando={insights.isFetching}
      />
    );
  }
  if (!data) return <PanelSkeleton variant="tabla" label="clientes" />;

  const integracionesCaidas = data.sources.integrations === "ERROR";
  // Un filtro que depende de una fuente que no llegó no se aplica (el servidor tampoco): la tabla vacía diría «ningún
  // cliente» y no es verdad.
  const filtroActual = filtroPedido.integraciones && integracionesCaidas ? FILTROS[0] : filtroPedido;
  const usoActual = USOS.find((u) => u.id === uso)!;
  const totalFiltrado = data.meta?.total ?? rows.length;
  const caidas = FUENTES_CLIENTES.filter((f) => data.sources[f.fuente] === "ERROR");
  // Cambiar un filtro, la búsqueda o el orden vuelve a la primera página.
  const filtrar = (cambios: Partial<Record<(typeof CLAVES_URL)[number], string | null>>) => cambiar({ ...cambios, pagina: null });

  const columnas: ColumnaTabla<ClientRow>[] = [
    {
      id: "empresa",
      header: "Empresa",
      align: "left",
      cell: (r) => (
        <div className="min-w-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setAbiertaKey(r.key);
            }}
            className="max-w-[16rem] truncate text-left font-semibold text-pc-text outline-none hover:text-pc-primary hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary"
          >
            {r.name}
          </button>
          {r.companyId && r.owner && <p className="max-w-[16rem] truncate text-[11px] text-pc-text-muted">{fullName(r.owner)}</p>}
        </div>
      ),
      ordenServidor: true,
    },
    {
      id: "estado",
      header: "Estado",
      align: "left",
      cell: (r) => (
        <div className="flex flex-wrap items-center gap-1">
          <EstadoCliente state={r.state} />
          {r.exempt && <Pastilla tono="info">Exenta</Pastilla>}
          {r.paidWithoutCompany && <Pastilla tono="bad">Pagó sin empresa</Pastilla>}
          {r.renewalOff && <Pastilla tono="warn">Renovación apagada</Pastilla>}
          {r.signals.risk.length > 0 && (
            <PastillaConRazones tono="bad" razones={r.signals.risk.map((s) => s.detail)}>
              En riesgo
            </PastillaConRazones>
          )}
        </div>
      ),
      ordenServidor: true,
    },
    {
      id: "senales",
      header: "Señales",
      align: "left",
      cell: (r) => {
        // La columna cuenta REGLAS (las cuenta el backend); el tooltip lista cada señal (dos add-ons sin uso son una regla y
        // dos líneas).
        const { count, risk, opportunities } = r.signals;
        if (count.risk === 0 && count.opportunities === 0) return <span className="text-pc-text-muted">—</span>;
        return (
          <div className="flex flex-wrap items-center gap-1">
            {count.risk > 0 && (
              <PastillaConRazones tono="bad" razones={risk.map((s) => s.detail)}>
                {`${count.risk} de riesgo`}
              </PastillaConRazones>
            )}
            {count.opportunities > 0 && (
              <PastillaConRazones tono="info" razones={opportunities.map((s) => s.detail)}>
                {`${count.opportunities} ${count.opportunities === 1 ? "oportunidad" : "oportunidades"}`}
              </PastillaConRazones>
            )}
          </div>
        );
      },
      // Primero las de riesgo, luego las oportunidades (lo ordena el servidor).
      ordenServidor: true,
    },
    { id: "plan", header: "Plan y add-ons", align: "left", cell: planYAddOns, ordenServidor: true },
    {
      id: "mrr",
      header: "S/ por mes",
      cell: (r) => (r.client && r.client.mrr > 0 ? formatSoles(r.client.mrr) : "—"),
      ordenServidor: true,
    },
    { id: "vence", header: "Vence", cell: (r) => diaCorto(r.client?.endDate), ordenServidor: true },
    { id: "pago", header: "Pago", align: "left", cell: (r) => gatewayLabel(r.client?.gateway), ordenServidor: true },
    {
      id: "uso",
      header: "Uso",
      align: "left",
      cell: (r) => (!r.companyId ? "—" : <EstadoUso estado={r.usageState} />),
      ordenServidor: true,
    },
    { id: "ingreso", header: "Últ. ingreso", align: "left", cell: (r) => ultimoIngresoTexto(r, now), ordenServidor: true },
    { id: "trabajados", header: "Trabajados 30 d", cell: trabajadosTexto, ordenServidor: true },
    {
      id: "integraciones",
      header: "Integraciones",
      align: "left",
      cell: (r) =>
        r.integrations === null ? (
          "—"
        ) : r.integrations.length === 0 ? (
          <span className="text-pc-text-muted">Ninguna</span>
        ) : (
          <span className="block max-w-[16rem] truncate" title={nombresIntegraciones(r)}>
            {nombresIntegraciones(r)}
          </span>
        ),
      ordenServidor: true,
    },
  ];

  // El Excel trae del servidor TODO lo filtrado (`page_size=all`), con la búsqueda que dice la caja, en el orden elegido.
  const exportar = async () => {
    setExportando(true);
    try {
      const todo = await getClientesPagina({ ...pedido, page: 1, pageSize: "all", q: busqueda.trim() });
      await descargarTabla({
        titulo: "Superadmin - Clientes",
        filtros: [
          ["Estado", filtroActual.label],
          ["Uso", usoActual.label],
          ["Solo exentas", soloExentas ? "Sí" : "No"],
          ["Búsqueda", busqueda || "—"],
        ],
        hoja: "Clientes",
        columnas: [
          { header: "Empresa", key: "empresa", width: 32 },
          { header: "Dueño", key: "dueno", width: 28 },
          { header: "Correo", key: "correo", width: 30 },
          { header: "Teléfono", key: "telefono", width: 16 },
          { header: "Estado", key: "estado", width: 12 },
          { header: "Plan y add-ons", key: "plan", width: 30 },
          { header: "S/ por mes", key: "mrr", width: 12, numFmt: '"S/" #,##0.00' },
          { header: "Vence", key: "vence", width: 12 },
          { header: "Pago", key: "pago", width: 10 },
          { header: "Uso", key: "uso", width: 12 },
          { header: "Último ingreso", key: "ingreso", width: 16 },
          { header: "Creados 30 d", key: "creados", width: 12 },
          { header: "Leads 30 d", key: "leads", width: 12 },
          { header: "Trabajados 30 d", key: "trabajados", width: 14 },
          { header: "Entregados 30 d", key: "entregados", width: 14 },
          { header: "Integraciones", key: "integraciones", width: 32 },
        ],
        filas: todo.rows.map((r) => ({
          empresa: r.name,
          dueno: fullName(r.owner),
          correo: r.owner?.email ?? "",
          telefono: r.owner?.phoneNumber ?? (r.companyId ? empresaPorId.get(r.companyId)?.phone : undefined) ?? "",
          estado: r.state ? ESTADO_CLIENTE[r.state].texto : "sin datos",
          plan: planYAddOns(r),
          mrr: r.client?.mrr ?? null,
          vence: r.client?.endDate ?? "",
          pago: gatewayLabel(r.client?.gateway),
          uso: r.usageState ? ESTADO_USO[r.usageState].texto : "",
          ingreso: r.signInKnown ? (r.lastSignInAt ? limaDay(r.lastSignInAt) : "nunca") : "sin datos",
          creados: r.usage?.created ?? null,
          leads: r.usage?.leads ?? null,
          trabajados: r.usage?.worked ?? null,
          entregados: r.usage?.delivered ?? null,
          integraciones: integracionesParaExcel(r),
        })),
      });
    } catch {
      toast.error("No se pudo armar el Excel de clientes");
    } finally {
      setExportando(false);
    }
  };

  return (
    <div className="space-y-4">
      {caidas.length > 0 && (
        <ul className="space-y-1 rounded-xl border border-pc-bad/30 bg-pc-bad-soft p-3 text-[12px] text-pc-bad">
          {caidas.map((f) => (
            <li key={f.fuente} className="flex items-center gap-2">
              <span>{`No se pudo leer ${f.nombre}: ${f.consecuencia}.`}</span>
              <button type="button" onClick={() => void insights.refetch()} className="font-semibold underline">
                Reintentar
              </button>
              {f.riesgo && <span>El aviso de riesgo cuenta sin esa regla.</span>}
            </li>
          ))}
        </ul>
      )}
      {integracionesCaidas && (
        <ul className="space-y-1 rounded-xl border border-pc-bad/30 bg-pc-bad-soft p-3 text-[12px] text-pc-bad">
          <li className="flex items-center gap-2">
            <span>No se pudo leer integraciones: esa columna dice «—» y el filtro «Conectada y sin acceso» no se ofrece.</span>
            <button type="button" onClick={() => void insights.refetch()} className="font-semibold underline">
              Reintentar
            </button>
          </li>
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Estado del cliente" className="flex flex-wrap gap-1">
          {FILTROS.filter((f) => !f.integraciones || !integracionesCaidas).map((f) => {
            const activo = filtroActual.id === f.id;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={activo}
                onClick={() => filtrar({ filtro: f.id === "todos" ? null : f.id })}
                className={cn(
                  "rounded-full border px-3 py-1 text-[12px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-pc-primary",
                  activo ? "border-pc-primary bg-pc-primary text-white" : "border-pc-border bg-pc-card text-pc-text hover:border-pc-primary",
                )}
              >
                {f.label} <span className="tabular-nums opacity-80">{cuenta(data.filterCounts, f.id)}</span>
              </button>
            );
          })}
          <span className="inline-flex items-center">
            <Definicion termino="En riesgo">{data.riskHelp}</Definicion>
          </span>
          {filtroDeEnlace && (
            <button
              type="button"
              aria-label={`Quitar filtro ${filtroDeEnlace.label}`}
              onClick={() => filtrar({ filtro: null })}
              className="rounded-full border border-pc-primary bg-pc-primary px-3 py-1 text-[12px] font-semibold text-white"
            >
              {filtroDeEnlace.label} {cuenta(data.filterCounts, filtroDeEnlace.id)} ✕
            </button>
          )}
        </div>

        <select
          aria-label="Uso"
          value={uso}
          onChange={(e) => filtrar({ uso: e.target.value === "todas" ? null : e.target.value })}
          className="h-8 rounded-lg border border-pc-border bg-pc-card px-2 text-[12px] text-pc-text outline-none focus-visible:ring-2 focus-visible:ring-pc-primary"
        >
          {USOS.map((u) => (
            <option key={u.id} value={u.id}>
              {u.label}
            </option>
          ))}
        </select>

        <label className="flex items-center gap-1.5 text-[12px] text-pc-text">
          <input
            type="checkbox"
            checked={soloExentas}
            onChange={(e) => filtrar({ exentas: e.target.checked ? "1" : null })}
            className="size-4 accent-[var(--pc-primary)]"
          />
          Solo exentas
        </label>

        <input
          type="search"
          aria-label="Buscar cliente"
          placeholder="Buscar empresa, dueño, correo, RUC o plan…"
          value={busqueda}
          maxLength={100}
          onChange={(e) => filtrar({ q: e.target.value })}
          className="h-8 min-w-[14rem] flex-1 rounded-lg border border-pc-border bg-pc-card px-3 text-[12px] text-pc-text outline-none focus-visible:ring-2 focus-visible:ring-pc-primary sm:max-w-xs"
        />

        <div className="ml-auto flex gap-2">
          <BotonExcel
            onClick={() => void exportar()}
            disabled={exportando || totalFiltrado === 0}
            title={exportando ? "Armando el Excel con todos los clientes filtrados…" : undefined}
          />
          <button
            type="button"
            onClick={() => setNuevaEmpresa(true)}
            disabled={!users.data}
            title={users.data ? undefined : "Hace falta el listado de usuarios para buscar al dueño"}
            className="rounded-lg bg-pc-primary px-3 py-1.5 text-[12px] font-semibold text-white outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-pc-primary disabled:opacity-50"
          >
            Nueva empresa
          </button>
        </div>
      </div>

      {/* Mientras llega otra página o el resultado de otro filtro se ve la anterior, atenuada. */}
      <div aria-busy={vieja || undefined} className={cn("transition-opacity", vieja && "opacity-60")}>
        <AdminTable
          caption="Clientes"
          columns={columnas}
          rows={rows}
          getRowKey={(r) => r.key}
          itemName="clientes"
          onRowClick={(r) => setAbiertaKey(r.key)}
          emptyMessage="Ningún cliente con estos filtros"
          orden={orden}
          onOrdenChange={(o) => filtrar({ orden: o?.id ?? null, dir: o?.dir === "asc" ? "asc" : null })}
        />
        {totalFiltrado > 0 && (
          <Pagination
            currentPage={Math.min(pagina, Math.max(1, Math.ceil(totalFiltrado / POR_PAGINA)))}
            totalPages={Math.max(1, Math.ceil(totalFiltrado / POR_PAGINA))}
            totalItems={totalFiltrado}
            itemsPerPage={POR_PAGINA}
            onPageChange={(p) => cambiar({ pagina: p > 1 ? String(p) : null })}
            itemName="clientes"
          />
        )}
      </div>

      <ClienteFicha
        row={abierta}
        empresa={abierta?.companyId ? (empresaPorId.get(abierta.companyId) ?? null) : null}
        clients={clients.data ?? null}
        now={now}
        nowDialogos={nowProp}
        empresasDelDueño={empresasDelDueño}
        onOpenChange={(abrir) => {
          if (!abrir) cerrarFicha();
        }}
      />
      {abiertaKey && !abierta && <FichaSinFila consulta={ficha} onClose={cerrarFicha} />}

      {nuevaEmpresa && users.data && (
        <NuevaEmpresaModal open={nuevaEmpresa} onOpenChange={setNuevaEmpresa} users={users.data} />
      )}
    </div>
  );
}
