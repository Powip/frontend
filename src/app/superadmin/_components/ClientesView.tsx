"use client";

import { Ban, Building2, Download, Eye, Flame, LogIn, PlayCircle, Plus, RefreshCw, Target, Trash2, Upload, Users } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { PanelNoDisponible, PanelSkeleton } from "@/components/panel-control/PanelStates";
import { Pagination } from "@/components/ui/pagination";
import { formatNumber, formatSoles } from "@/features/panel-control/shared/utils/format";
import { useConEspera } from "@/hooks/useConEspera";
import { useSuperadminCompanies, useUsersSummary } from "@/hooks/useSuperadminData";
import { useClientesPagina } from "@/hooks/useSuperadminListas";
import { ESPERA_FILTRO_URL_MS, useFiltrosUrl } from "@/hooks/useFiltrosUrl";
import { TRIALS_EJEMPLO } from "@/lib/superadmin/ejemplo/empresas";
import {
  exportarEmpresas,
  extrasDelPlan,
  FILTROS_DE_ENLACE,
  FILTROS_EMPRESAS,
  nombresIntegraciones,
  type UsoEmpresas,
  USOS_EMPRESAS,
} from "@/lib/superadmin/exportarEmpresas";
import { diaCorto, haceTexto } from "@/lib/superadmin/fechas";
import { blockProblem, fullName, gatewayLabel } from "@/lib/superadmin/model";
import { guardarUltimaLista, hrefPerfil, puedeCambiarPlan } from "@/lib/superadmin/perfil";
import type {
  AdminClient,
  ChipClientes,
  FuenteInsights,
  InsightsFilterCounts,
  InsightsRow,
  OrdenClientes,
  ParamsClientes,
} from "@/lib/superadmin/types";
import { AdminTable, type ColumnaTabla, type OrdenTabla } from "@/app/administracion/_components/ui";
import { cn } from "@/lib/utils";
import { AltaDialog, type DestinoFicha } from "./acciones/AltaDialog";
import { CambiarPlanDialog } from "./acciones/CambiarPlanDialog";
import { SuspensionDialog } from "./acciones/SuspensionDialog";
import { InsigniaEjemplo, SoloEjemplo, todaviaNoDisponible } from "./ejemplo";
import { NuevaEmpresaModal } from "./NuevaEmpresaModal";
import {
  type AccionMenuFila,
  AvatarInicial,
  Definicion,
  EstadoCliente,
  EstadoUso,
  MenuFila,
  MasFiltros,
  Pastilla,
  PastillaConRazones,
  SuperKpi,
  Tarjeta,
} from "./ui";

// FEAT-37 — Clientes (tanda-1-diseno §6.2): una fila por empresa más las de quienes pagaron sin empresa. T5-1 (regla de
// oro): las filas, sus estados, sus señales y la cuenta de cada chip llegan calculados en `admin/insights`. T5-7: el
// servidor filtra, busca, ordena y pagina (de a 25); acá se pide la página y se pinta. Los filtros, la búsqueda, el orden y
// la página viven en la URL. T6-2a: la ficha ya no es un cajón de esta lista sino la página del Perfil 360
// (`/superadmin/clientes/[id]`); un `?ficha=<key>` viejo (un marcador, un aviso) redirige a ella. La lista es el
// «Directorio de Empresas» del mockup: KPIs con las cuentas de los chips, las columnas del mockup primero y las de hoy
// después, los filtros que el mockup no tiene en «Más filtros» y un menú por fila. El Excel vive en `exportarEmpresas`.

type ClientRow = InsightsRow;

const POR_PAGINA = 25;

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

/** Los botones de la cabecera del directorio (`.btn` y `.btn.primary` del mockup). */
const BOTON =
  "inline-flex items-center gap-1.5 rounded-lg border border-pc-border bg-pc-card px-3 py-1.5 text-[12px] font-semibold text-pc-text outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary disabled:opacity-50";
