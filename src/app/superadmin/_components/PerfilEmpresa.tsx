"use client";

import { Activity, ArrowLeft, Check, DollarSign, LogIn, Package, Plus, ShoppingCart, TrendingUp } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatNumber, formatSoles, formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { useCompanyProfile } from "@/hooks/useSuperadminData";
import {
  CATALOGO_EJEMPLO,
  COMO_COBRA_EJEMPLO,
  COMPLETITUD_EJEMPLO,
  LTV_EJEMPLO,
  PEDIDOS_EJEMPLO,
  POWIP_PAYMENT_EJEMPLO,
  SALUD_EJEMPLO,
  TICKETS_EJEMPLO,
  VENTAS_12_MESES_EJEMPLO,
  VENTAS_POR_CANAL_EJEMPLO,
} from "@/lib/superadmin/ejemplo/perfil";
import { ejemplosVisibles } from "@/lib/superadmin/ejemplo/flag";
import { type ClavePestaña, esPestaña, leerUltimaLista, PESTAÑAS_PERFIL, RUTA_EMPRESAS } from "@/lib/superadmin/perfil";
import type { AdminClients, InsightsRow } from "@/lib/superadmin/types";
import { cn } from "@/lib/utils";
import type { Company } from "@/services/companyService";
import { ActivacionFicha } from "./ActivacionFicha";
import { useTituloPagina } from "./armazon/tituloPagina";
import { CobrosFlowFicha } from "./CobrosFlowFicha";
import {
  AccesoYDetalle,
  AccionesFicha,
  AddOnsYRuc,
  CuestionarioFicha,
  DatosYContacto,
  EquipoFicha,
  HistorialFicha,
  IntegracionesFicha,
  PagosFicha,
  PastillasDeEstado,
  SenalesFicha,
  TiendasYCanales,
  UsoFicha,
} from "./ClienteFicha";
import { InsigniaEjemplo, Proximamente, SoloEjemplo, todaviaNoDisponible } from "./ejemplo";
import { AvisosFicha, FacturacionFicha } from "./FacturacionFicha";
import { AddOnsDelNegocio, SuscripcionFicha } from "./FichaAddOns";
import { Medidor, Sparkline } from "./graficos";
import { ComprobantesSunat, PerfilCod, PerfilCouriers, PerfilPedidos, PerfilSkus, PerfilVentas } from "./OperacionFicha";
import { PartnersFicha } from "./PartnersFicha";
import { AvatarInicial, Pastilla, SuperKpi, Tarjeta } from "./ui";

// FEAT-37 T6-2a — el Perfil 360 de una empresa en página propia (`/superadmin/clientes/[id]`), como el mockup: cabecera,
// Activación, las acciones de hoy (siempre a la vista), 5 KPIs y 12 pestañas armadas con las mismas secciones del cajón de
// Clientes. Lo que Powip todavía no tiene (Health Score, completitud, LTV, 12 meses, canales, pedidos, catálogo, medios
// de pago, tickets) va con «Datos de ejemplo» y se oculta con `NEXT_PUBLIC_SUPERADMIN_EJEMPLOS=off`.

type ClientRow = InsightsRow;

const SIN_DATO = "—";
const SIN_EMPRESA = "Esta cuenta todavía no tiene empresa: no hay operación que mostrar.";
const SOMBRA = "shadow-[0_1px_2px_rgba(16,20,40,0.04),0_4px_16px_rgba(16,20,40,0.04)]";

/**
 * Vuelve a la lista de Empresas que se estaba viendo (con su filtro, orden y página; la deja guardada `DirectorioEmpresas`).
 * Se lee después de montar: en el servidor y en la primera pintura el enlace es el de la lista sin filtros, así que el HTML
 * coincide.
 */
function VolverAEmpresas() {
  const [href, setHref] = useState(RUTA_EMPRESAS);
  useEffect(() => {
    setHref(leerUltimaLista());
  }, []);
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-pc-text-muted outline-none hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary"
    >
      <ArrowLeft aria-hidden="true" className="size-3.5" />
      Volver a Empresas
    </Link>
  );
}

/**
 * Las secciones de la ficha (las mismas del cajón, con su borde de arriba) dentro de una tarjeta. Si ninguna tiene nada
 * que mostrar, la tarjeta no se ve.
 */
