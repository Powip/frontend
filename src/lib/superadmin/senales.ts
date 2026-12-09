import { type AddOnDeCliente, addOnsDeFila, type FilaAddOn, mensual, type SunatUso } from "./addons";
import { diaCorto, diasEnteros, diasEntre, hoyLima, limaDay } from "./fechas";
import type { ClientRow } from "./model";
import type { PlatformUsage } from "./types";

// FEAT-37 plan 13, R1 — señales de riesgo y oportunidades (tanda-3-diseno §4.5 y §4.6; tanda-4-diseno §9). Son funciones
// puras sobre lo que el panel ya tiene: la fila del cliente y el contexto (catálogo de add-ons, uso, SUNAT y precios de
// los planes). Cada regla termina en uno de cuatro estados:
//   cumple    → entra en el chip, la columna, el filtro y el aviso, con su dato.
//   no        → hay datos y no se cumple.
//   sin-datos → falta la fuente (Usuarios, uso, SUNAT, add-ons o precios): no cuenta ni como cumplida ni como no cumplida.
//   cargando  → lo mismo, pero la fuente todavía está pidiéndose: la pantalla dice «cargando» y no «sin datos».

/** Cuántos días sin que entre nadie de la empresa hacen de un cliente que paga uno en riesgo. */
export const UMBRAL_DIAS_SIN_INGRESO = 14;
/** Cuánto tienen que bajar los pedidos trabajados (contra los 30 días anteriores) para que cuente, en %. */
export const UMBRAL_CAIDA_PORCENTAJE = 60;
/** Los pedidos trabajados antes que se piden para que la baja cuente: con menos, un par de pedidos no dice nada. */
export const UMBRAL_PEDIDOS_PREVIOS = 20;
/** Los días de cuenta que se piden para medir «paga un add-on que no usa»: antes, un add-on recién contratado no tuvo tiempo de usarse. */
export const UMBRAL_DIAS_CUENTA_ADDON = 30;

/** El texto de la ayuda («?») de Clientes: dice las mismas constantes con las que se calcula. */
export const TEXTO_EN_RIESGO =
  `Un cliente que paga está en riesgo si se cumple al menos una de estas reglas: nadie de su empresa entró en ${UMBRAL_DIAS_SIN_INGRESO} días (si nadie entró nunca, se cuenta desde que se creó la cuenta); ` +
  `los pedidos trabajados bajaron ${UMBRAL_CAIDA_PORCENTAJE} % o más contra los 30 días anteriores, siempre que antes hubiera al menos ${UMBRAL_PEDIDOS_PREVIOS} pedidos; ` +
  "renovación apagada en Flow; el último cobro fue rechazado; tiene una bajada de plan o una baja programada; " +
  `o paga un add-on que no usó en 30 días (solo en cuentas de ${UMBRAL_DIAS_CUENTA_ADDON} días o más; como el add-on no trae fecha de alta, uno sumado hace poco a un cliente antiguo todavía puede marcar). ` +
  "Quien está en mora ya tiene su propio estado y no se repite acá. " +
  "Una regla sin datos no se marca ni cuenta. La columna «Señales» cuenta reglas, no add-ons. " +
  "El aviso del Resumen cuenta empresas, como este filtro, y suma el MRR sin repetir dueños.";

/** Una regla que se cumple, con el dato que la prueba («sin ingresos hace 21 días»). */
export interface Senal {
  regla: string;
  dato: string;
}

/** De dónde sale el dato de una regla: lo que falta (o está cargando) cuando queda «sin datos». */
export type FuenteSenal = "usuarios" | "uso" | "sunat" | "addons" | "precios";

export type EstadoRegla = "cumple" | "no" | "sin-datos" | "cargando";

/**
 * Por qué una regla quedó sin datos: `fuente` = el bloque entero falta (Usuarios, uso, SUNAT, add-ons o precios caídos o
 * cargando); `fila` = el bloque llegó pero no trae lo de este cliente (una empresa sin usuarios en la lista, un plan que
 * el catálogo no trae). Solo `fuente` puede estar «cargando», y solo `fuente` justifica avisar «pueden faltar alertas».
 */
export type AlcanceSinDatos = "fuente" | "fila";

export interface ReglaEvaluada {
  id: string;
  tipo: "riesgo" | "oportunidad";
  regla: string;
  estado: EstadoRegla;
  /** Solo con `sin-datos` o `cargando`: la fuente que falta. */
  fuente: FuenteSenal | null;
  /** Solo con `sin-datos` o `cargando`. */
  alcance: AlcanceSinDatos | null;
  /** Solo con `cumple`. Una regla puede dar varias (una por add-on). */
  senales: Senal[];
}

