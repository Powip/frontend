/**
 * FEAT-40 F5 — carga y armado de los lotes del modal «Vista previa de etiquetas» (contratos §8, plan-F5 Tarea 1).
 *
 * - Carga una vez por apertura y otra por cada «Reintentar»: las plantillas FRESCAS (`staleTime: 0`, así sale lo que
 *   se acaba de guardar en el editor) y los pedidos (`fetchLabelPayload`), unidos con la sesión (`enrichLabelOrder`).
 *   Si la respuesta fresca trae `enabled: false`, se arma igual (preflight m3).
 * - Cada pestaña se arma la primera vez que se pide y queda guardada por tipo: cambiar de pestaña no vuelve a pedir
 *   ni a armar.
 * - Un medidor (iframe) por carga, creado en el mismo efecto que la arranca y liberado en su limpieza: con StrictMode
 *   no queda un medidor ya liberado (como F3 m1).
 * - Cada carga lleva un turno. Lo que llega de un turno viejo («Reintentar») o después de cerrar se descarta sin tocar
 *   el estado. Eso incluye el rechazo «el medidor ya se cerró» de un armado que siguió corriendo (no se puede
 *   cancelar): es lo esperado tras cerrar y no se avisa.
 * - Errores: cada fallo vigente queda en la consola con qué paso falló (carga, armado de una pestaña o medidor), salvo el
 *   404 con pedidos que faltan (ya tiene su aviso) y lo descartado por el turno. La carga que falla dice «Revisa tu
 *   conexión»; el armado (renderer, paginador o medidor) dice «No se pudieron armar las etiquetas» y avisa a soporte.
 * - Pista de courier del anfitrión (ruling P6): un pedido que llega sin courier toma el de su `OrderLabelRef`; uno que
 *   ya trae courier se queda con el suyo.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { labelTemplatesQuery } from "@/hooks/useOrderLabels";
import { buildLabelGroups, type BuiltLabelGroup } from "@/lib/order-labels/build";
import { enrichLabelOrder, type LabelCompanyContext, type LabelRenderOrder } from "@/lib/order-labels/enrich";
import { createIframeMeasurer } from "@/lib/order-labels/measure";
import type { LabelOrder, LabelTemplatesResponse, LabelTipo } from "@/lib/order-labels/types";
import { fetchLabelPayload, LabelPayloadError } from "@/services/orderLabelsService";
import type { OrderLabelRef } from "./types";

export type BuiltLabelsState =
  | { status: "loading"; done: number; total: number }
  | { status: "error"; message: string }
  | { status: "ready"; groups: BuiltLabelGroup[] };

const GENERIC_ERROR = "No se pudieron cargar las etiquetas. Revisa tu conexión y reintenta.";
/** El renderer, el paginador o el medidor fallaron con estos pedidos: no es la red, y «Reintentar» solo no lo arregla siempre. */
const BUILD_ERROR = "No se pudieron armar las etiquetas. Reintenta; si sigue, avisa a soporte.";

type Measurer = ReturnType<typeof createIframeMeasurer>;
type SessionCompany = LabelCompanyContext & { id: string };

/** Lo que trajo una carga; vale solo mientras su turno sea el vigente. */
type Load =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; turn: number; data: LabelTemplatesResponse; orders: LabelRenderOrder[]; measurer: Measurer };

/** El armado de una pestaña en el turno vigente. */
type TabBuild = { status: "building"; done: number; total: number } | { status: "ready"; groups: BuiltLabelGroup[] } | { status: "error" };

const isBlank = (value: string | null | undefined) => (value ?? "").trim() === "";
/** Los ids pueden volver del servidor en minúsculas: se comparan sin distinguirlas. */
const idKey = (id: string) => id.trim().toLowerCase();

/** P6: la pista solo completa un pedido sin courier (ni id ni nombre); si el pedido trae uno, gana el suyo. */
function withCourierHint(order: LabelOrder, ref: OrderLabelRef | undefined): LabelOrder {
  if (!ref || !isBlank(order.courier_id) || !isBlank(order.courier)) return order;
  if (isBlank(ref.courierId) && isBlank(ref.courier)) return order;
  return { ...order, courier_id: ref.courierId?.trim() || null, courier: ref.courier?.trim() || null };
}

async function loadLabels(queryClient: QueryClient, company: SessionCompany | null, refs: OrderLabelRef[]) {
  if (!company) throw new Error("No hay una empresa en la sesión");
  const [data, payload] = await Promise.all([
    queryClient.fetchQuery({ ...labelTemplatesQuery(company.id), staleTime: 0 }),
    fetchLabelPayload(refs.map((ref) => ref.id)),
  ]);
  const hints = new Map(refs.map((ref) => [idKey(ref.id), ref]));
  const landing = process.env.NEXT_PUBLIC_LANDING_URL ?? "";
  const orders = payload.map((order) => enrichLabelOrder(withCourierHint(order, hints.get(idKey(order.id))), company, landing));
  return { data, orders };
}

