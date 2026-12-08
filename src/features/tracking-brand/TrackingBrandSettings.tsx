"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { HeaderConfig } from "@/components/header/HeaderConfig";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { TrackingBrandPreview } from "./TrackingBrandPreview";
import {
  accentWarning,
  domainInputError,
  HEX,
  LOGO_TYPES,
  logoError,
  POWIP_ACCENT,
  TRACKING_ACCENTS,
  type TrackingLook,
  trackingLook,
} from "./trackingBrandLook";
import {
  checkTrackingBrandDomain,
  getTrackingBrand,
  removeTrackingBrandDomain,
  removeTrackingBrandLogo,
  saveTrackingBrandAppearance,
  setTrackingBrandDomain,
  type TrackingBrandView,
  type TrackingDomainStatus,
  trackingBrandError,
  uploadTrackingBrandLogo,
} from "./trackingBrandService";

const STATUS: Record<TrackingDomainStatus, { label: string; className: string }> = {
  PENDING: { label: "Pendiente", className: "bg-amber-100 text-amber-800" },
  CONNECTED: { label: "Conectado", className: "bg-emerald-100 text-emerald-800" },
  ERROR: { label: "Error", className: "bg-red-100 text-red-700" },
};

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
    <section className="rounded-2xl border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {aside}
      </div>
      {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <span id={id} role="alert" className="text-xs font-medium text-red-600">
      {message}
    </span>
  ) : null;
}

function sameLook(a: TrackingLook, b: TrackingLook) {
  return (
    a.theme === b.theme && a.color === b.color && a.displayName.trim() === b.displayName.trim()
  );
}

/**
 * Marca del rastreo. Fase 1: fondo, color, logo y nombre con vista previa. Fase 2: dominio propio
 * (rastreo.<suempresa>.com) con el registro DNS exacto y su estado. No hay cobros.
 */
