"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Card,
  CardTitle,
  ErrorNotice,
  FieldSelect,
  formatDateTime,
} from "@/app/configuracion/integraciones/mercourier/_components/mercourierUi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { hasAdminAccess } from "@/config/permissions.config";
import { useAuth } from "@/contexts/AuthContext";
import {
  type DinsidesAccount,
  type DinsidesConnection,
  type DinsidesDistrict,
  type DinsidesUiError,
  disconnectDinsides,
  getDinsidesAccount,
  getDinsidesConnection,
  getDinsidesDistricts,
  refreshDinsidesConnection,
  selectDinsidesBrand,
  startDinsidesConnect,
  toDinsidesUiError,
} from "@/services/dinsidesService";
import { DinsidesQuoteCard } from "./_components/DinsidesQuoteCard";
import { DinsidesShipmentForm } from "./_components/DinsidesShipmentForm";
import { DinsidesShipmentsTable } from "./_components/DinsidesShipmentsTable";

/** Motivos con los que Powip devuelve a la tienda cuando la conexión con Dinsides no se completó. */
const RETURN_MESSAGES: Record<string, string> = {
  enlace_invalido: "El enlace de conexión no es válido. Pulsa «Conectar con Dinsides» otra vez.",
  enlace_usado: "Ese enlace de conexión ya se usó. Pulsa «Conectar con Dinsides» otra vez.",
  enlace_vencido:
    "El enlace de conexión venció (dura 10 minutos). Pulsa «Conectar con Dinsides» otra vez.",
  codigo_vencido: "El permiso venció antes de terminar. Pulsa «Conectar con Dinsides» otra vez.",
  permiso_denegado: "No diste el permiso en Dinsides, así que tu tienda no quedó conectada.",
  emisor_invalido: "La respuesta no vino de Dinsides. Pulsa «Conectar con Dinsides» otra vez.",
  dinsides_error: "Dinsides no pudo completar la conexión. Vuelve a intentar en unos minutos.",
};

type ReturnNotice = { ok: true } | { ok: false; message: string };