export interface SenalesDeFila {
  riesgo: Senal[];
  oportunidades: Senal[];
  /** Las reglas que aplican a este cliente, en su orden, con su estado. */
  reglas: ReglaEvaluada[];
}

export const SIN_SENALES: SenalesDeFila = { riesgo: [], oportunidades: [], reglas: [] };

/** Un plan del catálogo con su precio: lo que devuelve `GET /plans`. */
export interface PlanDeCatalogo {
  name: string;
  price: number;
  durationInDays: number;
}

export interface ContextoSenales {
  /** Las filas del catálogo de add-ons (`filasAddOns(overview.addOnCatalog)`). null = el catálogo no llegó. */
  filasAddOns?: FilaAddOn[] | null;
  /** El uso de toda la red; null = no llegó (el uso de los add-ons queda desconocido). */
  usage?: PlatformUsage | null;
  /** Los comprobantes de SUNAT por empresa; null o `ok: false` = no llegaron. */
  sunat?: SunatUso;
  /** Los planes con su precio. null = no llegaron (sin ellos no se sabe si una bajada de plan es más barata). */
  planes?: PlanDeCatalogo[] | null;
  /** Fuentes que todavía se están pidiendo: la regla que dependa de una dice «cargando». */
  cargando?: Partial<Record<FuenteSenal, boolean>>;
}

type Resultado =
  | { estado: "cumple"; datos: string[] }
  | { estado: "no" }
  | { estado: "sin-datos"; fuente: FuenteSenal; alcance: AlcanceSinDatos };

const NO: Resultado = { estado: "no" };
const sinDatos = (fuente: FuenteSenal, alcance: AlcanceSinDatos = "fuente"): Resultado => ({ estado: "sin-datos", fuente, alcance });

interface Regla {
  id: string;
  tipo: "riesgo" | "oportunidad";
  regla: string;
  aplica: (row: ClientRow) => boolean;
  evaluar: (row: ClientRow, now: Date, ctx: ContextoSenales) => Resultado;
}

const PAGA = (row: ClientRow) => row.state === "PAYING";

/** Los add-ons de la fila con su estado y su uso, o null si el catálogo no llegó. */
function itemsDeAddOns(row: ClientRow, ctx: ContextoSenales): AddOnDeCliente[] | null {
  if (!ctx.filasAddOns) return null;
  return addOnsDeFila(row, ctx.filasAddOns, ctx.usage ?? null, ctx.sunat ?? null);
}

const nombreDePlan = (nombre: string) => nombre.trim().toLowerCase();

/** Lo que cuesta por mes el plan de ese nombre y ciclo, o null si el catálogo no lo trae con un precio válido. */
function precioMensual(planes: PlanDeCatalogo[], nombre: string, duracion: number): number | null {
  const plan = planes.find((p) => nombreDePlan(p.name) === nombreDePlan(nombre) && p.durationInDays === duracion);
  return plan && Number.isFinite(plan.price) ? mensual(plan.price, plan.durationInDays) : null;
}

/**
 * Días enteros desde que existe la cuenta: la creación más antigua entre los usuarios de la empresa (`createdAt`, un
 * instante) o, si ninguno la trae, el inicio de la suscripción (un día de Lima). null = no hay ninguna fecha.
 */
function diasDesdeElAlta(row: ClientRow, now: Date): number | null {
  let masAntigua: string | null = null;
  for (const u of row.team) {
    if (u.createdAt && Number.isFinite(Date.parse(u.createdAt)) && (!masAntigua || Date.parse(u.createdAt) < Date.parse(masAntigua))) {
      masAntigua = u.createdAt;
    }
  }
  if (masAntigua) return diasEnteros(masAntigua, now);
  const inicio = row.client?.startDate;
  return inicio && /^\d{4}-\d{2}-\d{2}/.test(inicio) ? diasEntre(inicio.slice(0, 10), hoyLima(now)) : null;
}

/**
 * Días enteros de cuenta de un cliente que paga: desde su primer pago (un día de Lima, sin zona) o, si la suscripción no
 * lo trae, desde que existe la cuenta (`diasDesdeElAlta`). null = no hay ninguna fecha.
 */