export function TrackingBrandSettings() {
  const { auth } = useAuth();
  const companyName = auth?.company?.name?.trim() ?? "";
  const [view, setView] = useState<TrackingBrandView | null>(null);
  const [loadError, setLoadError] = useState("");
  const [draft, setDraft] = useState<TrackingLook>(trackingLook(undefined));
  const [busy, setBusy] = useState<"" | "save" | "logo" | "domain" | "check" | "remove">("");
  const [colorError, setColorError] = useState("");
  const [logoProblem, setLogoProblem] = useState("");
  const [domainInput, setDomainInput] = useState("");
  const [domainError, setDomainError] = useState("");

  const apply = (next: TrackingBrandView, resetDraft = false) => {
    setView(next);
    if (resetDraft) setDraft(trackingLook(next.appearance));
  };

  useEffect(() => {
    const controller = new AbortController();
    getTrackingBrand(controller.signal)
      .then((next) => {
        setView(next);
        setDraft(trackingLook(next.appearance));
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setLoadError(
            trackingBrandError(error, "No pudimos cargar la marca del rastreo. Recarga la página."),
          );
      });
    return () => controller.abort();
  }, []);

  const saved = useMemo(() => trackingLook(view?.appearance), [view]);
  const dirty = !!view && !sameLook(draft, saved);
  const warning = accentWarning(draft);

  const save = async () => {
    if (!HEX.test(draft.color)) {
      setColorError("El color debe tener el formato #rrggbb.");
      return;
    }
    setBusy("save");
    try {
      apply(await saveTrackingBrandAppearance(draft), true);
      toast.success("Marca del rastreo guardada");
    } catch (error) {
      toast.error(trackingBrandError(error, "No se pudo guardar la marca. Intenta de nuevo."));
    } finally {
      setBusy("");
    }
  };

  const pickLogo = async (file: File | undefined) => {
    if (!file) return;
    const problem = logoError(file);
    setLogoProblem(problem);
    if (problem) return;
    setBusy("logo");
    try {
      // El logo se guarda al momento; el resto de cambios sin guardar se conserva.
      apply(await uploadTrackingBrandLogo(file));
      toast.success("Logo guardado");
    } catch (error) {
      setLogoProblem(trackingBrandError(error, "No se pudo subir el logo. Intenta de nuevo."));
    } finally {
      setBusy("");
    }
  };

  const dropLogo = async () => {
    setBusy("logo");
    setLogoProblem("");
    try {
      apply(await removeTrackingBrandLogo());
    } catch (error) {
      setLogoProblem(trackingBrandError(error, "No se pudo quitar el logo."));
    } finally {
      setBusy("");
    }
  };

  const connect = async () => {
    const problem = domainInputError(domainInput);
    setDomainError(problem);
    if (problem) return;
    setBusy("domain");
    try {
      apply(await setTrackingBrandDomain(domainInput.trim()));
      setDomainInput("");
    } catch (error) {
      setDomainError(trackingBrandError(error, "No se pudo guardar el dominio. Intenta de nuevo."));
    } finally {
      setBusy("");
    }
  };

  const check = async () => {
    setBusy("check");
    try {
      apply(await checkTrackingBrandDomain());
    } catch (error) {
      toast.error(trackingBrandError(error, "No pudimos revisar el dominio ahora."));
    } finally {
      setBusy("");
    }
  };

  const disconnect = async () => {
    setBusy("remove");
    try {
      apply(await removeTrackingBrandDomain());
      toast.success("Dominio quitado. Tu rastreo sigue en powip.lat.");
    } catch (error) {
      toast.error(trackingBrandError(error, "No se pudo quitar el dominio."));
    } finally {
      setBusy("");
    }
  };

  const disabled = !view || busy !== "";
  const domain = view?.domain ?? null;
  const logoUrl = view?.appearance.logoUrl ?? null;

  return (
    <main className="flex-1 p-4 md:p-8">
      <HeaderConfig
        title="Marca del rastreo"
        description="Cómo ven tus clientes la página de seguimiento de sus pedidos"
      />
      {loadError ? (
        <p
          role="alert"
          className="mx-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {loadError}
        </p>
      ) : !view ? (
        <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
        </div>
      ) : (
        <div className="grid gap-6 p-2 md:p-6">
          <Panel
            title="Diseño"
            description="Solo cambia el aspecto. Los textos de estado, pagos y claves son los mismos para todos."
            aside={
              dirty ? (
                <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
                  ● Cambios sin guardar
                </span>
              ) : null
            }
          >
            <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_320px]">
              <div className="grid content-start gap-5">
                <div className="grid gap-2 text-sm font-medium">
                  <span>Fondo</span>
                  <div className="flex gap-2">
                    {(
                      [
                        ["dark", "Oscuro", "#0f172a"],
                        ["light", "Claro", "#ffffff"],
                      ] as const
                    ).map(([value, label, swatch]) => (
                      <button
                        key={value}
                        type="button"
                        disabled={disabled}
                        aria-pressed={draft.theme === value}
                        onClick={() => setDraft((d) => ({ ...d, theme: value }))}
                        className="flex min-h-11 items-center gap-2 rounded-lg border px-3 aria-pressed:border-primary aria-pressed:bg-primary/5 aria-pressed:font-semibold"
                      >
                        <span
                          aria-hidden="true"
                          className="h-[18px] w-[18px] rounded border"
                          style={{ background: swatch }}
                        />
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid gap-2 text-sm font-medium">
                  <span>Color de tu marca</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {TRACKING_ACCENTS.map((accent) => (
                      <button
                        key={accent.color}
                        type="button"
                        disabled={disabled}
                        aria-label={accent.label}
                        title={accent.label}
                        aria-pressed={draft.color === accent.color}
                        onClick={() => {
                          setColorError("");
                          setDraft((d) => ({ ...d, color: accent.color }));
                        }}
                        className="h-[34px] w-[34px] rounded-full border-2 border-white shadow-[0_0_0_1px_var(--border)] aria-pressed:shadow-[0_0_0_2px_var(--foreground)]"
                        style={{ background: accent.color }}
                      />
                    ))}
                    <label
                      title="Otro color"
                      className="relative grid h-[34px] w-[34px] cursor-pointer place-items-center overflow-hidden rounded-full border-2 border-white font-bold text-white shadow-[0_0_0_1px_var(--border)]"
                      style={{
                        background:
                          "conic-gradient(#e11d48,#f97316,#16a34a,#0ea5e9,#4c2fb5,#e11d48)",
                      }}
                    >
                      +
                      <input
                        type="color"
                        aria-label="Otro color"
                        disabled={disabled}
                        value={HEX.test(draft.color) ? draft.color : POWIP_ACCENT}
                        onChange={(event) => {
                          setColorError("");
                          setDraft((d) => ({ ...d, color: event.target.value.toLowerCase() }));
                        }}
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      />
                    </label>
                    <span className="font-mono text-xs text-muted-foreground">{draft.color}</span>
                  </div>
                  <FieldError id="tracking-color-error" message={colorError} />
                  {warning ? (
                    <p role="status" className="text-xs font-normal text-amber-700">
                      {warning}
                    </p>
                  ) : null}
                </div>
                <div className="grid gap-2 text-sm font-medium">
                  <span>Logo</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex min-h-10 cursor-pointer items-center rounded-md border px-3 text-sm">
                      {busy === "logo" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : "⬆ "}
                      {logoUrl ? "Cambiar logo" : "Subir logo"}
                      <input
                        type="file"
                        hidden
                        aria-label="Subir logo"
                        aria-describedby="tracking-logo-help"
                        accept={LOGO_TYPES.join(",")}
                        disabled={disabled}
                        onChange={(event) => {
                          void pickLogo(event.target.files?.[0]);
                          event.target.value = "";
                        }}
                      />
                    </label>
                    {logoUrl ? (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={disabled}
                        onClick={() => void dropLogo()}
                      >
                        Quitar logo
                      </Button>
                    ) : null}
                  </div>
                  <span
                    id="tracking-logo-help"
                    className="text-xs font-normal text-muted-foreground"
                  >
                    Cuadrado, PNG, JPG, WebP o SVG, hasta 2 MB. Se guarda al subirlo. Sin logo se
                    usan tus iniciales.
                  </span>
                  <FieldError id="tracking-logo-error" message={logoProblem} />
                </div>
                <div className="grid gap-2 text-sm font-medium">
                  <label htmlFor="tracking-display-name">Nombre que ve el cliente</label>
                  <Input
                    id="tracking-display-name"
                    value={draft.displayName}
                    placeholder={companyName || "Nombre de tu tienda"}
                    maxLength={80}
                    disabled={disabled}
                    onChange={(event) =>
                      setDraft((d) => ({ ...d, displayName: event.target.value }))
                    }
                  />
                  <span className="text-xs font-normal text-muted-foreground">
                    Vacío = el nombre de tu empresa.
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" disabled={disabled || !dirty} onClick={() => void save()}>
                    {busy === "save" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Guardar diseño
                  </Button>
                  {dirty ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={disabled}
                      onClick={() => setDraft(saved)}
                    >
                      Descartar cambios
                    </Button>
                  ) : null}
                </div>
              </div>
              <div className="grid content-start gap-2">
                <span className="text-sm font-medium">Vista previa</span>
                <TrackingBrandPreview look={draft} logoUrl={logoUrl} fallbackName={companyName} />
                <span className="text-xs text-muted-foreground">Ejemplo con datos ficticios.</span>
              </div>
            </div>
          </Panel>

          <Panel
            title="Dominio propio"
            description="Tus clientes verán el rastreo en tu propia dirección, por ejemplo rastreo.tutienda.com."
            aside={
              domain ? (
                <span
                  role="status"
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS[domain.status].className}`}
                >
                  {STATUS[domain.status].label}
                </span>
              ) : null
            }
          >
            {view.domainMode === "simulado" ? (
              <p className="mb-4 rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                Modo de prueba: no se conecta a ningún hosting real. El estado se simula.
              </p>
            ) : null}
            {!domain && view.domainMode === "apagado" ? (
              <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
                Muy pronto. Todavía no puedes conectar tu propio dominio. Mientras tanto, tus clientes
                ven el rastreo con tu marca en powip.lat.
              </p>
            ) : !domain ? (
              <div className="grid max-w-xl gap-2 text-sm font-medium">
                <label htmlFor="tracking-domain">Dirección que quieres usar</label>
                <div className="flex flex-wrap gap-2">
                  <Input
                    id="tracking-domain"
                    className="min-w-0 flex-1"
                    value={domainInput}
                    placeholder="rastreo.tutienda.com"
                    disabled={disabled}
                    aria-invalid={domainError ? true : undefined}
                    aria-describedby={domainError ? "tracking-domain-error" : undefined}
                    onChange={(event) => {
                      setDomainError("");
                      setDomainInput(event.target.value);
                    }}
                  />
                  <Button type="button" disabled={disabled} onClick={() => void connect()}>
                    {busy === "domain" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Conectar dominio
                  </Button>
                </div>
                <FieldError id="tracking-domain-error" message={domainError} />
                <span className="text-xs font-normal text-muted-foreground">
                  Usa un subdominio de la web de tu empresa. Mientras no esté conectado, el rastreo
                  sigue en powip.lat.
                </span>
              </div>
            ) : (
              <div className="grid gap-4">
                <div>
                  <p className="font-mono text-sm font-semibold">{domain.name}</p>
                  {domain.message ? (
                    <p className="mt-1 text-sm text-muted-foreground">{domain.message}</p>
                  ) : null}
                  {domain.status === "CONNECTED" ? (
                    <p className="mt-1 text-sm text-emerald-700">
                      Listo. Tus clientes ya pueden ver su pedido en https://{domain.name}/rastreo/…
                    </p>
                  ) : null}
                </div>
                {domain.status !== "CONNECTED" ? (
                  <div className="grid gap-2">
                    <p className="text-sm">
                      <strong>Paso a paso:</strong> entra al panel donde compraste tu dominio
                      (GoDaddy, Namecheap, Cloudflare, Punto.pe…), busca «DNS» y crea{" "}
                      {domain.verification.length > 0 ? "estos registros" : "este registro"}. Luego
                      vuelve y pulsa «Revisar ahora».
                    </p>
                    {domain.record || domain.verification.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[480px] text-left text-sm">
                          <thead className="text-xs text-muted-foreground">
                            <tr>
                              <th className="py-2 pr-4 font-medium">Tipo</th>
                              <th className="py-2 pr-4 font-medium">Nombre</th>
                              <th className="py-2 font-medium">Valor</th>
                            </tr>
                          </thead>
                          <tbody className="font-mono">
                            {domain.record ? (
                              <tr className="border-t">
                                <td className="py-2 pr-4">{domain.record.type}</td>
                                <td className="py-2 pr-4">{domain.record.name}</td>
                                <td className="break-all py-2">{domain.record.value}</td>
                              </tr>
                            ) : null}
                            {domain.verification.map((item) => (
                              <tr
                                key={`${item.type}-${item.domain}-${item.value}`}
                                className="border-t"
                              >
                                <td className="py-2 pr-4">{item.type}</td>
                                <td className="py-2 pr-4">{item.domain}</td>
                                <td className="break-all py-2">{item.value}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        Aún no tenemos el registro. Pulsa «Revisar ahora» en unos minutos.
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      El cambio puede tardar de minutos a horas según tu proveedor. El candado
                      (https) se activa solo.
                    </p>
                  </div>
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={disabled}
                    onClick={() => void check()}
                  >
                    {busy === "check" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Revisar ahora
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={disabled}
                    onClick={() => void disconnect()}
                  >
                    {busy === "remove" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Quitar dominio
                  </Button>
                  {domain.checkedAt ? (
                    <span className="text-xs text-muted-foreground">
                      Última revisión: {new Date(domain.checkedAt).toLocaleString("es-PE")}
                    </span>
                  ) : null}
                </div>
              </div>
            )}
          </Panel>
        </div>
      )}
    </main>
  );
}
