"use client";

import { Activity, Check, CircleDollarSign, Flame, Link2, Plug, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AdminTable, type ColumnaTabla, claseBotonPrimario, claseBotonSecundario } from "@/app/administracion/_components/ui";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useFiltrosUrl } from "@/hooks/useFiltrosUrl";
import { useActivacion, useAdminClients, useAdminInsights } from "@/hooks/useSuperadminData";
import {
  altaPendiente,
  enActivacion,
  ESTADO_ACTIVACION,
  FUENTES_ACTIVACION,
  ICONO_PASO,
  NOMBRE_PASO,
  nombreDeFila,
  pasosDe,
} from "@/lib/superadmin/activacion";
import type { OrigenAlta } from "@/lib/superadmin/alta";
import { descargarTabla } from "@/lib/superadmin/excel";
import { diaCorto } from "@/lib/superadmin/fechas";
import { hrefPerfil } from "@/lib/superadmin/perfil";
import type { AdminOnboarding, EstadoActivacion, EstadoPaso, FilaActivacion, PasoActivacion, PasoChecklist } from "@/lib/superadmin/types";
import { etiquetaCanal } from "@/lib/superadmin/unitEconomics";
import { cn } from "@/lib/utils";
import { AltaDialog, type DestinoFicha, type PrefillAlta } from "./acciones/AltaDialog";
import { ActivacionFicha, fuentesCaidas } from "./ActivacionFicha";
import { AvatarInicial, Bloque, BotonExcel, FranjaFuente, Pastilla, type PasoStepper, Stepper, SuperKpi, Tarjeta } from "./ui";

// FEAT-37 T5-3 — pestaña «Altas» = cola de Activación. La lista, los pasos, los días, las alertas y los conteos llegan
// armados de ms-subscription (`GET admin/onboarding`): esta vista no arma listas. Los chips de la cola filtran la
// respuesta de siempre (sus conteos salen de ahí); «Activas», «Descartadas», «Activos antes del checklist» y «Ver más
// viejos» piden su estado. Al tocar un cliente se abre su bloque «Activación» al costado (con sus acciones); «Crear
// empresa» y «Dar de alta (paga por fuera)» retoman un alta a medias, como antes.
// T6-2b — con el aspecto del mockup: KPIs con las cuentas de la cola (el servidor las manda armadas; sin ellas dicen «—»,
// nunca 0), la franja «Puerta única» con el link de registro, las columnas del mockup (Negocio, Contacto, Origen, Plan,
// Pago, Checklist, Resp., Días, Estado), «Gestionar» y, arriba del bloque «Activación» del cajón, el stepper.

const POR_PAGINA = 25;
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
    cuenta: (c) => enActivacion(c.counts),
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

/** `.chk` del mockup: «Cta», «Int» y «Cap» con el paso que dice el servidor (el pago va aparte, en su pastilla). */
const CHECKLIST: { clave: Exclude<PasoChecklist, "PAYMENT">; abreviatura: string; paso: (fila: FilaActivacion) => PasoActivacion }[] = [
  { clave: "ACCOUNT", abreviatura: "Cta", paso: (f) => f.steps.account },
  { clave: "INTEGRATION", abreviatura: "Int", paso: (f) => f.steps.integration },
  { clave: "TRAINING", abreviatura: "Cap", paso: (f) => f.steps.training },
];

const CLASE_CHIP: Record<EstadoPaso, string> = {
  DONE: "bg-pc-ok-soft text-pc-ok",
  PENDING: "bg-[var(--sa-gray-soft,var(--pc-border-soft))] text-pc-text-muted",
  NO_DATA: "bg-[var(--sa-gray-soft,var(--pc-border-soft))] text-pc-text-muted",
};

/**
 * Lo que dijo el servidor de un paso («nunca entró», «intentó pagar con Flow») se alcanza sin mouse: la pastilla o el chip
 * es un botón (entra en la tabulación y se abre con Enter, Espacio o un toque) y el motivo ya va en su nombre para los
 * lectores de pantalla. Un paso sin texto del servidor queda como una imagen con su estado.
 */
