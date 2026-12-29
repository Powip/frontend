"use client";

import { useCallback, useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";
import { toast } from "sonner";
import axiosAuth from "@/lib/axiosAuth";
import { useAuth } from "@/contexts/AuthContext";
import { hasAdminAccess } from "@/config/permissions.config";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  disconnectFlujos,
  getFlujosConnection,
  getFlujosFailedOrders,
  pauseFlujos,
  resumeFlujos,
  retryFlujosFailedOrder,
  saveFlujosConnection,
  syncFlujosNow,
  testFlujosConnection,
} from "@/services/flujosService";
import type {
  FlujosConnectionView,
  FlujosFailedOrder,
  FlujosRunSummary,
  FlujosTestResult,
} from "@/services/flujosService";

const NOT_ENABLED_MESSAGE = "Flujos Inteligentes todavía no está habilitado para tu empresa.";

/**
 * Powip retiene la importación de la empresa (`held`): puede conectarse y probar su token, pero no entra
 * ningún pedido hasta que Powip lo suelte. No es la «Pausa» del comerciante.
 */
const HELD_MESSAGE =
  "Tu conexión quedó guardada. Powip está terminando de preparar la importación de Flujos para tu empresa; los pedidos empiezan a entrar en breve.";

const TOKEN_EXPIRED_FALLBACK =
  "El token no es válido o ya venció. Crea uno nuevo en Flujos › Integraciones y pégalo aquí.";

/** Almacén de Powip con el nombre de su tienda: «Tienda — Almacén». */
interface WarehouseOption {
  id: string;
  storeId: string;
  label: string;
}

type Action = "pause" | "resume" | "sync" | "disconnect";

/**
 * Texto para el usuario de un error de la API. Se usa el mensaje del backend (ya viene en español y
 * sin datos internos) salvo en un 5xx, donde Nest solo dice «Internal server error». El 503 es la
 * excepción: el backend lo usa a propósito para decir que Flujos o Powip no están disponibles.
 */
