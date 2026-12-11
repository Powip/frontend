"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { AdminTable, type ColumnaTabla, claseBotonPrimario, claseBotonSecundario } from "@/app/administracion/_components/ui";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useFiltrosUrl } from "@/hooks/useFiltrosUrl";
import { useActivacion, useAdminClients, useAdminInsights } from "@/hooks/useSuperadminData";
import {
  altaPendiente,
  ESTADO_ACTIVACION,
  ESTADOS_COLA,
  FUENTES_ACTIVACION,
  ICONO_PASO,
  NOMBRE_PASO,
  nombreDeFila,
  pasosDe,
} from "@/lib/superadmin/activacion";
import type { OrigenAlta } from "@/lib/superadmin/alta";
import { descargarTabla } from "@/lib/superadmin/excel";
import { diaCorto } from "@/lib/superadmin/fechas";
import type { AdminOnboarding, EstadoActivacion, FilaActivacion, PasoChecklist } from "@/lib/superadmin/types";
import { etiquetaCanal } from "@/lib/superadmin/unitEconomics";
import { cn } from "@/lib/utils";
import { AltaDialog, type DestinoFicha, type PrefillAlta } from "./acciones/AltaDialog";
import { ActivacionFicha, fuentesCaidas, Paso } from "./ActivacionFicha";
import { Bloque, BotonExcel, FranjaFuente, Pastilla } from "./ui";

// FEAT-37 T5-3 — pestaña «Altas» = cola de Activación. La lista, los pasos, los días, las alertas y los conteos llegan
// armados de ms-subscription (`GET admin/onboarding`): esta vista no arma listas. Los chips de la cola filtran la
// respuesta de siempre (sus conteos salen de ahí); «Activas», «Descartadas», «Activos antes del checklist» y «Ver más
// viejos» piden su estado. Al tocar un cliente se abre su bloque «Activación» al costado (con sus acciones); «Crear
// empresa» y «Dar de alta (paga por fuera)» retoman un alta a medias, como antes.

const POR_PAGINA = 25;
const PASOS: PasoChecklist[] = ["PAYMENT", "ACCOUNT", "INTEGRATION", "TRAINING"];
const CLAVES_URL = ["filtro", "q"] as const;

interface Filtro {
  id: string;
  label: string;
  /** Estados que se piden al backend; null = la cola de siempre. */
  estados: EstadoActivacion[] | null;
  /** Sobre la cola de siempre: qué filas se ven. */
  ve?: (fila: FilaActivacion) => boolean;
  cuenta: (cola: AdminOnboarding) => number;
  vacio: string;
}

const deEstado = (estado: EstadoActivacion, vacio: string): Filtro => ({
  id: estado.toLowerCase(),
  label: ESTADO_ACTIVACION[estado].texto,
  estados: null,
  ve: (f) => f.state === estado,
  cuenta: (c) => c.counts[estado] ?? 0,
  vacio,
});

const FILTROS: Filtro[] = [
  {
    id: "",
    label: "En activación",
    estados: null,
    cuenta: (c) => ESTADOS_COLA.reduce((suma, e) => suma + (c.counts[e] ?? 0), 0),
    vacio: "Nadie en la cola de Activación",
  },
  {
    id: "fuera-de-plazo",
    label: "Fuera de plazo",
    estados: null,
    ve: (f) => f.alerts.length > 0,
    cuenta: (c) => c.outOfTime,
    vacio: "Nadie fuera de plazo",
  },
  deEstado("PAYMENT", "Nadie pendiente de pago"),
  deEstado("ACCOUNT", "Nadie con la cuenta pendiente"),
  deEstado("INTEGRATION", "Nadie con la integración pendiente"),
  deEstado("TRAINING", "Nadie con la capacitación pendiente"),
  deEstado("READY", "Nadie listo para activar"),
  { id: "activas", label: "Activas", estados: ["ACTIVE"], cuenta: (c) => c.counts.ACTIVE ?? 0, vacio: "Ninguna activación cerrada" },
  { id: "descartadas", label: "Descartadas", estados: ["DISCARDED"], cuenta: (c) => c.counts.DISCARDED ?? 0, vacio: "Ninguna descartada" },
  {
    id: "antes-del-checklist",
    label: "Activos antes del checklist",
    estados: ["LEGACY"],
    cuenta: (c) => c.counts.LEGACY ?? 0,
    vacio: "Nadie de antes del checklist",
  },
];

