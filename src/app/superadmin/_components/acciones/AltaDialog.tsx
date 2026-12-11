"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { formatSolesDecimales } from "@/features/panel-control/shared/utils/format";
import { useAdminClients } from "@/hooks/useSuperadminData";
import {
  AVISO_INCIERTO,
  AVISO_MANUAL,
  esIncierto,
  esMontoValido,
  esPlanAnual,
  MEDIOS,
  mensajeError,
} from "@/lib/superadmin/acciones";
import {
  type Alta,
  altaInicial,
  aplicarResultado,
  type LineaAlta,
  linkPendienteSegunHistorial,
  mandarLinkPorDefecto,
  type OrigenAlta,
  type PasoAlta,
  PASOS_ALTA,
  pasoActual,
  saltearPaso,
} from "@/lib/superadmin/alta";
import { addDays, diaCorto, hoyLima } from "@/lib/superadmin/fechas";
import { CON_PLAN } from "@/lib/superadmin/model";
import { conTokenDePaso } from "@/lib/superadmin/tokenDePaso";
import type { AvisoAlta, CuentaEncontrada, ManualPaymentMethod } from "@/lib/superadmin/types";
import { fetchAddOns, fetchPlans } from "@/services/onboardingService";
import {
  asegurarDueño,
  crearEmpresaAlta,
  crearSuscripcionManual,
  getAuthActions,
  invitar,
  previsualizarAlta,
} from "@/services/superadminAlta";
import { CANAL_CON_PARTNER } from "./CanalDialog";
import { AltaBuscar } from "./AltaBuscar";
import { AltaPasos } from "./AltaPasos";
import { usePedirCodigo } from "./StepUpDialog";
import { Botones, Campo, CamposAccion, DialogoAccion, ESTILO_CAMPO, Motivo, Nota } from "./ui";
import { EstadoVistaPrevia, useVistaPrevia } from "./useVistaPrevia";

// FEAT-37 E2 — alta completa de un cliente desde el panel, en un diálogo. Busca la cuenta, junta los datos y corre
// cuatro pasos (cuenta, plan y pago, empresa con almacén, link) con un solo requestId: si uno falla se marca ✗ y
// «Reintentar» sigue desde ahí. Un paso que salió bien bloquea sus campos, porque repetirlo con el mismo requestId
// devuelve lo que ya se hizo y no aplicaría un cambio.
// T5-3: también planes anuales: los textos dicen «por año» y los avisos del backend (`warnings`: un monto que parece
// mensual) se muestran sin frenar el alta.
// D5-6 (regla de oro): el navegador no calcula plata. El monto sugerido del pago (plan + add-ons), el de catálogo de cada
// add-on en el ciclo del plan (un add-on vacío vale ese: lo pone el backend), el período y «ya habría vencido» salen de
// la vista previa del backend (`manual-subscription/preview`), con las mismas funciones que el alta. Sin vista previa se
// da de alta igual (el monto del pago se escribe a mano).

const DIAS_ATRAS = 60;
const CORTESIA_MAX_DIAS = 92;
const LARGO_CODIGO_PARTNER = 60;
const CATALOGO_MS = 5 * 60_000;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const SIN_LINK = "no se mandó el link";
const HISTORIAL_ILEGIBLE = "no se pudo leer el historial: mandalo desde la ficha";

const redondear = (n: number) => Math.round(n * 100) / 100;
const lleno = (texto: string) => texto.trim().length > 0;
const correoValido = (texto: string) => /^\S+@\S+\.\S+$/.test(texto.trim());
const dentro = (dia: string, desde: string, hasta: string) => FECHA.test(dia) && dia >= desde && dia <= hasta;

/** Lo que el CRM u otra pantalla ya sabe de la persona. */
export interface PrefillAlta {
  email?: string;
  nombre?: string;
  apellido?: string;
  documento?: string;
  telefono?: string;
  empresa?: string;
}

/** A quién se abre la ficha: la fila de Clientes se arma con la empresa o, sin ella, con el dueño. */
export interface DestinoFicha {
  userId: string;
  companyId: string | null;
}

export interface AltaDialogProps {
  origen: OrigenAlta;
  prefill?: PrefillAlta;
  onClose: () => void;
  onAbrirFicha: (destino: DestinoFicha) => void;
  /** Se llama una sola vez cuando todas las líneas terminan (✓ o el link salteado), con la cuenta y la empresa del alta. */
  onAltaCompleta?: (destino: DestinoFicha) => void;
  now?: Date;
}

