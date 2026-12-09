"use client";

import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { PanelNoDisponible, PanelSkeleton } from "@/components/panel-control/PanelStates";
import { formatSoles } from "@/features/panel-control/shared/utils/format";
import {
  useAdminClients,
  useAdminOverview,
  useIntegraciones,
  usePlanes,
  usePlatformUsage,
  useSunatUsage,
  useSuperadminCompanies,
  useUsersSummary,
} from "@/hooks/useSuperadminData";
import { useContextoSenales } from "@/hooks/useContextoSenales";
import { useFiltrosUrl } from "@/hooks/useFiltrosUrl";
import { diaCorto, haceTexto, limaDay } from "@/lib/superadmin/fechas";
import {
  blockProblem,
  buildClientRows,
  type ClientRow,
  conectadaSinAcceso,
  FILTRO_CONECTADA_SIN_ACCESO,
  fullName,
  gatewayLabel,
  nombreIntegracion,
} from "@/lib/superadmin/model";
import { descargarTabla } from "@/lib/superadmin/excel";
import {
  contarReglas,
  evaluarSenales,
  SIN_SENALES,
  type SenalesDeFila,
  senalesCargando,
  TEXTO_EN_RIESGO,
} from "@/lib/superadmin/senales";
import { AdminTable, type ColumnaTabla } from "@/app/administracion/_components/ui";
import { cn } from "@/lib/utils";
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
  type QueryBloque,
} from "./ui";

// FEAT-37 — Clientes (tanda-1-diseno §6.2): una fila por empresa más las de quienes pagaron sin empresa.

type Filtro =
  | "todos"
  | "pagan"
  | "mora"
  | "se-fueron"
  | "sin-plan"
  | "cortesia"
  | "sin-empresa"
  | "sin-canal"
  | "suspendidas"
  | typeof FILTRO_CONECTADA_SIN_ACCESO
  | "renovacion-apagada"
  | "baja-programada"
  | "en-riesgo"
  | "con-oportunidad";
type Uso = "todas" | "activa" | "fria" | "abandonada" | "recibe-sin-uso";

// `necesita`: bloques sin los cuales la cuenta del chip sería un cero inventado (se muestra «—»).
// Sin empresas, las filas salen solo de las suscripciones y no traen a quien nunca pagó.
type Fuente = "suscripciones" | "empresas" | "integraciones";
/** Las señales de una fila (plan 13 R1): los filtros «En riesgo» y «Con oportunidad» las leen de acá. */
type SenalesDe = (r: ClientRow) => SenalesDeFila;
const FILTROS: {
  id: Filtro;
  label: string;
  cumple: (r: ClientRow, senales: SenalesDe) => boolean;
  necesita: Fuente[];
  /** Cuenta que sale de las señales: mientras alguna fuente carga crece a cada respuesta y se muestra «…». */
  deSenales?: boolean;
}[] = [
  { id: "todos", label: "Todos", cumple: () => true, necesita: [] },
  { id: "pagan", label: "Pagan", cumple: (r) => r.state === "PAYING", necesita: ["suscripciones"] },
  { id: "mora", label: "En mora", cumple: (r) => r.state === "OVERDUE", necesita: ["suscripciones"] },
  { id: "se-fueron", label: "Se fueron", cumple: (r) => r.state === "LOST", necesita: ["suscripciones"] },
  { id: "sin-plan", label: "Sin plan", cumple: (r) => r.state === "NEVER_PAID", necesita: ["suscripciones", "empresas"] },
  { id: "cortesia", label: "Cortesía", cumple: (r) => r.state === "COURTESY", necesita: ["suscripciones"] },
  { id: "sin-empresa", label: "Sin empresa", cumple: (r) => r.paidWithoutCompany, necesita: ["suscripciones", "empresas"] },
  // T4-1: con suscripción (client no nulo), en cualquier estado salvo «Sin plan» (nunca pagó), y sin canal cargado.
  // Cortesía sí entra aunque nunca haya pagado: tiene suscripción.
  {
    id: "sin-canal",
    label: "Sin canal",
    cumple: (r) => r.client !== null && r.state !== "NEVER_PAID" && r.acquisitionChannel === null,
    necesita: ["suscripciones"],
  },
  // Suspendidas desde el panel: la lista sale de las suscripciones y se cruza con las empresas (E2 F7, «Qué atender hoy»).
  { id: "suspendidas", label: "Suspendidas", cumple: (r) => r.suspended, necesita: ["suscripciones", "empresas"] },
  // Plan 18 F2: lo que cortaría INTEGRATIONS_ENFORCEMENT. Sin el bloque de integraciones el chip no se muestra (no hay
  // cuenta que dar) y un enlace a este filtro se ve como «Todos».
  {
    id: FILTRO_CONECTADA_SIN_ACCESO,
    label: "Conectada y sin acceso",
    cumple: conectadaSinAcceso,
    necesita: ["suscripciones", "empresas", "integraciones"],
  },
  // Plan 13 R1: las reglas de §4.5 y §4.6. Una regla sin datos no cuenta; la cuenta del chip es de lo que sí se pudo calcular.
  {
    id: "en-riesgo",
    label: "En riesgo",
    cumple: (r, senales) => senales(r).riesgo.length > 0,
    necesita: ["suscripciones", "empresas"],
    deSenales: true,
  },
  {
    id: "con-oportunidad",
    label: "Con oportunidad",
    cumple: (r, senales) => senales(r).oportunidades.length > 0,
    necesita: ["suscripciones", "empresas"],
    deSenales: true,
  },
];
// Filtros que solo se abren desde un enlace (los avisos de «Qué atender hoy»): no tienen chip fijo; mientras están activos
// aparece uno con su cuenta y una ✕ para quitarlo.
const RENOVACION_APAGADA = {
  id: "renovacion-apagada" as const,
  label: "Renovación apagada",
  cumple: (r: ClientRow) => r.renewalOff,
  necesita: ["suscripciones"] as Fuente[],
};
const BAJA_PROGRAMADA = {
  id: "baja-programada" as const,
  label: "Baja programada",
  cumple: (r: ClientRow) => r.bajaProgramada,
  necesita: ["suscripciones"] as Fuente[],
};
const FILTROS_DE_ENLACE = [RENOVACION_APAGADA, BAJA_PROGRAMADA];

