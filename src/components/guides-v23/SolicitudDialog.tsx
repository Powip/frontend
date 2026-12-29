"use client";

import { type ReactNode, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ShippingKeyPadlock } from "@/components/couriers/ShippingKeyPadlock";
import { dateTimeLabel, soles } from "@/components/liquidaciones-courier/liquidationFormat";
import { isCompleteQuotationLocation, quotationLocation } from "@/components/quotations/quotationLocations";
import { SHALOM_STATUS_LABELS } from "@/components/tracking/CourierStatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SOLICITUDES_KEY, useSolicitudes } from "@/hooks/useGuiasT4";
import { apiErrorMessage } from "@/lib/orderStock";
import {
  type DestinoSolicitud, getSolicitudCaptura, getSolicitudClaves, getSolicitudContexto, type MetodoDestino, type ResolverSolicitud, type Solicitud,
} from "@/services/solicitudesService";
import { type AgenciaElegida, AgenciaShalomCorrecta, SIN_AGENCIA } from "./AgenciaShalomCorrecta";
import { DestinoVista } from "./DestinoVista";
import { Opcion, Pildora } from "./piezas";
import { RetornoRecibidoDialog } from "./RetornoRecibidoDialog";
import {
  abierta, accionHecha, codigoValido, courierDeAgencias, ESTADOS, leerCosto, lugar, mensajeCambio, METODOS, puede, revisarClaveNueva, TIPOS, trackingValido,
} from "./solicitudes";
import { useResolverSolicitud } from "./useResolverSolicitud";

const nota = "rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200";
const info = "rounded-lg bg-muted/60 px-4 py-3 text-sm";

export async function abrirCaptura(id: string) {
  // La pestaña se abre dentro del clic: si se espera la respuesta, el navegador la bloquea.
  const pestana = window.open("", "_blank");
  if (pestana) pestana.opener = null;
  try {
    const url = await getSolicitudCaptura(id);
    if (pestana) pestana.location.href = url;
    else toast.error("Permite las ventanas emergentes para ver la captura.");
  } catch (error) {
    pestana?.close();
    toast.error(apiErrorMessage(error, "No se pudo abrir la captura."));
  }
}

