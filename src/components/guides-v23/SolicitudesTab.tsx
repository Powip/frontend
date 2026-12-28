"use client";

import { lazy, Suspense, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { dateTimeLabel, soles } from "@/components/liquidaciones-courier/liquidationFormat";
import { PowipPulseLoader } from "@/components/shared/PowipPulseLoader";
import { SOLICITUDES_KEY, useSolicitudes, useSolicitudesResumen } from "@/hooks/useGuiasT4";
import { useInvalidateBusinessData } from "@/hooks/useInvalidateBusinessData";
import { apiErrorMessage } from "@/lib/orderStock";
import { getSolicitudCaptura, resolverSolicitud, type Solicitud, type TipoSolicitud } from "@/services/solicitudesService";
import { NuevaSolicitudDialog } from "./NuevaSolicitudDialog";
import { Chip, Indicadores, Pildora } from "./piezas";
import { DestinoVista } from "./DestinoVista";
import { RetornoRecibidoDialog } from "./RetornoRecibidoDialog";
import { abierta, claveValida, ESTADOS, lugar, puede, resumenSolicitud, TIPOS, TIPOS_ORDEN } from "./solicitudes";

const CustomerServiceModal = lazy(() => import("@/components/modals/CustomerServiceModal"));
type Resolver = (s: Solicitud, cuerpo: Parameters<typeof resolverSolicitud>[1]) => Promise<boolean>;

export function SolicitudesTab() {
  const queryClient = useQueryClient();
  const invalidarPedidos = useInvalidateBusinessData();
  const { data, isError, refetch } = useSolicitudes();
  const { data: resumen } = useSolicitudesResumen();
  const [tipo, setTipo] = useState<TipoSolicitud | "">("");
  const [nueva, setNueva] = useState(false);
  const [ver, setVer] = useState<string | null>(null);
  const [guardando, setGuardando] = useState<string | null>(null);
  const [rechazar, setRechazar] = useState<Solicitud | null>(null);
  const [motivo, setMotivo] = useState("");

  if (isError && !data)
    return (
      <div role="alert" className="flex flex-col items-center gap-3 py-10 text-sm text-muted-foreground">
        No se pudieron cargar las solicitudes.
        <Button variant="outline" size="sm" onClick={() => void refetch()}>Reintentar</Button>
      </div>
    );
  if (!data?.items) return <PowipPulseLoader label="Cargando solicitudes..." />;

  const resolver: Resolver = async (s, cuerpo) => {
    if (guardando) return false;
    setGuardando(s.id);
    try {
      await resolverSolicitud(s.id, cuerpo);
      toast.success("Listo. Ventas ya lo ve en el pedido y en la campana.");
      return true;
    } catch (error) {
      toast.error(apiErrorMessage(error, "No se pudo guardar. Intenta de nuevo."));
      return false;
    } finally {
      setGuardando(null);
      void queryClient.invalidateQueries({ queryKey: [SOLICITUDES_KEY] });
      void queryClient.invalidateQueries({ queryKey: ["courier-liquidations"] });
      void invalidarPedidos();
    }
  };
  const visibles = data.items.filter((s) => !tipo || s.tipo === tipo);
  const abiertas = data.items.filter(abierta);

  return (
    <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5" aria-label="Solicitudes de cambio">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-[1_1_300px]">
          <h2 className="text-xl font-extrabold">Solicitudes de cambio</h2>
          <p className="text-sm text-muted-foreground">
            Ventas elige un pedido y pide el cambio. El administrador lo hace en el courier y lo cierra aquí.
          </p>
        </div>
        <Button onClick={() => setNueva(true)}>＋ Nueva solicitud</Button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Chip activo={!tipo} cantidad={abiertas.length} onClick={() => setTipo("")}>Todas</Chip>
        {TIPOS_ORDEN.map((t) => (
          <Chip key={t} activo={tipo === t} cantidad={abiertas.filter((s) => s.tipo === t).length} onClick={() => setTipo(t)}>{TIPOS[t].titulo}</Chip>
        ))}
      </div>
      <Indicadores
        items={[
          { titulo: "Por revisar", valor: resumen?.porRevisar ?? "—", nota: "los pidió Ventas", rojo: !!resumen?.porRevisar },
          { titulo: "En proceso", valor: resumen?.enProceso ?? "—", nota: "esperando al courier" },
          { titulo: "Destinos por error nuestro", valor: resumen?.destinosNegocioMes ?? "—", nota: "este mes" },
          // El rol Ventas no ve montos del negocio: ms-ventas los manda en null.
          ...(resumen && resumen.costoExtraMes === null ? [] : [{ titulo: "Costo extra", valor: resumen ? soles(resumen.costoExtraMes ?? 0) : "—", nota: "lo asumió el negocio" }]),
        ]}
      />
      <div className="space-y-3.5">
        {visibles.map((s) => (
          <Tarjeta key={s.id} s={s} administra={data.puedeResolver} ocupada={guardando !== null} resolver={resolver}
            onVer={() => setVer(s.orderId)} onRechazar={() => { setMotivo(""); setRechazar(s); }} />
        ))}
        {!visibles.length && <p className="rounded-xl border border-dashed py-9 text-center text-sm text-muted-foreground">No hay solicitudes.</p>}
      </div>

      <Dialog open={!!rechazar} onOpenChange={(o) => !o && setRechazar(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>No procede</DialogTitle>
            <DialogDescription>Ventas verá el motivo y le avisa al cliente.</DialogDescription>
          </DialogHeader>
          <Label htmlFor="solicitud-motivo">Motivo</Label>
          <Textarea id="solicitud-motivo" maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRechazar(null)}>Cancelar</Button>
            <Button
              disabled={!motivo.trim() || guardando !== null}
              onClick={async () => { if (rechazar && (await resolver(rechazar, { accion: "no_procede", respuesta: motivo.trim() }))) setRechazar(null); }}
            >
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {nueva && <NuevaSolicitudDialog onClose={() => setNueva(false)} />}
      {ver && (
        <Suspense fallback={null}>
          <CustomerServiceModal open orderId={ver} onClose={() => setVer(null)} hideCallManagement isOperaciones showTracking />
        </Suspense>
      )}
    </section>
  );
}

function Tarjeta({ s, administra, ocupada, resolver, onVer, onRechazar }: {
  s: Solicitud; administra: boolean; ocupada: boolean; resolver: Resolver; onVer: () => void; onRechazar: () => void;
}) {
  const estado = ESTADOS[s.estado];
  const verCaptura = async () => {
    // La pestaña se abre dentro del clic: si se espera la respuesta, el navegador la bloquea.
    const pestana = window.open("", "_blank");
    if (pestana) pestana.opener = null;
    try {
      const url = await getSolicitudCaptura(s.id);
      if (pestana) pestana.location.href = url;
      else toast.error("Permite las ventanas emergentes para ver la captura.");
    } catch (error) {
      pestana?.close();
      toast.error(apiErrorMessage(error, "No se pudo abrir la captura."));
    }
  };
  return (
    <article className="rounded-xl border px-4 py-4" data-testid={`solicitud-${s.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Pildora tono="morado">{TIPOS[s.tipo].titulo}</Pildora>
        <b>{s.orderNumber}</b>
        <span className="text-sm text-muted-foreground">{[s.cliente, s.courier].filter(Boolean).join(" · ")}</span>
        <span className="flex-1" />
        <Pildora tono={estado.tono}>{estado.titulo}</Pildora>
        <Button size="sm" variant="outline" onClick={onVer} aria-label={`Ver ${s.orderNumber}`}>Ver</Button>
      </div>
      {s.tipo === "destino" ? (
        <div className="my-3 grid gap-2 sm:grid-cols-2">
          <DestinoVista titulo="Va a" destino={s.datos.antes} />
          <DestinoVista nuevo titulo="Debe ir a" destino={s.datos.destino} />
        </div>
      ) : (
        <p className="my-3 text-sm">{resumenSolicitud(s)}</p>
      )}
      <p className="text-sm">
        {s.causa && <b>{s.causa === "negocio" ? "Error nuestro" : "El cliente cambió de opinión"}: </b>}
        {s.motivo}{" "}
        <span className="text-muted-foreground">Pidió: {s.creadoNombre ?? "Ventas"}, {dateTimeLabel(s.createdAt)}</span>
      </p>
      {s.tieneCaptura && <Button size="sm" variant="link" className="h-auto px-0" onClick={() => void verCaptura()}>Ver captura</Button>}
      {!abierta(s) ? (
        <p className="mt-2 text-sm text-muted-foreground">
          {s.estado === "rechazada" ? `Motivo: ${s.respuesta ?? "—"}` : s.respuesta}
          {!!s.costoExtra && ` Costo extra: ${soles(s.costoExtra)}, ${s.causa === "cliente" ? "lo paga el cliente" : "lo asumió el negocio"}.`}
        </p>
      ) : (
        <div className="mt-3 border-t pt-3">
          {administra ? (
            <Acciones s={s} ocupada={ocupada} resolver={resolver} onRechazar={onRechazar} />
          ) : (
            <p className="text-sm text-muted-foreground">
              {s.estado === "revision" ? "Enviado. Lo resuelve el administrador." : "El administrador ya lo pidió al courier."} Te avisamos en la campana.
            </p>
          )}
        </div>
      )}
    </article>
  );
}

function Acciones({ s, ocupada, resolver, onRechazar }: { s: Solicitud; ocupada: boolean; resolver: Resolver; onRechazar: () => void }) {
  const [clave, setClave] = useState("");
  const [costo, setCosto] = useState("");
  const [llegoRetorno, setLlegoRetorno] = useState(false);
  const courier = s.courier ?? "el courier";
  const no = puede(s, "no_procede") && <Button size="sm" variant="ghost" disabled={ocupada} onClick={onRechazar}>No procede</Button>;
  const boton = (accion: Solicitud["acciones"][number], texto: string, principal = true) =>
    puede(s, accion) && (
      <Button size="sm" variant={principal ? "default" : "outline"} disabled={ocupada} onClick={() => void resolver(s, { accion })}>{texto}</Button>
    );
  const con = (nota: string, botones: React.ReactNode) => (
    <>
      <p className="mb-2.5 text-sm">{nota}</p>
      <div className="flex flex-wrap items-end gap-2">{botones}{no}</div>
    </>
  );
  if (puede(s, "agregado"))
    return con(`Agrégalo en ${courier} y confirma aquí. Desde ese momento también lo ve Ventas.`, boton("agregado", `Ya lo agregué en ${courier}`));
  if (puede(s, "clave_cambiada"))
    return (
      <>
        {con(
          "Cámbiala en Shalom Pro y escríbela aquí. Al guardar, queda lista para enviarla al cliente.",
          <>
            <div className="w-44">
              <Label htmlFor={`clave-${s.id}`} className="text-xs">Clave nueva (4 dígitos)</Label>
              <Input id={`clave-${s.id}`} inputMode="numeric" autoComplete="off" maxLength={4} value={clave} onChange={(e) => setClave(e.target.value.replace(/\D/g, ""))} />
            </div>
            <Button size="sm" disabled={ocupada || !claveValida(clave)} onClick={() => void resolver(s, { accion: "clave_cambiada", clave })}>Guardar clave nueva</Button>
          </>,
        )}
        {clave.length === 4 && !claveValida(clave) && <p className="mt-1.5 text-sm text-destructive">4 dígitos sin secuencias ni repetidos.</p>}
      </>
    );
  if (puede(s, "corregir"))
    return con(
      s.conGuia
        ? "Todavía no ingresó a la agencia. Al corregir se guarda el destino nuevo. Después anula el registro y hazlo otra vez desde la guía, sin costo."
        : "Todavía no lo tiene el courier. Al corregir se guarda el destino nuevo en el pedido.",
      boton("corregir", s.conGuia ? "Corregir para registrar de nuevo" : "Corregir destino"),
    );
  if (puede(s, "reenvio")) {
    const monto = /^\d{1,5}([.,]\d{1,2})?$/.test(costo.trim()) ? Number(costo.trim().replace(",", ".")) : null;
    return con(
      `Ya está con ${courier}. Pide el cambio en su web o agencia y marca aquí lo que harán.`,
      <>
        <div className="w-44">
          <Label htmlFor={`costo-${s.id}`} className="text-xs">Costo del reenvío (S/)</Label>
          <Input id={`costo-${s.id}`} inputMode="decimal" autoComplete="off" placeholder="Lo que cobre" value={costo} onChange={(e) => setCosto(e.target.value)} />
        </div>
        <Button size="sm" disabled={ocupada || monto === null} onClick={() => void resolver(s, { accion: "reenvio", costo: monto! })}>Pedí el reenvío</Button>
        {boton("retorno", "Que retorne y sale otra vez", false)}
        {boton("dejar", "El cliente lo recoge ahí", false)}
      </>,
    );
  }
  if (puede(s, "llego"))
    return con(`Reenvío pedido. Cuando llegue a ${lugar(s.datos.destino)}, márcalo aquí.`, boton("llego", "Llegó a la agencia correcta"));
  if (puede(s, "recibido"))
    return (
      <>
        {con(
          "Cuando recibas el paquete, elige si vuelve a salir con el destino correcto o si se anula.",
          <Button size="sm" disabled={ocupada} onClick={() => setLlegoRetorno(true)}>Ya lo recibí</Button>,
        )}
        <RetornoRecibidoDialog
          orderNumber={llegoRetorno ? s.orderNumber : null}
          onClose={() => setLlegoRetorno(false)}
          onAnular={() => void resolver(s, { accion: "recibido", reenviar: false })}
          onReenviar={() => void resolver(s, { accion: "recibido", reenviar: true })}
        />
      </>
    );
  return con("El pedido ya está cerrado.", null);
}
