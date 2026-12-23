"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeftRight,
  Loader2,
  Lock,
  MonitorSmartphone,
  PauseCircle,
  PiggyBank,
  ScanLine,
  Store,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PacksProvider } from "@/contexts/PacksContext";
import { useAnticiposAcceso } from "@/features/anticipos/AnticiposUi";
import { Pastilla } from "@/features/equipo/EquipoUi";
import {
  type PosAcceso,
  type PosCaja,
  type PosPuntoVenta,
  type PosVenta,
  posApi,
} from "@/services/posService";
import { listQuotations } from "@/services/quotationService";
import { HistorialCajas } from "../HistorialCajas";
import { POS_KEYS, PosFrame } from "../PosUi";
import { soles, soloHora } from "../posCalc";
import {
  AbrirCajaDialog,
  CerrarCajaDialog,
  MovimientoDialog,
  RetenidasDialog,
} from "./CajaModales";
import {
  type MensajePos,
  useCanal,
  useCarrito,
  useCatalogo,
  useColaOffline,
  useProductoConfig,
  type VentaRechazada,
} from "./carrito";
import {
  CotizacionPanel,
  DespachoPanel,
  DevolucionPanel,
  InventarioPanel,
  MesasPanel,
  RecogerPanel,
} from "./ModosPanel";
import { AlertasDialog, TicketDialog, useAlertas } from "./VentaModales";
import { VentaPanel } from "./VentaPanel";

type Modo = "venta" | "cotizacion" | "recoger" | "devolucion" | "inventario" | "despacho" | "mesas";
type Dialogo = "cerrar" | "movimiento" | "retenidas" | "alertas" | null;

export function VenderScreen() {
  return (
    <PacksProvider>
      <PosFrame titulo="Vender (mostrador)" ancho>
        {(acceso) => <Vender acceso={acceso} />}
      </PosFrame>
    </PacksProvider>
  );
}

function Vender({ acceso }: { acceso: PosAcceso }) {
  const actual = useQuery({ queryKey: POS_KEYS.cajaActual, queryFn: posApi.cajaActual });
  const puntos = useQuery({ queryKey: POS_KEYS.puntosVenta, queryFn: posApi.puntosVenta });
  const [abrir, setAbrir] = useState(false);
  if (actual.isLoading)
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Cargando caja…
      </p>
    );
  const { caja, puntoVenta } = actual.data ?? { caja: null, puntoVenta: null };
  if (caja && puntoVenta) return <Mostrador acceso={acceso} caja={caja} pv={puntoVenta} />;
  const lista = puntos.data ?? [];
  return (
    <>
      <Card>
        <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
          <Lock className="h-10 w-10 text-primary" />
          <h2 className="font-montserrat text-lg font-bold text-foreground">Caja cerrada</h2>
          <p className="max-w-md text-sm text-muted-foreground">
            Elige tu punto de venta y ábrelo para empezar a vender. Cada punto de venta descuenta de
            su propio almacén.
          </p>
          {lista.length ? (
            <Button data-testid="pos-abrir-caja" onClick={() => setAbrir(true)}>
              Abrir caja
            </Button>
          ) : (
            <p className="text-sm text-foreground">
              {puntos.isLoading
                ? "Cargando puntos de venta…"
                : "Todavía no tienes un punto de venta asignado."}{" "}
              {!puntos.isLoading && acceso.esAdmin && (
                <Link
                  href="/punto-de-venta/puntos-venta"
                  className="font-semibold text-primary underline"
                >
                  Crear punto de venta
                </Link>
              )}
            </p>
          )}
        </CardContent>
      </Card>
      <HistorialCajas />
      <AbrirCajaDialog
        open={abrir}
        onClose={() => setAbrir(false)}
        puntos={lista}
        acceso={acceso}
      />
    </>
  );
}

