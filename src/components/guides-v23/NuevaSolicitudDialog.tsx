"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { quotationLocation, isCompleteQuotationLocation } from "@/components/quotations/quotationLocations";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { soles } from "@/components/liquidaciones-courier/liquidationFormat";
import { SHALOM_STATUS_LABELS } from "@/components/tracking/CourierStatusBadge";
import { useAuth } from "@/contexts/AuthContext";
import { useBusinessScope } from "@/contexts/BusinessScopeContext";
import { SOLICITUDES_KEY, useSolicitudes } from "@/hooks/useGuiasT4";
import { useInvalidateBusinessData } from "@/hooks/useInvalidateBusinessData";
import { apiErrorMessage } from "@/lib/orderStock";
import { getBusinessSalesPage } from "@/services/businessSalesService";
import {
  type CausaSolicitud, crearSolicitud, type DestinoSolicitud, getSolicitudContexto, type ProblemaClave, type SolicitudContexto, subirSolicitudCaptura, type TipoSolicitud,
} from "@/services/solicitudesService";
import { getStatusLabel } from "@/utils/domain/orders-status-flow";
import { getGoogleMapsUrl } from "@/components/shared/MapsLink";
import { extractLatLngFromGoogleMapsUrl } from "@/lib/googleMapsCoords";
import { CambioDialog } from "./CambioDialog";
import { accionCambio } from "./cambios";
import { AgenciaOlvaField } from "./AgenciaOlvaField";
import { ShippingKeyPadlock } from "@/components/couriers/ShippingKeyPadlock";
import { type AgenciaElegida, AgenciaShalomCorrecta, SIN_AGENCIA } from "./AgenciaShalomCorrecta";
import { DestinoVista } from "./DestinoVista";
import { Opcion } from "./piezas";
import { SolicitudDialog } from "./SolicitudDialog";
import { abierta, type AgenciaDe, agenciaEscrita, courierDeAgencias, motivoSinClave, pedidoCerrado, revisarClaveNueva, TIPOS, TIPOS_ORDEN } from "./solicitudes";
import { ZonaSelects } from "./ZonaSelects";

const CAPTURA_MAX = 5 * 1024 * 1024;

/** FEAT-43 T4 — pedir un cambio (o corregirlo al instante si el pedido todavía no sale). Sin `orderId`, primero se elige el pedido:
 * uno ya entregado abre «Faltante o cambio» (o su caso). */
export function NuevaSolicitudDialog({ orderId, tipo = "destino", onClose, onGuardada }: {
  orderId?: string; tipo?: TipoSolicitud; onClose: () => void; onGuardada?: () => void;
}) {
  const [elegido, setElegido] = useState(orderId ?? null);
  const [abrir, setAbrir] = useState<{ id: string; clave?: string | null } | null>(null);
  const [cambio, setCambio] = useState<{ orderId: string; cambioId?: string } | null>(null);
  // Se pasa a la solicitud recién guardada (o a la que ya estaba en curso); el pedido se renueva al cerrarla.
  if (abrir && elegido)
    return <SolicitudDialog id={abrir.id} orderId={elegido} claveNueva={abrir.clave} onClose={() => { onGuardada?.(); onClose(); }} />;
  if (cambio) return <CambioDialog {...cambio} onClose={onClose} onGuardada={onGuardada} />;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        {elegido
          ? <Formulario orderId={elegido} tipoInicial={tipo} onClose={onClose} onGuardada={onGuardada} onAbrir={setAbrir} />
          : <Buscador onElegir={setElegido} onCambio={setCambio} />}
      </DialogContent>
    </Dialog>
  );
}