/** 404 de `/labels/payload`: los números de los pedidos que faltan. Cualquier otro error: el mensaje genérico. */
function loadErrorMessage(error: unknown, refs: OrderLabelRef[]): string {
  if (!(error instanceof LabelPayloadError)) return GENERIC_ERROR;
  const numbers = new Map(refs.map((ref) => [idKey(ref.id), ref.orderNumber]));
  const missing = [...new Set(error.missingOrderIds.map((id) => numbers.get(idKey(id)) ?? id))];
  if (missing.length === 0) return GENERIC_ERROR;
  return `No se encontraron estos pedidos: ${missing.join(", ")}. Puede que se hayan anulado o que sean de otra empresa.`;
}

/** El 404 con pedidos que faltan ya tiene su propio aviso (con los números); los demás errores de carga se registran. */
const isMissingOrdersError = (error: unknown) => error instanceof LabelPayloadError && error.missingOrderIds.length > 0;

export function useBuiltLabels(orders: OrderLabelRef[], tipo: LabelTipo): { state: BuiltLabelsState; retry: () => void } {
  const queryClient = useQueryClient();
  const { auth } = useAuth();
  const company = auth?.company ?? null;

  // La carga lee los pedidos y la empresa al arrancar (al abrir y en cada «Reintentar»), no en cada render.
  // Este efecto va antes que el de la carga: en el mismo commit, la carga ya ve los valores nuevos.
  const ordersRef = useRef(orders);
  const companyRef = useRef<SessionCompany | null>(company);
  useEffect(() => {
    ordersRef.current = orders;
    companyRef.current = company;
  });

  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [builds, setBuilds] = useState<ReadonlyMap<LabelTipo, TabBuild>>(() => new Map());
  /** Turno vigente: lo que llegue con otro número se descarta. */
  const turnRef = useRef(0);
  /** Pestañas cuyo armado ya arrancó en el turno vigente (en un ref: StrictMode no arranca dos). */
  const startedRef = useRef<{ turn: number; tipos: Set<LabelTipo> }>({ turn: 0, tipos: new Set() });

  useEffect(() => {
    const turn = ++turnRef.current;
    const live = () => turnRef.current === turn;
    const refs = ordersRef.current;
    let measurer: Measurer;
    try {
      measurer = createIframeMeasurer();
    } catch (error) {
      console.error("No se pudo crear el medidor de las etiquetas", error);
      setLoad({ status: "error", message: BUILD_ERROR });
      return () => {
        turnRef.current += 1;
      };
    }
    loadLabels(queryClient, companyRef.current, refs).then(
      ({ data, orders: loaded }) => {
        if (live()) setLoad({ status: "loaded", turn, data, orders: loaded, measurer });
      },
      (error: unknown) => {
        if (!live()) return; // una carga descartada (cerrar o «Reintentar») no avisa ni se registra
        if (!isMissingOrdersError(error)) console.error("No se pudieron cargar las plantillas o los pedidos de las etiquetas", error);
        setLoad({ status: "error", message: loadErrorMessage(error, refs) });
      },
    );
    return () => {
      turnRef.current += 1; // lo que siga en camino de esta carga (o de sus armados) ya no vale
      measurer.dispose();
    };
  }, [attempt, queryClient]);

  useEffect(() => {
    if (load.status !== "loaded") return;
    const { turn, data, orders: loaded, measurer } = load;
    if (startedRef.current.turn !== turn) startedRef.current = { turn, tipos: new Set() };
    if (startedRef.current.tipos.has(tipo)) return;
    startedRef.current.tipos.add(tipo);

    const save = (build: TabBuild) => {
      if (turnRef.current === turn) setBuilds((prev) => new Map(prev).set(tipo, build));
    };
    buildLabelGroups(tipo, loaded, data, measurer, (done, total) => save({ status: "building", done, total })).then(
      (groups) => save({ status: "ready", groups }),
      (error: unknown) => {
        // Tras cerrar o «Reintentar», el armado viejo rechaza con «el medidor ya se cerró»: se descarta sin avisar ni registrar.
        if (turnRef.current !== turn) return;
        console.error(`No se pudieron armar las etiquetas de ${tipo}`, error);
        save({ status: "error" });
      },
    );
  }, [load, tipo]);

  const retry = useCallback(() => {
    turnRef.current += 1; // descarta lo que llegue antes de que corra el efecto de la carga nueva
    setLoad({ status: "loading" });
    setBuilds(new Map());
    setAttempt((n) => n + 1);
  }, []);

  const total = orders.length;
  const state = useMemo<BuiltLabelsState>(() => {
    if (load.status === "error") return { status: "error", message: load.message };
    if (load.status === "loading") return { status: "loading", done: 0, total };
    const build = builds.get(tipo);
    if (!build) return { status: "loading", done: 0, total: load.orders.length };
    if (build.status === "building") return { status: "loading", done: build.done, total: build.total };
    if (build.status === "ready") return { status: "ready", groups: build.groups };
    return { status: "error", message: BUILD_ERROR };
  }, [builds, load, tipo, total]);

  return { state, retry };
}