function ConRazon({ nombre, estado, razon, children }: { nombre: string; estado: string; razon: string; children: ReactNode }) {
  if (!razon.trim()) {
    return (
      <span role="img" aria-label={`${nombre}: ${estado}`}>
        {children}
      </span>
    );
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${nombre}: ${estado}. ${razon}`}
          className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-pc-primary"
        >
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto max-w-xs px-3 py-2 text-xs">
        <span className="font-semibold">{nombre}: </span>
        {razon}
      </PopoverContent>
    </Popover>
  );
}

/** Un paso del checklist: ✓ si está hecho, «?» si la fuente no respondió, nada si falta; el motivo del servidor, en su botón. */
function ChipPaso({ abreviatura, nombre, paso }: { abreviatura: string; nombre: string; paso: PasoActivacion }) {
  const estado = paso.status in CLASE_CHIP ? paso.status : "NO_DATA";
  return (
    <ConRazon nombre={nombre} estado={ICONO_PASO[estado].texto} razon={paso.text}>
      <span className={cn("inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-bold", CLASE_CHIP[estado])}>
        {estado === "DONE" && <Check aria-hidden="true" className="size-3" />}
        {estado === "NO_DATA" && <span aria-hidden="true">?</span>}
        {abreviatura}
      </span>
    </ConRazon>
  );
}

/** El pago según el paso del servidor; «sin datos» (la fuente no respondió) no se muestra como «Pendiente». */
const PAGO: Record<EstadoPaso, { texto: string; tono: "ok" | "bad" | "neutro" }> = {
  DONE: { texto: "Pagado", tono: "ok" },
  PENDING: { texto: "Pendiente", tono: "bad" },
  NO_DATA: { texto: "Sin datos", tono: "neutro" },
};

/**
 * Los cinco pasos del stepper del cajón. «Hecho» es lo que dice el servidor en `steps`; «actual» es el paso del `state`
 * (PAYMENT, ACCOUNT, INTEGRATION, TRAINING; READY y ACTIVE caen en «Activo»). Un estado sin paso (descartada, de antes del
 * checklist, registrada sin pagar) no tiene actual.
 */
export function pasosDeActivacion(fila: FilaActivacion): PasoStepper[] {
  const pasos = pasosDe(fila).map(
    ({ clave, nombre, paso }): PasoStepper => ({
      etiqueta: nombre,
      estado: fila.state === clave ? "actual" : paso.status === "DONE" ? "hecho" : "pendiente",
    }),
  );
  return [...pasos, { etiqueta: "Activo", estado: fila.state === "READY" || fila.state === "ACTIVE" ? "actual" : "pendiente" }];
}

/** La base del link de registro: la variable de la app (sin barra final) o, si no hay, la de la página (se completa al montar). */
const baseDeLaApp = () => (process.env.NEXT_PUBLIC_FRONTEND_URL ?? "").trim().replace(/\/+$/, "");

/** `Puerta única` del mockup: todos los negocios entran por el mismo formulario; acá va su link y copiarlo. */
function PuertaUnica() {
  const [base, setBase] = useState(baseDeLaApp);
  useEffect(() => {
    if (!base) setBase(window.location.origin);
  }, [base]);
  const enlace = base ? `${base}/onboarding` : null;

  const copiar = async () => {
    if (!enlace) return;
    try {
      await navigator.clipboard.writeText(enlace);
      toast.success("Link de registro copiado");
    } catch {
      toast.error("No se pudo copiar el link: selecciónalo y cópialo a mano");
    }
  };

  return (
    <section
      aria-label="Puerta única"
      className="flex flex-wrap items-center gap-2.5 rounded-xl border border-pc-border bg-pc-primary-soft px-4 py-[11px] text-[12.5px] text-pc-text"
    >
      <p>
        <strong className="font-bold">Puerta única:</strong> todos los negocios (web, partner, referido o manual) entran por el mismo
        formulario.
      </p>
      {enlace && <code className="ml-auto select-all break-all rounded-md bg-pc-card px-2 py-1 text-[12px]">{enlace}</code>}
      <button type="button" onClick={() => void copiar()} disabled={!enlace} className={claseBotonSecundario}>
        <Link2 aria-hidden="true" className="size-3.5" />
        Copiar link
      </button>
    </section>
  );
}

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
    router.push(hrefPerfil(companyId ?? `user:${userId}`));
  };

  // Las columnas del mockup, y después la «Alerta» de hoy y la acción. Cada una pinta lo que manda el servidor: el plan, el
  // pago y el checklist salen de `plan` y `steps`; el front no arma estados ni montos.
  const columnas: ColumnaTabla<FilaActivacion>[] = [
    {
      id: "negocio",
      header: "Negocio",
      align: "left",
      cell: (f) => {
        const principal = nombre(f);
        return (
          <div className="flex min-w-0 items-center gap-2.5">
            <AvatarInicial nombre={principal} id={f.companyId ?? f.userId} />
            <button
              type="button"
              onClick={() => setAbierta(f)}
              className="max-w-[16rem] truncate text-left font-semibold text-pc-text underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-pc-primary"
            >
              {principal}
            </button>
          </div>
        );
      },
      sortValue: (f) => nombre(f).toLowerCase(),
    },
    {
      id: "contacto",
      header: "Contacto",
      align: "left",
      cell: (f) => {
        // El dueño; si su nombre es el del negocio (una cuenta sin empresa), su correo.
        const principal = nombre(f);
        const contacto = f.name && f.name !== principal ? f.name : f.email && f.email !== principal ? f.email : null;
        return contacto ? <span className="block max-w-[14rem] truncate">{contacto}</span> : "—";
      },
      sortValue: (f) => f.name ?? f.email,
    },
    {
      id: "origen",
      header: "Origen",
      align: "left",
      cell: (f) => <Pastilla tono="info">{etiquetaCanal(f.acquisitionChannel, canales)}</Pastilla>,
      sortValue: (f) => f.acquisitionChannel,
    },
    {
      id: "plan",
      header: "Plan",
      align: "left",
      cell: (f) => (f.plan ? <Pastilla tono="teal">{f.plan}</Pastilla> : "—"),
      sortValue: (f) => f.plan,
    },
    {
      id: "pago",
      header: "Pago",
      align: "left",
      cell: (f) => {
        const { texto, tono } = PAGO[f.steps.payment.status] ?? PAGO.NO_DATA;
        return (
          <ConRazon nombre={NOMBRE_PASO.PAYMENT} estado={texto} razon={f.steps.payment.text}>
            <Pastilla tono={tono}>{texto}</Pastilla>
          </ConRazon>
        );
      },
      sortValue: (f) => f.steps.payment.status,
    },
    {
      id: "checklist",
      header: "Checklist",
      align: "left",
      cell: (f) => (
        <span className="inline-flex gap-1 whitespace-nowrap">
          {CHECKLIST.map(({ clave, abreviatura, paso }) => (
            <ChipPaso key={clave} abreviatura={abreviatura} nombre={NOMBRE_PASO[clave]} paso={paso(f)} />
          ))}
        </span>
      ),
      sortValue: (f) => CHECKLIST.filter(({ paso }) => paso(f).status === "DONE").length,
    },
    {
      id: "responsable",
      header: "Resp.",
      align: "left",
      cell: (f) => (f.responsible ? (f.responsible.name ?? "sin nombre") : "—"),
      sortValue: (f) => f.responsible?.name ?? null,
    },
    {
      id: "dias",
      header: "Días",
      cell: (f) => (
        <span
          title={`Entró el ${diaCorto(f.entryDate, true)}`}
          className={cn("font-bold tabular-nums", f.alerts.length > 0 ? "text-pc-bad" : "text-pc-text-muted")}
        >
          {f.days}d
        </span>
      ),
      sortValue: (f) => f.days,
    },
    {
      id: "estado",
      header: "Estado",
      align: "left",
      cell: (f) => {
        const estado = ESTADO_ACTIVACION[f.state] ?? { texto: f.state, tono: "neutro" as const };
        return <Pastilla tono={estado.tono}>{estado.texto}</Pastilla>;
      },
      sortValue: (f) => ESTADO_ACTIVACION[f.state]?.texto ?? f.state,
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
          <button type="button" onClick={() => setAbierta(f)} className={claseBotonPrimario}>
            Gestionar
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

  // Las fuentes caídas de la cola avisan arriba de los KPIs (de ahí salen las cuentas). Con otro filtro, la tabla trae las
  // suyas y se avisan aparte, arriba de la tabla.
  // Si la cola entera no llegó (o falló un refresco y todavía guarda lo de antes) no se usa lo de antes: ni las cuentas, ni las
  // de los chips, ni las fuentes caídas. La franja de arriba lo dice con cualquier filtro puesto.
  const colaCaida = cola.isError;
  const datosCola = colaCaida ? undefined : cola.data;
  const caidasCola = fuentesCaidas(datosCola?.sources);
  const caidas = filtro.estados && !consulta.isError ? fuentesCaidas(consulta.data?.sources) : [];
  // El cajón sigue a la cola: si el servidor la refresca (una acción del bloque «Activación»), el stepper cambia con ella.
  // Si la fila ya no está (se activó o se descartó) el stepper se quita, porque no hay de dónde sacar su paso: el bloque
  // «Activación» de abajo dice lo que pasó, y el título y el encabezado quedan con la fila que se abrió.
  const filaRefrescada = abierta ? consulta.data?.rows.find((f) => f.userId === abierta.userId) : undefined;
  const filaAbierta = abierta ? (filaRefrescada ?? abierta) : null;
  const nombreAbierta = filaAbierta ? nombre(filaAbierta) : "";
  const pasosAbierta = filaRefrescada ? pasosDeActivacion(filaRefrescada) : [];

  // Las cuentas de arriba salen de la cola (no del filtro que se mire). Sin ella (cargando o caída) dicen «—», nunca 0.
  const cuentaDe = (cuenta: (cola: AdminOnboarding) => number) => (datosCola ? cuenta(datosCola) : "—");

  return (
    <div className="space-y-4">
      {colaCaida && (
        <FranjaFuente
          nombre="la cola de Activación"
          error={cola.error}
          onReintentar={() => void cola.refetch()}
          reintentando={cola.isFetching}
        />
      )}
      {caidasCola.length > 0 && (
        <FranjaFuente
          nombre={caidasCola.map((f) => FUENTES_ACTIVACION[f] ?? f).join(", ")}
          detalle="esos pasos dicen «sin datos» y las cuentas de abajo pueden estar incompletas"
          onReintentar={() => void cola.refetch()}
          reintentando={cola.isFetching}
        />
      )}

      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-5">
        <SuperKpi label="En activación" value={cuentaDe((c) => enActivacion(c.counts))} sub="en proceso" icono={Activity} tono="teal" />
        <SuperKpi label="Sin pago confirmado" value={cuentaDe((c) => c.counts.PAYMENT ?? 0)} sub="gate pendiente" icono={CircleDollarSign} tono="amber" />
        <SuperKpi label="Integración pendiente" value={cuentaDe((c) => c.counts.INTEGRATION ?? 0)} sub="por conectar" icono={Plug} tono="blue" />
        <SuperKpi label="Atascados (fuera de plazo)" value={cuentaDe((c) => c.outOfTime)} sub="SLA vencido" icono={Flame} tono="red" />
        <SuperKpi label="Activados" value={cuentaDe((c) => c.counts.ACTIVE ?? 0)} sub="onboarding completo" icono={Check} tono="green" />
      </div>

      <PuertaUnica />

      <Tarjeta
        titulo="Cola de Activación / Alta"
        herramientas={
          <div className="flex flex-wrap items-center gap-2">
            <BotonExcel onClick={() => void exportar()} disabled={visibles.length === 0} />
            <button type="button" onClick={() => setDialogo({ origen: { tipo: "nueva" } })} className={claseBotonPrimario}>
              <Plus aria-hidden="true" className="size-3.5" />
              Dar de alta
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="max-w-2xl text-[12px] text-pc-text-muted">
            Cada alta con sus cuatro pasos (pago, cuenta, integración y capacitación) tal como los ve ms-subscription. Desde
            acá también se da de alta a un cliente que paga por fuera de Flow.
          </p>

          <div role="group" aria-label="Filtrar la Activación" className="flex flex-wrap items-center gap-2">
            {FILTROS.map((f) => (
              <button
                key={f.id || "cola"}
                type="button"
                aria-pressed={filtro.id === f.id}
                onClick={() => cambiar({ filtro: f.id || null })}
                className={chip(filtro.id === f.id)}
              >
                {f.label} {datosCola && <span className="tabular-nums opacity-80">{f.cuenta(datosCola)}</span>}
              </button>
            ))}
          </div>

          <input
            type="search"
            aria-label="Buscar en la Activación"
            placeholder="Buscar empresa, dueño o correo…"
            value={busqueda}
            onChange={(e) => cambiar({ q: e.target.value })}
            className="h-8 w-full min-w-[14rem] rounded-lg border border-pc-border bg-pc-card px-3 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-pc-primary sm:max-w-xs"
          />

          {caidas.length > 0 && (
            <FranjaFuente
              nombre={caidas.map((f) => FUENTES_ACTIVACION[f] ?? f).join(", ")}
              detalle="esos pasos dicen «sin datos»"
              onReintentar={() => void consulta.refetch()}
              reintentando={consulta.isFetching}
            />
          )}

          {/* Con la cola como filtro, su fallo ya lo dice la franja de arriba de los KPIs: la tabla no lo repite. */}
          {consulta === cola && colaCaida ? null : (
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
          )}

          {datosCola && (
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-pc-text-muted">
              <span>{`Registrados sin pagar hace más de ${datosCola.windowDays} días: no entran a la cola.`}</span>
              <button
                type="button"
                aria-pressed={filtro.id === VIEJOS.id}
                onClick={() => cambiar({ filtro: filtro.id === VIEJOS.id ? null : VIEJOS.id })}
                className={chip(filtro.id === VIEJOS.id)}
              >
                {filtro.id === VIEJOS.id ? "Volver a la cola" : `Ver más viejos (${VIEJOS.cuenta(datosCola)})`}
              </button>
            </div>
          )}
        </div>
      </Tarjeta>

      <Sheet open={!!filaAbierta} onOpenChange={(open) => !open && setAbierta(null)}>
        <SheetContent className="w-full overflow-y-auto bg-pc-card text-pc-text sm:max-w-xl">
          {filaAbierta && (
            <div className="space-y-4 p-4">
              <SheetHeader>
                <SheetTitle className="text-lg font-bold text-pc-text">{nombreAbierta}</SheetTitle>
                <SheetDescription className="text-[12px] text-pc-text-muted">
                  {[filaAbierta.name !== nombreAbierta ? filaAbierta.name : null, filaAbierta.email].filter(Boolean).join(" · ") || "Sin correo"}
                </SheetDescription>
              </SheetHeader>
              {(filaAbierta.companyId || filaAbierta.clientState) && (
                <Link
                  href={hrefPerfil(filaAbierta.companyId ?? `user:${filaAbierta.userId}`)}
                  className="inline-block text-[12px] font-semibold text-pc-primary underline-offset-2 hover:underline"
                >
                  Abrir la ficha del cliente
                </Link>
              )}
              {/* Un estado sin paso actual (descartada, de antes del checklist…) no tiene a dónde apuntar: sin stepper. */}
              {pasosAbierta.some((p) => p.estado === "actual") && <Stepper etiqueta="Progreso de la activación" pasos={pasosAbierta} />}
              <ActivacionFicha
                userId={filaAbierta.userId}
                nombreEmpresa={filaAbierta.companyId ? (empresas.get(filaAbierta.companyId) ?? null) : null}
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
