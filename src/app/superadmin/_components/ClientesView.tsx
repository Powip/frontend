"use client";

import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { PanelNoDisponible, PanelSkeleton } from "@/components/panel-control/PanelStates";
import { formatSoles } from "@/features/panel-control/shared/utils/format";
import { useAdminClients, useAdminInsights, useSuperadminCompanies, useUsersSummary } from "@/hooks/useSuperadminData";
import { useFiltrosUrl } from "@/hooks/useFiltrosUrl";
import { diaCorto, haceTexto, limaDay } from "@/lib/superadmin/fechas";
import { blockProblem, fullName, gatewayLabel } from "@/lib/superadmin/model";
import { descargarTabla } from "@/lib/superadmin/excel";
import type { ChipClientes, FuenteInsights, InsightsFilterCounts, InsightsRow } from "@/lib/superadmin/types";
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
} from "./ui";

// FEAT-37 — Clientes (tanda-1-diseno §6.2): una fila por empresa más las de quienes pagaron sin empresa. T5-1 (regla de
// oro): las filas, sus estados, sus señales y la cuenta de cada chip llegan calculados en `admin/insights`; acá solo se
// pintan, se buscan, se ordenan y se paginan (la paginación por el servidor es T5-7).

type ClientRow = InsightsRow;
type Uso = "todas" | "activa" | "fria" | "abandonada" | "recibe-sin-uso";

/** Id del filtro que también usa el aviso «N empresas sin acceso siguen conectadas» del Resumen (`?filtro=`). */
const FILTRO_CONECTADA_SIN_ACCESO = "conectada-sin-acceso";

/**
 * Qué filas deja ver cada chip. Solo lee lo que el backend ya decidió de cada fila (estado, «pagó sin empresa», señales…):
 * la cuenta del chip llega en `filterCounts`, contada por el backend con la misma regla.
 */
const FILTROS: { id: ChipClientes; label: string; cumple: (r: ClientRow) => boolean; integraciones?: boolean }[] = [
  { id: "todos", label: "Todos", cumple: () => true },
  { id: "pagan", label: "Pagan", cumple: (r) => r.state === "PAYING" },
  { id: "mora", label: "En mora", cumple: (r) => r.state === "OVERDUE" },
  { id: "se-fueron", label: "Se fueron", cumple: (r) => r.state === "LOST" },
  { id: "sin-plan", label: "Sin plan", cumple: (r) => r.state === "NEVER_PAID" },
  { id: "cortesia", label: "Cortesía", cumple: (r) => r.state === "COURTESY" },
  { id: "sin-empresa", label: "Sin empresa", cumple: (r) => r.paidWithoutCompany },
  // T4-1: con suscripción, en cualquier estado salvo «Sin plan», y sin canal cargado (la misma regla que la cuenta).
  {
    id: "sin-canal",
    label: "Sin canal",
    cumple: (r) => r.client !== null && r.state !== "NEVER_PAID" && r.acquisitionChannel === null,
  },
  { id: "suspendidas", label: "Suspendidas", cumple: (r) => r.suspended },
  // Plan 18 F2: lo que cortaría INTEGRATIONS_ENFORCEMENT. Sin el bloque de integraciones el chip no se muestra y un enlace
  // a este filtro se ve como «Todos».
  {
    id: FILTRO_CONECTADA_SIN_ACCESO,
    label: "Conectada y sin acceso",
    cumple: (r) => r.connectedWithoutAccess,
    integraciones: true,
  },
  { id: "en-riesgo", label: "En riesgo", cumple: (r) => r.signals.risk.length > 0 },
  { id: "con-oportunidad", label: "Con oportunidad", cumple: (r) => r.signals.opportunities.length > 0 },
];
// Filtros que solo se abren desde un enlace (los avisos de «Qué atender hoy»): no tienen chip fijo; mientras están activos
// aparece uno con su cuenta y una ✕ para quitarlo.
const FILTROS_DE_ENLACE: { id: ChipClientes; label: string; cumple: (r: ClientRow) => boolean; integraciones?: boolean }[] = [
  { id: "renovacion-apagada", label: "Renovación apagada", cumple: (r) => r.renewalOff },
  { id: "baja-programada", label: "Baja programada", cumple: (r) => r.cancelScheduled },
];

const USOS: { id: Uso; label: string; cumple: (r: ClientRow) => boolean }[] = [
  { id: "todas", label: "Todo uso", cumple: () => true },
  { id: "activa", label: "Activa", cumple: (r) => r.usageState === "ACTIVA" },
  { id: "fria", label: "Fría", cumple: (r) => r.usageState === "FRIA" },
  { id: "abandonada", label: "Abandonada", cumple: (r) => r.usageState === "ABANDONADA" },
  { id: "recibe-sin-uso", label: "Recibe pedidos y nadie entra", cumple: (r) => r.receivesNobodyEnters },
];

const ORDEN_ESTADO = { PAYING: 0, OVERDUE: 1, COURTESY: 2, LOST: 3, NEVER_PAID: 4 } as const;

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