const BOTON_PRIMARIO =
  "inline-flex items-center gap-1.5 rounded-lg bg-pc-primary px-3 py-1.5 text-[12px] font-semibold text-white outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-pc-primary disabled:opacity-50";

function trabajadosTexto(r: ClientRow): string {
  if (!r.companyId) return "—";
  if (!r.usage) return "sin datos";
  const u = r.usage;
  const flecha = u.worked > u.workedPrev ? " ▲" : u.worked < u.workedPrev ? " ▼" : "";
  return `${u.worked}${flecha}${r.receivesNobodyEnters ? ` · recibe ${u.created + u.leads}` : ""}`;
}

/** Los pedidos creados en 30 días (`usage.created`, lo cuenta el servidor). */
function pedidosTexto(r: ClientRow): string {
  if (!r.companyId) return "—";
  return r.usage ? formatNumber(r.usage.created) : "sin datos";
}

const ultimoIngresoTexto = (r: ClientRow, now: Date): string => (r.signInKnown ? haceTexto(r.lastSignInAt, now) : "sin datos");

/** La cuenta de un chip tal como la manda el backend; null = le falta una fuente: «—», nunca un cero inventado. */
const cuenta = (conteos: InsightsFilterCounts, id: ChipClientes): number | string => {
  const n = conteos[id];
  return typeof n === "number" ? n : "—";
};

/** Lo que de la lista vive en la URL. Un filtro nuevo es una clave más acá. */
const CLAVES_URL = ["filtro", "uso", "exentas", "q", "pagina", "orden", "dir"] as const;

/** Lo que abre el menú de una fila: el diálogo se pinta fuera del menú (ver `MenuFila`). */
type AccionFila = { tipo: "plan"; client: AdminClient } | { tipo: "suspension"; companyId: string; suspendida: boolean };

export function ClientesView({ now }: { now?: Date }) {
  const router = useRouter();
  const params = useSearchParams();
  // Un enlace viejo a la ficha (`?ficha=<key>`: un marcador, un aviso, el buscador de antes) abre el Perfil 360 de esa fila.
  const fichaDeEnlace = params?.get("ficha") ?? "";
  useEffect(() => {
    if (fichaDeEnlace) router.replace(hrefPerfil(fichaDeEnlace));
  }, [fichaDeEnlace, router]);
  // Mientras redirige no se pide ni se pinta la lista: nadie la va a ver.
  if (fichaDeEnlace) return <PanelSkeleton variant="kpis" label="el Perfil 360" />;
  return <DirectorioEmpresas now={now} />;
}

