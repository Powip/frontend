"use client";

import { AlertTriangle, CheckCircle2, FileSignature, Loader2, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { HeaderConfig } from "@/components/header/HeaderConfig";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  PAU_CONSENTIMIENTO_BORRADOR,
  PAU_CONSENTIMIENTO_V1,
  PAU_CONSENTIMIENTO_VERSION,
} from "./consentimientoV1";
import { PAU_NOMBRE, pauEtiqueta, pauExplicacion, pauFecha, pauPuedeApagar, pauPuedeEncender } from "./pauEstado";
import { PauRegistro } from "./PauRegistro";
import {
  apagarPau,
  encenderPau,
  firmarPauConsentimiento,
  getPauEstado,
  type PauAgente,
  type PauEstadoResponse,
  type PauResumen,
  pauSeguridadError,
  revocarPauConsentimiento,
} from "./pauSeguridadService";

function Panel({
  title,
  description,
  aside,
  children,
}: {
  title: string;
  description?: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border bg-card p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {aside}
      </div>
      {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function ConsentimientoTab({ data, onChanged }: { data: PauEstadoResponse; onChanged: () => void }) {
  const firma = data.firma;
  const vigente = !!firma && !firma.revocadoEn;
  const [firmadoPor, setFirmadoPor] = useState("");
  const [documento, setDocumento] = useState("");
  const [acepto, setAcepto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmRevocar, setConfirmRevocar] = useState(false);
  const [error, setError] = useState("");

  const puedeFirmar = acepto && firmadoPor.trim().length >= 3 && documento.trim().length >= 3 && !busy;

  const firmar = async () => {
    setBusy(true);
    setError("");
    try {
      await firmarPauConsentimiento({
        version: PAU_CONSENTIMIENTO_VERSION,
        firmadoPor: firmadoPor.trim(),
        documento: documento.trim(),
      });
      toast.success("Consentimiento guardado. Pau ya puede trabajar en tu empresa.");
      setFirmadoPor("");
      setDocumento("");
      setAcepto(false);
      onChanged();
    } catch (e) {
      setError(pauSeguridadError(e, "No pudimos guardar la firma. Intenta de nuevo."));
    } finally {
      setBusy(false);
    }
  };

  const revocar = async () => {
    setBusy(true);
    try {
      await revocarPauConsentimiento();
      toast.success("Consentimiento revocado. Pau dejó de trabajar en tu empresa.");
      setConfirmRevocar(false);
      onChanged();
    } catch (e) {
      toast.error(pauSeguridadError(e, "No pudimos revocar el consentimiento."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Panel
        title="Consentimiento de datos para Pau"
        description={`Versión ${PAU_CONSENTIMIENTO_VERSION}. Léelo antes de firmar.`}
        aside={PAU_CONSENTIMIENTO_BORRADOR ? <Badge variant="warning">Borrador, sin aprobar</Badge> : undefined}
      >
        {PAU_CONSENTIMIENTO_BORRADOR ? (
          <p
            role="note"
            className="mb-4 flex items-start gap-2 rounded-lg bg-yellow-50 p-3 text-sm text-yellow-800"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            Este texto es un borrador. Powip debe aprobarlo antes de usarlo con empresas reales.
          </p>
        ) : null}
        <div className="max-h-[360px] space-y-4 overflow-y-auto pr-2 text-sm leading-6" data-testid="pau-texto">
          {PAU_CONSENTIMIENTO_V1.map((s) => (
            <div key={s.titulo}>
              <h3 className="font-semibold">{s.titulo}</h3>
              {s.puntos ? (
                <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
                  {s.puntos.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              ) : null}
              {s.parrafos?.map((p) => (
                <p key={p} className="mt-1 text-muted-foreground">
                  {p}
                </p>
              ))}
            </div>
          ))}
        </div>
      </Panel>

      <div className="space-y-6">
        <Panel
          title="Quién firmó y cuándo"
          aside={
            vigente ? (
              <Badge variant="success">Firmado</Badge>
            ) : firma ? (
              <Badge variant="error">Revocado</Badge>
            ) : (
              <Badge variant="warning">Sin firmar</Badge>
            )
          }
        >
          {firma ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm" data-testid="pau-firma">
              <dt className="text-muted-foreground">Firmó</dt>
              <dd className="font-medium">{firma.firmadoPor}</dd>
              <dt className="text-muted-foreground">Fecha</dt>
              <dd>{pauFecha(firma.firmadoEn)}</dd>
              <dt className="text-muted-foreground">Versión</dt>
              <dd>{firma.version}</dd>
              <dt className="text-muted-foreground">Documento</dt>
              <dd className="break-all">{firma.documento}</dd>
              {firma.revocadoEn ? (
                <>
                  <dt className="text-muted-foreground">Revocado</dt>
                  <dd>{pauFecha(firma.revocadoEn)}</dd>
                </>
              ) : null}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">
              Aún nadie firmó. Sin firma, ninguna Pau trabaja en tu empresa.
            </p>
          )}
          {vigente ? (
            <Button variant="outline" className="mt-4" onClick={() => setConfirmRevocar(true)} disabled={busy}>
              Revocar consentimiento
            </Button>
          ) : null}
        </Panel>

        {!vigente ? (
          <Panel title={firma ? "Firmar de nuevo" : "Firmar el consentimiento"} description="Solo el dueño o un administrador puede firmar.">
            <div className="space-y-4">
              <div className="text-sm font-medium">
                <label htmlFor="pau-firmado-por">Nombre y documento de quien firma</label>
                <Input
                  id="pau-firmado-por"
                  className="mt-1"
                  value={firmadoPor}
                  onChange={(e) => setFirmadoPor(e.target.value)}
                  maxLength={160}
                  placeholder="Ej.: Ana Pérez, DNI 12345678"
                />
              </div>
              <div className="text-sm font-medium">
                <label htmlFor="pau-documento">Enlace o código del documento firmado</label>
                <Input
                  id="pau-documento"
                  className="mt-1"
                  value={documento}
                  onChange={(e) => setDocumento(e.target.value)}
                  maxLength={1000}
                  placeholder="Ej.: CONS-2026-001"
                />
              </div>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1 size-4 accent-primary"
                  checked={acepto}
                  onChange={(e) => setAcepto(e.target.checked)}
                />
                Leí el consentimiento y la empresa lo acepta.
              </label>
              {error ? (
                <p role="alert" className="text-sm font-medium text-red-600">
                  {error}
                </p>
              ) : null}
              <Button onClick={firmar} disabled={!puedeFirmar}>
                {busy ? <Loader2 className="animate-spin" /> : <FileSignature />}
                Guardar firma
              </Button>
            </div>
          </Panel>
        ) : null}
      </div>

      <AlertDialog open={confirmRevocar} onOpenChange={setConfirmRevocar}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Revocar el consentimiento?</AlertDialogTitle>
            <AlertDialogDescription>
              Desde este momento ninguna Pau trabaja en tu empresa. Puedes firmar de nuevo cuando quieras.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
            <Button variant="destructive" onClick={revocar} disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : null}
              Sí, revocar
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function AgenteCard({
  resumen,
  onChanged,
}: {
  resumen: PauResumen;
  onChanged: () => void;
}) {
  const etiqueta = pauEtiqueta(resumen.estado);
  const [busy, setBusy] = useState(false);
  const [apagando, setApagando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const encendida = resumen.puedeTrabajar;
  const puedeCambiar = encendida ? pauPuedeApagar(resumen) : pauPuedeEncender(resumen);
  const nombre = PAU_NOMBRE[resumen.agente];

  const encender = async () => {
    setBusy(true);
    try {
      await encenderPau(resumen.agente);
      toast.success(`${nombre} encendida.`);
      onChanged();
    } catch (e) {
      toast.error(pauSeguridadError(e, `No pudimos encender ${nombre}.`));
    } finally {
      setBusy(false);
    }
  };

  const apagar = async () => {
    setBusy(true);
    try {
      await apagarPau(resumen.agente as PauAgente, motivo.trim());
      toast.success(`${nombre} apagada.`);
      setApagando(false);
      setMotivo("");
      onChanged();
    } catch (e) {
      toast.error(pauSeguridadError(e, `No pudimos apagar ${nombre}.`));
    } finally {
      setBusy(false);
    }
  };

  const sinCambio =
    resumen.estado === "sin_consentimiento"
      ? "Primero firma el consentimiento."
      : resumen.estado === "prueba_vencida"
        ? "La prueba terminó."
        : resumen.apagado?.nivel === "global"
          ? "Powip la apagó para todas las empresas."
          : "";

  return (
    <Panel
      title={nombre}
      aside={<Badge variant={etiqueta.tono}>{etiqueta.label}</Badge>}
      description={
        resumen.agente === "interna"
          ? "Consulta tus datos y cambia estados de pedidos con botón de confirmar. No maneja el CRM ni cierra ventas."
          : "Atiende el CRM. Registra una venta solo como excepción, hasta S/ 600."
      }
    >
      <div data-testid={`pau-${resumen.agente}`} className="space-y-4">
        <p className="text-sm">{pauExplicacion(resumen)}</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Plan</dt>
          <dd className="font-medium">{resumen.dePago ? "De pago, sin prueba gratis" : "Prueba gratis de 3 días"}</dd>
          {resumen.prueba ? (
            <>
              <dt className="text-muted-foreground">Prueba desde</dt>
              <dd>{pauFecha(resumen.prueba.inicio)}</dd>
              <dt className="text-muted-foreground">Termina</dt>
              <dd>{pauFecha(resumen.prueba.vence)}</dd>
            </>
          ) : null}
        </dl>
        <div className="flex items-center justify-between gap-4 rounded-xl bg-muted/50 p-3">
          <div className="text-sm">
            <p className="font-medium">{encendida ? "Encendida" : "Apagada"}</p>
            {!puedeCambiar && sinCambio ? <p className="text-xs text-muted-foreground">{sinCambio}</p> : null}
          </div>
          <Switch
            aria-label={`${encendida ? "Apagar" : "Encender"} ${nombre}`}
            checked={encendida}
            disabled={busy || !puedeCambiar}
            onCheckedChange={(on) => (on ? encender() : setApagando(true))}
          />
        </div>
      </div>

      <AlertDialog open={apagando} onOpenChange={(o) => !busy && setApagando(o)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Apagar {nombre}?</AlertDialogTitle>
            <AlertDialogDescription>
              Deja de trabajar en tu empresa hasta que la enciendas. Cuéntanos el motivo; queda en el registro.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            maxLength={500}
            placeholder="Ej.: probando con el equipo"
            aria-label="Motivo"
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
            <Button variant="destructive" onClick={apagar} disabled={busy || motivo.trim().length < 3}>
              {busy ? <Loader2 className="animate-spin" /> : null}
              Apagar
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Panel>
  );
}

function EstadoTab({ data, onChanged }: { data: PauEstadoResponse; onChanged: () => void }) {
  if (!data.leido || data.agentes.length === 0) {
    return (
      <Panel title="No pudimos leer el estado de Pau">
        <p className="text-sm text-muted-foreground">
          Por seguridad, mientras no se pueda leer el estado, las dos Pau quedan apagadas. Recarga la página en un momento.
        </p>
      </Panel>
    );
  }
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {data.agentes.map((a) => (
        <AgenteCard key={a.agente} resumen={a} onChanged={onChanged} />
      ))}
    </div>
  );
}

/**
 * Seguridad de Pau para el dueño o administrador: consentimiento de datos, estado de la Pau principal
 * (prueba de 3 días) y de Pau CRM (de pago), con su interruptor, y el registro de lo que hace.
 */
export function PauSeguridad() {
  const [data, setData] = useState<PauEstadoResponse | null>(null);
  const [loadError, setLoadError] = useState("");
  const [version, setVersion] = useState(0);

  const recargar = useCallback(() => setVersion((v) => v + 1), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: version fuerza la recarga
  useEffect(() => {
    const controller = new AbortController();
    getPauEstado(controller.signal)
      .then((next) => {
        setData(next);
        setLoadError("");
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setLoadError(pauSeguridadError(e, "No pudimos cargar el estado de Pau. Recarga la página."));
      });
    return () => controller.abort();
  }, [version]);

  return (
    <main className="flex-1 p-4 md:p-8">
      <HeaderConfig title="Seguridad de Pau" description="Consentimiento, estado y registro de lo que hace Pau" />
      <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
        {loadError ? (
          <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm font-medium text-red-700">
            {loadError}
          </p>
        ) : !data ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Cargando…
          </div>
        ) : (
          <Tabs defaultValue="consentimiento">
            <TabsList>
              <TabsTrigger value="consentimiento">
                <ShieldCheck className="size-4" /> Consentimiento
              </TabsTrigger>
              <TabsTrigger value="estado">
                <CheckCircle2 className="size-4" /> Estado de Pau
              </TabsTrigger>
              <TabsTrigger value="registro">Registro</TabsTrigger>
            </TabsList>
            <TabsContent value="consentimiento" className="mt-6">
              <ConsentimientoTab data={data} onChanged={recargar} />
            </TabsContent>
            <TabsContent value="estado" className="mt-6">
              <EstadoTab data={data} onChanged={recargar} />
            </TabsContent>
            <TabsContent value="registro" className="mt-6">
              <PauRegistro version={version} />
            </TabsContent>
          </Tabs>
        )}
      </div>
    </main>
  );
}