/** «Ver más viejos»: los registrados sin pagar que quedaron fuera de la ventana; no es un chip, va al final. */
const VIEJOS: Filtro = {
  id: "viejos",
  label: "Registrados sin pagar (viejos)",
  estados: ["OLD_UNPAID"],
  cuenta: (c) => c.counts.OLD_UNPAID ?? 0,
  vacio: "Nadie registrado sin pagar fuera de la ventana",
};

interface Dialogo {
  origen: OrigenAlta;
  prefill?: PrefillAlta;
}

/** Lo que ya se sabe del dueño, para que el alta no lo pida de nuevo (el nombre llega entero: va la primera palabra). */
function prefillDe(fila: FilaActivacion): PrefillAlta {
  const [nombre, ...apellido] = (fila.name ?? "").trim().split(/\s+/);
  return {
    email: fila.email ?? undefined,
    nombre: nombre || undefined,
    apellido: apellido.join(" ") || undefined,
    telefono: fila.phoneNumber ?? undefined,
  };
}

const chip = (activo: boolean) =>
  cn(
    "rounded-full border px-3 py-1 text-[12px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-pc-primary",
    activo ? "border-pc-primary bg-pc-primary text-white" : "border-pc-border bg-pc-card text-pc-text hover:border-pc-primary",
  );

/** El texto plano de un paso, para el Excel: «✓ pagó el 01-12». */
const pasoEnTexto = (fila: FilaActivacion, i: number) => {
  const { paso } = pasosDe(fila)[i];
  return `${(ICONO_PASO[paso.status] ?? ICONO_PASO.NO_DATA).texto}: ${paso.text}`;
};

