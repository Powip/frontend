// FEAT-37 E2 — lógica pura del alta completa del superadmin (cuenta, plan, empresa con almacén y link).
// No hace llamadas ni toca el navegador: el diálogo llama a los servicios de `superadminAlta` y solo le pasa a
// este módulo lo que salió, para saber qué se muestra y desde dónde se sigue.
import { addDays, hoyLima, limaDay } from "./fechas";
import type {
  AdminAction,
  AltaEmpresaBody,
  AltaSuscripcionResultado,
  DueñoAsegurado,
  EmpresaAltaCreada,
  InvitacionEnviada,
} from "./types";

/** Los pasos que se llaman y se pueden repetir. El almacén llega dentro de la respuesta del paso de empresa. */
export type PasoAlta = "cuenta" | "plan" | "empresa" | "link";

/** Lo que se muestra: los cuatro pasos y el almacén en su propia línea (paso 4 del dibujo). */
export type LineaAlta = PasoAlta | "almacen";

/** Los pasos en el orden en que se hacen. */
export const PASOS_ALTA: readonly PasoAlta[] = ["cuenta", "plan", "empresa", "link"];

/** Las líneas en el orden en que se dibujan: cuenta, plan, empresa, almacén y link. */
export const LINEAS_ALTA: readonly LineaAlta[] = ["cuenta", "plan", "empresa", "almacen", "link"];

export interface EstadoPaso {
  estado: "pendiente" | "ok" | "fallo" | "salteado";
  /** El motivo del fallo, o por qué se saltó. */
  detalle?: string;
}

export interface Alta {
  /** Uno solo para todo el alta: cada paso lo manda y el backend repite lo ya hecho en vez de duplicarlo. */
  requestId: string;
  pasos: Record<LineaAlta, EstadoPaso>;
  /** El dueño: viene del origen o de la respuesta del paso de cuenta. */
  userId?: string;
  /** La empresa: se guarda apenas el paso 3 responde, aunque haya quedado a medias. */
  empresaId?: string;
  /** Si el paso de cuenta creó el usuario (true) o ya existía (false). Sirve para `mandarLinkPorDefecto`. */
  cuentaCreada?: boolean;
}

/** Desde dónde se abre el alta. */
export type OrigenAlta =
  | { tipo: "nueva" }
  | { tipo: "cuenta"; userId: string }
  // «Pagó sin empresa»: ya tiene cuenta y plan, empieza en el paso 3.
  | { tipo: "empresa"; userId: string };

/** Lo que devuelve el servicio de cada paso. */
export interface ResultadoDe {
  cuenta: DueñoAsegurado;
  plan: AltaSuscripcionResultado;
  empresa: EmpresaAltaCreada;
  link: InvitacionEnviada;
}

/** El servicio falló: `error` es el texto ya listo para mostrar (`mensajeError(e, "alta")`). */
export interface ErrorDePaso {
  error: string;
}

const YA_TIENE_CUENTA_Y_PLAN = "ya tiene cuenta y plan";
const EMPRESA_CREADA = "La empresa quedó creada, pero";
const SIN_VINCULAR_AL_DUEÑO = "no se pudo vincular al dueño";
const SIN_ALMACEN = "no se pudo crear el almacén";

const pendiente = (): EstadoPaso => ({ estado: "pendiente" });

/**
 * Qué quedó sin hacer cuando la empresa ya está guardada pero `ownerSync` o `warehouse` dicen `failed`; null si
 * salió todo. Lo usan el paso de empresa del alta y «Completar alta» de la ficha, con las mismas palabras.
 */
export function textoEmpresaIncompleta(empresa: Pick<EmpresaAltaCreada, "ownerSync" | "warehouse">): string | null {
  const motivos: string[] = [];
  if (empresa.ownerSync === "failed") motivos.push(SIN_VINCULAR_AL_DUEÑO);
  if (empresa.warehouse === "failed") motivos.push(SIN_ALMACEN);
  return motivos.length ? `${EMPRESA_CREADA} ${motivos.join(" y ")}` : null;
}

/** Estado de partida. El `requestId` nace acá, una sola vez, y todos los estados siguientes lo conservan. */
export function altaInicial(origen: OrigenAlta): Alta {
  const pasos: Record<LineaAlta, EstadoPaso> = {
    cuenta: pendiente(),
    plan: pendiente(),
    empresa: pendiente(),
    almacen: pendiente(),
    link: pendiente(),
  };
  if (origen.tipo === "empresa") {
    pasos.cuenta = { estado: "salteado", detalle: YA_TIENE_CUENTA_Y_PLAN };
    pasos.plan = { estado: "salteado", detalle: YA_TIENE_CUENTA_Y_PLAN };
  }
  const alta: Alta = { requestId: crypto.randomUUID(), pasos };
  if (origen.tipo !== "nueva") alta.userId = origen.userId;
  return alta;
}

/** El primer paso que no está en ok ni en salteado; null cuando ya no queda ninguno. */
export function pasoActual(alta: Alta): PasoAlta | null {
  return PASOS_ALTA.find((paso) => alta.pasos[paso].estado !== "ok" && alta.pasos[paso].estado !== "salteado") ?? null;
}

function esError(resultado: unknown): resultado is ErrorDePaso {
  return typeof resultado === "object" && resultado !== null && "error" in resultado;
}

/** Un paso que salió bien no arrastra el motivo de un intento anterior. */
const ok = (): EstadoPaso => ({ estado: "ok" });