function edadDeLaCuenta(row: ClientRow, now: Date): number | null {
  const primerPago = row.client?.firstPaymentAt;
  if (primerPago && /^\d{4}-\d{2}-\d{2}/.test(primerPago)) return diasEntre(limaDay(primerPago), hoyLima(now));
  return diasDesdeElAlta(row, now);
}

/** De dónde sale el uso de un add-on: los comprobantes vienen de SUNAT; las guías y los pedidos, del uso de la red. */
const fuenteDeUso = (key: FilaAddOn["key"]): FuenteSenal => (key === "sunat" ? "sunat" : "uso");

/** La fuente que falta para los add-ons con uso desconocido: la que todavía carga (esperarla puede dar el dato) o, si ninguna, la primera. */
function fuenteDeUsoDesconocido(items: AddOnDeCliente[], ctx: ContextoSenales): FuenteSenal {
  const fuentes = items.map((i) => fuenteDeUso(i.fila.key));
  return fuentes.find((f) => ctx.cargando?.[f]) ?? fuentes[0];
}

const REGLAS: Regla[] = [
  {
    id: "sin-ingresos",
    tipo: "riesgo",
    regla: `Nadie de la empresa entró en ${UMBRAL_DIAS_SIN_INGRESO} días`,
    aplica: PAGA,
    evaluar: (row, now) => {
      // Sin la lista de usuarios no hay último ingreso que mirar; con ella pero sin ningún usuario de esta empresa, tampoco.
      if (!row.signInKnown) return sinDatos("usuarios");
      if (row.team.length === 0) return sinDatos("usuarios", "fila");
      if (row.lastSignInAt) {
        const dias = diasEnteros(row.lastSignInAt, now);
        return dias >= UMBRAL_DIAS_SIN_INGRESO ? { estado: "cumple", datos: [`sin ingresos hace ${dias} días`] } : NO;
      }
      // Nadie entró nunca: un cliente recién dado de alta todavía no tuvo 14 días para entrar, así que se cuenta desde que
      // existe la cuenta. Sin ninguna fecha de alta no se sabe.
      const dias = diasDesdeElAlta(row, now);
      if (dias === null) return sinDatos("usuarios", "fila");
      return dias >= UMBRAL_DIAS_SIN_INGRESO ? { estado: "cumple", datos: [`nadie entró en ${dias} días`] } : NO;
    },
  },
  {
    id: "trabajados-caen",
    tipo: "riesgo",
    regla: `Los pedidos trabajados bajaron ${UMBRAL_CAIDA_PORCENTAJE} % o más (con al menos ${UMBRAL_PEDIDOS_PREVIOS} antes)`,
    aplica: PAGA,
    evaluar: (row) => {
      // Sin empresa no hay pedidos que medir (como en `cortesia-activa` y `addOnsDeFila`).
      if (!row.companyId) return NO;
      const uso = row.usage;
      if (!uso) return sinDatos("uso");
      if (uso.workedPrev < UMBRAL_PEDIDOS_PREVIOS) return NO;
      // En enteros: (antes − ahora) / antes ≥ 60 % sin que un decimal de coma flotante mueva el borde.
      const bajo = (uso.workedPrev - uso.worked) * 100 >= UMBRAL_CAIDA_PORCENTAJE * uso.workedPrev;
      return bajo ? { estado: "cumple", datos: [`trabajados ${uso.worked} contra ${uso.workedPrev}`] } : NO;
    },
  },
  {
    id: "renovacion-apagada",
    tipo: "riesgo",
    regla: "Renovación apagada en Flow",
    aplica: PAGA,
    // `renewalOff` ya es solo Flow con `autoRenewal = false` y sin baja programada (la baja de Flow también apaga la renovación).
    evaluar: (row) => (row.renewalOff ? { estado: "cumple", datos: ["renovación apagada en Flow"] } : NO),
  },
  {
    id: "cobro-rechazado",
    tipo: "riesgo",
    regla: "Último cobro rechazado",
    aplica: PAGA,
    evaluar: (row) => {
      const c = row.client;
      if (!c?.lastFailedAt) return NO;
      // Las dos fechas son de Lima y sin zona: comparan como texto.
      const posterior = !c.lastPaymentAt || c.lastFailedAt > c.lastPaymentAt;
      return posterior
        ? { estado: "cumple", datos: [`último cobro rechazado el ${diaCorto(c.lastFailedAt)}`] }
        : NO;
    },
  },
  {
    id: "bajada-de-plan",
    tipo: "riesgo",
    regla: "Bajada de plan programada",
    aplica: PAGA,
    evaluar: (row, _now, ctx) => {
      const c = row.client;
      if (!c?.pendingPlan) return NO;
      // Una bajada es a un plan más barato por mes: sin los precios de los dos planes no se puede afirmar.
      if (!ctx.planes) return sinDatos("precios");
      // El catálogo llegó pero no trae uno de los dos planes (o la suscripción no dice cuál es el actual): falta lo de este cliente.
      if (!c.plan) return sinDatos("precios", "fila");
      const duracion = c.durationDays ?? 30;
      const actual = precioMensual(ctx.planes, c.plan, duracion);
      const pendiente = precioMensual(ctx.planes, c.pendingPlan, duracion);
      if (actual === null || pendiente === null) return sinDatos("precios", "fila");
      if (pendiente >= actual) return NO;
      const cuando = c.nextChargeDate ? `el ${diaCorto(c.nextChargeDate)}` : "en la próxima renovación";
      return { estado: "cumple", datos: [`baja a ${c.pendingPlan} ${cuando}`] };
    },
  },
  {
    id: "baja-programada",
    tipo: "riesgo",
    regla: "Baja programada",
    aplica: PAGA,
    evaluar: (row) => {
      if (!row.bajaProgramada) return NO;
      const fin = row.client?.endDate;
      return { estado: "cumple", datos: [fin ? `baja programada para el ${diaCorto(fin)}` : "baja programada"] };
    },
  },
  {
    id: "addon-sin-uso",
    tipo: "riesgo",
    regla: "Paga un add-on que no usa",
    aplica: PAGA,
    evaluar: (row, now, ctx) => {
      // Sin add-ons no hay nada que medir, ni catálogo que pedir.
      if ((row.client?.addOns?.length ?? 0) === 0) return NO;
      // Un add-on recién contratado todavía no tuvo tiempo de usarse: con menos de 30 días de cuenta no se mide. Sin ninguna
      // fecha de alta no se sabe. (El add-on no trae fecha propia: uno sumado hace poco a un cliente antiguo sí puede marcar.)
      const edad = edadDeLaCuenta(row, now);
      if (edad === null) return sinDatos("usuarios", "fila");
      if (edad < UMBRAL_DIAS_CUENTA_ADDON) return NO;
      const items = itemsDeAddOns(row, ctx);
      if (!items) return sinDatos("addons");
      // Las mismas filas que la lista «Paga y no lo usa» de Oportunidades: solo los add-ons a la venta.
      const aVenta = items.filter((i) => i.fila.activo);
      const sinUso = aVenta.filter((i) => i.noLoUsa);
      if (sinUso.length > 0) {
        return { estado: "cumple", datos: sinUso.map((i) => `paga ${i.fila.label} y no lo usó en 30 días`) };
      }
      // Paga un add-on cuyo uso no se pudo medir: no se sabe si lo usa.
      const desconocidos = aVenta.filter((i) => i.estado === "CONTRATADO" && i.usoDesconocido);
      return desconocidos.length > 0 ? sinDatos(fuenteDeUsoDesconocido(desconocidos, ctx)) : NO;
    },
  },
  {
    id: "addon-sin-cobrar",
    tipo: "oportunidad",
    regla: "Add-on sin cobrar",
    aplica: PAGA,
    evaluar: (row, _now, ctx) => {
      const items = itemsDeAddOns(row, ctx);
      if (!items) return sinDatos("addons");
      const aVenta = items.filter((i) => i.fila.activo);
      const sinCobrar = aVenta.filter((i) => i.estado === "SIN_COBRAR");
      if (sinCobrar.length > 0) {
        return {
          estado: "cumple",
          datos: sinCobrar.map((i) => {
            const dato = (i.uso ?? 0) > 0 ? `usa ${i.fila.label} sin pagarlo` : `tiene ${i.fila.label} sin cobrar`;
            return `${dato} · ofrecer ${i.fila.label}`;
          }),
        };
      }
      // Un add-on activo que no tiene y cuyo uso no se pudo medir: no se sabe si lo usa sin pagarlo.
      const desconocidos = aVenta.filter((i) => !i.tieneAddOn && i.usoDesconocido);
      return desconocidos.length > 0 ? sinDatos(fuenteDeUsoDesconocido(desconocidos, ctx)) : NO;
    },
  },
  {
    id: "cortesia-activa",
    tipo: "oportunidad",
    regla: "En cortesía o exenta, con uso Activo",
    // Candidata a EMPEZAR a pagar: quien ya paga o debe no lo es, aunque esté exento del corte.
    aplica: (row) => row.state === "COURTESY" || (row.exempt && row.state !== null && row.state !== "PAYING" && row.state !== "OVERDUE"),
    evaluar: (row) => {
      // Sin empresa no hay uso que medir.
      if (!row.companyId) return NO;
      if (row.usageState === null) return sinDatos(row.signInKnown ? "uso" : "usuarios");
      if (row.usageState !== "ACTIVA") return NO;
      const motivo = row.state === "COURTESY" ? "en cortesía" : "exenta";
      return { estado: "cumple", datos: [`${motivo} y Activa · candidata a pagar`] };
    },
  },
];

