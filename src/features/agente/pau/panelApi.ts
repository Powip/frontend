import axiosAuth from "@/lib/axiosAuth";
import { AGENTE_URL } from "../agenteApi";

/** Pantallas de la Pau principal (ms-agente, /agente/panel). La empresa sale siempre del token. */

export type ModoPau = "prueba" | "completa" | "basica";

export interface EstadoModo {
  modo: ModoPau;
  origen: "propia" | "creditos" | "powip" | "ninguno";
  motivo: "tope" | "limite_dia" | "prueba_vencida" | "sin_llave" | null;
}

/** Gasto de IA de hoy (hora de Lima) contra el límite diario de una empresa con créditos de Powip. */
export interface LimiteDia {
  usd: number;
  gastadoUsd: number;
  porcentaje: number;
  aviso80: boolean;
  lleno: boolean;
}

export interface PruebaPau {
  dias: number;
  inicio: string;
  vence: string;
  diasRestantes: number;
}

export interface Paso {
  id: string;
  titulo: string;
  estado: "hecho" | "pendiente" | "sin_comprobar";
  detalle: string;
  enlace: string | null;
  /** Lo que se le pide a Pau con «Hacerlo con Pau». */
  pedir: string;
}

export interface Pasos {
  pasos: Paso[];
  listo: number;
  salud: number;
  hechos: number;
  total: number;
  marcas: { trabajoSolo: boolean; sinSunat: boolean };
  puedeMarcar: boolean;
}

export interface Resumen {
  modo: EstadoModo;
  apagada: boolean;
  prueba: PruebaPau | null;
  porcentaje: number;
  aviso80: boolean;
  limiteDia: LimiteDia | null;
  salud: number;
  listo: number;
  hechos: number;
  total: number;
  siguiente: Pick<Paso, "id" | "titulo" | "enlace" | "pedir"> | null;
  aprendido: { id: string; contenido: string; estado: Ficha["estado"] }[];
  propuestas: number;
  logrado: { preguntas: number; pasos: number; totalPasos: number };
  esAdmin: boolean;
  rol: string;
}

export interface Cobrar {
  dias: number;
  porCobrar: { total: number; pedidos: number } | null;
}

export interface Ficha {
  id: string;
  categoria: string;
  nombreCategoria: string;
  contenido: string;
  sinIa: boolean;
  estado: "propuesta" | "aprobada";
  fuente: string;
  propuestaPor: string | null;
  aprobadaPor: string | null;
  creadoEn: string;
}

export interface Fichas {
  fichas: Ficha[];
  categorias: { id: string; nombre: string }[];
  puedeGestionar: boolean;
  /** Texto que una propuesta trae para que la persona lo reemplace antes de aprobar. */
  huecoCorreccion: string;
}

export interface DatosFicha {
  categoria: string;
  contenido: string;
  sinIa: boolean;
}

export interface Permiso {
  id: string;
  nombre: string;
  modulo: string;
  riesgo: "leer" | "sugerir" | "ejecutar" | "alto" | "dinero" | "irreversible";
  roles: string;
  confirmacion: string;
  fase: number;
  fija: boolean;
  disponible: boolean;
  activo: boolean;
}

export interface Permisos {
  filas: Permiso[];
  puedeCambiar: boolean;
}

export type NivelTope = "bajo" | "medio" | "alto";

export interface Paquete {
  id: "basico" | "pro";
  nombre: string;
  incluye: string;
  precio: number | null;
  moneda: string;
  contratado: boolean;
  comprable: boolean;
  motivo: string | null;
}

export interface Consumo {
  modo: EstadoModo;
  prueba: PruebaPau | null;
  fuente: string;
  faltaModelo: boolean;
  porcentaje: number;
  aviso80: boolean;
  limiteDia: LimiteDia | null;
  uso: { preguntasHoy: number; preguntasMes: number; costoMesUsd: number };
  tope: { preguntasDia: number; usdMes: number };
  nivel: NivelTope | null;
  niveles: Record<NivelTope, { preguntasDia: number; usdMes: number }>;
  puedeCambiarTope: boolean;
  esAdmin: boolean;
  paquetes: Paquete[];
  porTipo: { uso: string; modelo: string; preguntas: number; porcentaje: number }[];
}

export interface Actividad {
  id: string | null;
  cuando: string;
  que: string;
  porque: string;
  confirmo: string;
  deshecho: { por: string; cuando: string } | null;
  sePuedeDeshacer: boolean;
  reversible: boolean;
}

const base = () => `${AGENTE_URL}/agente/panel`;
const id = (valor: string) => encodeURIComponent(valor);

export const getResumen = async () => (await axiosAuth.get<Resumen>(`${base()}/resumen`)).data;

export const getCobrar = async (tiendas: string[]) =>
  (await axiosAuth.get<Cobrar>(`${base()}/cobrar`, { params: { tiendas: tiendas.join(",") } })).data;

export const getPasos = async (fresco = false) =>
  (await axiosAuth.get<Pasos>(`${base()}/pasos`, { params: fresco ? { fresco: "1" } : undefined })).data;

export const marcarPasos = async (marcas: Partial<Pasos["marcas"]>) => {
  await axiosAuth.patch(`${base()}/pasos/marcas`, marcas);
};

export const getFichas = async () => (await axiosAuth.get<Fichas>(`${base()}/fichas`)).data;

export const crearFicha = async (ficha: DatosFicha & { origen?: "manual" | "chat" }) =>
  (await axiosAuth.post<Ficha>(`${base()}/fichas`, ficha)).data;

export const editarFicha = async (fichaId: string, ficha: DatosFicha) =>
  (await axiosAuth.patch<Ficha>(`${base()}/fichas/${id(fichaId)}`, ficha)).data;

export const aprobarFicha = async (fichaId: string) =>
  (await axiosAuth.post<Ficha>(`${base()}/fichas/${id(fichaId)}/aprobar`)).data;

export const borrarFicha = async (fichaId: string) =>
  (await axiosAuth.delete<{ borrada: boolean; propuesta: boolean }>(`${base()}/fichas/${id(fichaId)}`)).data;

export const getPermisos = async () => (await axiosAuth.get<Permisos>(`${base()}/permisos`)).data;

export const fijarPermiso = async (permisoId: string, activo: boolean) =>
  (await axiosAuth.patch<Permisos>(`${base()}/permisos`, { id: permisoId, activo })).data;

export const getConsumo = async () => (await axiosAuth.get<Consumo>(`${base()}/consumo`)).data;

export const fijarTope = async (nivel: NivelTope) =>
  (await axiosAuth.patch<Consumo>(`${base()}/topes`, { nivel })).data;

export const comprarCreditos = async (paquete: Paquete["id"]) =>
  (await axiosAuth.post<Consumo>(`${base()}/creditos`, { paquete })).data;

export const getActividad = async () =>
  (await axiosAuth.get<{ actividad: Actividad[]; esAdmin: boolean }>(`${base()}/actividad`)).data;

export const deshacerActividad = async (actividadId: string) =>
  (await axiosAuth.post<{ mensaje: string }>(`${base()}/actividad/${id(actividadId)}/deshacer`)).data;

export const votar = async (util: boolean, pregunta: string) =>
  (await axiosAuth.post<{ mensaje: string }>(`${base()}/votos`, { util, pregunta: pregunta.slice(0, 2000) })).data;