/** Ventas hechas sin conexión que el servidor rechazó al volver la red: quedan a la vista hasta que la caja decida. */
function VentasRechazadas({
  rechazadas,
  enLinea,
  onReintentar,
  onDescartar,
}: {
  rechazadas: VentaRechazada[];
  enLinea: boolean;
  onReintentar: (clientUuid: string) => void;
  onDescartar: (clientUuid: string) => void;
}) {
  const [porDescartar, setPorDescartar] = useState<string | null>(null);
  return (
    <div
      role="alert"
      className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-foreground"
    >
      <p className="font-semibold text-destructive">
        {rechazadas.length === 1
          ? "1 venta hecha sin conexión no se registró."
          : `${rechazadas.length} ventas hechas sin conexión no se registraron.`}{" "}
        <span className="font-normal text-foreground">
          El cliente ya pagó: corrige el motivo y reintenta, o descártala si ya la registraste de
          otra forma.
        </span>
      </p>
      <ul className="space-y-2">
        {rechazadas.map((r) => {
          const v = r.venta;
          const total = v.items.reduce((t, i) => t + i.cantidad * i.precio, 0) - (v.descuento ?? 0);
          const uuid = v.clientUuid;
          return (
            <li
              key={uuid}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-background p-2"
            >
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {soloHora(v.vendidaEn)} · {soles(total)} · {v.items.length} producto(s)
                  {v.cliente?.nombre ? ` · ${v.cliente.nombre}` : ""}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {v.items.map((i) => `${i.cantidad} × ${i.nombre}`).join(", ")}
                </p>
                <p className="text-xs text-destructive">Motivo: {r.motivo}</p>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!enLinea}
                  onClick={() => onReintentar(uuid)}
                >
                  Reintentar
                </Button>
                {porDescartar === uuid ? (
                  <>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        setPorDescartar(null);
                        onDescartar(uuid);
                      }}
                    >
                      Sí, descartar
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setPorDescartar(null)}>
                      No
                    </Button>
                  </>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => setPorDescartar(uuid)}>
                    Descartar
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Mostrador({ acceso, caja, pv }: { acceso: PosAcceso; caja: PosCaja; pv: PosPuntoVenta }) {
  const qc = useQueryClient();
  const carrito = useCarrito();
  const catalogo = useCatalogo(pv);
  const cfg = useProductoConfig();
  const cola = useColaOffline(
    useCallback(() => void qc.invalidateQueries({ queryKey: ["pos"] }), [qc]),
  );
  const [scan, setScan] = useState<{ codigo: string; n: number } | null>(null);
  const [ping, setPing] = useState(0);
  const emitir = useCanal(
    useCallback((m: MensajePos) => {
      if (m.tipo === "scan") setScan((s) => ({ codigo: m.codigo, n: (s?.n ?? 0) + 1 }));
      if (m.tipo === "listo") setPing((p) => p + 1);
    }, []),
  );
  const alertas = useAlertas(catalogo.filas, cfg.mapa);
  const [modo, setModo] = useState<Modo>("venta");
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [ticket, setTicket] = useState<PosVenta | null>(null);
  // Atajo a Anticipos: solo si ms-ventas da acceso al módulo (GET /anticipos/acceso).
  const anticiposAcceso = useAnticiposAcceso();

  // Boletas y facturas de este punto que SUNAT aún no confirmó (se reintentan desde su ticket).
  const pendientesSunat = useQuery({
    queryKey: ["pos", "ventas", "sunat-pendientes", pv.id],
    queryFn: () => posApi.ventas({ sunatEstado: "PENDIENTE", puntoVentaId: pv.id }),
    staleTime: 15_000,
    retry: false,
  });
  const resumen = useQuery({
    queryKey: POS_KEYS.resumenCaja(caja.id),
    queryFn: () => posApi.resumenCaja(caja.id),
  });
  const suspendidas = useQuery({
    queryKey: POS_KEYS.suspendidas(pv.id),
    queryFn: () => posApi.suspendidas(pv.id),
  });
  const recojos = useQuery({
    queryKey: POS_KEYS.recojos(pv.id),
    queryFn: () => posApi.recojos(pv.id),
    staleTime: 15_000,
  });
  const cotizaciones = useQuery({
    queryKey: ["pos", "cotizaciones", pv.storeId, ""],
    queryFn: ({ signal }) =>
      listQuotations({ storeId: pv.storeId, status: "PREVENTA", limit: 30 }, { signal }),
    staleTime: 15_000,
  });
  const esRestaurante = pv.rubro === "RESTAURANTE";
  const mesas = useQuery({
    queryKey: POS_KEYS.mesas(pv.id),
    queryFn: () => posApi.mesas(pv.id),
    enabled: esRestaurante,
    refetchInterval: 20_000,
  });

  const modos: Array<{ id: Modo; label: string; n?: number }> = [
    { id: "venta", label: "Venta nueva" },
    { id: "cotizacion", label: "Cotización", n: cotizaciones.data?.total },
    { id: "recoger", label: "Recoger pedido", n: recojos.data?.length },
    { id: "devolucion", label: "Devolución / Cambio" },
    { id: "inventario", label: "Buscar inventario" },
    ...(pv.rubro === "GRIFO"
      ? [{ id: "despacho" as const, label: "Despacho de combustible" }]
      : []),
    ...(esRestaurante
      ? [
          {
            id: "mesas" as const,
            label: "Mesas",
            n: (mesas.data ?? []).filter((m) => m.estado === "OCUPADA").length,
          },
        ]
      : []),
  ];
  const aVenta = () => setModo("venta");
  const ventana = (ruta: string, nombre: string, medidas: string) =>
    window.open(ruta, nombre, medidas);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0 text-sm">
            <p className="flex items-center gap-2 font-montserrat font-bold text-foreground">
              <Store className="h-4 w-4 text-primary" /> {pv.nombre}
            </p>
            <p className="text-muted-foreground">
              Almacén {pv.inventoryName ?? "—"} · Cajero {caja.cajeroNombre} · Inicial{" "}
              {soles(caja.montoInicial)} · Desde {soloHora(caja.abiertaEn)}
            </p>
            <p data-testid="pos-resumen-caja" className="text-foreground">
              {resumen.data
                ? `${resumen.data.ventas} venta(s) · ${soles(resumen.data.totalVentas)}`
                : "…"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                ventana("/punto-de-venta/pantalla-cliente", "pos-cliente", "width=520,height=760")
              }
            >
              <MonitorSmartphone className="h-4 w-4" /> Pantalla cliente
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                ventana("/punto-de-venta/scanner", "pos-scanner", "width=420,height=720")
              }
            >
              <ScanLine className="h-4 w-4" /> Escanear con celular
            </Button>
            {anticiposAcceso.data?.acceso && (
              <Button
                size="sm"
                variant="outline"
                data-testid="pos-abonar-anticipo"
                onClick={() => window.open("/anticipos?ficha", "_blank", "noopener")}
              >
                <PiggyBank className="h-4 w-4" /> Abonar a anticipo
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              data-testid="pos-movimiento"
              onClick={() => setDialogo("movimiento")}
            >
              <ArrowLeftRight className="h-4 w-4" /> Movimiento de caja
            </Button>
            <Button
              size="sm"
              variant="outline"
              data-testid="pos-retenidas"
              onClick={() => setDialogo("retenidas")}
            >
              <PauseCircle className="h-4 w-4" /> Retenidas
              {suspendidas.data?.length ? ` (${suspendidas.data.length})` : ""}
            </Button>
            <Button
              size="sm"
              variant="destructive"
              data-testid="pos-cerrar-caja"
              onClick={() => setDialogo("cerrar")}
            >
              Cerrar caja
            </Button>
          </div>
        </CardContent>
      </Card>

      <p className="text-sm text-muted-foreground">
        Este punto de venta descuenta del almacén{" "}
        <b className="text-foreground">{pv.inventoryName ?? "—"}</b>.{" "}
        <Link href="/inventario" className="font-semibold text-primary underline">
          Ver inventario completo
        </Link>
      </p>

      {alertas.length > 0 && (
        <button
          type="button"
          data-testid="pos-alertas"
          onClick={() => setDialogo("alertas")}
          className="flex w-full items-center gap-2 rounded-lg border border-yellow-300 bg-yellow-50 p-3 text-left text-sm text-yellow-900 dark:border-yellow-800 dark:bg-yellow-950/40 dark:text-yellow-200"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate">
            <b>{alertas.length} alerta(s):</b> {alertas[0].texto}
          </span>
          <span className="font-semibold underline">Ver todas</span>
        </button>
      )}
      {cola.pendientes > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-secondary/30 bg-secondary/5 p-3 text-sm text-foreground">
          <span>{cola.pendientes} venta(s) guardada(s) sin conexión, pendientes de enviar.</span>
          <Button
            size="sm"
            variant="outline"
            disabled={!cola.enLinea}
            onClick={() => void cola.sincronizar()}
          >
            Enviar ahora
          </Button>
        </div>
      )}

      {(pendientesSunat.data?.length ?? 0) > 0 && (
        <div
          data-testid="pos-pendientes-sunat"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-800 dark:border-yellow-500/30 dark:bg-yellow-500/10 dark:text-yellow-300"
        >
          <span>
            {pendientesSunat.data?.length} comprobante(s) pendientes en SUNAT. Abre el ticket y usa
            «Reintentar SUNAT».
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setTicket(pendientesSunat.data?.[0] ?? null)}
          >
            Ver el primero
          </Button>
        </div>
      )}

      {cola.rechazadas.length > 0 && (
        <VentasRechazadas
          rechazadas={cola.rechazadas}
          enLinea={cola.enLinea}
          onReintentar={cola.reintentar}
          onDescartar={cola.descartar}
        />
      )}

      <div className="flex flex-wrap gap-2">
        {modos.map((m) => (
          <Pastilla key={m.id} activa={modo === m.id} onClick={() => setModo(m.id)}>
            {m.label}
            {m.n ? ` (${m.n})` : ""}
          </Pastilla>
        ))}
      </div>

      {modo === "venta" && (
        <VentaPanel
          acceso={acceso}
          pv={pv}
          caja={caja}
          carrito={carrito}
          filas={catalogo.filas}
          cargando={catalogo.items.isLoading || catalogo.contexto.isLoading}
          cfg={cfg.mapa}
          cola={cola}
          emitir={emitir}
          scan={scan}
          ping={ping}
          onVenta={setTicket}
          onMesaGuardada={() => setModo("mesas")}
        />
      )}
      {modo === "cotizacion" && (
        <CotizacionPanel pv={pv} carrito={carrito} filas={catalogo.filas} onCargada={aVenta} />
      )}
      {modo === "recoger" && <RecogerPanel pv={pv} caja={caja} />}
      {modo === "devolucion" && (
        <DevolucionPanel caja={caja} acceso={acceso} filas={catalogo.filas} />
      )}
      {modo === "inventario" && <InventarioPanel pv={pv} />}
      {modo === "despacho" && (
        <DespachoPanel
          pv={pv}
          carrito={carrito}
          filas={catalogo.filas}
          cfg={cfg.mapa}
          onAgregado={aVenta}
        />
      )}
      {modo === "mesas" && <MesasPanel pv={pv} carrito={carrito} onAbierta={aVenta} />}

      <CerrarCajaDialog
        open={dialogo === "cerrar"}
        onClose={() => setDialogo(null)}
        caja={caja}
        pv={pv}
        acceso={acceso}
      />
      <MovimientoDialog
        open={dialogo === "movimiento"}
        onClose={() => setDialogo(null)}
        caja={caja}
      />
      <RetenidasDialog
        open={dialogo === "retenidas"}
        onClose={() => setDialogo(null)}
        pv={pv}
        carrito={carrito}
      />
      <AlertasDialog
        open={dialogo === "alertas"}
        onClose={() => setDialogo(null)}
        alertas={alertas}
      />
      <TicketDialog venta={ticket} onClose={() => setTicket(null)} />
    </div>
  );
}
