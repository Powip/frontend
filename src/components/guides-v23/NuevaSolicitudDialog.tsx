"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { quotationDepartments, quotationLocation, isCompleteQuotationLocation } from "@/components/quotations/quotationLocations";
import { ShalomAgencyField } from "@/components/shalom/ShalomAgencyField";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useBusinessScope } from "@/contexts/BusinessScopeContext";
import { SOLICITUDES_KEY, useSolicitudes } from "@/hooks/useGuiasT4";
import { useInvalidateBusinessData } from "@/hooks/useInvalidateBusinessData";
import { apiErrorMessage } from "@/lib/orderStock";
import { getBusinessSalesPage } from "@/services/businessSalesService";
import {
  type CausaSolicitud, crearSolicitud, type DestinoSolicitud, getSolicitudContexto, type SolicitudContexto, subirSolicitudCaptura, type TipoSolicitud,
} from "@/services/solicitudesService";
import { getStatusLabel } from "@/utils/domain/orders-status-flow";
import { getGoogleMapsUrl } from "@/components/shared/MapsLink";
import { extractLatLngFromGoogleMapsUrl } from "@/lib/googleMapsCoords";
import { AgenciaOlvaField } from "./AgenciaOlvaField";
import { DestinoVista } from "./DestinoVista";
import { Opcion } from "./piezas";
import { abierta, type AgenciaDe, agenciaEscrita, courierDeAgencias, pedidoCerrado, TIPOS, TIPOS_ORDEN } from "./solicitudes";

const CAPTURA_MAX = 5 * 1024 * 1024;

/** FEAT-43 T4 — pedir un cambio (o corregirlo al instante si el pedido todavía no sale). Sin `orderId`, primero se elige el pedido. */
export function NuevaSolicitudDialog({ orderId, tipo = "destino", onClose, onGuardada }: {
  orderId?: string; tipo?: TipoSolicitud; onClose: () => void; onGuardada?: () => void;
}) {
  const [elegido, setElegido] = useState(orderId ?? null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        {elegido
          ? <Formulario orderId={elegido} tipoInicial={tipo} onClose={onClose} onGuardada={onGuardada} />
          : <Buscador onElegir={setElegido} />}
      </DialogContent>
    </Dialog>
  );
}

function Buscador({ onElegir }: { onElegir: (id: string) => void }) {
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
  const pedidos = busca.length >= 3 ? (data?.data ?? []).filter((o) => !pedidoCerrado(o)) : [];
  return (
    <>
      <DialogHeader>
        <DialogTitle>Nueva solicitud</DialogTitle>
        <DialogDescription>Elige el pedido que necesita el cambio.</DialogDescription>
      </DialogHeader>
      <Input autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por orden, cliente o teléfono" aria-label="Buscar pedido" />
      <div className="overflow-hidden rounded-lg border" aria-live="polite">
        {pedidos.map((o) => (
          <button key={o.id} type="button" onClick={() => onElegir(o.id)} className="block w-full border-b px-4 py-3 text-left text-sm last:border-b-0 hover:bg-muted">
            <b>{o.orderNumber}</b> · {o.customer?.fullName}
            <span className="block text-xs text-muted-foreground">{[o.courier, getStatusLabel(o.status)].filter(Boolean).join(" · ")}</span>
          </button>
        ))}
        {!pedidos.length && (
          <p className="p-5 text-sm text-muted-foreground">
            {busca.length < 3 ? "Escribe al menos 3 letras o números." : isFetching ? "Buscando..." : isError ? "No se pudo buscar. Intenta de nuevo." : "No se encontró un pedido abierto."}
          </p>
        )}
      </div>
    </>
  );
}