function evaluarReglas(tipo: Regla["tipo"] | null, row: ClientRow, now: Date, ctx: ContextoSenales): ReglaEvaluada[] {
  const evaluadas: ReglaEvaluada[] = [];
  for (const r of REGLAS) {
    if ((tipo && r.tipo !== tipo) || !r.aplica(row)) continue;
    const res = r.evaluar(row, now, ctx);
    const base = { id: r.id, tipo: r.tipo, regla: r.regla };
    if (res.estado === "cumple") {
      evaluadas.push({ ...base, estado: "cumple", fuente: null, alcance: null, senales: res.datos.map((dato) => ({ regla: r.regla, dato })) });
    } else if (res.estado === "sin-datos") {
      // Solo un bloque entero puede estar cargando; lo que le falta a un cliente con el bloque ya cargado no se arregla esperando.
      const cargando = res.alcance === "fuente" && !!ctx.cargando?.[res.fuente];
      evaluadas.push({ ...base, estado: cargando ? "cargando" : "sin-datos", fuente: res.fuente, alcance: res.alcance, senales: [] });
    } else {
      evaluadas.push({ ...base, estado: "no", fuente: null, alcance: null, senales: [] });
    }
  }
  return evaluadas;
}

const senalesDe = (reglas: ReglaEvaluada[], tipo: Regla["tipo"]): Senal[] =>
  reglas.filter((r) => r.tipo === tipo).flatMap((r) => r.senales);