function Buscador({ onElegir, onCambio }: { onElegir: (id: string) => void; onCambio: (c: { orderId: string; cambioId?: string }) => void }) {
  const { auth } = useAuth();
  const { storeIds } = useBusinessScope();
  const [texto, setTexto] = useState("");
  const [busca, setBusca] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setBusca(texto.trim()), 350);
    return () => clearTimeout(t);
  }, [texto]);
  const ids = [...storeIds].sort();
  const { data, isFetching, isError } = useQuery({
    queryKey: [SOLICITUDES_KEY, auth?.company?.id, auth?.user?.id, "buscar", ids, busca],
    queryFn: ({ signal }) => getBusinessSalesPage(ids, { tab: "todas", page: 1, limit: 6, search: busca, excludeCancelled: "yes", includeSummary: false }, signal),
    enabled: busca.length >= 3 && ids.length > 0,
    retry: false,
    staleTime: 30_000,
  });
  const pedidos = busca.length >= 3 ? (data?.data ?? []).filter((o) => !pedidoCerrado(o) || !!accionCambio(o)) : [];
  const elegir = (o: (typeof pedidos)[number]) => {
    const accion = pedidoCerrado(o) ? accionCambio(o) : null;
    if (accion) onCambio({ orderId: o.id, ...("id" in accion ? { cambioId: accion.id } : {}) });
    else onElegir(o.id);
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>Nueva solicitud</DialogTitle>
        <DialogDescription>Elige el pedido que necesita el cambio.</DialogDescription>
      </DialogHeader>
      <Input autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por orden, cliente o teléfono" aria-label="Buscar pedido" />
      <div className="overflow-hidden rounded-lg border" aria-live="polite">
        {pedidos.map((o) => (
          <button key={o.id} type="button" onClick={() => elegir(o)} className="block w-full border-b px-4 py-3 text-left text-sm last:border-b-0 hover:bg-muted">
            <b>{o.orderNumber}</b> · {o.customer?.fullName}
            <span className="block text-xs text-muted-foreground">{[o.courier, getStatusLabel(o.status)].filter(Boolean).join(" · ")}</span>
          </button>
        ))}
        {!pedidos.length && (
          <p className="p-5 text-sm text-muted-foreground">
            {busca.length < 3 ? "Escribe al menos 3 letras o números." : isFetching ? "Buscando..." : isError ? "No se pudo buscar. Intenta de nuevo." : "No se encontró el pedido."}
          </p>
        )}
      </div>
    </>
  );
}