const USOS: { id: Uso; label: string; cumple: (r: ClientRow) => boolean }[] = [
  { id: "todas", label: "Todo uso", cumple: () => true },
  { id: "activa", label: "Activa", cumple: (r) => r.usageState === "ACTIVA" },
  { id: "fria", label: "Fría", cumple: (r) => r.usageState === "FRIA" },
  { id: "abandonada", label: "Abandonada", cumple: (r) => r.usageState === "ABANDONADA" },
  { id: "recibe-sin-uso", label: "Recibe pedidos y nadie entra", cumple: (r) => r.receivesNobodyEnters },
];

const ORDEN_ESTADO = { PAYING: 0, OVERDUE: 1, COURTESY: 2, LOST: 3, NEVER_PAID: 4 } as const;

const NOMBRE_BLOQUE: Record<string, string> = {
  clients: "suscripciones",
  usage: "uso",
  users: "usuarios",
  companies: "empresas",
  overview: "catálogo de add-ons",
  planes: "precios de los planes",
  sunat: "comprobantes de SUNAT",
};
/** Bloques que ya alimentaban columnas y ahora también reglas de «En riesgo»: si caen, se dice que la señal cuenta sin ellos. */
const ALIMENTAN_RIESGO = new Set(["usage", "users"]);
/** Bloques que solo sirven a las reglas de «En riesgo» y «Con oportunidad»: ninguna columna depende de ellos. */
const SOLO_RIESGO = new Set(["overview", "planes", "sunat"]);
const NOTA_RIESGO = "el aviso de riesgo cuenta sin esa regla";

function planYAddOns(r: ClientRow): string {
  if (!r.client?.plan) return "—";
  const extras = r.client.addOns.map((a) => a.name);
  if (r.client.extraRucs.length > 0) extras.push(`${r.client.extraRucs.length} RUC extra`);
  return [r.client.plan, ...extras].join(" + ");
}

/** Lo que se escribe donde falta un dato: «cargando» mientras el bloque se pide, «sin datos» si no llegó. */
const sinDato = (cargando: boolean) => (cargando ? "cargando" : "sin datos");

function trabajadosTexto(r: ClientRow, cargando: boolean): string {
  if (!r.companyId) return "—";
  if (!r.usage) return sinDato(cargando);
  const u = r.usage;
  const flecha = u.worked > u.workedPrev ? " ▲" : u.worked < u.workedPrev ? " ▼" : "";
  return `${u.worked}${flecha}${r.receivesNobodyEnters ? ` · recibe ${u.created + u.leads}` : ""}`;
}