export function AltasView({ now: nowProp }: { now?: Date }) {
  const router = useRouter();
  const { valores, cambiar } = useFiltrosUrl(CLAVES_URL, { conEspera: ["q"], ruta: "/superadmin/altas" });
  // Un filtro desconocido en la URL (un enlace viejo o escrito a mano) se ve como la cola.
  const filtro = valores.filtro === VIEJOS.id ? VIEJOS : (FILTROS.find((f) => f.id === valores.filtro) ?? FILTROS[0]);
  const busqueda = valores.q;

  // La cola se pide siempre (de ahí salen los conteos de todos los chips); los demás estados, solo con su filtro.
  const cola = useActivacion(null);
  const otra = useActivacion(filtro.estados, filtro.estados !== null);
  const consulta = filtro.estados ? otra : cola;
  const clients = useAdminClients();
  const canales = clients.data?.acquisitionChannels ?? [];

  const filas = useMemo(() => {
    const todas = consulta.data?.rows ?? [];
    return filtro.ve ? todas.filter(filtro.ve) : todas;
  }, [consulta.data, filtro]);

  // El nombre de la empresa, si el backend no lo manda, sale de las filas de insights (solo se piden si hace falta).
  const faltanNombres = filas.some((f) => f.companyId && !f.companyName);
  const insights = useAdminInsights(faltanNombres);
  const empresas = useMemo(
    () => new Map((insights.data?.rows ?? []).filter((r) => r.companyId).map((r) => [r.companyId as string, r.name])),
    [insights.data],
  );
  const nombre = (f: FilaActivacion) => nombreDeFila(f, f.companyId ? empresas.get(f.companyId) : null);

  const texto = busqueda.trim().toLowerCase();
  const visibles = texto
    ? filas.filter((f) => [nombre(f), f.name, f.email, f.companyName].some((v) => v?.toLowerCase().includes(texto)))
    : filas;

  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [abierta, setAbierta] = useState<FilaActivacion | null>(null);

  const abrirFicha = ({ userId, companyId }: DestinoFicha) => {
    setDialogo(null);
    router.push(`/superadmin/clientes?ficha=${encodeURIComponent(companyId ?? `user:${userId}`)}`);
  };

  const columnas: ColumnaTabla<FilaActivacion>[] = [
    {
      id: "cliente",
      header: "Cliente",
      align: "left",
      cell: (f) => {
        const estado = ESTADO_ACTIVACION[f.state] ?? { texto: f.state, tono: "neutro" as const };
        const principal = nombre(f);
        const dueño = f.name && f.name !== principal ? f.name : f.email && f.email !== principal ? f.email : null;
        return (
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => setAbierta(f)}
              className="max-w-[16rem] truncate text-left font-semibold text-pc-text underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary"
            >
              {principal}
            </button>
            {dueño && <p className="max-w-[16rem] truncate text-[11px] text-pc-text-muted">{dueño}</p>}
            <Pastilla tono={estado.tono} className="mt-0.5">
              {estado.texto}
            </Pastilla>
          </div>
        );
      },
      sortValue: (f) => nombre(f).toLowerCase(),
    },
    {
      id: "canal",
      header: "Canal",
      align: "left",
      cell: (f) => etiquetaCanal(f.acquisitionChannel, canales),
      sortValue: (f) => f.acquisitionChannel,
    },
    {
      id: "dias",
      header: "Días",
      cell: (f) => <span title={`Entró el ${diaCorto(f.entryDate, true)}`}>{f.days}</span>,
      sortValue: (f) => f.days,
    },
    ...PASOS.map(
      (clave, i): ColumnaTabla<FilaActivacion> => ({
        id: clave.toLowerCase(),
        header: NOMBRE_PASO[clave],
        align: "left",
        cell: (f) => <Paso paso={pasosDe(f)[i].paso} />,
        sortValue: (f) => pasosDe(f)[i].paso.status,
      }),
    ),
    {
      id: "responsable",
      header: "Responsable",
      align: "left",
      cell: (f) => (f.responsible ? (f.responsible.name ?? "sin nombre") : "—"),
      sortValue: (f) => f.responsible?.name ?? null,
    },
    {
      id: "alerta",
      header: "Alerta",
      align: "left",
      cell: (f) =>
        f.alerts.length === 0 ? (
          "—"
        ) : (
          <div className="flex flex-col items-start gap-0.5">
            {f.alerts.map((a) => (
              <Pastilla key={a.code} tono="bad">
                {a.text}
              </Pastilla>
            ))}
          </div>
        ),
      sortValue: (f) => f.alerts.length,
    },
    {
      id: "accion",
      header: <span className="sr-only">Acción</span>,
      cell: (f) => {
        const alta = altaPendiente(f);
        if (alta === "empresa") {
          return (
            <button
              type="button"
              onClick={() => setDialogo({ origen: { tipo: "empresa", userId: f.userId }, prefill: prefillDe(f) })}
              className={claseBotonSecundario}
            >
              Crear empresa
            </button>
          );
        }
        if (alta === "cuenta") {
          return (
            <button
              type="button"
              onClick={() => setDialogo({ origen: { tipo: "cuenta", userId: f.userId }, prefill: prefillDe(f) })}
              className={claseBotonSecundario}
            >
              Dar de alta (paga por fuera)
            </button>
          );
        }
        return (
          <button type="button" onClick={() => setAbierta(f)} className={claseBotonSecundario}>
            Ver activación
          </button>
        );
      },
    },
  ];

  const exportar = () =>
    descargarTabla({
      titulo: "Superadmin - Activación",
      filtros: [
        ["Filtro", filtro.label],
        ["Búsqueda", busqueda || "—"],
      ],
      hoja: "Activación",
      columnas: [
        { header: "Cliente", key: "cliente", width: 28 },
        { header: "Dueño", key: "dueño", width: 24 },
        { header: "Correo", key: "correo", width: 30 },
        { header: "Teléfono", key: "telefono", width: 16 },
        { header: "Canal", key: "canal", width: 16 },
        { header: "Estado", key: "estado", width: 22 },
        { header: "Entrada", key: "entrada", width: 12 },
        { header: "Días", key: "dias", width: 8 },
        { header: "Pago", key: "pago", width: 28 },
        { header: "Cuenta", key: "cuenta", width: 28 },
        { header: "Integración", key: "integracion", width: 28 },
        { header: "Capacitación", key: "capacitacion", width: 28 },
        { header: "Responsable", key: "responsable", width: 20 },
        { header: "Alertas", key: "alertas", width: 40 },
      ],
      filas: visibles.map((f) => ({
        cliente: nombre(f),
        dueño: f.name ?? "",
        correo: f.email ?? "",
        telefono: f.phoneNumber ?? "",
        canal: etiquetaCanal(f.acquisitionChannel, canales),
        estado: ESTADO_ACTIVACION[f.state]?.texto ?? f.state,
        entrada: diaCorto(f.entryDate, true),
        dias: f.days,
        pago: pasoEnTexto(f, 0),
        cuenta: pasoEnTexto(f, 1),
        integracion: pasoEnTexto(f, 2),
        capacitacion: pasoEnTexto(f, 3),
        responsable: f.responsible?.name ?? "",
        alertas: f.alerts.map((a) => a.text).join(" · "),
      })),
    });

  const caidas = fuentesCaidas(consulta.data?.sources);
  const nombreAbierta = abierta ? nombre(abierta) : "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="mr-auto max-w-2xl text-[12px] text-pc-text-muted">
          Cola de Activación: cada alta con sus cuatro pasos (pago, cuenta, integración y capacitación) tal como los ve
          ms-subscription. Desde acá también se da de alta a un cliente que paga por fuera de Flow.
        </p>
        <button type="button" onClick={() => setDialogo({ origen: { tipo: "nueva" } })} className={claseBotonPrimario}>
          Nueva alta
        </button>
      </div>

      <div role="group" aria-label="Filtrar la Activación" className="flex flex-wrap items-center gap-2">
        {FILTROS.map((f) => (
          <button
            key={f.id || "cola"}
            type="button"
            aria-pressed={filtro.id === f.id}
            onClick={() => cambiar({ filtro: f.id || null })}
            className={chip(filtro.id === f.id)}
          >
            {f.label} {cola.data && <span className="tabular-nums opacity-80">{f.cuenta(cola.data)}</span>}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          aria-label="Buscar en la Activación"
          placeholder="Buscar empresa, dueño o correo…"
          value={busqueda}
          onChange={(e) => cambiar({ q: e.target.value })}
          className="h-8 min-w-[14rem] flex-1 rounded-lg border border-pc-border bg-pc-card px-3 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-pc-primary sm:max-w-xs"
        />
        <div className="ml-auto">
          <BotonExcel onClick={() => void exportar()} disabled={visibles.length === 0} />
        </div>
      </div>

      {caidas.length > 0 && (
        <FranjaFuente
          nombre={caidas.map((f) => FUENTES_ACTIVACION[f] ?? f).join(", ")}
          detalle="esos pasos dicen «sin datos»"
          onReintentar={() => void consulta.refetch()}
          reintentando={consulta.isFetching}
        />
      )}

      <Bloque query={consulta} nombre="la cola de Activación">
        {() => (
          <>
            <p className="mb-2 text-[12px] text-pc-text-muted">
              {texto ? `${visibles.length} de ${filas.length} · ${filtro.label}` : `${filas.length} · ${filtro.label}`}
            </p>
            {/* Sin `key` por filtro: la tabla conserva el orden de columna; al cambiar las filas vuelve sola a la primera página. */}
            <AdminTable
              caption={`Activación · ${filtro.label}`}
              columns={columnas}
              rows={visibles}
              getRowKey={(f) => f.userId}
              pageSize={POR_PAGINA}
              itemName="altas"
              emptyMessage={texto ? "Nadie coincide con la búsqueda" : filtro.vacio}
            />
          </>
        )}
      </Bloque>

      {cola.data && (
        <div className="flex flex-wrap items-center gap-2 text-[12px] text-pc-text-muted">
          <span>{`Registrados sin pagar hace más de ${cola.data.windowDays} días: no entran a la cola.`}</span>
          <button
            type="button"
            aria-pressed={filtro.id === VIEJOS.id}
            onClick={() => cambiar({ filtro: filtro.id === VIEJOS.id ? null : VIEJOS.id })}
            className={chip(filtro.id === VIEJOS.id)}
          >
            {filtro.id === VIEJOS.id ? "Volver a la cola" : `Ver más viejos (${VIEJOS.cuenta(cola.data)})`}
          </button>
        </div>
      )}

      <Sheet open={!!abierta} onOpenChange={(open) => !open && setAbierta(null)}>
        <SheetContent className="w-full overflow-y-auto bg-pc-card text-pc-text sm:max-w-xl">
          {abierta && (
            <div className="space-y-4 p-4">
              <SheetHeader>
                <SheetTitle className="text-lg font-bold text-pc-text">{nombreAbierta}</SheetTitle>
                <SheetDescription className="text-[12px] text-pc-text-muted">
                  {[abierta.name !== nombreAbierta ? abierta.name : null, abierta.email].filter(Boolean).join(" · ") || "Sin correo"}
                </SheetDescription>
              </SheetHeader>
              {(abierta.companyId || abierta.clientState) && (
                <Link
                  href={`/superadmin/clientes?ficha=${encodeURIComponent(abierta.companyId ?? `user:${abierta.userId}`)}`}
                  className="inline-block text-[12px] font-semibold text-pc-primary underline-offset-2 hover:underline"
                >
                  Abrir la ficha del cliente
                </Link>
              )}
              <ActivacionFicha
                userId={abierta.userId}
                nombreEmpresa={abierta.companyId ? (empresas.get(abierta.companyId) ?? null) : null}
                now={nowProp}
              />
            </div>
          )}
        </SheetContent>
      </Sheet>

      {dialogo && (
        <AltaDialog
          origen={dialogo.origen}
          prefill={dialogo.prefill}
          now={nowProp}
          onClose={() => setDialogo(null)}
          onAbrirFicha={abrirFicha}
        />
      )}
    </div>
  );
}