function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "min-w-0 space-y-4 rounded-[14px] border border-pc-border bg-pc-card px-[17px] py-[15px] text-pc-text empty:hidden [&>section:first-child]:border-t-0 [&>section:first-child]:pt-0",
        SOMBRA,
        className,
      )}
    >
      {children}
    </div>
  );
}

function SinEmpresa() {
  return (
    <p className="rounded-[14px] border border-dashed border-pc-border bg-pc-card px-6 py-10 text-center text-[13px] text-pc-text-muted">
      {SIN_EMPRESA}
    </p>
  );
}

/** Una barra de ancho fijo (el porcentaje viene escrito en el ejemplo) con su etiqueta y su valor. */
function BarraEjemplo({ etiqueta, porcentaje }: { etiqueta: string; porcentaje: number }) {
  return (
    <li className="grid grid-cols-[minmax(0,9rem)_1fr_3rem] items-center gap-2.5 text-[12.5px]">
      <span className="truncate font-medium text-pc-text">{etiqueta}</span>
      <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-pc-border-soft">
        <span className="block h-full rounded-full bg-pc-primary" style={{ width: `${porcentaje}%` }} />
      </span>
      <span className="text-right font-semibold tabular-nums text-pc-text">{`${porcentaje} %`}</span>
    </li>
  );
}

/** «GMV 30d», «Pedidos 30d» y «Ticket prom.»: los pide solo una cuenta con empresa. */
function KpisDeOperacion({ companyId }: { companyId: string }) {
  const perfil = useCompanyProfile(companyId);
  const p = perfil.isError ? undefined : perfil.data;
  const cargando = !perfil.data && !perfil.isError;
  const sub = perfil.isError ? "No se pudieron leer las ventas" : undefined;
  return (
    <>
      <SuperKpi label="GMV 30d" value={p ? formatSoles(p.gmv) : SIN_DATO} sub={sub} loading={cargando} icono={ShoppingCart} tono="green" />
      <SuperKpi label="Pedidos 30d" value={p ? formatNumber(p.orders) : SIN_DATO} sub={sub} loading={cargando} icono={Package} tono="blue" />
      <SuperKpi
        label="Ticket prom."
        value={p && p.ticket !== null ? formatSolesDecimales(p.ticket) : SIN_DATO}
        sub={sub}
        loading={cargando}
        icono={TrendingUp}
        tono="amber"
      />
    </>
  );
}

