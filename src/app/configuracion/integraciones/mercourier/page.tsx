"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { hasAdminAccess } from "@/config/permissions.config";
import { useAuth } from "@/contexts/AuthContext";
import {
  disconnectMercourier,
  getMercourierCatalog,
  getMercourierConnection,
  MERCOURIER_SERVICE_LABELS,
  refreshMercourierConnection,
  startMercourierConnect,
  toMercourierUiError,
  type MercourierCatalog,
  type MercourierConnection,
  type MercourierUiError,
} from "@/services/mercourierService";
import { MercourierFinanceCard } from "./_components/MercourierFinanceCard";
import { MercourierQuoteCard } from "./_components/MercourierQuoteCard";
import { MercourierShipmentForm } from "./_components/MercourierShipmentForm";
import { MercourierShipmentsTable } from "./_components/MercourierShipmentsTable";
import { Card, CardTitle, ErrorNotice, formatDateTime } from "./_components/mercourierUi";

/** Motivos con los que MERCourier o Powip devuelven a la tienda cuando la conexión no se completó. */
const RETURN_MESSAGES: Record<string, string> = {
  enlace_invalido: "El enlace de conexión no es válido. Pulsa «Conectar con MERCourier» otra vez.",
  enlace_usado: "Ese enlace de conexión ya se usó. Pulsa «Conectar con MERCourier» otra vez.",
  enlace_vencido: "El enlace de conexión venció (dura 10 minutos). Pulsa «Conectar con MERCourier» otra vez.",
  codigo_vencido: "El permiso venció antes de terminar. Pulsa «Conectar con MERCourier» otra vez.",
  permiso_denegado: "No diste el permiso en MERCourier, así que tu tienda no quedó conectada.",
  mercourier_error: "MERCourier no pudo completar la conexión. Vuelve a intentar en unos minutos.",
};

type ReturnNotice = { ok: true } | { ok: false; message: string };