function Formulario(props: { orderId: string; tipoInicial: TipoSolicitud; onClose: () => void; onGuardada?: () => void }) {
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

function Campos({ orderId, tipoInicial, ctx, onClose, onGuardada }: {
  orderId: string; tipoInicial: TipoSolicitud; ctx: SolicitudContexto; onClose: () => void; onGuardada?: () => void;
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
  const [agencia, setAgencia] = useState({ nombre: "", id: "", api: "" });
  const [catalogoCaido, setCatalogoCaido] = useState(false);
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
  const [captura, setCaptura] = useState<File | null>(null);
  const [guardando, setGuardando] = useState(false);

  const alInstante = ctx.alInstante && tipo !== "clave";
  const repetida = previas?.items?.some((s) => s.tipo === tipo && abierta(s)) ?? false;
  const sinClave = tipo === "clave" && !ctx.claveVigente;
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
  const completo =
    tipo === "destino" ? isCompleteQuotationLocation(zona) && texto !== "" && !mismo && (enAgencia || mapaOk) && (alInstante || causa !== null)
    : tipo === "contacto" ? contacto.nombre.trim() !== "" && dniOk && telOk
    : true;
  const listo = !ctx.cerrado && !repetida && !sinClave && completo && (alInstante || motivo.trim() !== "");

  const departamento = quotationDepartments.find((d) => d.name === zona.department);
  const provincia = departamento?.provinces.find((p) => p.name === zona.province);
  const cambiarZona = (z: typeof zona) => { setZona(z); setAgencia({ nombre: "", id: "", api: "" }); };

  const guardar = async () => {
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
      });
      toast.success(r.estado === "resuelta" ? "Cambio guardado." : "Enviado al administrador. Te avisamos en la campana.");
      void queryClient.invalidateQueries({ queryKey: [SOLICITUDES_KEY] });
      void queryClient.invalidateQueries({ queryKey: ["courier-liquidations"] });
      void invalidarPedidos();
      onGuardada?.();
      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error, "No se pudo guardar. Intenta de nuevo."));
      setGuardando(false);
    }
  };

  const zonaSelect = (id: string, etiqueta: string, valor: string, opciones: string[], onCambio: (v: string) => void) => (
    <div className="space-y-1">
      <Label htmlFor={id}>{etiqueta}</Label>
      <Select value={valor} onValueChange={onCambio} disabled={!opciones.length}>
        <SelectTrigger id={id}><SelectValue placeholder="Elegir" /></SelectTrigger>
        <SelectContent>{opciones.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
  const nota = "rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200";
  const info = "rounded-lg bg-muted/60 px-4 py-3 text-sm";
  return (
    <>
      <DialogHeader>
        <DialogTitle>{ctx.alInstante ? "Cambiar datos del pedido" : "Pedir un cambio al administrador"}</DialogTitle>
        <DialogDescription>{[ctx.orderNumber, ctx.cliente, ctx.courier].filter(Boolean).join(" · ")}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-2 sm:grid-cols-3">
        {TIPOS_ORDEN.filter((t) => t !== "clave" || ctx.claveVigente || tipoInicial === "clave").map((t) => <Opcion key={t} activa={tipo === t} titulo={TIPOS[t].titulo} nota={TIPOS[t].nota} onClick={() => setTipo(t)} />)}
      </div>

      {ctx.cerrado ? (
        <div className={nota}>El pedido ya está cerrado.</div>
      ) : repetida ? (
        <div className={nota}><b>Ya hay una solicitud igual en curso.</b> El administrador la está viendo.</div>
      ) : sinClave ? (
        <div className={nota}>{ctx.alInstante ? "Todavía no tiene clave: se crea al registrar en Shalom." : "Solo aplica a pedidos con guía de Shalom vigente."}</div>
      ) : (
        <>
          {tipo === "destino" && (
            <div className="space-y-3">
              <DestinoVista titulo="Hoy va a" courier={ctx.courier} destino={ctx.destino} />
              <div className="grid gap-3 sm:grid-cols-3">
                {zonaSelect("sol-dep", "Departamento", zona.department, quotationDepartments.map((d) => d.name), (v) => cambiarZona({ department: v, province: "", district: "" }))}
                {zonaSelect("sol-prov", "Provincia", zona.province, departamento?.provinces.map((p) => p.name) ?? [], (v) => cambiarZona({ ...zona, province: v, district: "" }))}
                {zonaSelect("sol-dist", "Distrito correcto", zona.district, provincia?.districts ?? [], (v) => cambiarZona({ ...zona, district: v }))}
              </div>
              <div className="flex gap-2" role="group" aria-label="Cómo lo recibe">
                <Button type="button" size="sm" variant={enAgencia ? "default" : "outline"} aria-pressed={enAgencia} onClick={() => setEnAgencia(true)}>Recoge en agencia</Button>
                <Button type="button" size="sm" variant={enAgencia ? "outline" : "default"} aria-pressed={!enAgencia} onClick={() => setEnAgencia(false)}>A domicilio</Button>
              </div>
              {enAgencia && (
                <div className="flex flex-wrap gap-2" role="group" aria-label="De qué courier es la agencia">
                  {([["shalom", "Shalom"], ["olva", "Olva"], ["otra", "Otra agencia"]] as const).map(([id, nombre]) => (
                    <Button key={id} type="button" size="sm" variant={agenciaDe === id ? "default" : "outline"} aria-pressed={agenciaDe === id}
                      onClick={() => { if (agenciaDe !== id) { setAgenciaDe(id); setAgencia({ nombre: "", id: "", api: "" }); } }}>
                      {nombre}
                    </Button>
                  ))}
                </div>
              )}
              {enAgencia && agenciaDe === "olva" && !olvaCaido ? (
                <AgenciaOlvaField
                  key={`${zona.department}|${zona.province}|${zona.district}`}
                  zona={zona}
                  elegida={agencia.id}
                  onElegir={(a) => setAgencia({ nombre: a.nombre, id: a.codigo, api: "" })}
                  onSinCatalogo={() => setOlvaCaido(true)}
                />
              ) : enAgencia && agenciaDe === "shalom" && !catalogoCaido ? (
                <ShalomAgencyField
                  label="Agencia correcta"
                  selectedAgency={agencia.api}
                  onSelect={(a) => setAgencia({ nombre: `Shalom — ${a.nombre_agencia}`.slice(0, 150), id: String(a.id_agencia), api: a.api_name })}
                  onClear={() => setAgencia({ nombre: "", id: "", api: "" })}
                  onCatalogUnavailable={() => setCatalogoCaido(true)}
                  location={zona}
                  required
                />
              ) : (
                <div className="space-y-1">
                  <Label htmlFor="sol-lugar">{enAgencia ? "Agencia correcta" : "Dirección correcta"}</Label>
                  <Input id="sol-lugar" maxLength={150} value={enAgencia ? agencia.nombre : direccion}
                    onChange={(e) => (enAgencia ? setAgencia({ nombre: e.target.value, id: "", api: "" }) : setDireccion(e.target.value))} />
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
              {mismo && <p className="text-sm text-amber-700 dark:text-amber-300">Es el mismo destino que ya tiene.</p>}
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
          {tipo === "clave" && <div className={info}>El administrador cambia la clave en Shalom Pro y la guarda en POWIP. La anterior deja de usarse.</div>}

          {!alInstante && (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="sol-motivo">Explica el caso</Label>
                <Textarea id="sol-motivo" maxLength={500} rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)}
                  placeholder={tipo === "destino" ? "Ej.: pidió Arequipa y se envió a Piura" : tipo === "clave" ? "Ej.: en la agencia le dijeron que la clave no es" : "Ej.: el cliente viaja y lo recoge su hermana"} />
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
              {tipo !== "contacto" && <div className={nota}>Mientras se resuelve, no se envía la clave ni recordatorios al cliente.</div>}
            </div>
          )}
          {alInstante && <p className="text-sm text-muted-foreground">Todavía no sale: se corrige al instante, sin pedir permiso.</p>}
        </>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Cancelar</Button>
        <Button disabled={!listo || guardando} onClick={() => void guardar()}>
          {guardando ? "Guardando..." : alInstante ? "Guardar cambio" : "Enviar al administrador"}
        </Button>
      </div>
    </>
  );
}