/**
 * Anota cómo salió un paso y devuelve un alta nueva (no modifica la que recibe). Con un error del servicio el paso
 * queda en `fallo` con ese texto. En el paso de empresa la empresa ya puede estar guardada aunque `ownerSync` o
 * `warehouse` vengan en `failed`: el paso queda en `fallo` con el motivo, se guarda `empresaId` y el almacén se
 * muestra en su línea; «Reintentar» repite el paso 3 (el backend completa lo que faltó).
 */
export function aplicarResultado<P extends PasoAlta>(
  alta: Alta,
  paso: P,
  resultado: ResultadoDe[P] | ErrorDePaso,
): Alta {
  const pasos = { ...alta.pasos };
  const siguiente: Alta = { ...alta, pasos };

  if (esError(resultado)) {
    pasos[paso] = { estado: "fallo", detalle: resultado.error };
    return siguiente;
  }

  if (paso === "cuenta") {
    const cuenta = resultado as ResultadoDe["cuenta"];
    pasos.cuenta = ok();
    siguiente.userId = cuenta.userId;
    siguiente.cuentaCreada = cuenta.created;
  } else if (paso === "empresa") {
    const empresa = resultado as ResultadoDe["empresa"];
    siguiente.empresaId = empresa.id;
    const incompleta = textoEmpresaIncompleta(empresa);
    pasos.empresa = incompleta ? { estado: "fallo", detalle: incompleta } : ok();
    pasos.almacen =
      empresa.warehouse === "failed" ? { estado: "fallo", detalle: `${EMPRESA_CREADA} ${SIN_ALMACEN}` } : ok();
  } else {
    pasos[paso] = ok();
  }
  return siguiente;
}

/** El link de acceso se manda por defecto solo a una cuenta recién creada, no a una que ya existía. */
export function mandarLinkPorDefecto(created: boolean): boolean {
  return created;
}

/** Un paso que no se hace a propósito (por ejemplo, el link sin tildar) cuenta como terminado; devuelve un alta nueva. */
export function saltearPaso(alta: Alta, paso: PasoAlta, detalle: string): Alta {
  return { ...alta, pasos: { ...alta.pasos, [paso]: { estado: "salteado", detalle } } };
}

/**
 * Un alta que se cortó después del paso de cuenta y se retoma: la cuenta la dio de alta el panel (`OWNER_CREATED`)
 * y todavía no se le mandó el link (`INVITE_SENT`). Lee el historial de ms-auth; solo mira las filas de ese usuario.
 */
export function linkPendienteSegunHistorial(acciones: AdminAction[], userId: string): boolean {
  const propias = acciones.filter((a) => a.targetUserId === userId);
  return propias.some((a) => a.action === "OWNER_CREATED") && !propias.some((a) => a.action === "INVITE_SENT");
}

/** Pasados estos días desde que se creó la empresa, «Completar alta» solo se ofrece si el dueño sigue sin empresa. */
export const DIAS_PARA_COMPLETAR_ALTA = 30;

/**
 * Si la ficha ofrece «Completar alta»: la empresa tiene dueño y se creó hace menos de 30 días (días de Lima), o la
 * cuenta del dueño sigue sin empresa. Por qué el tope: repetir el alta en una empresa vieja que no tiene tienda por
 * defecto crearía una. `cuentaCompanyId` undefined = la cuenta no llegó de ms-auth; `empresaCreadaEn` ausente = no
 * se sabe cuándo se creó: en los dos casos esa condición no se cumple.
 */
export function puedeCompletarAlta(datos: {
  ownerId: string | null;
  companyId: string | null;
  empresaCreadaEn: string | null | undefined;
  cuentaCompanyId: string | null | undefined;
  now: Date;
}): boolean {
  if (!datos.ownerId || !datos.companyId) return false;
  const reciente =
    !!datos.empresaCreadaEn && addDays(limaDay(datos.empresaCreadaEn), DIAS_PARA_COMPLETAR_ALTA) > hoyLima(datos.now);
  return reciente || datos.cuentaCompanyId === null;
}

const texto = (valor: string | null | undefined): string | null => (valor?.trim() ? valor.trim() : null);

/**
 * El cuerpo de `crearEmpresaAlta` para repetir el alta de una empresa que ya existe, con sus datos actuales. El
 * backend recupera la empresa por su dueño e ignora el cuerpo, pero lo valida igual: nombre, dirección, teléfono y
 * correo de facturación son obligatorios (sin teléfono o correo de la empresa se usan los del dueño). Si falta
 * alguno, `body` va en null y `faltan` dice cuáles.
 */
export function datosParaCompletarAlta(datos: {
  userId: string;
  empresa: { name?: string | null; cuit?: string | null; billingAddress?: string | null; phone?: string | null; billingEmail?: string | null };
  dueño: { email?: string | null; phoneNumber?: string | null } | null;
}): { body: AltaEmpresaBody | null; faltan: string[] } {
  const { empresa, dueño } = datos;
  const name = texto(empresa.name);
  const billingAddress = texto(empresa.billingAddress);
  const phone = texto(empresa.phone) ?? texto(dueño?.phoneNumber);
  const billingEmail = texto(empresa.billingEmail) ?? texto(dueño?.email);
  const faltan = [
    name ? null : "el nombre",
    billingAddress ? null : "la dirección de facturación",
    phone ? null : "el teléfono",
    billingEmail ? null : "el correo de facturación",
  ].filter((f): f is string => f !== null);
  if (!name || !billingAddress || !phone || !billingEmail) return { body: null, faltan };
  return { body: { userId: datos.userId, name, ruc: texto(empresa.cuit), billingAddress, phone, billingEmail }, faltan };
}