type Abrir = (s: { id: string; clave?: string | null }) => void;
function Formulario(props: { orderId: string; tipoInicial: TipoSolicitud; onClose: () => void; onGuardada?: () => void; onAbrir: Abrir }) {
  const { data, isError, refetch } = useQuery({
    queryKey: [SOLICITUDES_KEY, "contexto", props.orderId],
    queryFn: ({ signal }) => getSolicitudContexto(props.orderId, signal),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  if (data) return <Campos {...props} ctx={data} />;
  return (
    <>
      <DialogHeader>
        <DialogTitle>Cambiar datos del pedido</DialogTitle>
        <DialogDescription>{isError ? "No se pudo leer el pedido." : "Leyendo el pedido..."}</DialogDescription>
      </DialogHeader>
      {isError && <Button variant="outline" onClick={() => void refetch()}>Reintentar</Button>}
    </>
  );
}

function Campos({ orderId, tipoInicial, ctx, onClose, onGuardada, onAbrir }: {
  orderId: string; tipoInicial: TipoSolicitud; ctx: SolicitudContexto; onClose: () => void; onGuardada?: () => void; onAbrir: Abrir;
}) {
  const queryClient = useQueryClient();
  const invalidarPedidos = useInvalidateBusinessData();
  const previas = useSolicitudes(orderId).data;
  const [tipo, setTipo] = useState<TipoSolicitud>(tipoInicial);
  const [zona, setZona] = useState(() => quotationLocation(ctx.destino));
  const delPedido = courierDeAgencias(ctx.courier);
  // Vendido «a domicilio» con la agencia escrita como dirección: se abre con la lista de agencias.
  const escrita = agenciaEscrita(ctx.destino?.agency || ctx.destino?.address);
  const [enAgencia, setEnAgencia] = useState(
    ctx.destino?.type === "AGENCY" || (escrita !== null && (ctx.alInstante || escrita === delPedido)),
  );
  const [agencia, setAgencia] = useState<AgenciaElegida>(SIN_AGENCIA);
  const [olvaCaido, setOlvaCaido] = useState(false);
  // Sin un courier con lista, un pedido que ya recoge en agencia sigue con su agencia escrita (Marvisur, Flores...).
  const [agenciaDe, setAgenciaDe] = useState<AgenciaDe>(delPedido ?? escrita ?? (ctx.destino?.type === "AGENCY" ? "otra" : "shalom"));
  const aDomicilio = ctx.destino?.type === "HOME" ? ctx.destino : null;
  const [direccion, setDireccion] = useState(aDomicilio?.address ?? "");
  const [referencia, setReferencia] = useState(aDomicilio?.reference ?? "");
  const [mapa, setMapa] = useState(aDomicilio?.googleMapsUrl ?? "");
  const [causa, setCausa] = useState<CausaSolicitud | null>(null);
  const [motivo, setMotivo] = useState("");
  const [contacto, setContacto] = useState({ nombre: "", dni: "", telefono: "" });
  const [problema, setProblema] = useState<ProblemaClave | null>(null);
  const [yaCambiada, setYaCambiada] = useState(false);
  const [clave, setClave] = useState("");
  const [claveActual, setClaveActual] = useState("");
  const [captura, setCaptura] = useState<File | null>(null);
  const [guardando, setGuardando] = useState(false);

  const alInstante = ctx.alInstante && tipo !== "clave";
  const enCurso = ctx.abiertas?.find((s) => s.tipo === tipo)?.id ?? previas?.items?.find((s) => s.tipo === tipo && abierta(s))?.id;
  const sinClave = tipo === "clave" ? motivoSinClave(ctx) : "";
  const confirma = tipo === "clave" && yaCambiada && !!ctx.puedeResolver;
  /** Agencia de Shalom: se elige de la lista y la zona se llena sola. */
  const deLista = enAgencia && agenciaDe === "shalom";
  const texto = (enAgencia ? agencia.nombre : direccion).trim();
  const antes = quotationLocation(ctx.destino);
  const igual = (a: string, b?: string | null) => a.trim().toLowerCase() === (b ?? "").trim().toLowerCase();
  const mapaOk = mapa.trim() === "" || getGoogleMapsUrl(mapa) !== null;
  /** La agencia es de otro courier y el pedido todavía no sale: también cambia su courier. */
  const cambiaCourier = enAgencia && agenciaDe !== "otra" && ctx.alInstante && agenciaDe !== delPedido;
  const mismo = texto !== "" && !cambiaCourier && enAgencia === (ctx.destino?.type === "AGENCY") && zona.department === antes.department && zona.province === antes.province && zona.district === antes.district &&
    (enAgencia
      ? igual(texto, ctx.destino?.agency)
      : igual(texto, ctx.destino?.address) && igual(referencia, ctx.destino?.reference) && igual(mapa, ctx.destino?.googleMapsUrl));
  const punto = !enAgencia && mapa.trim() ? extractLatLngFromGoogleMapsUrl(mapa) : null;
  const destinoNuevo: DestinoSolicitud = {
    ...zona,
    ...(enAgencia
      ? { agency: texto, ...(agenciaDe !== "otra" ? { courier: agenciaDe } : {}), ...(agenciaDe === "shalom" && agencia.id ? { agencyId: agencia.id } : {}) }
      : {
          address: texto,
          ...(referencia.trim() ? { reference: referencia.trim() } : {}),
          ...(mapa.trim() ? { googleMapsUrl: mapa.trim() } : {}),
          ...(punto ? { latitude: punto.lat, longitude: punto.lng } : {}),
        }),
  };
  const dniOk = /^\d{8}$/.test(contacto.dni);
  const telOk = contacto.telefono === "" || /^9\d{8}$/.test(contacto.telefono);
  const sinMotivo = !alInstante && !confirma && motivo.trim() === "";
  /** Lo primero que falta para poder guardar. */
  const falta =
    tipo === "destino"
      ? deLista && !agencia.id ? "Busca y elige la agencia correcta."
        : !isCompleteQuotationLocation(zona) ? "Elige departamento, provincia y distrito."
        : texto === "" ? (enAgencia ? "Busca y elige la agencia correcta." : "Escribe la dirección correcta.")
        : mismo ? "Es el mismo destino que ya tiene."
        : !enAgencia && !mapaOk ? "Revisa el enlace de Google Maps."
        : !alInstante && causa === null ? "Indica qué pasó."
        : sinMotivo ? "Explica el caso." : ""
    : tipo === "contacto"
      ? !contacto.nombre.trim() ? "Escribe el nombre completo."
        : !dniOk ? "El DNI tiene 8 dígitos."
        : !telOk ? "El celular tiene 9 dígitos y empieza en 9." : ""
    : !problema ? "Elige qué pasa con la clave."
    : confirma ? revisarClaveNueva(clave)
    : sinMotivo ? "Explica el caso." : "";
  const bloqueada = ctx.cerrado || !!enCurso || !!sinClave;
  const listo = !bloqueada && !falta;

  const cambiarZona = (z: typeof zona) => { setZona(z); setAgencia(SIN_AGENCIA); };

  const guardar = async (resolverAhora = false) => {
    if (!listo || guardando) return;
    setGuardando(true);
    try {
      const ruta = captura && !alInstante ? await subirSolicitudCaptura(orderId, captura) : undefined;
      const r = await crearSolicitud({
        orderId,
        tipo,
        ...(tipo === "destino" ? { destino: destinoNuevo } : {}),
        ...(tipo === "contacto"
          ? { contacto: { nombre: contacto.nombre.trim(), dni: contacto.dni, ...(contacto.telefono ? { telefono: contacto.telefono } : {}) } }
          : {}),
        ...(tipo === "destino" && causa && !alInstante ? { causa } : {}),
        ...(motivo.trim() && !alInstante ? { motivo: motivo.trim() } : {}),
        ...(ruta ? { captura: ruta } : {}),
        ...(tipo === "clave" ? { problema: problema!, ...(confirma ? { clave } : {}) } : {}),
      });
      toast.success(
        r.estado === "resuelta" ? "Cambio guardado."
        : resolverAhora ? "Solicitud guardada."
        : ctx.puedeResolver ? "Enviada. Ya está en Solicitudes."
        : "Enviado al administrador. Te avisamos en la campana.",
      );
      void queryClient.invalidateQueries({ queryKey: [SOLICITUDES_KEY] });
      void queryClient.invalidateQueries({ queryKey: ["courier-liquidations"] });
      void invalidarPedidos();
      if (resolverAhora || confirma) return onAbrir({ id: r.id, clave: r.sinDeuda ? clave : null });
      onGuardada?.();
      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error, "No se pudo guardar. Intenta de nuevo."));
      setGuardando(false);
    }
  };

  // Un pedido de Shalom elige siempre de la lista; si ya salió con Shalom u Olva, solo entre las agencias de ese courier.
  const deCourier = ([["shalom", "Shalom"], ["olva", "Olva"], ["otra", "Otra agencia"]] as const)
    .filter(([id]) => (ctx.alInstante || !delPedido ? !(id === "otra" && delPedido === "shalom") : id === delPedido));
  const nota = "rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200";
  const info = "rounded-lg bg-muted/60 px-4 py-3 text-sm";
  return (
    <>
      <DialogHeader>
        <DialogTitle>{ctx.alInstante ? "Cambiar datos del pedido" : ctx.puedeResolver ? "Cambiar datos del pedido" : "Pedir un cambio al administrador"}</DialogTitle>
        <DialogDescription>{[ctx.orderNumber, ctx.cliente, ctx.courier].filter(Boolean).join(" · ")}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-2 sm:grid-cols-3">
        {TIPOS_ORDEN.map((t) => (
          <Opcion key={t} activa={tipo === t} titulo={TIPOS[t].titulo} nota={TIPOS[t].nota} onClick={() => { setTipo(t); setMotivo(""); }} />
        ))}
      </div>

      {ctx.cerrado ? (
        <div className={nota}>El pedido ya se entregó o se anuló. Si faltó algo o hay que cambiarlo, usa «Faltante o cambio».</div>
      ) : enCurso ? (
        <div className={nota}><b>Ya hay una solicitud igual en curso.</b> El administrador la está viendo.</div>
      ) : sinClave ? (
        <div className={nota}>{sinClave}</div>
      ) : (
        <>
          {tipo === "destino" && (
            <div className="space-y-3">
              <div className="space-y-1">
                <DestinoVista titulo={!alInstante && ctx.envio?.tracking ? "Agencia errada" : "Hoy va a"} courier={ctx.courier} destino={ctx.destino} />
                {!alInstante && ctx.envio?.tracking && (
                  <p className="px-1 text-xs text-muted-foreground">
                    {[`Guía ${ctx.envio.tracking}`, ctx.envio.codigo && `código ${ctx.envio.codigo}`, ctx.envio.estado && (SHALOM_STATUS_LABELS[ctx.envio.estado] ?? ctx.envio.estado)].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
              <div className="flex gap-2" role="group" aria-label="Cómo lo recibe">
                <Button type="button" size="sm" variant={enAgencia ? "default" : "outline"} aria-pressed={enAgencia} onClick={() => setEnAgencia(true)}>Recoge en agencia</Button>
                <Button type="button" size="sm" variant={enAgencia ? "outline" : "default"} aria-pressed={!enAgencia} onClick={() => setEnAgencia(false)}>A domicilio</Button>
              </div>
              {enAgencia && deCourier.length > 1 && (
                <div className="flex flex-wrap gap-2" role="group" aria-label="De qué courier es la agencia">
                  {deCourier.map(([id, nombre]) => (
                    <Button key={id} type="button" size="sm" variant={agenciaDe === id ? "default" : "outline"} aria-pressed={agenciaDe === id}
                      onClick={() => { if (agenciaDe !== id) { setAgenciaDe(id); setAgencia(SIN_AGENCIA); } }}>
                      {nombre}
                    </Button>
                  ))}
                </div>
              )}
              {!deLista && <ZonaSelects id="sol" zona={zona} onCambio={cambiarZona} />}
              {enAgencia && agenciaDe === "olva" && !olvaCaido ? (
                <AgenciaOlvaField
                  key={`${zona.department}|${zona.province}|${zona.district}`}
                  zona={zona}
                  elegida={agencia.id}
                  onElegir={(a) => setAgencia({ nombre: a.nombre, id: a.codigo })}
                  onSinCatalogo={() => setOlvaCaido(true)}
                />
              ) : deLista ? (
                <AgenciaShalomCorrecta zona={zona} elegida={agencia} excluir={alInstante ? null : ctx.destino?.agencyId}
                  onZona={setZona} onElegir={(a, z) => { setAgencia(a); setZona(z); }} />
              ) : (
                <div className="space-y-1">
                  <Label htmlFor="sol-lugar">{enAgencia ? "Agencia correcta" : "Dirección correcta"}</Label>
                  <Input id="sol-lugar" maxLength={150} value={enAgencia ? agencia.nombre : direccion}
                    onChange={(e) => (enAgencia ? setAgencia({ nombre: e.target.value, id: "" }) : setDireccion(e.target.value))} />
                </div>
              )}
              {!enAgencia && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="sol-ref">Referencia (opcional)</Label>
                    <Input id="sol-ref" maxLength={150} value={referencia} onChange={(e) => setReferencia(e.target.value)} placeholder="Ej.: puerta azul, frente al parque" />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="sol-mapa">Enlace de Google Maps (opcional)</Label>
                    <Input id="sol-mapa" type="url" maxLength={500} value={mapa} onChange={(e) => setMapa(e.target.value)} placeholder="https://maps.app.goo.gl/..." />
                    {!mapaOk && <p className="text-sm text-destructive">Pega el enlace completo, con https://</p>}
                  </div>
                </div>
              )}
              {texto !== "" && !mismo && (
                <DestinoVista
                  nuevo
                  titulo={alInstante ? "Va a quedar" : "Debe ir a"}
                  courier={cambiaCourier ? (agenciaDe === "olva" ? "Olva" : "Shalom") : ctx.courier}
                  destino={destinoNuevo}
                />
              )}
              {cambiaCourier && ctx.courier && (
                <div className={nota}>El courier del pedido pasa de <b>{ctx.courier}</b> a <b>{agenciaDe === "olva" ? "Olva" : "Shalom"}</b>.</div>
              )}
              {!alInstante && (
                <div>
                  <p className="mb-2 text-sm font-semibold">¿Qué pasó?</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Opcion activa={causa === "negocio"} titulo="Error nuestro" nota="El costo extra lo asume el negocio" onClick={() => setCausa("negocio")} />
                    <Opcion activa={causa === "cliente"} titulo="El cliente cambió de opinión" nota="El costo extra lo paga el cliente" onClick={() => setCausa("cliente")} />
                  </div>
                </div>
              )}
            </div>
          )}
          {tipo === "contacto" && (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
                <div className="space-y-1">
                  <Label htmlFor="sol-nombre">Nombre completo</Label>
                  <Input id="sol-nombre" maxLength={120} value={contacto.nombre} onChange={(e) => setContacto({ ...contacto, nombre: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="sol-dni">DNI</Label>
                  <Input id="sol-dni" inputMode="numeric" maxLength={8} value={contacto.dni} onChange={(e) => setContacto({ ...contacto, dni: e.target.value.replace(/\D/g, "") })} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="sol-tel">Teléfono (opcional)</Label>
                  <Input id="sol-tel" inputMode="numeric" maxLength={9} value={contacto.telefono} onChange={(e) => setContacto({ ...contacto, telefono: e.target.value.replace(/\D/g, "") })} />
                </div>
              </div>
              {!telOk && <p className="text-sm text-destructive">El celular tiene 9 dígitos y empieza en 9.</p>}
              {previas?.segundoContacto && <p className="text-sm text-amber-700 dark:text-amber-300">Reemplaza a {previas.segundoContacto.nombre}.</p>}
            </div>
          )}
          {tipo === "clave" && (
            <div className="space-y-3">
              <dl className={`${info} grid gap-2 sm:grid-cols-3`}>
                {([
                  ["Guía de Shalom", ctx.envio?.tracking ?? "—"],
                  ["Estado en Shalom", SHALOM_STATUS_LABELS[ctx.envio?.estado ?? ""] ?? ctx.envio?.estado ?? "—"],
                  ["Saldo del cliente", soles(ctx.saldo ?? 0)],
                ] as const).map(([t, v]) => <div key={t}><dt className="text-xs text-muted-foreground">{t}</dt><dd className="font-semibold">{v}</dd></div>)}
              </dl>
              <div>
                <p className="mb-2 text-sm font-semibold">¿Qué pasa con la clave?</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Opcion activa={problema === "errada"} titulo="Clave errada" nota="En la agencia dicen que no es la correcta" onClick={() => setProblema("errada")} />
                  <Opcion activa={problema === "bloqueada"} titulo="Clave bloqueada" nota="Shalom la bloqueó y no deja recoger" onClick={() => setProblema("bloqueada")} />
                </div>
              </div>
              {ctx.puedeResolver && (
                <div>
                  <p className="mb-2 text-sm font-semibold">¿Ya cambiaste la clave en Shalom Pro?</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Opcion activa={!yaCambiada} titulo="Todavía no" nota="Va a la cola de Solicitudes" onClick={() => setYaCambiada(false)} />
                    <Opcion activa={yaCambiada} titulo="Ya la cambié" nota="Registro la nueva y actualizo el pedido" onClick={() => setYaCambiada(true)} />
                  </div>
                </div>
              )}
              {confirma && (
                <div className="max-w-xs space-y-1">
                  <div className="flex items-center gap-3 pb-1 text-sm">
                    Clave actual en el pedido
                    {claveActual ? <b>{claveActual}</b> : <ShippingKeyPadlock orderId={orderId} orderNumber={ctx.orderNumber} onRevealed={setClaveActual} />}
                  </div>
                  <Label htmlFor="sol-clave">Clave nueva (4 dígitos)</Label>
                  <Input id="sol-clave" inputMode="numeric" autoComplete="off" maxLength={4} value={clave} onChange={(e) => setClave(e.target.value.replace(/\D/g, ""))} />
                  <p className="text-xs text-muted-foreground">Debe ser la misma que pusiste en Shalom Pro.</p>
                </div>
              )}
            </div>
          )}

          {!alInstante && (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="sol-motivo">{tipo === "contacto" || confirma ? "Explica el caso (opcional)" : "Explica el caso"}</Label>
                <Textarea id="sol-motivo" maxLength={500} rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)}
                  placeholder={tipo === "destino" ? "Ej.: pidió Arequipa y se envió a Piura" : tipo === "clave" ? "Ej.: en la agencia le dijeron que está bloqueada" : "Ej.: el cliente viaja y lo recoge su hermana"} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sol-captura">📎 Adjuntar captura del chat (opcional)</Label>
                <Input id="sol-captura" type="file" accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const archivo = e.target.files?.[0] ?? null;
                    if (archivo && archivo.size > CAPTURA_MAX) {
                      toast.error("La imagen pesa más de 5 MB.");
                      e.target.value = "";
                      return setCaptura(null);
                    }
                    setCaptura(archivo);
                  }} />
              </div>
              {tipo !== "contacto" && !confirma && <div className={nota}>Mientras se resuelve, no se envía la clave ni recordatorios al cliente.</div>}
            </div>
          )}
          {alInstante && <p className="text-sm text-muted-foreground">Todavía no sale: se corrige al instante, sin pedir permiso.</p>}
        </>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {!bloqueada && falta && <span role="status" className={`text-sm text-amber-700 dark:text-amber-300 ${ctx.puedeResolver && !alInstante && tipo !== "clave" ? "basis-full" : "mr-auto"}`}>{falta}</span>}
        <Button variant="outline" onClick={onClose}>{bloqueada ? "Cerrar" : "Cancelar"}</Button>
        {enCurso && !ctx.cerrado ? (
          <Button onClick={() => onAbrir({ id: enCurso })}>Abrir esa solicitud</Button>
        ) : !bloqueada && (
          <>
            {ctx.puedeResolver && !alInstante && tipo !== "clave" && (
              <Button variant="outline" disabled={!listo || guardando} onClick={() => void guardar(true)}>Guardar y resolver ahora</Button>
            )}
            <Button disabled={!listo || guardando} onClick={() => void guardar()}>
              {guardando ? "Guardando..." : confirma ? "Guardar y confirmar el cambio" : alInstante ? "Guardar cambio" : "Enviar solicitud"}
            </Button>
          </>
        )}
      </div>
    </>
  );
}
