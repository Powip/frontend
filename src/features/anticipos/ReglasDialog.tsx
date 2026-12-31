"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import QuotationPaymentSettings from "@/components/quotations/QuotationPaymentSettings";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  anticipoError,
  getReglas,
  guardarReglas,
  type ReglasAnticipo,
} from "@/services/anticiposService";
import {
  ANTICIPOS_KEYS,
  btnOutline,
  btnPrimary,
  Cargando,
  Nota,
  Segmentado,
  useAnticiposAcceso,
  useNombreUsuario,
} from "./AnticiposUi";
import { fechaHora } from "./anticiposFormat";

function Bloque({
  titulo,
  ayuda,
  children,
}: {
  titulo: string;
  ayuda: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border bg-card p-4">
      <h3 className="text-sm font-semibold">{titulo}</h3>
      <p className="mb-3 mt-0.5 text-xs text-muted-foreground">{ayuda}</p>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function Numero({
  value,
  onChange,
  min,
  max,
  step = 1,
  disabled,
  ancho = "w-20",
  testId,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  ancho?: string;
  testId?: string;
}) {
  return (
    <input
      type="number"
      inputMode="decimal"
      min={min}
      max={max}
      step={step}
      value={Number.isFinite(value) ? value : ""}
      disabled={disabled}
      data-testid={testId}
      onChange={(e) => onChange(e.target.value === "" ? Number.NaN : Number(e.target.value))}
      className={`${ancho} rounded-lg border border-input bg-background px-2 py-1.5 text-center text-sm font-semibold tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:bg-muted/50`}
    />
  );
}

function Linea({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2 text-sm">{children}</div>;
}

const LIMITES: Array<{
  k: keyof ReglasAnticipo;
  min: number;
  max: number;
  nombre: string;
  entero?: boolean;
}> = [
  { k: "stock_pct", min: 1, max: 100, nombre: "% para reservar", entero: true },
  { k: "penalidad_pct", min: 0, max: 100, nombre: "Penalidad" },
  { k: "ext_dias", min: 1, max: 365, nombre: "Días de extensión", entero: true },
  { k: "plazo_max_dias", min: 7, max: 730, nombre: "Plazo máximo", entero: true },
  { k: "abono_min", min: 0, max: 99999, nombre: "Abono mínimo" },
  { k: "riesgo_dias", min: 1, max: 365, nombre: "Días para «En riesgo»", entero: true },
  { k: "recordatorio_dias", min: 0, max: 30, nombre: "Días del recordatorio", entero: true },
];

function validar(r: ReglasAnticipo): string {
  for (const l of LIMITES) {
    const v = r[l.k] as number;
    if (!Number.isFinite(v) || v < l.min || v > l.max)
      return `${l.nombre}: entre ${l.min} y ${l.max}.`;
    if (l.entero && !Number.isInteger(v)) return `${l.nombre}: usa un número entero.`;
  }
  return "";
}

/** Reglas de anticipos por tienda. Solo admin las cambia; se aplican a los anticipos nuevos. */
export function ReglasDialog({
  open,
  storeId,
  tiendaNombre,
  onClose,
}: {
  open: boolean;
  storeId: string | null;
  tiendaNombre?: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const usuario = useNombreUsuario();
  const acceso = useAnticiposAcceso();
  const puedeEditar = !!acceso.data?.es_admin;
  const q = useQuery({
    queryKey: ANTICIPOS_KEYS.reglas(storeId),
    queryFn: () => getReglas(storeId as string),
    enabled: open && !!storeId,
  });
  const [r, setR] = useState<ReglasAnticipo | null>(null);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (open && q.data) {
      setR({ ...q.data.reglas });
      setError("");
    }
  }, [open, q.data]);

  const set = <K extends keyof ReglasAnticipo>(k: K, v: ReglasAnticipo[K]) =>
    setR((prev) => (prev ? { ...prev, [k]: v } : prev));

  const guardar = async () => {
    if (!r || !storeId || guardando) return;
    const msg = validar(r);
    if (msg) {
      setError(msg);
      return;
    }
    setGuardando(true);
    setError("");
    try {
      const res = await guardarReglas(storeId, r, usuario || undefined);
      qc.setQueryData(ANTICIPOS_KEYS.reglas(storeId), res);
      toast.success("Reglas guardadas para los anticipos nuevos");
      onClose();
    } catch (e) {
      setError(anticipoError(e));
    } finally {
      setGuardando(false);
    }
  };

  const dis = !puedeEditar || guardando;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Reglas de anticipos{tiendaNombre ? ` · ${tiendaNombre}` : ""}</DialogTitle>
          <DialogDescription>
            Cada negocio decide cómo funcionan sus anticipos. Se aplican a los anticipos nuevos; los
            existentes conservan sus reglas.
          </DialogDescription>
        </DialogHeader>

        {q.isLoading || (!r && !q.isError) ? (
          <Cargando texto="Cargando reglas…" />
        ) : q.isError || !r ? (
          <Nota tone="danger">{anticipoError(q.error)}</Nota>
        ) : (
          <div className="space-y-3" data-testid="reglas-form">
            {!puedeEditar && (
              <Nota tone="warn">
                Solo un administrador puede cambiar las reglas. Puedes verlas.
              </Nota>
            )}
            {q.data && (
              <p className="text-[11px] text-muted-foreground">
                {q.data.personalizada
                  ? `Personalizadas${q.data.actualizado_por ? ` por ${q.data.actualizado_por}` : ""}${q.data.actualizado_en ? ` · ${fechaHora(q.data.actualizado_en)}` : ""}`
                  : "Reglas por defecto (aún no se personalizaron para esta tienda)."}
              </p>
            )}

            <div className="grid gap-3 md:grid-cols-2">
              <Bloque
                titulo="Precio"
                ayuda="¿Qué precio se cobra si el producto cambia de precio mientras el cliente abona?"
              >
                <Segmentado
                  value={r.precio}
                  disabled={dis}
                  onChange={(v) => set("precio", v)}
                  options={[
                    { value: "CONGELADO", label: "Congelado al crear" },
                    { value: "DEL_DIA", label: "Precio del día al convertir" },
                  ]}
                />
              </Bloque>

              <Bloque
                titulo="Reserva de stock"
                ayuda="¿Cuándo se aparta el producto en el almacén? (solo producto en stock)"
              >
                <Segmentado
                  value={r.stock}
                  disabled={dis}
                  onChange={(v) => set("stock", v)}
                  options={[
                    { value: "NO", label: "No reservar" },
                    { value: "PRIMER", label: "Desde el primer abono" },
                    { value: "PCT", label: "Al llegar a un %" },
                    { value: "CONV", label: "Al convertir" },
                  ]}
                />
                {r.stock === "PCT" && (
                  <Linea>
                    Reservar al llegar al
                    <Numero
                      value={r.stock_pct}
                      min={1}
                      max={100}
                      disabled={dis}
                      onChange={(v) => set("stock_pct", v)}
                      testId="regla-stock-pct"
                    />
                    % abonado
                  </Linea>
                )}
              </Bloque>

              <Bloque titulo="Si el cliente desiste" ayuda="¿Qué pasa con lo abonado si cancela?">
                <Segmentado
                  value={r.desiste}
                  disabled={dis}
                  onChange={(v) => set("desiste", v)}
                  options={[
                    { value: "TOTAL", label: "Se devuelve todo" },
                    { value: "PENALIDAD", label: "Se devuelve con penalidad" },
                    { value: "SALDO", label: "Solo saldo a favor" },
                  ]}
                />
                {r.desiste === "PENALIDAD" && (
                  <Linea>
                    Penalidad:
                    <Numero
                      value={r.penalidad_pct}
                      min={0}
                      max={100}
                      step={0.5}
                      disabled={dis}
                      onChange={(v) => set("penalidad_pct", v)}
                      testId="regla-penalidad"
                    />
                    % de lo abonado
                  </Linea>
                )}
              </Bloque>

              <Bloque
                titulo="Si vence la fecha límite"
                ayuda="Cuando el cliente no completa a tiempo."
              >
                <Segmentado
                  value={r.vence}
                  disabled={dis}
                  onChange={(v) => set("vence", v)}
                  options={[
                    { value: "EXTENDER", label: "Extender automático" },
                    { value: "SALDO", label: "Pasar a saldo a favor" },
                    { value: "DEVOLVER", label: "Devolver" },
                    { value: "DECIDE", label: "Decide la tienda" },
                  ]}
                />
                {(r.vence === "EXTENDER" || r.vence === "DECIDE") && (
                  <Linea>
                    Extender
                    <Numero
                      value={r.ext_dias}
                      min={1}
                      max={365}
                      disabled={dis}
                      onChange={(v) => set("ext_dias", v)}
                      testId="regla-ext-dias"
                    />
                    días
                  </Linea>
                )}
                {r.vence === "SALDO" && (
                  <p className="text-xs text-muted-foreground">
                    Si ya hay abonos no se cierra solo: se mantiene la reserva y la tienda decide si extiende, pasa a
                    saldo a favor o devuelve.
                  </p>
                )}
                <Linea>
                  Plazo máximo de un anticipo:
                  <Numero
                    value={r.plazo_max_dias}
                    min={7}
                    max={730}
                    disabled={dis}
                    onChange={(v) => set("plazo_max_dias", v)}
                    testId="regla-plazo-max"
                  />
                  días
                </Linea>
              </Bloque>

              <Bloque
                titulo="Comprobante de cada abono"
                ayuda="Qué recibe el cliente cada vez que abona. Valídalo con tu contador según tu régimen."
              >
                <Segmentado
                  value={r.comprobante}
                  disabled={dis}
                  onChange={(v) => set("comprobante", v)}
                  options={[
                    { value: "ELECTRONICO", label: "Boleta/factura electrónica de anticipo" },
                    { value: "CONSTANCIA", label: "Solo constancia de abono" },
                  ]}
                />
                {r.comprobante === "ELECTRONICO" ? (
                  <Nota>
                    Se emite desde Facturación SUNAT al aprobar cada abono. Al convertir, el
                    comprobante final descuenta los anticipos. Si se devuelve, se emite nota de
                    crédito.
                  </Nota>
                ) : (
                  <Nota>
                    La constancia es un PDF interno (no tributario) con QR al link. El comprobante
                    electrónico se emite una sola vez, al convertir en venta.
                  </Nota>
                )}
              </Bloque>

              <Bloque titulo="Seguimiento" ayuda="Mínimos y avisos.">
                <Linea>
                  Abono mínimo S/
                  <Numero
                    value={r.abono_min}
                    min={0}
                    max={99999}
                    step={1}
                    ancho="w-24"
                    disabled={dis}
                    onChange={(v) => set("abono_min", v)}
                    testId="regla-abono-min"
                  />
                </Linea>
                <Linea>
                  «En riesgo» tras
                  <Numero
                    value={r.riesgo_dias}
                    min={1}
                    max={365}
                    disabled={dis}
                    onChange={(v) => set("riesgo_dias", v)}
                    testId="regla-riesgo"
                  />
                  días sin abonar
                </Linea>
                <Linea>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[#4C2FB5]"
                      checked={r.recordatorio}
                      disabled={dis}
                      onChange={(e) => set("recordatorio", e.target.checked)}
                      data-testid="regla-recordatorio"
                    />
                    Recordatorio WhatsApp
                  </label>
                  <Numero
                    value={r.recordatorio_dias}
                    min={0}
                    max={30}
                    disabled={dis || !r.recordatorio}
                    onChange={(v) => set("recordatorio_dias", v)}
                    testId="regla-recordatorio-dias"
                  />
                  día(s) antes
                </Linea>
              </Bloque>
            </div>

            {error && <Nota tone="danger">{error}</Nota>}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
          <button type="button" className={btnOutline} onClick={onClose}>
            {puedeEditar ? "Cancelar" : "Cerrar"}
          </button>
          {puedeEditar && (
            <button
              type="button"
              className={btnPrimary}
              disabled={!r || guardando}
              onClick={guardar}
              data-testid="guardar-reglas"
            >
              {guardando && <Loader2 className="h-4 w-4 animate-spin" />}
              Guardar reglas
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Datos de cobro: los mismos de Cotizaciones (Yape, cuentas). Se muestran en el link del cliente. */
export function DatosCobroDialog({
  open,
  storeId,
  onClose,
}: {
  open: boolean;
  storeId: string | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Datos de cobro</DialogTitle>
          <DialogDescription>
            Los mismos de Cotizaciones. Se muestran en el link del cliente para que abone.
          </DialogDescription>
        </DialogHeader>
        {storeId ? (
          <QuotationPaymentSettings storeId={storeId} />
        ) : (
          <Nota tone="warn">Elige una tienda.</Nota>
        )}
        <div className="flex justify-end border-t pt-3">
          <button type="button" className={btnOutline} onClick={onClose}>
            Cerrar
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