/** La clave del historial de ms-auth de una cuenta: la comparten la consulta del diálogo y la lectura del paso del link. */
const claveHistorial = (userId: string | null) => ["alta-historial", userId] as const;

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-[12px] font-semibold uppercase tracking-wide text-pc-text-muted">{titulo}</h3>
      {children}
    </section>
  );
}

function Texto({
  id,
  label,
  value,
  onChange,
  type = "text",
  ...resto
}: {
  id: string;
  label: string;
  value: string;
  onChange: (valor: string) => void;
  type?: string;
  inputMode?: "decimal" | "tel" | "email";
  maxLength?: number;
  min?: string;
  max?: string;
  placeholder?: string;
}) {
  return (
    <Campo id={id} label={label}>
      <input id={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} className={ESTILO_CAMPO} {...resto} />
    </Campo>
  );
}

export function AltaDialog({ origen, prefill, onClose, onAbrirFicha, onAltaCompleta, now }: AltaDialogProps) {
  const queryClient = useQueryClient();
  const hoy = hoyLima(now ?? new Date());
  const desdeAtras = addDays(hoy, -DIAS_ATRAS);

  const [alta, setAlta] = useState<Alta>(() => altaInicial(origen));
  const [corrio, setCorrio] = useState(false);
  const [corriendo, setCorriendo] = useState(false);
  const [enCurso, setEnCurso] = useState<PasoAlta | null>(null);
  /** El paso que falló sin respuesta clara: pudo haberse guardado, así que sus campos no se tocan. */
  const [incierto, setIncierto] = useState<PasoAlta | null>(null);
  const [notas, setNotas] = useState<Partial<Record<LineaAlta, string>>>({});
  /** Lo que el backend avisó al crear la suscripción (no frena nada). */
  const [avisosPlan, setAvisosPlan] = useState<AvisoAlta[]>([]);
  const enMarcha = useRef(false);
  const avisada = useRef(false);
  const pedirCodigo = usePedirCodigo();

  // Paso 0: buscar. Solo el alta nueva busca; las otras ya traen la cuenta.
  const [fase, setFase] = useState<"buscar" | "form">(origen.tipo === "nueva" ? "buscar" : "form");
  const [elegida, setElegida] = useState<CuentaEncontrada | null>(null);
  const [sinCoincidencias, setSinCoincidencias] = useState(false);
  const existingUserId = origen.tipo === "cuenta" ? origen.userId : (elegida?.id ?? null);

  // Cuenta nueva.
  const [cuenta, setCuenta] = useState({
    email: prefill?.email ?? "",
    nombre: prefill?.nombre ?? "",
    apellido: prefill?.apellido ?? "",
    documento: prefill?.documento ?? "",
    telefono: prefill?.telefono ?? "",
  });

  // Plan y pago.
  const [planId, setPlanId] = useState("");
  const [inicio, setInicio] = useState(hoy);
  const [addOnsSel, setAddOnsSel] = useState<Record<string, string>>({});
  const [modo, setModo] = useState<"pago" | "cortesia">("pago");
  const [montoPago, setMontoPago] = useState<string | null>(null);
  const [fechaPago, setFechaPago] = useState(hoy);
  const [medio, setMedio] = useState<ManualPaymentMethod>("YAPE");
  const [operacion, setOperacion] = useState("");
  const [hasta, setHasta] = useState("");
  const [motivo, setMotivo] = useState("");
  const [canal, setCanal] = useState<string | null>(null);
  const [codigoPartner, setCodigoPartner] = useState("");

  // Empresa y link. `null` = todavía lo que ya se sabe de la cuenta.
  const [empresa, setEmpresa] = useState({ nombre: prefill?.empresa ?? "", ruc: "", direccion: "" });
  const [telefonoEmpresa, setTelefonoEmpresa] = useState<string | null>(null);
  const [correoFacturacion, setCorreoFacturacion] = useState<string | null>(null);
  const [linkElegido, setLinkElegido] = useState<boolean | null>(null);

  const planesQ = useQuery({
    queryKey: ["alta", "planes"],
    queryFn: ({ signal }) => fetchPlans(signal),
    staleTime: CATALOGO_MS,
    retry: 1,
  });
  const addOnsQ = useQuery({
    queryKey: ["add-ons", "catalogo"],
    queryFn: ({ signal }) => fetchAddOns(signal),
    staleTime: CATALOGO_MS,
    retry: 1,
  });
  const { data: clientes } = useAdminClients();
  const canales = clientes?.acquisitionChannels ?? [];
  // Quién ya tiene un plan vivo: esa cuenta no se usa en un alta nueva (el paso del plan daría ALREADY_HAS_PLAN).
  const conPlan = useMemo(
    () => new Set((clientes?.clients ?? []).filter((c) => CON_PLAN.includes(c.state)).map((c) => c.userId)),
    [clientes?.clients],
  );

  // El link por defecto: a una cuenta creada en esta alta sí, a una que ya existía no, salvo un alta cortada después
  // de crear la cuenta y antes de mandar el link (lo dice el historial de ms-auth).
  const userIdConocido = alta.userId ?? existingUserId;
  const historiaQ = useQuery({
    queryKey: claveHistorial(userIdConocido),
    queryFn: () => getAuthActions({ userId: userIdConocido ?? undefined }),
    enabled: !!userIdConocido,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const linkPendiente = !!userIdConocido && !!historiaQ.data && linkPendienteSegunHistorial(historiaQ.data, userIdConocido);
  const mandarLink = linkElegido ?? (mandarLinkPorDefecto(alta.cuentaCreada ?? userIdConocido === null) || linkPendiente);

  const planes = planesQ.data ?? [];
  const plan = planes.find((p) => p.id === planId) ?? null;
  const anual = !!plan && esPlanAnual(plan.durationInDays);
  const catalogo = (addOnsQ.data ?? []).filter((a) => a.active !== false);
  const elegidos = catalogo.filter((a) => a.code in addOnsSel);
  const hecho = (paso: PasoAlta) => alta.pasos[paso].estado === "ok" || alta.pasos[paso].estado === "salteado";
  const enFormulario = fase === "form";
  const sinCuentaYPlan = origen.tipo === "empresa";
  /** Lo escrito en un add-on: vacío (o inválido) = null, el de catálogo del ciclo. */
  const montoDeAddOn = (texto: string) => (esMontoValido(texto) ? redondear(Number(texto)) : null);

  const vista = useVistaPrevia({
    clave: ["alta", userIdConocido],
    cuerpo: {
      planId,
      startDate: FECHA.test(inicio) ? inicio : null,
      addOns: elegidos.map((a) => ({ code: a.code, amount: montoDeAddOn(addOnsSel[a.code]) })),
      payment: modo === "pago" ? { paidOn: FECHA.test(fechaPago) ? fechaPago : null } : null,
      courtesyUntil: modo === "cortesia" && FECHA.test(hasta) ? hasta : null,
    },
    pedir: (cuerpo, signal) => previsualizarAlta(userIdConocido, cuerpo, signal),
    habilitada: enFormulario && !sinCuentaYPlan && !!planId && !hecho("plan"),
  });
  const previa = vista.vigente;
  const montoPagoFinal = montoPago ?? (vista.datos ? String(vista.datos.total) : "");
  const conPartner = canal === CANAL_CON_PARTNER;
  const correoCuenta = elegida?.email ?? cuenta.email;
  const telefonoEmpresaFinal = telefonoEmpresa ?? cuenta.telefono;
  const correoFacturacionFinal = correoFacturacion ?? correoCuenta;

  const inicioValido = dentro(inicio, desdeAtras, hoy);
  const fechaPagoValida = dentro(fechaPago, desdeAtras, hoy);
  const hastaValida = dentro(hasta, hoy, addDays(hoy, CORTESIA_MAX_DIAS));
  // Vacío = el de catálogo del ciclo del plan.
  const addOnsValidos = Object.values(addOnsSel).every((monto) => monto.trim() === "" || esMontoValido(monto));
  const pagoValido = modo === "pago" ? esMontoValido(montoPagoFinal) && fechaPagoValida : hastaValida && lleno(motivo);
  // Sin tocar el monto del pago, se espera el sugerido antes de dar de alta (si la vista previa falla, se escribe a mano).
  const esperandoMonto = modo === "pago" && montoPago === null && vista.calculando;
  const periodo =
    previa && inicioValido && previa.period.end && (modo === "pago" || hastaValida)
      ? { from: previa.period.start, until: previa.period.end }
      : null;
  const conAnio = modo === "pago" && (plan?.durationInDays ?? 0) > 31;
  // Los avisos del backend que bloquean son los 422 del alta (por ejemplo, «el plan ya habría vencido»). Los que ya dice
  // el formulario (mismo campo, mismo botón frenado) no se repiten.
  const avisosPrevia = previa?.warnings ?? [];
  const yaLoDiceElFormulario = (code: string) =>
    (code === "START_DATE_OUT_OF_RANGE" && !inicioValido) ||
    (code === "PAID_ON_OUT_OF_RANGE" && !fechaPagoValida) ||
    (code === "COURTESY_REQUIRED" && hasta === "") ||
    (code === "END_DATE_OUT_OF_RANGE" && modo === "cortesia" && !hastaValida);
  const avisosVisibles = avisosPrevia.filter((a) => !yaLoDiceElFormulario(a.code));
  const bloqueaPrevia = avisosPrevia.some((a) => a.blocking);
  const lineaPrevia = (code: string) => vista.datos?.addOns.find((l) => l.code === code) ?? null;
  const valido: Record<PasoAlta, boolean> = {
    cuenta:
      existingUserId !== null ||
      (correoValido(cuenta.email) && lleno(cuenta.nombre) && lleno(cuenta.apellido) && lleno(cuenta.documento) && lleno(cuenta.telefono)),
    plan:
      !!plan &&
      inicioValido &&
      addOnsValidos &&
      pagoValido &&
      canales.some((c) => c.code === canal) &&
      !esperandoMonto &&
      !bloqueaPrevia,
    empresa: lleno(empresa.nombre) && lleno(empresa.direccion) && lleno(telefonoEmpresaFinal) && correoValido(correoFacturacionFinal),
    link: true,
  };
  const puedeCorrer = PASOS_ALTA.every((paso) => hecho(paso) || valido[paso]);
  const terminada = corrio && pasoActual(alta) === null;

  /**
   * Un paso que salió bien (o falló sin respuesta clara) no se edita; mientras corre, nada. Con la empresa ya guardada
   * (aunque el almacén o el dueño hayan fallado) tampoco: el backend la recupera por su dueño e ignora lo que se cambie.
   */
  const bloqueado = (paso: PasoAlta) =>
    corriendo || hecho(paso) || incierto === paso || (paso === "empresa" && !!alta.empresaId);

  /** Llama al servicio del paso con el requestId del alta y devuelve el alta con su resultado. */
  const ejecutarPaso = async (paso: PasoAlta, actual: Alta): Promise<Alta> => {
    const { requestId } = actual;
    const userId = actual.userId ?? "";
    if (paso === "cuenta") {
      const resultado = await asegurarDueño(
        existingUserId
          ? { requestId, existingUserId }
          : {
              requestId,
              email: cuenta.email.trim(),
              firstName: cuenta.nombre.trim(),
              lastName: cuenta.apellido.trim(),
              document: cuenta.documento.trim(),
              phone: cuenta.telefono.trim(),
            },
      );
      setNotas((n) => ({ ...n, cuenta: resultado.created ? "Cuenta nueva" : "Cuenta que ya existía: conserva su correo y su clave" }));
      return aplicarResultado(actual, "cuenta", resultado);
    }
    if (paso === "plan") {
      const resultado = await crearSuscripcionManual(userId, {
        requestId,
        planId,
        startDate: inicio,
        // Vacío = null: el backend pone el de catálogo del ciclo del plan.
        addOns: elegidos.map((a) => ({ code: a.code, amount: lleno(addOnsSel[a.code]) ? redondear(Number(addOnsSel[a.code])) : null })),
        payment:
          modo === "pago"
            ? { amount: redondear(Number(montoPagoFinal)), paidOn: fechaPago, method: medio, operation: operacion.trim() || null }
            : null,
        courtesyUntil: modo === "cortesia" ? hasta : null,
        reason: modo === "cortesia" ? motivo.trim() : null,
        acquisition: { channel: canal ?? "", partnerCode: conPartner ? codigoPartner.trim() || null : null },
      });
      const vence = resultado.subscription.endDate;
      setNotas((n) => ({ ...n, plan: vence ? `Vence el ${diaCorto(vence, true)}` : "Suscripción creada" }));
      setAvisosPlan(resultado.warnings ?? []);
      return aplicarResultado(actual, "plan", resultado);
    }
    if (paso === "empresa") {
      const resultado = await crearEmpresaAlta({
        userId,
        name: empresa.nombre.trim(),
        ruc: empresa.ruc.trim() || null,
        billingAddress: empresa.direccion.trim(),
        phone: telefonoEmpresaFinal.trim(),
        billingEmail: correoFacturacionFinal.trim(),
      });
      setNotas((n) => ({ ...n, empresa: resultado.name, almacen: "Almacén principal asociado" }));
      return aplicarResultado(actual, "empresa", resultado);
    }
    const resultado = await invitar(userId, { requestId });
    if (resultado.sentTo) setNotas((n) => ({ ...n, link: `Enviado a ${resultado.sentTo}` }));
    return aplicarResultado(actual, "link", resultado);
  };

  /**
   * Si el link se manda y, si no, por qué. Se decide acá, con lo que el paso de cuenta ya dijo, y no al hacer clic:
   * lo que el usuario tildó o destildó manda; una cuenta creada en esta alta lleva link; una que ya existía lo lleva
   * solo si un alta anterior se cortó entre crearla y mandarlo, y eso lo dice el historial de ms-auth leído ahora.
   * Si el historial no se puede leer, no se manda: queda salteado y se manda desde la ficha.
   */
  const decidirLink = async (actual: Alta): Promise<{ mandar: boolean; detalle: string }> => {
    if (linkElegido !== null) return { mandar: linkElegido, detalle: SIN_LINK };
    if (actual.cuentaCreada === true) return { mandar: true, detalle: SIN_LINK };
    const userId = actual.userId;
    if (!userId) return { mandar: false, detalle: SIN_LINK };
    try {
      const historial = await queryClient.fetchQuery({
        queryKey: claveHistorial(userId),
        queryFn: () => getAuthActions({ userId }),
        staleTime: 0,
      });
      return { mandar: linkPendienteSegunHistorial(historial, userId), detalle: SIN_LINK };
    } catch {
      return { mandar: false, detalle: HISTORIAL_ILEGIBLE };
    }
  };

  /** Corre desde el primer paso que falta: «Dar de alta» y «Reintentar» hacen lo mismo. */
  const correr = async () => {
    if (enMarcha.current) return;
    enMarcha.current = true;
    setCorriendo(true);
    setCorrio(true);
    let actual = alta;
    try {
      for (let paso = pasoActual(actual); paso; paso = pasoActual(actual)) {
        setEnCurso(paso);
        if (paso === "link") {
          const decision = await decidirLink(actual);
          if (!decision.mandar) {
            actual = saltearPaso(actual, "link", decision.detalle);
            setAlta(actual);
            continue;
          }
        }
        try {
          // T5-8: el paso del plan mueve dinero. Con la 2FA exigida y sin token de paso, pide el código y repite el
          // mismo paso con el mismo requestId; si se cancela, queda en ✗ con el texto del 403 y «Reintentar» lo vuelve a pedir.
          const este = paso;
          const previo = actual;
          actual = await conTokenDePaso(() => ejecutarPaso(este, previo), pedirCodigo);
        } catch (e) {
          const mensaje = mensajeError(e, "alta", modo);
          const dudoso = esIncierto(e);
          setIncierto(dudoso ? paso : null);
          actual = aplicarResultado(actual, paso, {
            error: dudoso ? `${mensaje.endsWith(".") ? mensaje : `${mensaje}.`} ${AVISO_INCIERTO}` : mensaje,
          });
          setAlta(actual);
          break;
        }
        setAlta(actual);
        // La empresa puede quedar guardada con el almacén o el dueño sin resolver: se reintenta ese mismo paso.
        if (actual.pasos[paso].estado === "fallo") break;
      }
      if (pasoActual(actual) === null) {
        toast.success("Cliente dado de alta");
        if (!avisada.current) {
          avisada.current = true;
          onAltaCompleta?.({ userId: actual.userId ?? "", companyId: actual.empresaId ?? null });
        }
      }
    } finally {
      setEnCurso(null);
      enMarcha.current = false;
      setCorriendo(false);
      // Lo que ya se hizo aparece en las listas y fichas aunque el alta haya quedado a medias.
      void queryClient.invalidateQueries({ queryKey: ["superadmin"] });
    }
  };

  const buscarOtra = () => {
    setElegida(null);
    setSinCoincidencias(false);
    setFase("buscar");
  };

  /** Un add-on tildado empieza vacío: vale el de catálogo del ciclo del plan (lo muestra la vista previa). */
  const alternarAddOn = (code: string, tildado: boolean) =>
    setAddOnsSel((actual) => {
      const siguiente = { ...actual };
      if (tildado) siguiente[code] = "";
      else delete siguiente[code];
      return siguiente;
    });

  // Mientras la cuenta no esté creada se puede cambiar de idea: por ejemplo, el correo ya existía y conviene usar esa cuenta.
  const puedeBuscarOtra = origen.tipo === "nueva" && !bloqueado("cuenta");

  return (
    <DialogoAccion
      titulo="Alta de cliente"
      descripcion="Cuenta, plan y pago, empresa con su almacén y link para crear la contraseña. Si un paso falla, se reintenta desde ahí."
      guardando={corriendo}
      onClose={onClose}
      ancho="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
    >
      {sinCuentaYPlan && <Nota>Ya tiene cuenta y plan: falta crear su empresa.</Nota>}

      {!sinCuentaYPlan && (
        <Seccion titulo="Cuenta del dueño">
          {fase === "buscar" && (
            <AltaBuscar
              inicial={prefill?.email ?? prefill?.telefono ?? prefill?.documento ?? ""}
              onSinCoincidencias={() => {
                setSinCoincidencias(true);
                setFase("form");
              }}
              onUsar={(c) => {
                setElegida(c);
                setFase("form");
              }}
              onNueva={() => setFase("form")}
              onAbrirFicha={onAbrirFicha}
              conPlan={conPlan}
            />
          )}
          {enFormulario && existingUserId && (
            <Nota>
              {elegida
                ? `Se usa la cuenta de ${[elegida.name, elegida.surname].filter(Boolean).join(" ") || elegida.email} (${elegida.email}): conserva su correo y su clave.`
                : `Se usa la cuenta ya registrada${prefill?.email ? ` (${prefill.email})` : ""}: conserva su correo y su clave.`}
            </Nota>
          )}
          {enFormulario && !existingUserId && (
            <>
              {sinCoincidencias && <Nota>No hay ninguna cuenta con ese dato: se crea una nueva.</Nota>}
              <CamposAccion bloqueado={bloqueado("cuenta")}>
                <div className="grid grid-cols-2 gap-3">
                  <Texto id="alta-email" label="Correo" type="email" inputMode="email" value={cuenta.email} onChange={(email) => setCuenta((c) => ({ ...c, email }))} />
                  <Texto id="alta-documento" label="Documento (DNI o RUC)" value={cuenta.documento} onChange={(documento) => setCuenta((c) => ({ ...c, documento }))} />
                  <Texto id="alta-nombre" label="Nombre" value={cuenta.nombre} onChange={(nombre) => setCuenta((c) => ({ ...c, nombre }))} />
                  <Texto id="alta-apellido" label="Apellido" value={cuenta.apellido} onChange={(apellido) => setCuenta((c) => ({ ...c, apellido }))} />
                  <Texto id="alta-telefono" label="Teléfono" type="tel" inputMode="tel" value={cuenta.telefono} onChange={(telefono) => setCuenta((c) => ({ ...c, telefono }))} />
                </div>
              </CamposAccion>
            </>
          )}
          {enFormulario && puedeBuscarOtra && (
            <button type="button" onClick={buscarOtra} disabled={corriendo} className="rounded-lg border border-pc-border px-2.5 py-1 text-[12px] font-semibold">
              Buscar otra cuenta
            </button>
          )}
        </Seccion>
      )}

      {enFormulario && !sinCuentaYPlan && (
        <Seccion titulo="Plan y pago">
          <CamposAccion bloqueado={bloqueado("plan")}>
            <div className="grid grid-cols-2 gap-3">
              <Campo id="alta-plan" label="Plan">
                <select id="alta-plan" value={planId} disabled={planesQ.isPending} onChange={(e) => setPlanId(e.target.value)} className={ESTILO_CAMPO}>
                  <option value="">{planesQ.isPending ? "Cargando…" : "Elegí un plan"}</option>
                  {planes.map((p) => (
                    <option key={p.id} value={p.id}>{`${p.name} · ${formatSolesDecimales(p.price)}${esPlanAnual(p.durationInDays) ? " por año" : ""}`}</option>
                  ))}
                </select>
              </Campo>
              <Texto id="alta-inicio" label="Inicio" type="date" min={desdeAtras} max={hoy} value={inicio} onChange={setInicio} />
            </div>
            {planesQ.isError && <Nota tono="warn">No se pudo cargar la lista de planes.</Nota>}
            {!inicioValido && <Nota tono="warn">El inicio no puede ser futuro ni de hace más de {DIAS_ATRAS} días.</Nota>}
            {periodo && (
              <p className="font-semibold text-pc-text">{`Cubre del ${diaCorto(periodo.from, conAnio)} al ${diaCorto(periodo.until, conAnio)}`}</p>
            )}
            {avisosVisibles.map((aviso, i) => (
              <Nota key={`${aviso.code}-${aviso.addOnCode ?? i}`} tono="warn">
                {aviso.message}
              </Nota>
            ))}
            {!!plan && <EstadoVistaPrevia vista={vista} />}
            {anual && (
              <Nota>
                {`Plan anual: el plan y los add-ons se cobran por año. El monto del pago es el del año entero${
                  previa && modo === "pago" ? ` (${formatSolesDecimales(previa.total)}, ${formatSolesDecimales(previa.perMonth)} por mes)` : ""
                }.`}
              </Nota>
            )}
            <Nota>{AVISO_MANUAL}</Nota>

            {catalogo.length > 0 && (
              <fieldset className="m-0 min-w-0 space-y-1.5 border-0 p-0">
                <legend className="mb-1 block font-medium">Add-ons (opcional)</legend>
                {catalogo.map((a) => (
                  <div key={a.code} className="flex items-center justify-between gap-3">
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={a.code in addOnsSel} onChange={(e) => alternarAddOn(a.code, e.target.checked)} />
                      <span>{a.name}</span>
                    </label>
                    {a.code in addOnsSel && (
                      <div className="flex items-center gap-2">
                        <label htmlFor={`alta-addon-${a.code}`} className="text-pc-text-muted">
                          {anual ? `Monto pactado por año de ${a.name} (S/)` : `Monto pactado de ${a.name} (S/)`}
                        </label>
                        <input
                          id={`alta-addon-${a.code}`}
                          inputMode="decimal"
                          value={addOnsSel[a.code]}
                          placeholder={lineaPrevia(a.code) ? String(lineaPrevia(a.code)?.catalogAmount) : undefined}
                          onChange={(e) => setAddOnsSel((s) => ({ ...s, [a.code]: e.target.value }))}
                          className={`${ESTILO_CAMPO} w-24`}
                        />
                        {lineaPrevia(a.code) && (
                          <span className="whitespace-nowrap text-[12px] text-pc-text-muted">
                            {`catálogo ${formatSolesDecimales(lineaPrevia(a.code)?.catalogAmount)}`}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </fieldset>
            )}
            {elegidos.length > 0 && <p className="text-[12px] text-pc-text-muted">Un add-on vacío vale el de catálogo.</p>}
            {!addOnsValidos && <Nota tono="warn">Cada add-on lleva un monto mayor que cero, con hasta 2 decimales.</Nota>}

            <fieldset className="flex gap-4">
              <legend className="sr-only">Cómo entra</legend>
              <label className="flex items-center gap-2">
                <input type="radio" name="alta-modo" checked={modo === "pago"} onChange={() => setModo("pago")} />
                <span>Pago</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="alta-modo" checked={modo === "cortesia"} onChange={() => setModo("cortesia")} />
                <span>Cortesía</span>
              </label>
            </fieldset>
            {modo === "pago" ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Texto
                    id="alta-monto"
                    label={anual ? "Monto del pago del año (S/)" : "Monto del pago (S/)"}
                    inputMode="decimal"
                    value={montoPagoFinal}
                    onChange={setMontoPago}
                  />
                  <Texto id="alta-fecha-pago" label="Fecha del pago" type="date" min={desdeAtras} max={hoy} value={fechaPago} onChange={setFechaPago} />
                  <Campo id="alta-medio" label="Medio">
                    <select id="alta-medio" value={medio} onChange={(e) => setMedio(e.target.value as ManualPaymentMethod)} className={ESTILO_CAMPO}>
                      {MEDIOS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </Campo>
                  <Texto id="alta-operacion" label="N.° de operación (opcional)" maxLength={100} value={operacion} onChange={setOperacion} />
                </div>
                {!fechaPagoValida && <Nota tono="warn">La fecha del pago no puede ser futura ni de hace más de {DIAS_ATRAS} días.</Nota>}
              </>
            ) : (
              <>
                <Texto id="alta-hasta" label="Cortesía hasta" type="date" min={hoy} max={addDays(hoy, CORTESIA_MAX_DIAS)} value={hasta} onChange={setHasta} />
                {hasta !== "" && !hastaValida && <Nota tono="warn">La cortesía puede ser de hoy a {CORTESIA_MAX_DIAS} días.</Nota>}
                <Motivo id="alta-motivo" value={motivo} onChange={setMotivo} />
              </>
            )}

            {canales.length === 0 ? (
              <Nota tono="warn">No llegó la lista de canales: cerrá y volvé a abrir el alta.</Nota>
            ) : (
              <fieldset className="m-0 min-w-0 space-y-1.5 border-0 p-0">
                <legend className="mb-1 block font-medium">¿Por dónde llegó?</legend>
                {canales.map((c) => (
                  <label key={c.code} className="flex items-center gap-2">
                    <input type="radio" name="alta-canal" checked={canal === c.code} onChange={() => setCanal(c.code)} />
                    <span>{c.label}</span>
                  </label>
                ))}
              </fieldset>
            )}
            {conPartner && (
              <Texto id="alta-partner" label="Código de partner (opcional)" maxLength={LARGO_CODIGO_PARTNER} value={codigoPartner} onChange={setCodigoPartner} />
            )}
          </CamposAccion>
        </Seccion>
      )}

      {enFormulario && (
        <Seccion titulo="Empresa">
          <CamposAccion bloqueado={bloqueado("empresa")}>
            <div className="grid grid-cols-2 gap-3">
              <Texto id="alta-empresa" label="Nombre de la empresa" value={empresa.nombre} onChange={(nombre) => setEmpresa((e) => ({ ...e, nombre }))} />
              <Texto id="alta-ruc" label="RUC (opcional)" value={empresa.ruc} onChange={(ruc) => setEmpresa((e) => ({ ...e, ruc }))} />
              <Texto id="alta-direccion" label="Dirección de facturación" value={empresa.direccion} onChange={(direccion) => setEmpresa((e) => ({ ...e, direccion }))} />
              <Texto id="alta-tel-empresa" label="Teléfono de la empresa" type="tel" inputMode="tel" value={telefonoEmpresaFinal} onChange={setTelefonoEmpresa} />
              <Texto id="alta-correo-facturacion" label="Correo de facturación" type="email" inputMode="email" value={correoFacturacionFinal} onChange={setCorreoFacturacion} />
            </div>
          </CamposAccion>
        </Seccion>
      )}

      {enFormulario && (
        <CamposAccion bloqueado={bloqueado("link")}>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={mandarLink} onChange={(e) => setLinkElegido(e.target.checked)} />
            <span>Mandar link para crear la contraseña</span>
          </label>
          <p className="text-[12px] text-pc-text-muted">El link vence en 72 horas. A una cuenta que ya existía solo se le manda si lo tildás.</p>
          {historiaQ.isError && <Nota tono="warn">No se pudo leer el historial de la cuenta: revisá si hace falta mandar el link.</Nota>}
        </CamposAccion>
      )}

      {corrio && <AltaPasos alta={alta} enCurso={enCurso} notas={notas} ocupado={corriendo || !puedeCorrer} onReintentar={() => void correr()} />}
      {avisosPlan.map((aviso, i) => (
        // Avisos del backend: el alta ya siguió; quedan a la vista para revisar el monto desde la ficha.
        <Nota key={`${aviso.code}-${aviso.addOnCode ?? i}`} tono="warn">
          {aviso.message}
        </Nota>
      ))}

      {terminada ? (
        <Botones
          onClose={onClose}
          onConfirm={() => onAbrirFicha({ userId: alta.userId ?? "", companyId: alta.empresaId ?? null })}
          confirmar="Abrir ficha"
          cancelar="Cerrar"
          guardando={false}
        />
      ) : corrio || !enFormulario ? (
        <Botones onClose={onClose} guardando={corriendo} />
      ) : (
        <Botones
          onClose={onClose}
          onConfirm={() => void correr()}
          confirmar="Dar de alta"
          guardando={false}
          deshabilitado={!puedeCorrer || historiaQ.isLoading}
        />
      )}
    </DialogoAccion>
  );
}