/** Todas las reglas que aplican a la fila con su estado, y las señales de riesgo y de oportunidad que se cumplen. */
export function evaluarSenales(row: ClientRow, now: Date, ctx: ContextoSenales = {}): SenalesDeFila {
  const reglas = evaluarReglas(null, row, now, ctx);
  return { riesgo: senalesDe(reglas, "riesgo"), oportunidades: senalesDe(reglas, "oportunidad"), reglas };
}

/**
 * Las reglas de riesgo que se cumplen (§4.5). Solo un cliente en «Paga»: la mora tiene su propio estado y no se repite
 * acá. Sin `ctx`, las reglas que piden precios o add-ons quedan sin datos y no cuentan.
 */
export function enRiesgo(row: ClientRow, now: Date, ctx: ContextoSenales = {}): Senal[] {
  return senalesDe(evaluarReglas("riesgo", row, now, ctx), "riesgo");
}

/**
 * Las oportunidades que se cumplen (§4.6 con el ajuste de la tanda 4): los add-ons en «Sin cobrar» de quien paga y
 * la cortesía o exención con uso Activo. Ninguna depende de la hora (`now` solo es para las que se sumen después).
 */
export function oportunidades(row: ClientRow, ctx: ContextoSenales = {}, now: Date = new Date()): Senal[] {
  return senalesDe(evaluarReglas("oportunidad", row, now, ctx), "oportunidad");
}

/**
 * Cuántas REGLAS se cumplen (no cuántas señales: dos add-ons sin uso son una regla). Es lo que cuenta la columna
 * «Señales»; el tooltip y la ficha siguen listando cada señal.
 */
export function contarReglas(s: SenalesDeFila): { riesgo: number; oportunidades: number } {
  const cumplen = (tipo: Regla["tipo"]) => s.reglas.filter((r) => r.tipo === tipo && r.estado === "cumple").length;
  return { riesgo: cumplen("riesgo"), oportunidades: cumplen("oportunidad") };
}

/** ¿Alguna fuente se está pidiendo todavía? Mientras sí, los números de las señales crecen: no se muestran. */
export const senalesCargando = (ctx: ContextoSenales | null | undefined): boolean => Object.values(ctx?.cargando ?? {}).some(Boolean);

/** Lo que se escribe donde una regla no tiene dato. */
export const textoSinDato = (r: Pick<ReglaEvaluada, "estado">): string => (r.estado === "cargando" ? "cargando" : "sin datos");
