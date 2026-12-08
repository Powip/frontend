// FEAT-37 E2 — lógica pura del alta completa del superadmin (cuenta, plan, empresa con almacén y link).
// No hace llamadas ni toca el navegador: el diálogo llama a los servicios de `superadminAlta` y solo le pasa a
// este módulo lo que salió, para saber qué se muestra y desde dónde se sigue.
import type { AdminAction, AltaSuscripcionResultado, DueñoAsegurado, EmpresaAltaCreada, InvitacionEnviada } from "./types";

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
    const motivos: string[] = [];
    if (empresa.ownerSync === "failed") motivos.push(SIN_VINCULAR_AL_DUEÑO);
    if (empresa.warehouse === "failed") motivos.push(SIN_ALMACEN);
    pasos.empresa = motivos.length
      ? { estado: "fallo", detalle: `${EMPRESA_CREADA} ${motivos.join(" y ")}` }
      : ok();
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