function Filas({ filas }: { filas: Array<[string, ReactNode] | false | null | undefined | ""> }) {
  return (
    <dl className="divide-y rounded-lg border text-sm">
      {filas.filter((f): f is [string, ReactNode] => !!f).map(([titulo, valor]) => (
        <div key={titulo} className="flex flex-wrap justify-between gap-x-4 gap-y-1 px-4 py-2">
          <dt className="text-muted-foreground">{titulo}</dt>
          <dd className="min-w-0 break-words text-right font-semibold">{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

/** FEAT-44 T1 — una solicitud: el administrador la resuelve; ya cerrada, muestra qué cambió y el mensaje para el cliente. */
export function SolicitudDialog({ id, orderId, claveNueva, onClose }: {
  id: string;
  orderId: string;
  /** La clave que se acaba de registrar, si el cliente ya no debe nada: va directo en el mensaje. */
  claveNueva?: string | null;
  onClose: () => void;
}) {
  const { data, isError, isFetching, refetch } = useSolicitudes(orderId);
  const [clave, setClave] = useState<string | null>(claveNueva ?? null);
  const s = data?.items?.find((i) => i.id === id);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        {!s ? (
          <>
            <DialogHeader>
              <DialogTitle>Solicitud</DialogTitle>
              <DialogDescription>{isFetching ? "Leyendo la solicitud..." : isError ? "No se pudo leer la solicitud." : "No se encontró la solicitud."}</DialogDescription>
            </DialogHeader>
            {!isFetching && <Button variant="outline" onClick={() => void refetch()}>Reintentar</Button>}
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex flex-wrap items-center gap-2 pr-6">
                {TIPOS[s.tipo].titulo} <Pildora tono={ESTADOS[s.estado].tono}>{ESTADOS[s.estado].titulo}</Pildora>
              </DialogTitle>
              <DialogDescription>{[s.orderNumber, s.cliente, s.courier].filter(Boolean).join(" · ")}</DialogDescription>
            </DialogHeader>
            <Datos s={s} administra={data!.puedeResolver} />
            {!abierta(s) ? (
              <Cerrada s={s} administra={data!.puedeResolver} clave={clave} setClave={setClave} />
            ) : data!.puedeResolver ? (
              <Resolver key={`${s.id}-${s.estado}`} s={s} onClose={onClose} onClave={setClave} />
            ) : (
              <p className={info}>Lo resuelve el administrador. Te avisamos en la campana.</p>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Datos({ s, administra }: { s: Solicitud; administra: boolean }) {
  const [clave, setClave] = useState<string | null>(null);
  const c = s.datos.contacto;
  return (
    <Filas
      filas={[
        ["Pidió", `${s.creadoNombre ?? "Ventas"}, ${dateTimeLabel(s.createdAt)}`],
        s.motivo && ["Caso", s.motivo],
        s.tieneCaptura && ["Captura", <Button key="c" size="sm" variant="link" className="h-auto p-0" onClick={() => void abrirCaptura(s.id)}>Ver captura</Button>],
        s.causa && ["Qué pasó", s.causa === "negocio" ? "Error nuestro" : "El cliente cambió de opinión"],
        c && ["También recoge", c.nombre],
        c && ["DNI", c.dni],
        c?.telefono && ["Teléfono", c.telefono],
        s.tipo === "clave" && s.datos.problema && ["Problema", s.datos.problema === "bloqueada" ? "Clave bloqueada" : "Clave errada"],
        s.tipo === "clave" && s.tracking && ["Nro tracking", s.tracking],
        s.tipo === "clave" && s.codigo && ["Código", s.codigo],
        s.tipo === "clave" && administra && abierta(s) && ["Clave actual en el pedido",
          clave ?? <ShippingKeyPadlock key="k" orderId={s.orderId} orderNumber={s.orderNumber} onRevealed={setClave} />],
      ]}
    />
  );
}

function Resolver({ s, onClose, onClave }: { s: Solicitud; onClose: () => void; onClave: (clave: string | null) => void }) {
  const { resolver, guardando } = useResolverSolicitud();
  const deShalom = s.tipo === "destino" && !!s.tracking && courierDeAgencias(s.courier) === "shalom" && puede(s, "reenviado");
  const eligeMetodo = s.tipo === "destino" && (puede(s, "reenviado") || puede(s, "recibido"));
  const [metodo, setMetodo] = useState<MetodoDestino>(s.estado === "retorno" ? "retorna" : s.avance?.metodo ?? "reenvia");
  const [hecho, setHecho] = useState(false);
  const [costo, setCosto] = useState(s.costoExtra ? String(s.costoExtra) : "");
  const [tracking, setTracking] = useState(s.avance?.tracking ?? "");
  const [codigo, setCodigo] = useState(s.avance?.codigo ?? "");
  const [clave, setClave] = useState("");
  const [mismos, setMismos] = useState(false);
  const [rechaza, setRechaza] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [recibir, setRecibir] = useState(false);
  const pedida = s.datos.destino;
  // Reabierta, se puede volver a la agencia de antes.
  const errada = s.reabierta ? null : s.datos.antes?.agencyId;
  const [otra, setOtra] = useState(deShalom && !pedida?.agencyId);
  const [zona, setZona] = useState(() => quotationLocation(pedida));
  const [agencia, setAgencia] = useState<AgenciaElegida>(SIN_AGENCIA);

  const accion = accionHecha(s, metodo);
  const conGuiaNueva = deShalom && metodo === "reenvia";
  const monto = leerCosto(costo);
  const destino: DestinoSolicitud | undefined = otra && agencia.id ? { ...zona, agency: agencia.nombre, agencyId: agencia.id, courier: "shalom" } : undefined;
  const claveGuardada = !!s.avance?.tieneClave;
  const falta =
    monto === null ? "El costo solo lleva números."
    : otra && metodo !== "recoge" && (!agencia.id || !isCompleteQuotationLocation(zona)) && (hecho || !!agencia.id) ? "Elige la agencia correcta."
    : !hecho ? (clave && revisarClaveNueva(clave)) || ""
    : !accion ? "El pedido ya no está en ese punto."
    : s.tipo === "clave" ? (claveGuardada && !clave ? "" : revisarClaveNueva(clave))
    : !conGuiaNueva || mismos ? ""
    : !trackingValido(tracking) ? "Falta el Nro tracking nuevo (8 dígitos o más)."
    : !codigoValido(codigo) ? "Falta el código nuevo (4 letras o números)."
    : claveGuardada && !clave ? "" : revisarClaveNueva(clave);

  // Con «Todavía no» también se manda vacío: así se puede borrar lo guardado.
  const envio = conGuiaNueva ? { ...(tracking || !hecho ? { tracking } : {}), ...(codigo || !hecho ? { codigo } : {}), ...(mismos ? { mismos } : {}) } : {};
  const comunes: Omit<ResolverSolicitud, "accion"> = {
    ...(s.tipo === "destino" && monto != null && metodo !== "recoge" && eligeMetodo ? { costo: monto } : {}),
    ...(destino && metodo !== "recoge" ? { destino } : {}),
    ...envio,
    ...(clave && (s.tipo === "clave" || conGuiaNueva) ? { clave } : {}),
  };
  const guardar = async () => {
    if (falta) return;
    if (!hecho) {
      if (await resolver(s.id, { accion: "guardar", ...(eligeMetodo ? { metodo } : {}), ...comunes })) onClose();
      return;
    }
    if (metodo === "retorna" && s.tipo === "destino") return setRecibir(true);
    const r = await resolver(s.id, { accion: accion!, ...comunes });
    if (r) onClave(r.sinDeuda && clave ? clave : null);
  };
  /** El retorno se cierra en dos pasos: si todavía no estaba marcado, primero queda pedido y después recibido. */
  const recibido = async (reenviar: boolean) => {
    if (!puede(s, "recibido") && !(await resolver(s.id, { accion: "guardar", metodo: "retorna", ...comunes }))) return;
    await resolver(s.id, { accion: "recibido", reenviar, ...comunes });
  };

  if (rechaza)
    return (
      <div className="space-y-3">
        <div className="space-y-1">
          <Label htmlFor="res-motivo">Motivo por el que no procede</Label>
          <Textarea id="res-motivo" maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          <p className="text-xs text-muted-foreground">Ventas verá el motivo y le avisa al cliente.</p>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setRechaza(false)}>Volver</Button>
          <Button disabled={!motivo.trim() || guardando} onClick={() => void resolver(s.id, { accion: "no_procede", respuesta: motivo.trim() })}>Guardar</Button>
        </div>
      </div>
    );

  const campo = (id: string, etiqueta: string, valor: string, cambiar: (v: string) => void, extra: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-1">
      <Label htmlFor={id}>{etiqueta}</Label>
      <Input id={id} autoComplete="off" value={valor} onChange={(e) => cambiar(e.target.value)} {...extra} />
    </div>
  );
  const soloDigitos = (v: string) => v.replace(/\D/g, "");
  const campoClave = campo("res-clave", "Clave nueva (4 dígitos)", clave, (v) => { setClave(soloDigitos(v)); setMismos(false); },
    { inputMode: "numeric", maxLength: 4, placeholder: claveGuardada ? "Ya guardada" : undefined });
  return (
    <div className="space-y-4">
      {s.tipo === "destino" && (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <DestinoVista titulo={deShalom ? "Agencia errada" : "Va a"} destino={s.datos.antes} />
              {s.tracking && (
                <p className="px-1 text-xs text-muted-foreground">
                  {[`Guía ${s.tracking}`, s.codigo && `código ${s.codigo}`, s.shalomStatus && (SHALOM_STATUS_LABELS[s.shalomStatus] ?? s.shalomStatus)].filter(Boolean).join(" · ")}
                </p>
              )}
            </div>
            <DestinoVista nuevo titulo={deShalom ? "Agencia correcta" : "Debe ir a"} destino={destino ?? pedida} />
          </div>
          {deShalom && metodo !== "recoge" && !otra && (
            <Button type="button" size="sm" variant="link" className="h-auto p-0" onClick={() => setOtra(true)}>Elegir otra agencia</Button>
          )}
          {deShalom && metodo !== "recoge" && otra && (
            <div className="space-y-3">
              <AgenciaShalomCorrecta zona={zona} elegida={agencia} excluir={errada} onZona={setZona} onElegir={(a, z) => { setAgencia(a); setZona(z); }} />
              {!!pedida?.agencyId && (
                <Button type="button" size="sm" variant="link" className="h-auto p-0" onClick={() => { setOtra(false); setAgencia(SIN_AGENCIA); }}>Dejar la que pidió Ventas</Button>
              )}
            </div>
          )}
          {eligeMetodo && (
            <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
              <div className="space-y-1">
                <Label htmlFor="res-metodo">Cómo se corrige{deShalom ? " en Shalom" : ""}</Label>
                <select id="res-metodo" value={metodo} onChange={(e) => setMetodo(e.target.value as MetodoDestino)}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
                  {(Object.keys(METODOS) as MetodoDestino[]).map((m) => <option key={m} value={m}>{m === "reenvia" && deShalom ? "Shalom lo reenvía a la correcta" : METODOS[m]}</option>)}
                </select>
              </div>
              {metodo !== "recoge" && campo("res-costo", "Costo extra (S/)", costo, setCosto, { inputMode: "decimal", placeholder: "0.00" })}
            </div>
          )}
          {conGuiaNueva && (
            <div className="space-y-3 rounded-lg border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b className="text-sm">Datos nuevos del envío</b>
                <Button type="button" size="sm" variant="outline"
                  onClick={() => { setTracking(s.tracking ?? ""); setCodigo((s.codigo ?? "").toUpperCase()); setClave(""); setMismos(true); }}>
                  Shalom mantuvo los mismos
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {campo("res-tracking", "Nro tracking", tracking, (v) => { setTracking(soloDigitos(v)); setMismos(false); }, { inputMode: "numeric", maxLength: 20, placeholder: s.tracking ?? undefined })}
                {campo("res-codigo", "Código", codigo, (v) => { setCodigo(v.toUpperCase().replace(/[^A-Z0-9]/g, "")); setMismos(false); }, { maxLength: 4, placeholder: s.codigo ?? undefined })}
                {campoClave}
              </div>
              <p className="text-xs text-muted-foreground">
                {mismos ? "Se conserva la clave que ya tiene el pedido." : "Reemplazan a los anteriores en el pedido, el rastreo y el link del cliente."}
              </p>
            </div>
          )}
          <p className={info}>
            {metodo === "retorna" && eligeMetodo ? "Márcalo como hecho cuando recibas el paquete. El pedido vuelve a prepararse con el destino correcto y saca guía y clave nuevas al registrarlo."
              : metodo === "recoge" && eligeMetodo ? "No cambia tracking, código ni clave."
              : puede(s, "corregir") && s.conGuia && courierDeAgencias(s.courier) === "shalom" ? "Todavía no ingresó a la agencia. Al marcarlo como hecho se guarda el destino nuevo. Después anula el registro y hazlo otra vez desde la guía, sin costo."
              : `Al marcarlo como hecho, el pedido queda con destino ${lugar(destino ?? pedida)}.`}
          </p>
        </>
      )}
      {s.tipo === "contacto" && (
        <p className={info}>{s.tracking ? `Agrégalo en ${courierDeAgencias(s.courier) === "shalom" ? "Shalom Pro" : s.courier ?? "el courier"} y márcalo aquí.` : "Al marcarlo como hecho, aparece en el link del repartidor."}</p>
      )}
      {s.tipo === "clave" && (
        <div className="space-y-3">
          <p className={info}>Cambia la clave de la guía <b>{s.tracking}</b> en Shalom Pro y registra aquí la nueva.</p>
          <div className="max-w-xs">{campoClave}</div>
        </div>
      )}
      <div>
        <p className="mb-2 text-sm font-semibold">¿Ya se hizo el cambio?</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Opcion activa={!hecho} titulo="Todavía no" nota="Sigue en la cola de Solicitudes" onClick={() => setHecho(false)} />
          <Opcion activa={hecho} titulo="Ya se hizo" nota="Sale de la cola y pasa a Hechas" onClick={() => setHecho(true)} />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {puede(s, "no_procede") && <Button variant="ghost" className="mr-auto text-destructive" disabled={guardando} onClick={() => setRechaza(true)}>No procede</Button>}
        {falta && <span role="status" className="text-sm text-amber-700 dark:text-amber-300">{falta}</span>}
        <Button disabled={!!falta || guardando || (!hecho && !puede(s, "guardar"))} onClick={() => void guardar()}>
          {guardando ? "Guardando..." : hecho ? "Guardar y confirmar el cambio" : "Guardar"}
        </Button>
      </div>
      <RetornoRecibidoDialog
        orderNumber={recibir ? s.orderNumber : null}
        onClose={() => setRecibir(false)}
        onAnular={() => void recibido(false)}
        onReenviar={() => void recibido(true)}
      />
    </div>
  );
}

const CONFIRMADO: Record<Solicitud["tipo"], [string, string]> = {
  clave: ["Cambio de clave confirmado", "El pedido ya tiene la clave nueva."],
  destino: ["Cambio de destino confirmado", "El pedido ya tiene los datos nuevos."],
  contacto: ["Segundo contacto confirmado", "El pedido ya tiene el segundo contacto."],
};

function Cerrada({ s, administra, clave, setClave }: { s: Solicitud; administra: boolean; clave: string | null; setClave: (c: string | null) => void }) {
  const { resolver, guardando } = useResolverSolicitud();
  const [claves, setClaves] = useState<{ antes: string | null; ahora: string | null } | null>(null);
  const [abriendo, setAbriendo] = useState(false);
  const hecha = s.estado === "resuelta";
  const cambio = hecha ? s.cambio : null;
  // «El cliente lo recoge ahí»: el pedido se queda como estaba.
  const sinCambios = s.tipo === "destino" && !cambio && !!s.respuesta?.startsWith("Sin cambios");
  const conMensaje = administra && !!cambio?.ahora.tracking && courierDeAgencias(s.courier) === "shalom";
  const { data: ctx } = useQuery({
    queryKey: [SOLICITUDES_KEY, "contexto", s.orderId],
    queryFn: ({ signal }) => getSolicitudContexto(s.orderId, signal),
    enabled: conMensaje,
    retry: false,
    staleTime: 0,
  });
  const verClaves = async () => {
    setAbriendo(true);
    try {
      const r = await getSolicitudClaves(s.id);
      setClaves(r);
      setClave(r.sinDeuda ? r.ahora : null);
    } catch (error) {
      toast.error(apiErrorMessage(error, "No se pudieron abrir las claves."));
    } finally {
      setAbriendo(false);
    }
  };
  const saldo = ctx?.saldo ?? 0;
  const debe = saldo > 0;
  // Sin deuda pero con la clave todavía cerrada, el mensaje quedaría incompleto: primero hay que abrirla.
  const mensaje = conMensaje && ctx && (clave || debe || claves) ? mensajeCambio(s, debe ? null : clave, debe ? soles(saldo) : null) : null;
  const tapada = (tiene: boolean, valor?: string | null) => (!tiene ? "—" : claves ? valor ?? "—" : "••••");
  const filas: Array<[string, ReactNode, ReactNode]> = cambio
    ? [
        ...(s.tipo === "destino" ? ([["Destino", cambio.antes.agencia ?? lugar(s.datos.antes), cambio.ahora.agencia ?? lugar(s.datos.destino)]] as Array<[string, ReactNode, ReactNode]>) : []),
        ["Nro tracking", cambio.antes.tracking ?? "—", cambio.ahora.tracking ?? "—"],
        ["Código", cambio.antes.codigo ?? "—", cambio.ahora.codigo ?? "—"],
        ["Clave", tapada(cambio.antes.tieneClave, claves?.antes), tapada(cambio.ahora.tieneClave, claves?.ahora)],
      ]
    : [];
  return (
    <div className="space-y-4">
      {hecha && (
        <div role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm dark:border-emerald-500/30 dark:bg-emerald-500/10">
          <b>✓ {sinCambios ? "Resuelto sin cambios" : CONFIRMADO[s.tipo][0]}</b>
          <p>{cambio || s.tipo !== "destino" ? CONFIRMADO[s.tipo][1] : s.respuesta}</p>
          <p className="text-muted-foreground">Lo confirmó {s.resueltoNombre ?? "el administrador"}, {dateTimeLabel(s.resueltoEn)}</p>
        </div>
      )}
      {filas.length > 0 && (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-left"><tr><th className="px-4 py-2" /><th className="px-4 py-2">Antes</th><th className="px-4 py-2">Ahora</th></tr></thead>
            <tbody>
              {filas.map(([titulo, antes, ahora]) => (
                <tr key={titulo} className="border-t"><th scope="row" className="px-4 py-2 text-left font-normal text-muted-foreground">{titulo}</th><td className="px-4 py-2">{antes}</td><td className="px-4 py-2 font-semibold">{ahora}</td></tr>
              ))}
            </tbody>
          </table>
          {(cambio!.antes.tieneClave || cambio!.ahora.tieneClave) && !claves && (
            <div className="flex flex-wrap items-center gap-2 border-t px-4 py-2 text-xs text-muted-foreground">
              <Button size="sm" variant="outline" disabled={abriendo} onClick={() => void verClaves()}>Ver claves</Button>
              Si no eres el dueño, queda registrado que las abriste.
            </div>
          )}
        </div>
      )}
      {!cambio && s.tipo === "destino" && <Filas filas={[["Era", lugar(s.datos.antes)], hecha && ["Pedido", lugar(s.datos.destino)]]} />}
      <Filas
        filas={[
          s.respuesta && [s.estado === "rechazada" ? "Motivo" : "Respuesta", s.respuesta],
          !!s.costoExtra && ["Costo extra", `${soles(s.costoExtra)}, ${s.causa === "cliente" ? "cliente" : "negocio"}`],
        ]}
      />
      {conMensaje && ctx && (
        <div className="space-y-2">
          <p className="text-sm font-semibold">Mensaje para el cliente</p>
          {mensaje ? (
            <>
              <p className={info}>{mensaje}</p>
              {debe && <p className={nota}>Debe {soles(saldo)}. La clave no se le envía hasta que pague.</p>}
              <Button size="sm" variant="outline"
                onClick={() => navigator.clipboard.writeText(mensaje).then(() => toast.success("Mensaje copiado."), () => toast.error("No se pudo copiar."))}>
                Copiar mensaje
              </Button>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Toca «Ver claves» para armar el mensaje con la clave nueva.</p>
          )}
        </div>
      )}
      {administra && puede(s, "reabrir") && (
        <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-sm text-muted-foreground">
          ¿Se marcó por error?
          <Button size="sm" variant="link" className="h-auto p-0" disabled={guardando} onClick={() => void resolver(s.id, { accion: "reabrir" })}>Volver a la cola</Button>
        </div>
      )}
    </div>
  );
}