function ultimoIngresoTexto(r: ClientRow, now: Date, cargando: boolean): string {
  if (!r.signInKnown) return sinDato(cargando);
  return haceTexto(r.lastSignInAt, now);
}

const dependeDeIntegraciones = (f: { necesita: Fuente[] }) => f.necesita.includes("integraciones");

const nombresIntegraciones = (r: ClientRow): string => (r.integraciones ?? []).map((i) => nombreIntegracion(i.codigo)).join(", ");

/** Lo mismo que dice la pantalla: «Ninguna» si el servicio respondió sin nada, «sin datos» si no llegó. */
const integracionesParaExcel = (r: ClientRow): string =>
  r.integraciones === null ? "sin datos" : r.integraciones.length === 0 ? "Ninguna" : nombresIntegraciones(r);

/** Lo que de la lista vive en la URL: todo menos la ficha abierta. Un filtro nuevo es una clave más acá. */
const CLAVES_URL = ["filtro", "uso", "exentas", "q"] as const;

export function ClientesView({ now: nowProp }: { now?: Date }) {
  const [now] = useState(() => nowProp ?? new Date());
  const params = useSearchParams();

  const clients = useAdminClients();
  const usage = usePlatformUsage();
  const users = useUsersSummary();
  const companies = useSuperadminCompanies();
  // Plan 18 F2: no es una fuente crítica. La consulta puede fallar o el servidor responder `ok: false`: en los dos casos
  // la columna dice «—» y el filtro no se ofrece, pero la lista de clientes se arma igual.
  const integracionesQuery = useIntegraciones();
  // Plan 13 R1: add-ons, uso, SUNAT y precios de los planes para las señales; cada fuente falla sola.
  const contextoSenales = useContextoSenales();
  const integraciones = integracionesQuery.data?.ok ? integracionesQuery.data.data : null;
  const integracionesCaidas = integracionesQuery.isError || integracionesQuery.data?.ok === false;
  // Los comprobantes de SUNAT suman «SUNAT» como integración informativa. Si no llegan, simplemente no se muestra.
  const sunatQuery = useSunatUsage();
  const sunat = sunatQuery.data?.sunat ?? null;
  // El catálogo de add-ons y los precios de los planes solo alimentan las reglas de riesgo: si caen, se dice (no es una columna «sin datos»).
  const overviewQuery = useAdminOverview();
  const planesQuery = usePlanes();
  // Usuarios y uso alimentan «Uso», «Últ. ingreso» y «Trabajados»: mientras se piden esas columnas dicen «cargando».
  const usuariosCargando = users.isPending;
  const usoCargando = usage.isPending;
  const respondio: Record<Fuente, boolean> = { suscripciones: !!clients.data, empresas: !!companies.data, integraciones: !!integraciones };

  const { valores, cambiar } = useFiltrosUrl(CLAVES_URL, { conEspera: ["q"], ruta: "/superadmin/clientes" });
  // Un valor desconocido en la URL (un enlace viejo) se ve como «Todos» / «Todo uso».
  const filtro: Filtro = [...FILTROS, ...FILTROS_DE_ENLACE].some((f) => f.id === valores.filtro) ? (valores.filtro as Filtro) : "todos";
  const uso: Uso = USOS.some((u) => u.id === valores.uso) ? (valores.uso as Uso) : "todas";
  const soloExentas = valores.exentas === "1";
  const busqueda = valores.q;
  // Se guarda la clave y no una copia: después de una acción la ficha se arma desde la fila nueva.
  const [abiertaKey, setAbiertaKey] = useState<string | null>(params?.get("ficha") ?? null);
  const [nuevaEmpresa, setNuevaEmpresa] = useState(false);

  const rows = useMemo(
    () =>
      buildClientRows({
        companies: companies.data ?? null,
        clients: clients.data ?? null,
        users: users.data ?? null,
        usage: usage.data ?? null,
        now,
        integraciones,
        sunat,
      }).sort((a, b) => (b.client?.mrr ?? 0) - (a.client?.mrr ?? 0) || a.name.localeCompare(b.name)),
    [companies.data, clients.data, users.data, usage.data, now, integraciones, sunat],
  );
  const senalesPorFila = useMemo(
    () => new Map(rows.map((r) => [r.key, evaluarSenales(r, now, contextoSenales)])),
    [rows, now, contextoSenales],
  );
  const senalesDe: SenalesDe = (r) => senalesPorFila.get(r.key) ?? SIN_SENALES;
  const abierta = abiertaKey ? (rows.find((r) => r.key === abiertaKey) ?? null) : null;
  // Las empresas del dueño de la ficha abierta: «Cortar ahora» pide elegir cuál si tiene más de una.
  const empresasDelDueño = useMemo(
    () => (abierta?.ownerId ? rows.filter((r) => r.ownerId === abierta.ownerId && r.companyId) : []),
    [rows, abierta?.ownerId],
  );

  // Un filtro que depende de una fuente que no llegó no se aplica: la tabla vacía diría «ningún cliente» y no es verdad.
  const filtroDeEnlace = FILTROS_DE_ENLACE.find((f) => f.id === filtro) ?? null;
  const filtroPedido = filtroDeEnlace ?? FILTROS.find((f) => f.id === filtro)!;
  const filtroActual = dependeDeIntegraciones(filtroPedido) && !integraciones ? FILTROS[0] : filtroPedido;
  const usoActual = USOS.find((u) => u.id === uso)!;
  const texto = busqueda.trim().toLowerCase();
  const visibles = rows.filter(
    (r) =>
      filtroActual.cumple(r, senalesDe) &&
      usoActual.cumple(r) &&
      (!soloExentas || r.exempt) &&
      (!texto ||
        [r.name, r.owner?.email, fullName(r.owner), r.company?.cuit].some((v) => v?.toLowerCase().includes(texto))),
  );

  const fuentes = {
    clients,
    usage,
    users,
    companies,
    overview: overviewQuery,
    planes: planesQuery,
    sunat: { ...sunatQuery, isError: sunatQuery.isError || sunatQuery.data?.sunat?.ok === false },
  } as Record<string, QueryBloque<unknown>>;
  const caidos = Object.entries(fuentes).filter(([, q]) => q.isError);

  if (clients.isError && companies.isError) {
    return (
      <PanelNoDisponible
        titulo="No se pudo leer empresas ni suscripciones"
        mensaje="Sin esos dos datos no hay lista de clientes."
        onRetry={() => {
          void clients.refetch();
          void companies.refetch();
        }}
      />
    );
  }
  if ((clients.data === undefined && !clients.isError) || (companies.data === undefined && !companies.isError)) {
    return <PanelSkeleton variant="tabla" label="clientes" />;
  }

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
      sortValue: (r) => r.name.toLowerCase(),
    },
    {
      id: "estado",
      header: "Estado",
      align: "left",
      cell: (r) => {
        const { riesgo } = senalesDe(r);
        return (
          <div className="flex flex-wrap items-center gap-1">
            <EstadoCliente state={r.state} />
            {r.exempt && <Pastilla tono="info">Exenta</Pastilla>}
            {r.paidWithoutCompany && <Pastilla tono="bad">Pagó sin empresa</Pastilla>}
            {r.renewalOff && <Pastilla tono="warn">Renovación apagada</Pastilla>}
            {riesgo.length > 0 && (
              <PastillaConRazones tono="bad" razones={riesgo.map((s) => s.dato)}>
                En riesgo
              </PastillaConRazones>
            )}
          </div>
        );
      },
      sortValue: (r) => (r.state ? ORDEN_ESTADO[r.state] : null),
    },
    {
      id: "senales",
      header: "Señales",
      align: "left",
      cell: (r) => {
        const senales = senalesDe(r);
        // La columna cuenta REGLAS; el tooltip lista cada señal (dos add-ons sin uso son una regla y dos líneas).
        const reglas = contarReglas(senales);
        if (reglas.riesgo === 0 && reglas.oportunidades === 0) {
          // Sin ninguna regla cumplida pero con alguna todavía cargando: «—» diría «sin señales» y puede cambiar.
          const cargandoAlguna = senales.reglas.some((r) => r.estado === "cargando");
          return <span className="text-pc-text-muted">{cargandoAlguna ? "…" : "—"}</span>;
        }
        return (
          <div className="flex flex-wrap items-center gap-1">
            {reglas.riesgo > 0 && (
              <PastillaConRazones tono="bad" razones={senales.riesgo.map((s) => s.dato)}>
                {`${reglas.riesgo} de riesgo`}
              </PastillaConRazones>
            )}
            {reglas.oportunidades > 0 && (
              <PastillaConRazones tono="info" razones={senales.oportunidades.map((s) => s.dato)}>
                {`${reglas.oportunidades} ${reglas.oportunidades === 1 ? "oportunidad" : "oportunidades"}`}
              </PastillaConRazones>
            )}
          </div>
        );
      },
      // Primero las de riesgo, luego las oportunidades.
      sortValue: (r) => {
        const reglas = contarReglas(senalesDe(r));
        return reglas.riesgo * 1000 + reglas.oportunidades;
      },
    },
    { id: "plan", header: "Plan y add-ons", align: "left", cell: planYAddOns, sortValue: planYAddOns },
    {
      id: "mrr",
      header: "S/ por mes",
      cell: (r) => (r.client && r.client.mrr > 0 ? formatSoles(r.client.mrr) : "—"),
      sortValue: (r) => r.client?.mrr ?? 0,
    },
    { id: "vence", header: "Vence", cell: (r) => diaCorto(r.client?.endDate), sortValue: (r) => r.client?.endDate ?? null },
    { id: "pago", header: "Pago", align: "left", cell: (r) => gatewayLabel(r.client?.gateway), sortValue: (r) => r.client?.gateway ?? null },
    {
      id: "uso",
      header: "Uso",
      align: "left",
      cell: (r) =>
        !r.companyId ? (
          "—"
        ) : r.usageState === null && (usuariosCargando || usoCargando) ? (
          <span className="text-pc-text-soft">cargando</span>
        ) : (
          <EstadoUso estado={r.usageState} />
        ),
      sortValue: (r) => (r.usageState ? ["ACTIVA", "FRIA", "ABANDONADA"].indexOf(r.usageState) : null),
    },
    {
      id: "ingreso",
      header: "Últ. ingreso",
      align: "left",
      cell: (r) => ultimoIngresoTexto(r, now, usuariosCargando),
      sortValue: (r) => (r.lastSignInAt ? new Date(r.lastSignInAt).getTime() : r.signInKnown ? 0 : null),
    },
    {
      id: "trabajados",
      header: "Trabajados 30 d",
      cell: (r) => trabajadosTexto(r, usoCargando),
      sortValue: (r) => r.usage?.worked ?? null,
    },
    {
      id: "integraciones",
      header: "Integraciones",
      align: "left",
      cell: (r) =>
        r.integraciones === null ? (
          integracionesQuery.isPending ? "…" : "—"
        ) : r.integraciones.length === 0 ? (
          <span className="text-pc-text-muted">Ninguna</span>
        ) : (
          <span className="block max-w-[16rem] truncate" title={nombresIntegraciones(r)}>
            {nombresIntegraciones(r)}
          </span>
        ),
      sortValue: (r) => r.integraciones?.length ?? null,
    },
  ];

  const exportar = () =>
    descargarTabla({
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
      filas: visibles.map((r) => ({
        empresa: r.name,
        dueno: fullName(r.owner),
        correo: r.owner?.email ?? "",
        telefono: r.owner?.phoneNumber ?? r.company?.phone ?? "",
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

  const senalesCargandoAhora = senalesCargando(contextoSenales);
  // El Excel exporta usuarios, uso, integraciones y SUNAT: a mitad de carga diría «sin datos» donde solo falta esperar.
  const excelCargando = usuariosCargando || usoCargando || integracionesQuery.isPending || sunatQuery.isPending;
  const cuenta = (f: { cumple: (r: ClientRow, senales: SenalesDe) => boolean; necesita: Fuente[]; deSenales?: boolean }) =>
    !f.necesita.every((fuente) => respondio[fuente])
      ? "—"
      : f.deSenales && senalesCargandoAhora
        ? "…"
        : rows.filter((r) => f.cumple(r, senalesDe)).length;

  return (
    <div className="space-y-4">
      {caidos.length > 0 && (
        <ul className="space-y-1 rounded-xl border border-pc-bad/30 bg-pc-bad-soft p-3 text-[12px] text-pc-bad">
          {caidos.map(([clave, q]) => {
            const permiso = blockProblem(q.error) === "permiso";
            return (
              <li key={clave} className="flex items-center gap-2">
                <span>
                  {permiso ? `Tu cuenta no tiene permiso para ver ${NOMBRE_BLOQUE[clave]}` : `No se pudo leer ${NOMBRE_BLOQUE[clave]}`}:{" "}
                  {SOLO_RIESGO.has(clave) ? NOTA_RIESGO : "esas columnas dicen «sin datos»"}.
                </span>
                {!permiso && (
                  <button type="button" onClick={() => void q.refetch()} className="font-semibold underline">
                    Reintentar
                  </button>
                )}
                {ALIMENTAN_RIESGO.has(clave) && <span>El aviso de riesgo cuenta sin esa regla.</span>}
              </li>
            );
          })}
        </ul>
      )}
      {integracionesCaidas && (
        <ul className="space-y-1 rounded-xl border border-pc-bad/30 bg-pc-bad-soft p-3 text-[12px] text-pc-bad">
          <li className="flex items-center gap-2">
            <span>No se pudo leer integraciones: esa columna dice «—» y el filtro «Conectada y sin acceso» no se ofrece.</span>
            <button type="button" onClick={() => void integracionesQuery.refetch()} className="font-semibold underline">
              Reintentar
            </button>
          </li>
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Estado del cliente" className="flex flex-wrap gap-1">
          {FILTROS.filter((f) => respondio.integraciones || !dependeDeIntegraciones(f)).map((f) => {
            const activo = filtroActual.id === f.id;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={activo}
                onClick={() => cambiar({ filtro: f.id === "todos" ? null : f.id })}
                className={cn(
                  "rounded-full border px-3 py-1 text-[12px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-pc-primary",
                  activo ? "border-pc-primary bg-pc-primary text-white" : "border-pc-border bg-pc-card text-pc-text hover:border-pc-primary",
                )}
              >
                {f.label} <span className="tabular-nums opacity-80">{cuenta(f)}</span>
              </button>
            );
          })}
          <span className="inline-flex items-center">
            <Definicion termino="En riesgo">{TEXTO_EN_RIESGO}</Definicion>
          </span>
          {filtroDeEnlace && (
            <button
              type="button"
              aria-label={`Quitar filtro ${filtroDeEnlace.label}`}
              onClick={() => cambiar({ filtro: null })}
              className="rounded-full border border-pc-primary bg-pc-primary px-3 py-1 text-[12px] font-semibold text-white"
            >
              {filtroDeEnlace.label} {cuenta(filtroDeEnlace)} ✕
            </button>
          )}
        </div>

        <select
          aria-label="Uso"
          value={uso}
          onChange={(e) => cambiar({ uso: e.target.value === "todas" ? null : e.target.value })}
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
            onChange={(e) => cambiar({ exentas: e.target.checked ? "1" : null })}
            className="size-4 accent-[var(--pc-primary)]"
          />
          Solo exentas
        </label>

        <input
          type="search"
          aria-label="Buscar cliente"
          placeholder="Buscar empresa, dueño o correo…"
          value={busqueda}
          onChange={(e) => cambiar({ q: e.target.value })}
          className="h-8 min-w-[14rem] flex-1 rounded-lg border border-pc-border bg-pc-card px-3 text-[12px] text-pc-text outline-none focus-visible:ring-2 focus-visible:ring-pc-primary sm:max-w-xs"
        />

        <div className="ml-auto flex gap-2">
          <BotonExcel
            onClick={() => void exportar()}
            disabled={visibles.length === 0 || excelCargando}
            title={excelCargando ? "Esperá a que termine de cargar" : undefined}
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

      {/* Sin `key` por filtro: la tabla conserva el orden de columna; al cambiar las filas vuelve sola a la primera página. */}
      <AdminTable
        caption="Clientes"
        columns={columnas}
        rows={visibles}
        getRowKey={(r) => r.key}
        pageSize={25}
        itemName="clientes"
        onRowClick={(r) => setAbiertaKey(r.key)}
        emptyMessage={
          "deSenales" in filtroActual && filtroActual.deSenales && senalesCargandoAhora
            ? "Cargando señales…"
            : "Ningún cliente con estos filtros"
        }
      />

      <ClienteFicha
        row={abierta}
        clients={clients.data ?? null}
        senales={abierta ? senalesDe(abierta) : null}
        now={now}
        nowDialogos={nowProp}
        empresasDelDueño={empresasDelDueño}
        onOpenChange={(abrir) => {
          if (!abrir) setAbiertaKey(null);
        }}
      />

      {nuevaEmpresa && users.data && (
        <NuevaEmpresaModal open={nuevaEmpresa} onOpenChange={setNuevaEmpresa} users={users.data} />
      )}
    </div>
  );
}