/** Lo que de la lista vive en la URL: todo menos la ficha abierta. Un filtro nuevo es una clave más acá. */
const CLAVES_URL = ["filtro", "uso", "exentas", "q"] as const;

export function ClientesView({ now: nowProp }: { now?: Date }) {
  const [now] = useState(() => nowProp ?? new Date());
  const params = useSearchParams();

  const insights = useAdminInsights();
  // La ficha muestra el canal (y su lista), el teléfono, las tiendas y el cuestionario de la empresa: datos que el backend no
  // agrega. No frenan la lista; sin ellos esas líneas dicen «—».
  const clients = useAdminClients();
  const companies = useSuperadminCompanies();
  const users = useUsersSummary();

  const { valores, cambiar } = useFiltrosUrl(CLAVES_URL, { conEspera: ["q"], ruta: "/superadmin/clientes" });
  const uso: Uso = USOS.some((u) => u.id === valores.uso) ? (valores.uso as Uso) : "todas";
  const soloExentas = valores.exentas === "1";
  const busqueda = valores.q;
  // Se guarda la clave y no una copia: después de una acción la ficha se arma desde la fila nueva.
  const [abiertaKey, setAbiertaKey] = useState<string | null>(params?.get("ficha") ?? null);
  const [nuevaEmpresa, setNuevaEmpresa] = useState(false);

  const data = insights.data;
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const empresaPorId = useMemo(() => new Map((companies.data ?? []).map((c) => [c.id, c])), [companies.data]);
  const abierta = abiertaKey ? (rows.find((r) => r.key === abiertaKey) ?? null) : null;
  // Las empresas del dueño de la ficha abierta: «Cortar ahora» pide elegir cuál si tiene más de una.
  const empresasDelDueño = useMemo(
    () => (abierta?.ownerId ? rows.filter((r) => r.ownerId === abierta.ownerId && r.companyId) : []),
    [rows, abierta?.ownerId],
  );

  if (insights.isError) {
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
  // Un valor desconocido en la URL (un enlace viejo) se ve como «Todos» / «Todo uso». Un filtro que depende de una fuente
  // que no llegó no se aplica: la tabla vacía diría «ningún cliente» y no es verdad.
  const filtroDeEnlace = FILTROS_DE_ENLACE.find((f) => f.id === valores.filtro) ?? null;
  const filtroPedido = filtroDeEnlace ?? FILTROS.find((f) => f.id === valores.filtro) ?? FILTROS[0];
  const filtroActual = filtroPedido.integraciones && integracionesCaidas ? FILTROS[0] : filtroPedido;
  const usoActual = USOS.find((u) => u.id === uso)!;
  const texto = busqueda.trim().toLowerCase();
  const visibles = rows.filter(
    (r) =>
      filtroActual.cumple(r) &&
      usoActual.cumple(r) &&
      (!soloExentas || r.exempt) &&
      (!texto ||
        [r.name, r.owner?.email, fullName(r.owner), r.company?.cuit].some((v) => v?.toLowerCase().includes(texto))),
  );
  const caidas = FUENTES_CLIENTES.filter((f) => data.sources[f.fuente] === "ERROR");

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
      sortValue: (r) => (r.state ? ORDEN_ESTADO[r.state] : null),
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
      // Primero las de riesgo, luego las oportunidades.
      sortValue: (r) => r.signals.count.risk * 1000 + r.signals.count.opportunities,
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
      cell: (r) => (!r.companyId ? "—" : <EstadoUso estado={r.usageState} />),
      sortValue: (r) => (r.usageState ? ["ACTIVA", "FRIA", "ABANDONADA"].indexOf(r.usageState) : null),
    },
    {
      id: "ingreso",
      header: "Últ. ingreso",
      align: "left",
      cell: (r) => ultimoIngresoTexto(r, now),
      sortValue: (r) => (r.lastSignInAt ? new Date(r.lastSignInAt).getTime() : r.signInKnown ? 0 : null),
    },
    {
      id: "trabajados",
      header: "Trabajados 30 d",
      cell: trabajadosTexto,
      sortValue: (r) => r.usage?.worked ?? null,
    },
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
      sortValue: (r) => r.integrations?.length ?? null,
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
                onClick={() => cambiar({ filtro: f.id === "todos" ? null : f.id })}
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
              onClick={() => cambiar({ filtro: null })}
              className="rounded-full border border-pc-primary bg-pc-primary px-3 py-1 text-[12px] font-semibold text-white"
            >
              {filtroDeEnlace.label} {cuenta(data.filterCounts, filtroDeEnlace.id)} ✕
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
          <BotonExcel onClick={() => void exportar()} disabled={visibles.length === 0} />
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
        emptyMessage="Ningún cliente con estos filtros"
      />

      <ClienteFicha
        row={abierta}
        empresa={abierta?.companyId ? (empresaPorId.get(abierta.companyId) ?? null) : null}
        clients={clients.data ?? null}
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