export default function DinsidesPage() {
  const { auth } = useAuth();
  const companyId = auth?.company?.id;
  const token = auth?.accessToken;
  // Conectar, desconectar y elegir marca es solo para un administrador de la empresa (el servidor responde 403 al resto).
  const isAdmin = hasAdminAccess(auth?.user?.role);

  const [connection, setConnection] = useState<DinsidesConnection | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<DinsidesUiError | null>(null);
  const [busy, setBusy] = useState<"connect" | "refresh" | "disconnect" | "brand" | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [returnNotice, setReturnNotice] = useState<ReturnNotice | null>(null);

  const [account, setAccount] = useState<DinsidesAccount | null>(null);
  const [districts, setDistricts] = useState<DinsidesDistrict[]>([]);
  const [accountError, setAccountError] = useState<DinsidesUiError | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Vuelta desde Dinsides: `?conexion=ok` o `?conexion=error&motivo=…`. Se lee una vez y se limpia la dirección.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get("conexion");
    if (!result) return;
    setReturnNotice(
      result === "ok"
        ? { ok: true }
        : {
            ok: false,
            message: RETURN_MESSAGES[params.get("motivo") ?? ""] ?? RETURN_MESSAGES.dinsides_error,
          },
    );
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const loadConnection = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setConnection(await getDinsidesConnection());
    } catch (err) {
      setError(toDinsidesUiError(err, "No se pudo cargar la conexión con Dinsides."));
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
  const brand = connection?.selectedBrand ?? null;

  useEffect(() => {
    if (!active) {
      setAccount(null);
      return;
    }
    let cancelled = false;
    setAccountError(null);
    Promise.all([getDinsidesAccount(), getDinsidesDistricts()])
      .then(([accountResult, districtResult]) => {
        if (cancelled) return;
        setAccount(accountResult);
        setDistricts(districtResult);
      })
      .catch(
        (err) =>
          !cancelled &&
          setAccountError(
            toDinsidesUiError(err, "No se pudieron cargar los servicios y distritos de Dinsides."),
          ),
      );
    return () => {
      cancelled = true;
    };
  }, [active]);

  const handleConnect = async () => {
    if (busy) return;
    setBusy("connect");
    setError(null);
    try {
      const { authorizeUrl } = await startDinsidesConnect();
      // Lleva a Dinsides: ahí la tienda inicia sesión y da el permiso. Powip nunca ve esa contraseña.
      window.location.assign(authorizeUrl);
    } catch (err) {
      setError(toDinsidesUiError(err, "No se pudo iniciar la conexión con Dinsides."));
      setBusy(null);
    }
  };

  const handleRefresh = async () => {
    if (busy) return;
    setBusy("refresh");
    setError(null);
    try {
      setConnection(await refreshDinsidesConnection());
    } catch (err) {
      setError(toDinsidesUiError(err, "No se pudo actualizar el estado de la cuenta."));
      void loadConnection();
    } finally {
      setBusy(null);
    }
  };

  const handleBrand = async (alias: string) => {
    if (busy || !alias || alias === brand) return;
    setBusy("brand");
    setError(null);
    try {
      setConnection(await selectDinsidesBrand(alias));
    } catch (err) {
      setError(toDinsidesUiError(err, "No se pudo cambiar la marca."));
    } finally {
      setBusy(null);
    }
  };

  const handleDisconnect = async () => {
    if (busy) return;
    setBusy("disconnect");
    setError(null);
    try {
      setConnection(await disconnectDinsides());
      setConfirmDisconnect(false);
      setReturnNotice(null);
    } catch (err) {
      setError(toDinsidesUiError(err, "No se pudo desconectar la cuenta."));
      setConfirmDisconnect(false);
    } finally {
      setBusy(null);
    }
  };

  if (!companyId) return null;

  const connected = connection?.connected === true;
  const writableBrands = (connection?.brands ?? []).filter((item) => item.puede_escribir);
  const brandName = connection?.brands.find((item) => item.alias === brand)?.nombre ?? brand;

  return (
    <main className="flex-1 space-y-6 p-8">
      <div>
        <Link
          href="/configuracion/integraciones"
          className="inline-flex items-center gap-2 text-sm text-primary underline-offset-4 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver a Integraciones
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <div className="flex h-12 items-center justify-center rounded-lg border border-gray-100 bg-white px-2.5 dark:border-slate-300 dark:bg-slate-100">
            {/* eslint-disable-next-line @next/next/no-img-element -- logo estático de partner, mismo patrón que la tarjeta de Integraciones */}
            <img
              src="/integrations/dinsides.svg"
              alt="Logo de Dinsides"
              className="h-8 w-auto object-contain"
            />
          </div>
          <h1 className="text-2xl font-bold dark:text-slate-100">Dinsides</h1>
          {!loading && connection && (
            <>
              {active && <Badge variant="success">Conectada</Badge>}
              {active && connection.mode === "test" && (
                <Badge variant="warning">Modo de prueba</Badge>
              )}
              {!connected && connection.statusReason && (
                <Badge variant="error">Volver a conectar</Badge>
              )}
              {!connected && !connection.statusReason && <Badge variant="tag">Sin conectar</Badge>}
            </>
          )}
        </div>
        <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">
          Conecta la cuenta Dinsides de tu tienda para cotizar envíos, registrarlos (también a
          agencias Shalom), descargar etiquetas y ver el seguimiento desde Powip.
        </p>
      </div>

      {returnNotice?.ok === true && (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          Tu tienda quedó conectada con Dinsides.
        </div>
      )}
      {returnNotice?.ok === false && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
        >
          {returnNotice.message}
        </div>
      )}

      <Card>
        <CardTitle title="Cuenta de Dinsides" />
        {loading ? (
          <div className="h-16 animate-pulse rounded-lg bg-gray-100 dark:bg-slate-700" />
        ) : (
          <div className="space-y-4">
            <ErrorNotice error={error} />

            {connected && connection && (
              <dl
                className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-2"
                data-testid="dins-account"
              >
                <div>
                  <dt className="text-gray-500 dark:text-slate-400">Cliente en Dinsides</dt>
                  <dd className="font-semibold">{connection.clientName ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-gray-500 dark:text-slate-400">Marca con la que registras</dt>
                  <dd>{brandName ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-gray-500 dark:text-slate-400">Servicios habilitados</dt>
                  <dd>{account?.services.map((service) => service.label).join(", ") || "—"}</dd>
                </div>
                <div>
                  <dt className="text-gray-500 dark:text-slate-400">Conectada desde</dt>
                  <dd>{formatDateTime(connection.connectedAt)}</dd>
                </div>
              </dl>
            )}

            {connected && isAdmin && writableBrands.length > 1 && (
              <div className="max-w-sm">
                <Label htmlFor="dins-brand" className="mb-2 block">
                  Marca de Dinsides
                </Label>
                <FieldSelect
                  id="dins-brand"
                  value={brand ?? ""}
                  disabled={busy !== null}
                  onChange={(e) => handleBrand(e.target.value)}
                >
                  {writableBrands.map((item) => (
                    <option key={item.alias} value={item.alias}>
                      {item.nombre ?? item.alias}
                    </option>
                  ))}
                </FieldSelect>
              </div>
            )}

            {connected && writableBrands.length === 0 && (
              <p className="rounded-lg bg-yellow-50 px-4 py-3 text-sm text-yellow-800 dark:bg-yellow-500/10 dark:text-yellow-300">
                Ninguna marca de esta cuenta permite registrar envíos. Pide permiso de escritura en
                Dinsides.
              </p>
            )}
            {!connected && connection?.statusReason && (
              <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
                Dinsides ya no reconoce la conexión de tu tienda ({connection.statusReason}). Vuelve
                a conectar.
              </p>
            )}
            {!connected && !connection?.statusReason && (
              <p className="text-sm text-gray-600 dark:text-slate-300">
                Al pulsar «Conectar con Dinsides» te llevamos a Dinsides. Inicia sesión allí con la
                cuenta de tu tienda y da el permiso. Powip no ve tu contraseña.
              </p>
            )}

            {isAdmin ? (
              <div className="flex flex-wrap gap-3">
                {!connected && (
                  <Button
                    onClick={handleConnect}
                    disabled={busy !== null}
                    data-testid="dins-connect"
                  >
                    {busy === "connect" ? "Abriendo Dinsides…" : "Conectar con Dinsides"}
                  </Button>
                )}
                {connected && (
                  <>
                    <Button variant="outline" onClick={handleRefresh} disabled={busy !== null}>
                      {busy === "refresh" ? "Actualizando…" : "Actualizar estado"}
                    </Button>
                    <Button
                      variant="destructive"
                      onClick={() => setConfirmDisconnect(true)}
                      disabled={busy !== null}
                    >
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
          <ErrorNotice error={accountError} />
          {!account && !accountError && (
            <div className="h-24 animate-pulse rounded-xl bg-gray-100 dark:bg-slate-700" />
          )}
          {account && (
            <>
              <DinsidesQuoteCard account={account} districts={districts} />
              <DinsidesShipmentForm
                key={brand ?? "sin-marca"}
                account={account}
                districts={districts}
                brand={brand}
                onCreated={() => setReloadKey((key) => key + 1)}
              />
            </>
          )}
          <DinsidesShipmentsTable reloadKey={reloadKey} />
        </>
      )}

      <Dialog
        open={confirmDisconnect}
        onOpenChange={(open) => !open && busy !== "disconnect" && setConfirmDisconnect(false)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>¿Desconectar Dinsides?</DialogTitle>
            <DialogDescription>
              Powip dejará de registrar envíos y de recibir avisos de esta cuenta. Los envíos ya
              registrados siguen su curso en Dinsides. Puedes volver a conectar cuando quieras.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmDisconnect(false)}
              disabled={busy === "disconnect"}
            >
              Seguir conectada
            </Button>
            <Button
              variant="destructive"
              onClick={handleDisconnect}
              disabled={busy === "disconnect"}
            >
              {busy === "disconnect" ? "Desconectando…" : "Desconectar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