function KpisPerfil({ row }: { row: ClientRow }) {
  return (
    <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
      <SuperKpi label="MRR" value={row.client && row.client.mrr > 0 ? formatSoles(row.client.mrr) : SIN_DATO} icono={DollarSign} tono="teal" />
      {row.companyId ? (
        <KpisDeOperacion companyId={row.companyId} />
      ) : (
        <>
          <SuperKpi label="GMV 30d" value={SIN_DATO} sub="Sin empresa" icono={ShoppingCart} tono="green" />
          <SuperKpi label="Pedidos 30d" value={SIN_DATO} sub="Sin empresa" icono={Package} tono="blue" />
          <SuperKpi label="Ticket prom." value={SIN_DATO} sub="Sin empresa" icono={TrendingUp} tono="amber" />
        </>
      )}
      <SoloEjemplo>
        <SuperKpi label="LTV" value={formatSoles(LTV_EJEMPLO)} sub={<InsigniaEjemplo />} icono={Activity} tono="teal" />
      </SoloEjemplo>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Bloques de ejemplo (siempre dentro de `SoloEjemplo`, con su insignia; sus botones no hacen nada todavía).
// ---------------------------------------------------------------------------------------------------------------------

function HealthScoreEjemplo() {
  return (
    <Tarjeta titulo="Health Score" insignia={<InsigniaEjemplo />}>
      <div className="flex flex-wrap items-center gap-6">
        <Medidor valor={SALUD_EJEMPLO.puntaje} etiqueta={`Health Score de ejemplo: ${SALUD_EJEMPLO.puntaje}`} />
        <ul className="min-w-[12rem] flex-1 space-y-1.5 text-[12.5px]">
          {SALUD_EJEMPLO.factores.map((f) => (
            <li key={f.etiqueta} className="flex justify-between gap-3">
              <span className="text-pc-text-muted">{f.etiqueta}</span>
              <span className="font-semibold text-pc-text">{f.valor}</span>
            </li>
          ))}
        </ul>
      </div>
    </Tarjeta>
  );
}

function CompletitudEjemplo() {
  return (
    <Tarjeta
      titulo="Completitud del negocio"
      subtitulo={`${COMPLETITUD_EJEMPLO.porcentaje} % de datos poblados`}
      insignia={<InsigniaEjemplo />}
    >
      <div aria-hidden="true" className="mb-3.5 h-2 overflow-hidden rounded-full bg-pc-border-soft">
        <div className="h-full rounded-full bg-pc-primary" style={{ width: `${COMPLETITUD_EJEMPLO.porcentaje}%` }} />
      </div>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {COMPLETITUD_EJEMPLO.items.map((item) => (
          <li key={item.etiqueta} className="flex items-center gap-2 rounded-[10px] border border-pc-border px-3 py-2 text-[12.5px]">
            {item.listo ? (
              <Check aria-hidden="true" className="size-4 shrink-0 text-pc-ok" />
            ) : (
              <Plus aria-hidden="true" className="size-4 shrink-0 text-pc-warn" />
            )}
            <span className="flex-1 font-semibold text-pc-text">{item.etiqueta}</span>
            {item.listo ? (
              <Pastilla tono="ok">Listo</Pastilla>
            ) : (
              <button
                type="button"
                onClick={todaviaNoDisponible}
                className="rounded-lg border border-pc-border px-2.5 py-1 text-[11px] font-semibold outline-none hover:border-pc-primary hover:text-pc-primary focus-visible:ring-2 focus-visible:ring-pc-primary"
              >
                {item.cta}
              </button>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-2.5 text-[11px] text-pc-text-muted">Lo que falta dice qué módulo activarle a este negocio (y qué venderle).</p>
    </Tarjeta>
  );
}

function Ventas12MesesEjemplo() {
  return (
    <Tarjeta
      titulo="Ventas — últimos 12 meses"
      subtitulo={formatSoles(VENTAS_12_MESES_EJEMPLO.total)}
      insignia={<InsigniaEjemplo />}
    >
      <Sparkline datos={[...VENTAS_12_MESES_EJEMPLO.serie]} alto={110} etiqueta="Ventas de los últimos 12 meses (ejemplo)" />
    </Tarjeta>
  );
}

function VentasPorCanalEjemplo() {
  return (
    <Tarjeta titulo="Ventas por canal" subtitulo={`${VENTAS_POR_CANAL_EJEMPLO.length} canales activos`} insignia={<InsigniaEjemplo />}>
      <ul className="space-y-2.5">
        {VENTAS_POR_CANAL_EJEMPLO.map((c) => (
          <BarraEjemplo key={c.canal} etiqueta={c.canal} porcentaje={c.porcentaje} />
        ))}
      </ul>
    </Tarjeta>
  );
}

const ENCABEZADO = "py-1.5 pr-2 text-left text-[11px] font-semibold uppercase text-pc-text-muted";

function UltimosPedidosEjemplo() {
  return (
    <Tarjeta titulo="Últimos pedidos" insignia={<InsigniaEjemplo />}>
      <table className="w-full text-[12.5px]">
        <caption className="sr-only">Últimos pedidos (ejemplo)</caption>
        <thead>
          <tr>
            <th scope="col" className={ENCABEZADO}>Pedido</th>
            <th scope="col" className={ENCABEZADO}>Monto</th>
            <th scope="col" className={ENCABEZADO}>Estado</th>
            <th scope="col" className={ENCABEZADO}>Courier</th>
          </tr>
        </thead>
        <tbody>
          {PEDIDOS_EJEMPLO.map((p) => (
            <tr key={p.pedido} className="border-t border-pc-border-soft">
              <td className="py-1.5 pr-2 font-bold">{p.pedido}</td>
              <td className="py-1.5 pr-2 font-bold tabular-nums">{formatSoles(p.monto)}</td>
              <td className="py-1.5 pr-2">
                <Pastilla tono={p.tono}>{p.estado}</Pastilla>
              </td>
              <td className="py-1.5 text-pc-text-muted">{p.courier}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Tarjeta>
  );
}

function CatalogoEjemplo() {
  return (
    <Tarjeta titulo="Catálogo" subtitulo="SKUs del negocio" insignia={<InsigniaEjemplo />}>
      <table className="w-full text-[12.5px]">
        <caption className="sr-only">Catálogo del negocio (ejemplo)</caption>
        <thead>
          <tr>
            <th scope="col" className={ENCABEZADO}>SKU</th>
            <th scope="col" className={ENCABEZADO}>Producto</th>
            <th scope="col" className={ENCABEZADO}>Stock</th>
            <th scope="col" className={ENCABEZADO}>Precio</th>
            <th scope="col" className={ENCABEZADO}>Vendidos 30d</th>
          </tr>
        </thead>
        <tbody>
          {CATALOGO_EJEMPLO.map((s) => (
            <tr key={s.sku} className="border-t border-pc-border-soft">
              <td className="py-1.5 pr-2 font-mono text-[11.5px]">{s.sku}</td>
              <td className="py-1.5 pr-2">{s.producto}</td>
              <td className="py-1.5 pr-2 tabular-nums">
                {s.stock === 0 ? <Pastilla tono="bad">Agotado</Pastilla> : s.stock < 5 ? <Pastilla tono="warn">{s.stock}</Pastilla> : s.stock}
              </td>
              <td className="py-1.5 pr-2 tabular-nums text-pc-text-muted">{formatSoles(s.precio)}</td>
              <td className="py-1.5 font-bold tabular-nums">{s.vendidos}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Tarjeta>
  );
}

function ComoCobraEjemplo() {
  return (
    <Tarjeta titulo="Cómo cobra" insignia={<InsigniaEjemplo />}>
      <ul className="space-y-2.5">
        {COMO_COBRA_EJEMPLO.map((m) => (
          <BarraEjemplo key={m.medio} etiqueta={m.medio} porcentaje={m.porcentaje} />
        ))}
      </ul>
    </Tarjeta>
  );
}

function PowipPaymentEjemplo() {
  return (
    <Tarjeta titulo="POWIP Payment" insignia={<InsigniaEjemplo />}>
      <p className="rounded-[10px] bg-pc-warn-soft px-3 py-2.5 text-[12px] text-pc-warn">{POWIP_PAYMENT_EJEMPLO}</p>
    </Tarjeta>
  );
}

function TicketsEjemplo() {
  return (
    <Tarjeta titulo="Tickets" insignia={<InsigniaEjemplo />}>
      <table className="w-full text-[12.5px]">
        <caption className="sr-only">Tickets de soporte (ejemplo)</caption>
        <thead>
          <tr>
            <th scope="col" className={ENCABEZADO}>Ticket</th>
            <th scope="col" className={ENCABEZADO}>Asunto</th>
            <th scope="col" className={ENCABEZADO}>Prioridad</th>
            <th scope="col" className={ENCABEZADO}>Estado</th>
          </tr>
        </thead>
        <tbody>
          {TICKETS_EJEMPLO.map((t) => (
            <tr key={t.id} className="border-t border-pc-border-soft">
              <td className="py-1.5 pr-2 font-bold">{t.id}</td>
              <td className="py-1.5 pr-2">{t.asunto}</td>
              <td className="py-1.5 pr-2">
                <Pastilla tono={t.tonoPrioridad}>{t.prioridad}</Pastilla>
              </td>
              <td className="py-1.5">
                <Pastilla tono="info">{t.estado}</Pastilla>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Tarjeta>
  );
}

// ---------------------------------------------------------------------------------------------------------------------

/** Una pestaña: sus bloques, uno debajo del otro. */
function Pestaña({ valor, children }: { valor: ClavePestaña; children: ReactNode }) {
  return (
    <TabsContent value={valor} className="mt-1 space-y-3.5">
      {children}
    </TabsContent>
  );
}

export function PerfilEmpresa({
  row,
  empresa = null,
  clients,
  now,
  nowDialogos,
  empresasDelDueño,
  pestañaInicial = "salud",
  onPestaña,
}: {
  row: ClientRow;
  /** La empresa completa de `GET /company` (teléfono, correo de facturación, tiendas, cuestionario). */
  empresa?: Company | null;
  /** Los canales de adquisición para «Cambiar» el canal. */
  clients: AdminClients | null;
  now: Date;
  /** Solo pruebas. En la app cada diálogo toma la hora al abrirse: la página puede llevar días abierta. */
  nowDialogos?: Date;
  /** Las filas (empresas) del mismo dueño, la abierta incluida: «Cortar ahora» pide elegir cuál si son varias. */
  empresasDelDueño: ClientRow[];
  /**
   * La pestaña que pide la URL (`?pestana=`; la que no existe o falta es «Salud»). Vale al abrir y cada vez que cambia con la
   * página abierta: la campana, el buscador y un enlace de otra pantalla pueden volver a este mismo perfil en otra pestaña.
   */
  pestañaInicial?: ClavePestaña;
  /** Al cambiar de pestaña (la página la deja en la URL). */
  onPestaña?: (pestaña: ClavePestaña) => void;
}) {
  // La pestaña la lleva este estado, que sigue a la que pide la URL cuando ella cambia (ajustar el estado al render, sin
  // efecto). Un clic en una pestaña se queda aunque la URL todavía no haya llegado, y su eco no la cambia.
  const [pestaña, setPestaña] = useState<ClavePestaña>(pestañaInicial);
  const [pedida, setPedida] = useState<ClavePestaña>(pestañaInicial);
  if (pedida !== pestañaInicial) {
    setPedida(pestañaInicial);
    setPestaña(pestañaInicial);
  }

  const cuit = row.company?.cuit ?? null;
  useTituloPagina(row.name, cuit ? `Perfil 360 del negocio · RUC ${cuit}` : "Perfil 360 del negocio");

  const c = row.client;
  const companyId = row.companyId;
  const usuarios = row.team.length;
  const conEjemplos = ejemplosVisibles();

  return (
    <section aria-label="Perfil 360" className="space-y-4">
      <VolverAEmpresas />

      <div className={cn("flex flex-wrap items-center gap-3.5 rounded-[14px] border border-pc-border bg-pc-card px-[18px] py-4", SOMBRA)}>
        <AvatarInicial nombre={row.name} id={row.key} />
        <div className="min-w-0">
          <h2 className="truncate text-[18px] font-extrabold tracking-[-0.3px] text-pc-text">{row.name}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-pc-text-muted">
            {cuit && <span className="tabular-nums">{`RUC ${cuit}`}</span>}
            {c?.plan && <Pastilla tono="teal">{c.plan}</Pastilla>}
            <PastillasDeEstado row={row} />
            {row.signInKnown && <span>{`${usuarios} ${usuarios === 1 ? "usuario" : "usuarios"}`}</span>}
          </div>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <button
            type="button"
            onClick={todaviaNoDisponible}
            className="inline-flex items-center gap-1.5 rounded-lg bg-pc-primary px-3 py-1.5 text-[12px] font-semibold text-white outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-pc-primary"
          >
            <LogIn aria-hidden="true" className="size-3.5" />
            Entrar como admin
          </button>
        </div>
      </div>

      {row.ownerId && (
        <Panel>
          <ActivacionFicha userId={row.ownerId} nombreEmpresa={companyId ? row.name : null} now={nowDialogos} />
        </Panel>
      )}

      <Panel>
        <AccionesFicha row={row} empresa={empresa} empresasDelDueño={empresasDelDueño} now={nowDialogos} />
      </Panel>

      <KpisPerfil row={row} />

      <Tabs
        value={pestaña}
        onValueChange={(valor) => {
          if (!esPestaña(valor)) return;
          setPestaña(valor);
          onPestaña?.(valor);
        }}
        className="gap-3.5"
      >
        <TabsList
          aria-label="Secciones del perfil"
          className={cn("h-auto w-full justify-start gap-[3px] overflow-x-auto rounded-xl border border-pc-border bg-pc-card p-[5px]", SOMBRA)}
        >
          {PESTAÑAS_PERFIL.map((p) => (
            <TabsTrigger
              key={p.clave}
              value={p.clave}
              className="h-auto flex-none rounded-lg px-3.5 py-2 text-[12.5px] font-semibold text-pc-text-muted data-[state=active]:bg-pc-primary-soft data-[state=active]:text-pc-primary data-[state=active]:shadow-none"
            >
              {p.etiqueta}
            </TabsTrigger>
          ))}
        </TabsList>

        <Pestaña valor="salud">
          <div className={cn("grid gap-3.5", conEjemplos && "lg:grid-cols-2")}>
            <Panel>
              <SenalesFicha senales={row.signals} />
              <UsoFicha row={row} now={now} />
              <DatosYContacto row={row} empresa={empresa} />
              <CuestionarioFicha empresa={empresa} />
            </Panel>
            <SoloEjemplo>
              <HealthScoreEjemplo />
            </SoloEjemplo>
          </div>
          <SoloEjemplo>
            <CompletitudEjemplo />
          </SoloEjemplo>
        </Pestaña>

        <Pestaña valor="ventas">
          {companyId ? (
            <>
              <PerfilVentas companyId={companyId} />
              <SoloEjemplo>
                <Ventas12MesesEjemplo />
                <VentasPorCanalEjemplo />
              </SoloEjemplo>
              <Panel>
                <TiendasYCanales empresa={empresa} />
              </Panel>
            </>
          ) : (
            <SinEmpresa />
          )}
        </Pestaña>

        <Pestaña valor="pedidos">
          {companyId ? (
            <>
              <PerfilPedidos companyId={companyId} />
              <SoloEjemplo>
                <UltimosPedidosEjemplo />
              </SoloEjemplo>
            </>
          ) : (
            <SinEmpresa />
          )}
        </Pestaña>

        <Pestaña valor="productos">
          {companyId ? (
            <>
              <PerfilSkus companyId={companyId} />
              <SoloEjemplo>
                <CatalogoEjemplo />
              </SoloEjemplo>
            </>
          ) : (
            <SinEmpresa />
          )}
        </Pestaña>

        <Pestaña valor="facturacion">{companyId ? <ComprobantesSunat companyId={companyId} /> : <SinEmpresa />}</Pestaña>

        <Pestaña valor="pagos">
          {companyId ? (
            <>
              <PerfilCod companyId={companyId} />
              <SoloEjemplo>
                <ComoCobraEjemplo />
                <PowipPaymentEjemplo />
              </SoloEjemplo>
            </>
          ) : (
            <SinEmpresa />
          )}
        </Pestaña>

        <Pestaña valor="envios">{companyId ? <PerfilCouriers companyId={companyId} /> : <SinEmpresa />}</Pestaña>

        <Pestaña valor="integraciones">
          <Panel>{companyId ? <IntegracionesFicha row={row} now={now} /> : null}</Panel>
          {/* FEAT-38: conectar una tienda con Wizybot y sus claves. Necesita las tiendas de la empresa completa (`GET /company`). */}
          {companyId && empresa && (
            <Panel>
              <PartnersFicha key={`partners-${companyId}`} companyId={companyId} stores={empresa.stores ?? []} />
            </Panel>
          )}
          <AddOnsDelNegocio row={row} />
        </Pestaña>

        <Pestaña valor="suscripcion">
          <SuscripcionFicha row={row} />
          <Panel>
            <AccesoYDetalle row={row} clients={clients} />
            <PagosFicha row={row} />
            {row.ownerId && (
              <FacturacionFicha
                userId={row.ownerId}
                // «Registrar pago» desde una factura: lo mismo que en «Acciones» (manual y sin baja programada).
                pagable={c?.subscriptionId && c.gateway === "MANUAL" && !row.cancelScheduled ? c : null}
              />
            )}
            {row.ownerId && <CobrosFlowFicha userId={row.ownerId} />}
            {row.ownerId && <AvisosFicha userId={row.ownerId} nombre={row.name} />}
            {c && (c.addOns.length > 0 || c.extraRucs.length > 0) && <AddOnsYRuc client={c} />}
          </Panel>
        </Pestaña>

        <Pestaña valor="usuarios">
          <Panel>
            <EquipoFicha row={row} now={now} />
          </Panel>
        </Pestaña>

        <Pestaña valor="soporte">{conEjemplos ? <TicketsEjemplo /> : <Proximamente titulo="Soporte" />}</Pestaña>

        <Pestaña valor="actividad">
          <Panel>
            <HistorialFicha ownerId={row.ownerId} companyId={row.companyId} />
          </Panel>
        </Pestaña>
      </Tabs>
    </section>
  );
}

const estadoHttp = (error: unknown): number | undefined => (error as { response?: { status?: number } } | null)?.response?.status;

/**
 * El Perfil 360 cuando todavía no hay fila que mostrar: cargando, el cliente no existe (404), falta la fuente de empresas
 * (503) u otra falla. En lugar de cerrar, «Volver a Empresas».
 */
export function PerfilSinFila({
  consulta,
}: {
  consulta: { isError: boolean; error: unknown; isFetching: boolean; refetch: () => unknown };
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
    <section aria-label="Perfil 360" className="space-y-4">
      <VolverAEmpresas />
      <div className={cn("rounded-[14px] border border-pc-border bg-pc-card px-[18px] py-4", SOMBRA)}>
        <h2 className="text-lg font-bold text-pc-text">{titulo}</h2>
        <p className="text-[13px] text-pc-text-muted">
          {estado === 404
            ? "El enlace puede ser viejo o el cliente ya no está en el panel."
            : consulta.isError
              ? "El resto del panel sigue funcionando."
              : "Un momento."}
        </p>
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
      </div>
    </section>
  );
}