function DirectorioEmpresas({ now: nowProp }: { now?: Date }) {
  const [now] = useState(() => nowProp ?? new Date());
  const router = useRouter();
  // «Volver a Empresas» del Perfil 360 vuelve a esta misma lista (su filtro, orden y página): se recuerda cada vez que la URL cambia.
  const consultaUrl = useSearchParams()?.toString() ?? "";
  useEffect(() => {
    guardarUltimaLista(consultaUrl);
  }, [consultaUrl]);

  // El teléfono de la empresa (para el Excel) viene de `GET /company`: el backend no lo agrega. No frena la lista.
  const companies = useSuperadminCompanies();
  const users = useUsersSummary();

  const { valores, cambiar } = useFiltrosUrl(CLAVES_URL, { conEspera: ["q"], ruta: "/superadmin/clientes" });
  // Un valor desconocido en la URL (un enlace viejo) se ve como «Todos» / «Todo uso» y no se manda: el servidor lo
  // rechazaría.
  const filtroDeEnlace = FILTROS_DE_ENLACE.find((f) => f.id === valores.filtro) ?? null;
  const filtroPedido = filtroDeEnlace ?? FILTROS_EMPRESAS.find((f) => f.id === valores.filtro) ?? FILTROS_EMPRESAS[0];
  const uso: UsoEmpresas = USOS_EMPRESAS.some((u) => u.id === valores.uso) ? (valores.uso as UsoEmpresas) : "todas";
  const soloExentas = valores.exentas === "1";
  const busqueda = valores.q;
  // Lo que se ve en la caja cambia con cada tecla; al servidor va cuando se deja de escribir (como la URL).
  const busquedaPedida = useConEspera(busqueda.trim(), ESPERA_FILTRO_URL_MS);
  const pagina = Math.max(1, Number.parseInt(valores.pagina, 10) || 1);
  const orden: OrdenTabla | null = esOrden(valores.orden)
    ? { id: valores.orden, dir: valores.dir === "asc" ? "asc" : "desc" }
    : null;
  const [nuevaEmpresa, setNuevaEmpresa] = useState(false);
  const [alta, setAlta] = useState(false);
  const [accion, setAccion] = useState<AccionFila | null>(null);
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
  const filtroActual = filtroPedido.integraciones && integracionesCaidas ? FILTROS_EMPRESAS[0] : filtroPedido;
  const totalFiltrado = data.meta?.total ?? rows.length;
  const caidas = FUENTES_CLIENTES.filter((f) => data.sources[f.fuente] === "ERROR");
  // Las cuentas de los chips (y de los KPIs) son sobre lo que dejan la búsqueda, el uso y «Solo exentas» (no el chip).
  const cuentasFiltradas = busquedaPedida !== "" || uso !== "todas" || soloExentas;
  const masFiltrosActivos = (uso !== "todas" ? 1 : 0) + (soloExentas ? 1 : 0);
  // Cambiar un filtro, la búsqueda o el orden vuelve a la primera página.
  const filtrar = (cambios: Partial<Record<(typeof CLAVES_URL)[number], string | null>>) => cambiar({ ...cambios, pagina: null });

  const accionesDe = (r: ClientRow): AccionMenuFila[] => {
    const acciones: AccionMenuFila[] = [
      { texto: "Ver perfil 360", icono: Eye, onSelect: () => router.push(hrefPerfil(r.key)) },
      // Diferencia deliberada (seguridad): todavía no se entra como otra cuenta.
      { texto: "Entrar como admin", icono: LogIn, onSelect: todaviaNoDisponible },
    ];
    const client = r.client;
    if (client && puedeCambiarPlan(r)) {
      acciones.push({ texto: "Cambiar plan", icono: RefreshCw, onSelect: () => setAccion({ tipo: "plan", client }) });
    }
    const companyId = r.companyId;
    if (companyId) {
      acciones.push({
        texto: r.suspended ? "Levantar suspensión" : "Suspender",
        icono: r.suspended ? PlayCircle : Ban,
        onSelect: () => setAccion({ tipo: "suspension", companyId, suspendida: r.suspended }),
      });
    }
    acciones.push({ texto: "Eliminar", icono: Trash2, onSelect: todaviaNoDisponible, peligro: true, separadorAntes: true });
    return acciones;
  };

  const columnas: ColumnaTabla<ClientRow>[] = [
    {
      id: "empresa",
      header: "Empresa",
      align: "left",
      cell: (r) => {
        const debajo = [r.company?.cuit ? `RUC ${r.company.cuit}` : null, r.companyId && r.owner ? fullName(r.owner) : null]
          .filter(Boolean)
          .join(" · ");
        return (
          <div className="flex min-w-0 items-center gap-2.5">
            <AvatarInicial nombre={r.name} id={r.key} />
            <div className="min-w-0">
              {/* Un enlace de verdad (Ctrl o el botón del medio abren pestaña nueva); la fila no navega además. */}
              <Link
                href={hrefPerfil(r.key)}
                onClick={(e) => e.stopPropagation()}
                className="block max-w-[16rem] truncate text-left font-semibold text-pc-text outline-none hover:text-pc-primary hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary"
              >
                {r.name}
              </Link>
              {debajo && <p className="max-w-[16rem] truncate text-[11px] text-pc-text-muted">{debajo}</p>}
            </div>
          </div>
        );
      },
      ordenServidor: true,
    },
    {
      id: "plan",
      header: "Plan",
      align: "left",
      cell: (r) => {
        if (!r.client?.plan) return "—";
        const extras = extrasDelPlan(r);
        return (
          <span className="inline-flex flex-wrap items-center gap-1">
            <Pastilla tono="teal">{r.client.plan}</Pastilla>
            {extras.length > 0 && <span className="text-[11px] text-pc-text-muted">{`+ ${extras.join(" + ")}`}</span>}
          </span>
        );
      },
      ordenServidor: true,
    },
    {
      id: "mrr",
      header: "MRR",
      cell: (r) => (r.client && r.client.mrr > 0 ? <span className="font-bold">{formatSoles(r.client.mrr)}</span> : "—"),
      ordenServidor: true,
    },
    { id: "pedidos", header: "Pedidos 30d", cell: pedidosTexto },
    { id: "usuarios", header: "Usuarios", cell: (r) => (r.signInKnown ? String(r.team.length) : "—") },
    {
      id: "ingreso",
      header: "Último acceso",
      align: "left",
      cell: (r) => <span className="text-pc-text-muted">{ultimoIngresoTexto(r, now)}</span>,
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
    { id: "vence", header: "Vence", cell: (r) => diaCorto(r.client?.endDate), ordenServidor: true },
    { id: "pago", header: "Pago", align: "left", cell: (r) => gatewayLabel(r.client?.gateway), ordenServidor: true },
    {
      id: "uso",
      header: "Uso",
      align: "left",
      cell: (r) => (!r.companyId ? "—" : <EstadoUso estado={r.usageState} />),
      ordenServidor: true,
    },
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
    {
      id: "acciones",
      header: <span className="sr-only">Acciones</span>,
      align: "right",
      cell: (r) => <MenuFila etiqueta={r.name} acciones={accionesDe(r)} />,
    },
  ];

  // El Excel trae del servidor TODO lo filtrado (`page_size=all`), con la búsqueda que dice la caja, en el orden elegido.
  // Un filtro que no se aplica (integraciones caídas) tampoco se pide ni se anota.
  const exportar = async () => {
    setExportando(true);
    try {
      await exportarEmpresas(
        {
          filtro: filtroActual.id === "todos" ? null : filtroActual.id,
          uso: pedido.uso,
          exentas: soloExentas,
          q: busqueda.trim(),
          sort: pedido.sort,
          dir: pedido.dir,
        },
        { empresas: companies.data },
      );
    } finally {
      setExportando(false);
    }
  };

  const abrirFichaDelAlta = ({ userId, companyId }: DestinoFicha) => {
    setAlta(false);
    router.push(hrefPerfil(companyId ?? `user:${userId}`));
  };
  const cerrarAccion = () => setAccion(null);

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

      {/* KPIs: las cuentas de los chips que manda el servidor; ninguna se calcula acá. */}
      <div className="space-y-1.5">
        <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-5">
          <SuperKpi
            label="Total clientes"
            value={cuenta(data.filterCounts, "todos")}
            icono={Building2}
            tono="teal"
            definicion="Cada empresa y cada cuenta que pagó sin empresa: el chip «Todos»."
          />
          <SuperKpi
            label="Activos"
            value={cuenta(data.filterCounts, "pagan")}
            icono={Users}
            tono="green"
            definicion="Los que pagan hoy: el chip «Activos»."
          />
          <SuperKpi label="En riesgo" value={cuenta(data.filterCounts, "en-riesgo")} icono={Flame} tono="amber" />
          <SoloEjemplo>
            <SuperKpi label="Trials" value={TRIALS_EJEMPLO} sub={<InsigniaEjemplo />} icono={Target} tono="blue" />
          </SoloEjemplo>
          <SuperKpi
            label="Inactivos"
            value={cuenta(data.filterCounts, "se-fueron")}
            sub={`suspendidas ${cuenta(data.filterCounts, "suspendidas")}`}
            icono={Ban}
            tono="red"
            definicion="Los que se fueron: tuvieron plan y dejaron de pagar (el chip «Se fueron»). Las suspendidas se cuentan aparte."
          />
        </div>
        {cuentasFiltradas && <p className="text-[11px] text-pc-text-muted">Las cuentas siguen la búsqueda y «Más filtros».</p>}
      </div>

      <Tarjeta
        titulo="Directorio de Empresas"
        herramientas={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void exportar()}
              disabled={exportando || totalFiltrado === 0}
              title={exportando ? "Armando el Excel con todos los clientes filtrados…" : undefined}
              className={BOTON}
            >
              <Download aria-hidden="true" className="size-3.5" />
              Exportar
            </button>
            <button
              type="button"
              onClick={() => setNuevaEmpresa(true)}
              disabled={!users.data}
              title={users.data ? "Empresa nueva para una cuenta que ya existe" : "Hace falta el listado de usuarios para buscar al dueño"}
              className={BOTON}
            >
              <Upload aria-hidden="true" className="size-3.5" />
              Importar existente
            </button>
            <button type="button" onClick={() => setAlta(true)} className={BOTON_PRIMARIO}>
              <Plus aria-hidden="true" className="size-3.5" />
              Dar de alta
            </button>
          </div>
        }
      >
        <div className="mb-3 space-y-2">
          <div className="flex flex-wrap items-start gap-2">
            <input
              type="search"
              aria-label="Buscar cliente"
              placeholder="Buscar empresa, dueño, correo, RUC o plan…"
              value={busqueda}
              maxLength={100}
              onChange={(e) => filtrar({ q: e.target.value })}
              className="h-8 min-w-[14rem] flex-1 rounded-lg border border-pc-border bg-pc-card px-3 text-[12px] text-pc-text outline-none focus-visible:ring-2 focus-visible:ring-pc-primary sm:max-w-xs"
            />
            {/* Se monta con lo que ya dice la URL: arranca abierto si hay alguno puesto. */}
            <MasFiltros activos={masFiltrosActivos}>
              <div className="flex flex-wrap items-center gap-3">
                <select
                  aria-label="Uso"
                  value={uso}
                  onChange={(e) => filtrar({ uso: e.target.value === "todas" ? null : e.target.value })}
                  className="h-8 rounded-lg border border-pc-border bg-pc-card px-2 text-[12px] text-pc-text outline-none focus-visible:ring-2 focus-visible:ring-pc-primary"
                >
                  {USOS_EMPRESAS.map((u) => (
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
              </div>
            </MasFiltros>
          </div>

          <div role="group" aria-label="Estado del cliente" className="flex flex-wrap gap-1">
            {FILTROS_EMPRESAS.filter((f) => !f.integraciones || !integracionesCaidas).map((f) => {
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
        </div>

        {/* Mientras llega otra página o el resultado de otro filtro se ve la anterior, atenuada. */}
        <div aria-busy={vieja || undefined} className={cn("transition-opacity", vieja && "opacity-60")}>
          <AdminTable
            caption="Clientes"
            columns={columnas}
            rows={rows}
            getRowKey={(r) => r.key}
            itemName="clientes"
            onRowClick={(r) => router.push(hrefPerfil(r.key))}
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
      </Tarjeta>

      {nuevaEmpresa && users.data && (
        <NuevaEmpresaModal open={nuevaEmpresa} onOpenChange={setNuevaEmpresa} users={users.data} />
      )}
      {alta && <AltaDialog origen={{ tipo: "nueva" }} now={nowProp} onClose={() => setAlta(false)} onAbrirFicha={abrirFichaDelAlta} />}
      {/* Los diálogos del menú de cada fila se abren con estado de acá, fuera del menú (que no usa Portal): abiertos desde
          adentro, Radix dejaría `pointer-events: none` en el body al cerrarse el menú. Reciben la fecha de verdad (no la
          de cuando se abrió la lista), porque validan fechas contra hoy. */}
      {accion?.tipo === "plan" && <CambiarPlanDialog client={accion.client} now={nowProp} onClose={cerrarAccion} />}
      {accion?.tipo === "suspension" && (
        <SuspensionDialog companyId={accion.companyId} suspendida={accion.suspendida} onClose={cerrarAccion} />
      )}
    </div>
  );
}