export default function MercourierPage() {
  const { auth } = useAuth();
  const companyId = auth?.company?.id;
  const token = auth?.accessToken;
  // Conectar y desconectar es solo para un administrador de la empresa (el servidor responde 403 al resto).
  const isAdmin = hasAdminAccess(auth?.user?.role);

  const [connection, setConnection] = useState<MercourierConnection | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<MercourierUiError | null>(null);
  const [busy, setBusy] = useState<"connect" | "refresh" | "disconnect" | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [returnNotice, setReturnNotice] = useState<ReturnNotice | null>(null);

  const [catalog, setCatalog] = useState<MercourierCatalog | null>(null);
  const [catalogError, setCatalogError] = useState<MercourierUiError | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Vuelta desde MERCourier: `?conexion=ok` o `?conexion=error&motivo=…`. Se lee una vez y se limpia la dirección.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get("conexion");
    if (!result) return;
    setReturnNotice(
      result === "ok"
        ? { ok: true }
        : { ok: false, message: RETURN_MESSAGES[params.get("motivo") ?? ""] ?? RETURN_MESSAGES.mercourier_error },
    );
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const loadConnection = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setConnection(await getMercourierConnection());
    } catch (err) {
      setError(toMercourierUiError(err, "No se pudo cargar la conexión con MERCourier."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!companyId || !token) {
      // La sesión aún no cargó: no dejar la pantalla esperando sin fin.
      setLoading(false);
      return;
    }
    void loadConnection();
  }, [companyId, token, loadConnection]);

  const active = connection?.connected === true && connection.status === "activa";

  useEffect(() => {
    if (!active) {
      setCatalog(null);
      return;
    }
    let cancelled = false;
    setCatalogError(null);
    getMercourierCatalog()
      .then((result) => !cancelled && setCatalog(result))
      .catch((err) => !cancelled && setCatalogError(toMercourierUiError(err, "No se pudieron cargar los servicios y distritos de MERCourier.")));
    return () => {
      cancelled = true;
    };
  }, [active]);

  const handleConnect = async () => {
    if (busy) return;
    setBusy("connect");
    setError(null);
    try {
      const { authorizeUrl } = await startMercourierConnect();
      // Lleva a MERCourier: ahí la tienda inicia sesión y pulsa «Permitir». Powip nunca ve esa contraseña.
      window.location.assign(authorizeUrl);
    } catch (err) {
      setError(toMercourierUiError(err, "No se pudo iniciar la conexión con MERCourier."));
      setBusy(null);
    }
  };

  const handleRefresh = async () => {
    if (busy) return;
    setBusy("refresh");
    setError(null);
    try {
      setConnection(await refreshMercourierConnection());
    } catch (err) {
      setError(toMercourierUiError(err, "No se pudo actualizar el estado de la cuenta."));
      void loadConnection();
    } finally {
      setBusy(null);
    }
  };

  const handleDisconnect = async () => {
    if (busy) return;
    setBusy("disconnect");
    setError(null);
    try {
      setConnection(await disconnectMercourier());
      setConfirmDisconnect(false);
      setReturnNotice(null);
    } catch (err) {
      setError(toMercourierUiError(err, "No se pudo desconectar la cuenta."));
      setConfirmDisconnect(false);
    } finally {
      setBusy(null);
    }
  };

  if (!companyId) return null;

  const status = connection?.status ?? "desconectada";
  const connected = connection?.connected === true;

  return (
    <main className="flex-1 space-y-6 p-8">
      <div>
        <Link href="/configuracion/integraciones" className="inline-flex items-center gap-2 text-sm text-primary underline-offset-4 hover:underline">
          <ArrowLeft className="h-4 w-4" />
          Volver a Integraciones
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {/* Fondo blanco también en tema oscuro: las letras del logo son azul oscuro. */}
          <div className="flex h-12 items-center justify-center rounded-lg border border-gray-100 bg-white px-2.5 dark:border-slate-300 dark:bg-slate-100">
            {/* eslint-disable-next-line @next/next/no-img-element -- logo estático de partner, mismo patrón que la tarjeta de Integraciones */}
            <img src="/integrations/mercourier.png" alt="Logo de MERCourier" className="h-8 w-auto object-contain" />
          </div>
          <h1 className="text-2xl font-bold dark:text-slate-100">MERCourier</h1>
          {!loading && connection && (
            <>
              {connected && status === "activa" && <Badge variant="success">Conectada</Badge>}
              {connected && status === "pendiente_aprobacion" && <Badge variant="warning">En revisión</Badge>}
              {status === "rechazada" && <Badge variant="error">Cuenta rechazada</Badge>}
              {!connected && status !== "rechazada" && <Badge variant="tag">Sin conectar</Badge>}
            </>
          )}
        </div>
        <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">
          Conecta la cuenta MERCourier de tu tienda para cotizar envíos, registrar pedidos, imprimir rótulos y ver el seguimiento desde Powip.
        </p>
      </div>

      {returnNotice?.ok === true && (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          Tu tienda quedó conectada con MERCourier.
        </div>
      )}
      {returnNotice?.ok === false && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
          {returnNotice.message}
        </div>
      )}

      <Card>
        <CardTitle title="Cuenta de MERCourier" />
        {loading ? (
          <div className="h-16 animate-pulse rounded-lg bg-gray-100 dark:bg-slate-700" />
        ) : (
          <div className="space-y-4">
            <ErrorNotice error={error} />

            {connected && connection && (
              <dl className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-2">
                <div>
                  <dt className="text-gray-500 dark:text-slate-400">Tienda</dt>
                  <dd className="font-semibold">{connection.brandName ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-gray-500 dark:text-slate-400">Correo de la cuenta</dt>
                  <dd>{connection.email ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-gray-500 dark:text-slate-400">Servicios habilitados</dt>
                  <dd>
                    {connection.allowedServices.length
                      ? connection.allowedServices
                          .map((service) => catalog?.services.find((option) => option.value === service)?.label ?? MERCOURIER_SERVICE_LABELS[service] ?? service)
                          .join(", ")
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-gray-500 dark:text-slate-400">Conectada desde</dt>
                  <dd>{formatDateTime(connection.connectedAt)}</dd>
                </div>
              </dl>
            )}

            {connected && status === "pendiente_aprobacion" && (
              <p className="rounded-lg bg-yellow-50 px-4 py-3 text-sm text-yellow-800 dark:bg-yellow-500/10 dark:text-yellow-300">
                MERCourier está revisando tu cuenta. Cuando la apruebe podrás registrar pedidos. Te avisamos aquí.
              </p>
            )}
            {status === "rechazada" && (
              <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
                MERCourier rechazó la cuenta de tu tienda.{connection?.statusReason ? ` Motivo: ${connection.statusReason}.` : ""} Comunícate con MERCourier.
              </p>
            )}
            {!connected && status !== "rechazada" && (
              <p className="text-sm text-gray-600 dark:text-slate-300">
                Al pulsar «Conectar con MERCourier» te llevamos a MERCourier. Inicia sesión allí con la cuenta de tu tienda y pulsa «Permitir». Powip no ve tu contraseña.
              </p>
            )}

            {isAdmin ? (
              <div className="flex flex-wrap gap-3">
                {!connected && (
                  <Button onClick={handleConnect} disabled={busy !== null}>
                    {busy === "connect" ? "Abriendo MERCourier…" : "Conectar con MERCourier"}
                  </Button>
                )}
                {connected && (
                  <>
                    <Button variant="outline" onClick={handleRefresh} disabled={busy !== null}>
                      {busy === "refresh" ? "Actualizando…" : "Actualizar estado"}
                    </Button>
                    <Button variant="destructive" onClick={() => setConfirmDisconnect(true)} disabled={busy !== null}>
                      Desconectar
                    </Button>
                  </>
                )}
              </div>
            ) : (
              <p className="text-sm text-gray-500 dark:text-slate-400">
                Solo un administrador de la empresa puede conectar o desconectar la cuenta.
              </p>
            )}
          </div>
        )}
      </Card>

      {active && (
        <>
          <ErrorNotice error={catalogError} />
          {!catalog && !catalogError && <div className="h-24 animate-pulse rounded-xl bg-gray-100 dark:bg-slate-700" />}
          {catalog && (
            <>
              <MercourierQuoteCard catalog={catalog} />
              <MercourierShipmentForm catalog={catalog} onCreated={() => setReloadKey((key) => key + 1)} />
            </>
          )}
          <MercourierShipmentsTable reloadKey={reloadKey} />
          {isAdmin && <MercourierFinanceCard />}
        </>
      )}

      <Dialog open={confirmDisconnect} onOpenChange={(open) => !open && busy !== "disconnect" && setConfirmDisconnect(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>¿Desconectar MERCourier?</DialogTitle>
            <DialogDescription>
              Powip dejará de registrar pedidos y de recibir avisos de esta cuenta. Los pedidos ya registrados siguen su curso en MERCourier. Puedes volver a conectar cuando quieras.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDisconnect(false)} disabled={busy === "disconnect"}>Seguir conectada</Button>
            <Button variant="destructive" onClick={handleDisconnect} disabled={busy === "disconnect"}>
              {busy === "disconnect" ? "Desconectando…" : "Desconectar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