const apiMessage = (err: unknown, fallback: string): string => {
  const e = err as { response?: { status?: number; data?: { message?: string | string[] } } };
  const status = e?.response?.status ?? 0;
  if (status >= 500 && status !== 503) return fallback;
  const message = e?.response?.data?.message;
  if (Array.isArray(message) && message.length > 0) return message.join(" ");
  return typeof message === "string" && message ? message : fallback;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * «3 nuevos · 1 incompleto · 0 no entraron» (`failed` incluye los pedidos retenidos por parecerse a otro, que no son
 * errores). Al final, solo si son > 0, el vínculo con Shopify: «· 2 vinculados a Shopify · 1 esperando su pedido de
 * Shopify». Un resumen viejo sin `linked` ni `waiting` queda como antes.
 */
const summaryLine = (s: FlujosRunSummary) =>
  [
    plural(s.created, "nuevo", "nuevos"),
    plural(s.drafts, "incompleto", "incompletos"),
    plural(s.failed, "no entró", "no entraron"),
    ...((s.linked ?? 0) > 0 ? [plural(s.linked ?? 0, "vinculado a Shopify", "vinculados a Shopify")] : []),
    ...((s.waiting ?? 0) > 0 ? [`${s.waiting} esperando su pedido de Shopify`] : []),
  ].join(" · ");

/** «6 encontrados · 2 ya existían · 0 descartados» */
const summaryDetail = (s: FlujosRunSummary) =>
  [
    plural(s.found, "encontrado", "encontrados"),
    s.duplicates === 1 ? "1 ya existía" : `${s.duplicates} ya existían`,
    plural(s.skipped, "descartado", "descartados"),
  ].join(" · ");

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", timeZone: "America/Lima" });

const CARD = "bg-white dark:bg-slate-800 border dark:border-slate-700 rounded-xl p-5 space-y-4";
const FIELD =
  "w-full border dark:border-slate-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 placeholder:text-gray-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500";
const BTN_PRIMARY =
  "bg-blue-600 text-white py-2 px-4 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition";
const BTN_SECONDARY =
  "bg-white dark:bg-slate-900 text-gray-700 dark:text-slate-200 border dark:border-slate-700 py-2 px-4 rounded-lg text-sm font-medium hover:bg-gray-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition";
const BTN_DANGER =
  "bg-white dark:bg-slate-900 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900 py-2 px-4 rounded-lg text-sm font-medium hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40 disabled:cursor-not-allowed transition";

export default function FlujosConfigPage() {
  const { auth } = useAuth();
  const companyId = auth?.company?.id;
  const token = auth?.accessToken;
  // Ver el formulario y usar los botones es solo de un administrador de la empresa.
  const isAdmin = hasAdminAccess(auth?.user?.role);

  const [view, setView] = useState<FlujosConnectionView | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [failedOrders, setFailedOrders] = useState<FlujosFailedOrder[]>([]);
  const [failedError, setFailedError] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  // Fila de «Traer igual» que espera el «Sí, traer»: la confirmación vive en la fila, sin diálogos del navegador.
  const [confirmingDuplicateId, setConfirmingDuplicateId] = useState<string | null>(null);

  // Tiendas y almacenes: mismo patrón en línea que YaVendió.
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);

  // Formulario. El valor guardado del token nunca vuelve aquí: solo lo que el usuario escribe.
  const [flujosToken, setFlujosToken] = useState("");
  const [inventoryId, setInventoryId] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<FlujosTestResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [action, setAction] = useState<Action | null>(null);
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);

  useEffect(() => {
    if (!companyId || !token) {
      // El auth aún no resolvió: no dejar el skeleton colgado.
      setLoading(false);
      return;
    }
    let cancelled = false;
    getFlujosConnection(token)
      .then((connection) => {
        if (cancelled) return;
        setView(connection);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const forbidden = (err as { response?: { status?: number } })?.response?.status === 403;
        setLoadError(
          forbidden
            ? "Solo un administrador de tu empresa puede ver y cambiar esta integración."
            : "No se pudo cargar la integración con Flujos.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [companyId, token]);

  // Tiendas de la empresa y almacenes de cada una (el `inventories` del AuthContext solo trae los de la
  // tienda elegida).
  useEffect(() => {
    if (!companyId || !isAdmin) return;
    let cancelled = false;
    (async () => {
      const stores = await axiosAuth
        .get<{ stores: { id: string; name: string }[] }>(
          `${process.env.NEXT_PUBLIC_API_COMPANY}/company/${companyId}`,
        )
        .then((response) => response.data?.stores ?? [])
        .catch(() => []);
      const perStore = await Promise.all(
        stores.map((store) =>
          axiosAuth
            .get<{ id: string; name: string }[]>(
              `${process.env.NEXT_PUBLIC_API_INVENTORY}/inventory/store/${store.id}`,
            )
            .then((response) =>
              (Array.isArray(response.data) ? response.data : []).map((inventory) => ({
                id: inventory.id,
                storeId: store.id,
                label: `${store.name} — ${inventory.name}`,
              })),
            )
            .catch(() => [] as WarehouseOption[]),
        ),
      );
      if (!cancelled) setWarehouses(perStore.flat());
    })();
    return () => {
      cancelled = true;
    };
  }, [companyId, isAdmin]);

  // El selector arranca en el almacén guardado.
  const savedInventoryId = view?.inventoryId ?? "";
  useEffect(() => {
    setInventoryId(savedInventoryId);
  }, [savedInventoryId]);

  const loadFailedOrders = useCallback(async () => {
    if (!token) return;
    try {
      const { items } = await getFlujosFailedOrders(token);
      setFailedOrders(items);
      setFailedError(null);
    } catch {
      setFailedOrders([]);
      setFailedError("No se pudo cargar la lista de pedidos que no entraron.");
    }
  }, [token]);

  // Sin habilitación, el backend responde 403 a todo menos al estado: ni se piden la lista ni nada más.
  const enabled = view?.enabled === true;
  const connected = enabled && view?.connected === true;
  useEffect(() => {
    // La lista (con nombres de clientes) es solo de un administrador: ms-integrations responde 403 al
    // resto, así que ni se pide.
    if (!connected || !isAdmin) {
      setFailedOrders([]);
      setFailedError(null);
      return;
    }
    void loadFailedOrders();
  }, [connected, isAdmin, loadFailedOrders]);

  const typedToken = flujosToken.trim();
  const status = view?.status;
  // Con el token vencido, guardar sin uno nuevo dejaría la conexión «bien» sin que nadie lo probara.
  const needsNewToken = status === "TOKEN_INVALID";
  const selectedStoreId =
    warehouses.find((warehouse) => warehouse.id === inventoryId)?.storeId ??
    (inventoryId !== "" && inventoryId === view?.inventoryId ? view.storeId : null);
  const canSave =
    !saving && !!selectedStoreId && inventoryId !== "" && (typedToken !== "" || (connected && !needsNewToken));
  const canTest = !testing && (typedToken !== "" || connected);
  const busy = action !== null;

  const handleTest = async () => {
    if (!token) return;
    setTesting(true);
    setTestResult(null);
    try {
      setTestResult(await testFlujosConnection(token, typedToken || undefined));
    } catch (err: unknown) {
      // Un 400 del backend explica qué corregir (p. ej. el token pegado con «Bearer» o con espacios).
      setTestResult({
        ok: false,
        code: "unavailable",
        message: apiMessage(err, "No se pudo probar la conexión. Inténtalo de nuevo."),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !canSave || !selectedStoreId) return;
    setSaving(true);
    setSaveError(null);
    try {
      const saved = await saveFlujosConnection(token, {
        ...(typedToken ? { token: typedToken } : {}),
        storeId: selectedStoreId,
        inventoryId,
      });
      setView(saved);
      setFlujosToken("");
      setTestResult(null);
      toast.success(
        saved.held === true
          ? HELD_MESSAGE
          : "Flujos Inteligentes quedó activo. Los pedidos nuevos entrarán a Powip solos.",
      );
    } catch (err: unknown) {
      setSaveError(apiMessage(err, "No se pudo guardar la conexión. Inténtalo de nuevo."));
    } finally {
      setSaving(false);
    }
  };

  const runAction = async <R,>(
    name: Action,
    run: (accessToken: string) => Promise<R>,
    messages: { success: string; failure: string },
    onResult?: (result: R) => void,
  ) => {
    if (!token) return;
    setAction(name);
    try {
      // Ojo: `onResult?.(await run(token))` no ejecutaría `run` cuando no hay `onResult`.
      const result = await run(token);
      onResult?.(result);
      toast.success(messages.success);
    } catch (err: unknown) {
      toast.error(apiMessage(err, messages.failure));
    } finally {
      setAction(null);
    }
  };

  const handleDisconnect = () =>
    runAction(
      "disconnect",
      disconnectFlujos,
      {
        success: "Flujos Inteligentes quedó desconectado.",
        failure: "No se pudo desconectar. Inténtalo de nuevo.",
      },
      (disconnected) => {
        setView(disconnected);
        setFlujosToken("");
        setTestResult(null);
        setSaveError(null);
      },
    );

  /** «Reintentar» (sin opciones) o «Sí, traer» (`allowPossibleDuplicate`, aunque se parezca a otro pedido). */
  const handleRetry = async (flujosOrderId: string, options?: { allowPossibleDuplicate: true }) => {
    if (!token) return;
    setConfirmingDuplicateId(null);
    setRetryingId(flujosOrderId);
    try {
      // Sin opciones se llama con 2 argumentos (un test exige la llamada exacta); con opciones, con 3.
      const result = options
        ? await retryFlujosFailedOrder(token, flujosOrderId, options)
        : await retryFlujosFailedOrder(token, flujosOrderId);
      if (result.outcome === "created") {
        toast.success("El pedido entró a Powip.");
      } else if (result.outcome === "duplicate") {
        toast.info("Ese pedido ya estaba en Powip.");
      } else if (result.outcome === "held") {
        toast.info(
          result.message || "Sigue pareciéndose a un pedido que ya entró por otro canal, así que no se creó.",
        );
      } else {
        toast.error(result.message || "Powip no pudo crear el pedido. Revisa el motivo e inténtalo de nuevo.");
      }
      await loadFailedOrders();
    } catch (err: unknown) {
      toast.error(apiMessage(err, "No se pudo reintentar el pedido. Inténtalo de nuevo."));
    } finally {
      setRetryingId(null);
    }
  };

  if (!companyId) return null;

  if (loading) {
    return (
      <div className="max-w-xl mx-auto py-8 px-4">
        <div className="h-8 w-48 bg-gray-100 dark:bg-slate-700 rounded animate-pulse mb-4" />
        <div className="h-32 bg-gray-50 dark:bg-slate-800 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (loadError || !view) {
    return (
      <div className="max-w-xl mx-auto py-8 px-4">
        <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-4 py-3 text-sm text-red-700 dark:text-red-400">
          {loadError ?? "No se pudo cargar la integración con Flujos."}
        </div>
      </div>
    );
  }

  // Empresa fuera de la lista de habilitadas: solo este aviso, sin formulario, estado ni lista.
  if (!enabled) {
    return (
      <div className="max-w-xl mx-auto py-8 px-4">
        <p
          role="status"
          className="bg-gray-50 dark:bg-slate-800 border dark:border-slate-700 rounded-lg px-4 py-3 text-sm text-gray-700 dark:text-slate-200"
        >
          {NOT_ENABLED_MESSAGE}
        </p>
      </div>
    );
  }

  const stateLabel = !view.isActive
    ? "Pausada"
    : status === "TOKEN_INVALID"
      ? "Token vencido"
      : status === "IP_NOT_ALLOWED"
        ? "Rechazada por Flujos"
        : "Activa";
  const stateTone =
    stateLabel === "Activa"
      ? "text-green-700 dark:text-emerald-400"
      : stateLabel === "Pausada"
        ? "text-amber-700 dark:text-amber-400"
        : "text-red-700 dark:text-red-400";
  const summary = view.lastRunSummary;
  // Un `held` ausente (backend anterior) cuenta como `false`.
  const held = view.held === true;

  return (
    <div className="max-w-xl mx-auto py-8 px-4 space-y-4">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold dark:text-slate-100">Flujos Inteligentes</h1>
        <p className="text-sm text-gray-500 dark:text-slate-400">
          Trae solos a Powip los pedidos que recibes en Flujos.
        </p>
      </div>

      {/* Token vencido o conexión rechazada: lo primero que se ve. */}
      {view.connected && status === "TOKEN_INVALID" && (
        <div
          role="alert"
          className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl px-4 py-3 space-y-1"
        >
          <p className="text-sm font-semibold text-red-800 dark:text-red-300">
            El token de Flujos venció o ya no sirve
          </p>
          <p className="text-sm text-red-700 dark:text-red-400">{view.lastError ?? TOKEN_EXPIRED_FALLBACK}</p>
          {isAdmin && (
            <p className="text-xs text-red-700 dark:text-red-400">
              Pega el token nuevo abajo y guarda: los pedidos que falten entran solos.
            </p>
          )}
        </div>
      )}
      {view.connected && status === "IP_NOT_ALLOWED" && (
        <div
          role="alert"
          className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl px-4 py-3 space-y-1"
        >
          <p className="text-sm font-semibold text-red-800 dark:text-red-300">
            Flujos rechazó la conexión desde Powip
          </p>
          <p className="text-sm text-red-700 dark:text-red-400">
            {view.lastError ?? "Escríbenos para revisarlo con Flujos."}
          </p>
        </div>
      )}

      {/* Estado */}
      {view.connected && (
        <div className={CARD}>
          <div className="space-y-1 text-sm">
            <p className="text-gray-700 dark:text-slate-200">
              Estado: <strong className={stateTone}>{stateLabel}</strong>
              {view.lastRunAt &&
                ` · última consulta ${formatDistanceToNow(new Date(view.lastRunAt), { addSuffix: true, locale: es })}`}
            </p>
            {view.tokenLast4 && (
              <p className="text-gray-500 dark:text-slate-400">
                Token guardado: <span className="font-mono">••••{view.tokenLast4}</span>
              </p>
            )}
            {summary ? (
              <>
                <p className="text-gray-700 dark:text-slate-200">Último resultado: {summaryLine(summary)}</p>
                <p className="text-xs text-gray-500 dark:text-slate-400">{summaryDetail(summary)}</p>
              </>
            ) : (
              // Con la importación retenida por Powip no se consulta: la retención se explica abajo.
              !held && (
                <p className="text-gray-500 dark:text-slate-400">
                  Aún no hay consultas: la primera se hace en los próximos minutos.
                </p>
              )
            )}
            {view.lastRunStatus === "error" && (
              <p className="text-xs text-red-700 dark:text-red-400">
                La última consulta no se pudo completar. Powip lo vuelve a intentar solo.
              </p>
            )}
            {held && (
              <p
                role="status"
                className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-400"
              >
                {HELD_MESSAGE}
              </p>
            )}
            {status === "UNAVAILABLE" && (
              <p role="status" className="text-xs text-amber-700 dark:text-amber-400">
                {view.lastError ?? "Flujos no respondió en la última consulta. Powip lo vuelve a intentar solo."}
              </p>
            )}
          </div>

          {isAdmin && (
            <div className="flex flex-wrap gap-2 border-t dark:border-slate-700 pt-4">
              {view.isActive ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      "pause",
                      pauseFlujos,
                      {
                        success: "Integración pausada. No se borró nada.",
                        failure: "No se pudo pausar la integración. Inténtalo de nuevo.",
                      },
                      setView,
                    )
                  }
                  className={BTN_SECONDARY}
                >
                  Pausar
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      "resume",
                      resumeFlujos,
                      {
                        success: "Integración activada.",
                        failure: "No se pudo activar la integración. Inténtalo de nuevo.",
                      },
                      setView,
                    )
                  }
                  className={BTN_SECONDARY}
                >
                  Activar
                </button>
              )}
              {/* Con la importación retenida por Powip no se consulta: el aviso de arriba dice por qué. */}
              {!held && (
                <button
                  type="button"
                  // Con el token vencido el servidor no consulta: el aviso de arriba dice qué hacer.
                  disabled={busy || !view.isActive || needsNewToken}
                  onClick={() =>
                    runAction("sync", syncFlujosNow, {
                      success: "Consultando Flujos. Los pedidos nuevos entrarán a Powip en unos minutos.",
                      failure: "No se pudo consultar Flujos. Inténtalo de nuevo.",
                    })
                  }
                  className={BTN_SECONDARY}
                >
                  Consultar ahora
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmingDisconnect(true)}
                className={BTN_DANGER}
              >
                Desconectar
              </button>
            </div>
          )}
        </div>
      )}

      {/* Pedidos que no entraron */}
      {view.connected && (failedOrders.length > 0 || failedError) && (
        <div className={CARD}>
          {failedOrders.length > 0 && (
            <>
              <h2 className="text-sm font-semibold dark:text-slate-100">
                Pedidos que no entraron ({failedOrders.length})
              </h2>
              <ul className="divide-y dark:divide-slate-700">
                {failedOrders.map((order) => (
                  <li key={order.flujosOrderId} className="flex items-start justify-between gap-3 py-2 text-sm">
                    <p className="min-w-0 text-gray-700 dark:text-slate-200">
                      <span className="font-medium">
                        {shortDate(order.flujosCreatedAt)} · {order.customerName}
                      </span>{" "}
                      <span className="text-gray-500 dark:text-slate-400">«{order.reason}»</span>
                    </p>
                    {isAdmin &&
                      (order.possibleDuplicateOf != null ? (
                        confirmingDuplicateId === order.flujosOrderId ? (
                          <div className="flex shrink-0 flex-col items-end gap-1.5">
                            <p className="text-xs text-amber-800 dark:text-amber-400">
                              {`¿Seguro? Se creará aunque se parezca a ${order.possibleDuplicateOf || "otro pedido"}`}
                            </p>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                disabled={retryingId !== null}
                                onClick={() => handleRetry(order.flujosOrderId, { allowPossibleDuplicate: true })}
                                className={`${BTN_PRIMARY} !py-1 !px-3 !text-xs`}
                              >
                                Sí, traer
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmingDuplicateId(null)}
                                className={`${BTN_SECONDARY} !py-1 !px-3 !text-xs`}
                              >
                                Cancelar
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={retryingId !== null}
                            onClick={() => setConfirmingDuplicateId(order.flujosOrderId)}
                            className={`${BTN_SECONDARY} shrink-0 !py-1 !px-3 !text-xs`}
                          >
                            {retryingId === order.flujosOrderId ? "Trayendo..." : "Traer igual"}
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          disabled={retryingId !== null}
                          onClick={() => handleRetry(order.flujosOrderId)}
                          className={`${BTN_SECONDARY} shrink-0 !py-1 !px-3 !text-xs`}
                        >
                          {retryingId === order.flujosOrderId ? "Reintentando..." : "Reintentar"}
                        </button>
                      ))}
                  </li>
                ))}
              </ul>
            </>
          )}
          {failedError && (
            <p className="text-xs text-red-700 dark:text-red-400">{failedError}</p>
          )}
        </div>
      )}

      {/* Conexión (token, tienda y almacén): solo administradores */}
      {isAdmin ? (
        <form onSubmit={handleSave} className={CARD}>
          <h2 className="text-sm font-semibold dark:text-slate-100">Conexión</h2>

          <p className="text-sm text-gray-600 dark:text-slate-300">
            Crea tu token en Flujos › Integraciones y pégalo aquí. El token vence en la fecha que elijas:
            cuando venza, crea uno nuevo y pégalo aquí; los pedidos que falten entran solos.
          </p>

          {saveError && (
            <div
              role="alert"
              className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2 text-xs text-red-700 dark:text-red-400"
            >
              {saveError}
            </div>
          )}

          <div>
            <label
              htmlFor="flujos-token"
              className="block text-xs font-medium mb-1 text-gray-600 dark:text-slate-300"
            >
              Token
            </label>
            <input
              id="flujos-token"
              type="password"
              // Mismo dominio que el login de Powip: con «off» Chrome y Firefox ofrecen la contraseña de
              // Powip aquí (y «Probar conexión» la mandaría a Flujos) o guardan el token como login.
              autoComplete="new-password"
              data-1p-ignore
              data-lpignore="true"
              data-form-type="other"
              spellCheck={false}
              value={flujosToken}
              onChange={(e) => {
                setFlujosToken(e.target.value);
                setTestResult(null);
              }}
              placeholder={view.tokenLast4 ? `••••${view.tokenLast4}` : "Pega aquí tu token de Flujos"}
              className={FIELD}
            />
            {view.connected && (
              <p className="text-xs text-gray-400 dark:text-slate-500 mt-1">
                {needsNewToken
                  ? "Pega el token nuevo para volver a conectar."
                  : "Déjalo vacío para conservar el token guardado."}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="flujos-warehouse"
              className="block text-xs font-medium mb-1 text-gray-600 dark:text-slate-300"
            >
              Tienda y almacén
            </label>
            <select
              id="flujos-warehouse"
              value={inventoryId}
              onChange={(e) => setInventoryId(e.target.value)}
              className={FIELD}
            >
              <option value="" disabled>
                Elige una tienda y un almacén
              </option>
              {warehouses.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-gray-400 dark:text-slate-500 mt-1">
              Los pedidos de Flujos entran a esta tienda y descuentan stock de este almacén.
            </p>
          </div>

          {testResult && (
            <div
              role="status"
              className={`rounded-lg border px-3 py-2 text-xs ${
                testResult.ok
                  ? "bg-green-50 dark:bg-emerald-950/40 border-green-200 dark:border-emerald-900 text-green-700 dark:text-emerald-400"
                  : "bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900 text-red-700 dark:text-red-400"
              }`}
            >
              {testResult.message}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={handleTest} disabled={!canTest} className={BTN_SECONDARY}>
              {testing ? "Probando..." : "Probar conexión"}
            </button>
            <button type="submit" disabled={!canSave} className={BTN_PRIMARY}>
              {saving ? "Guardando..." : "Guardar y activar"}
            </button>
          </div>
        </form>
      ) : (
        <p className="text-xs text-gray-500 dark:text-slate-400">
          Solo un administrador de tu empresa puede cambiar esta integración.
        </p>
      )}

      <p className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-400">
        <span aria-hidden="true">⚠</span>
        <span>
          Si un pedido de Flujos se parece a uno que ya entró por otro canal (mismo celular y algún
          producto en común en las últimas 24 h), no se crea: queda en «Pedidos que no entraron» para
          que decidas.
        </span>
      </p>

      <AlertDialog open={confirmingDisconnect} onOpenChange={setConfirmingDisconnect}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Desconectar Flujos Inteligentes?</AlertDialogTitle>
            <AlertDialogDescription>
              Se borra el token y la fecha de conexión. Si vuelves a conectar, Powip empieza de cero y no
              trae los pedidos anteriores. Los pedidos que ya entraron a Powip no se tocan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDisconnect}>Desconectar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
