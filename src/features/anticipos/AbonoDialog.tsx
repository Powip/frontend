"use client";

import { Loader2, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  type AnticipoDetalle,
  anticipoError,
  type MetodoAbono,
  registrarAbono,
  subirCaptura,
} from "@/services/anticiposService";
import {
  btnOutline,
  btnPrimary,
  Campo,
  fieldCls,
  Kv,
  Nota,
  useAnticiposAcceso,
  useNombreUsuario,
} from "./AnticiposUi";
import { METODO_LABEL, METODOS_TIENDA, money, nuevaClave, round2 } from "./anticiposFormat";

/** Registrar abono en tienda: nace APROBADO y emite su comprobante o constancia (según la regla). */
export function AbonoDialog({
  anticipo,
  onClose,
  onGuardado,
  metodos = METODOS_TIENDA,
}: {
  anticipo: AnticipoDetalle | null;
  onClose: () => void;
  onGuardado: (r: { abonoId: string; anticipo: AnticipoDetalle; aviso: string | null }) => void;
  metodos?: MetodoAbono[];
}) {
  const acceso = useAnticiposAcceso();
  const usuario = useNombreUsuario();
  const [monto, setMonto] = useState("");
  const [metodo, setMetodo] = useState<MetodoAbono>(metodos[0]);
  const [nOp, setNOp] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const enviando = useRef(false);
  const clave = useRef(nuevaClave());

  const saldo = anticipo?.avance.saldo ?? 0;
  const minimo = anticipo?.reglas.abono_min ?? 0;
  const sugerido = useMemo(() => {
    if (!anticipo) return 0;
    const prox = anticipo.proxima_cuota?.monto ?? anticipo.cuota_sugerida ?? saldo;
    return round2(Math.min(saldo, Math.max(prox, Math.min(minimo, saldo))));
  }, [anticipo, saldo, minimo]);

  const sugeridoRef = useRef(sugerido);
  sugeridoRef.current = sugerido;
  const metodoInicial = metodos[0];
  const anticipoId = anticipo?.id;
  useEffect(() => {
    if (!anticipoId) return;
    setMonto(sugeridoRef.current ? String(sugeridoRef.current) : "");
    setMetodo(metodoInicial);
    setNOp("");
    setFile(null);
    setError("");
    clave.current = nuevaClave();
  }, [anticipoId, metodoInicial]);

  if (!anticipo) return null;
  const electronico = anticipo.reglas.comprobante === "ELECTRONICO";

  async function guardar() {
    if (enviando.current || !anticipo) return;
    const m = round2(Number(monto));
    if (!(m > 0)) return setError("El monto debe ser mayor a 0.");
    if (m > saldo + 0.001) return setError(`El monto supera el saldo pendiente (${money(saldo)})`);
    if (m + 0.001 < minimo && Math.abs(m - saldo) > 0.001)
      return setError(`El abono mínimo es ${money(minimo)}`);
    enviando.current = true;
    setGuardando(true);
    setError("");
    try {
      const captura_url = file ? await subirCaptura(file) : undefined;
      const r = await registrarAbono(anticipo.id, {
        monto: m,
        metodo,
        n_operacion: nOp.trim() || undefined,
        captura_url,
        registrado_por_nombre: usuario,
        idempotency_key: clave.current,
      });
      toast.success(`Abono N° ${r.numero} registrado`);
      if (r.aviso_operacion) toast.warning(r.aviso_operacion);
      onGuardado({ abonoId: r.abono_id, anticipo: r.anticipo, aviso: r.aviso_operacion });
    } catch (e) {
      setError(anticipoError(e));
    } finally {
      enviando.current = false;
      setGuardando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !guardando && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Registrar abono · {anticipo.codigo}</DialogTitle>
          <DialogDescription>
            {anticipo.cliente.nombre} · lleva {money(anticipo.avance.abonado)} de{" "}
            {money(anticipo.avance.meta)}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo
            label="Monto (S/) *"
            hint={`Saldo pendiente: ${money(saldo)} · mínimo ${money(minimo)}`}
          >
            <input
              className={fieldCls}
              type="number"
              min={0}
              step="0.1"
              inputMode="decimal"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              aria-label="Monto del abono"
            />
          </Campo>
          <Campo label="Método *">
            <select
              className={fieldCls}
              value={metodo}
              onChange={(e) => setMetodo(e.target.value as MetodoAbono)}
              aria-label="Método"
            >
              {metodos.map((m) => (
                <option key={m} value={m}>
                  {METODO_LABEL[m]}
                </option>
              ))}
            </select>
          </Campo>
          <Campo
            label="N° de operación"
            hint={metodo === "EFECTIVO" ? "Opcional en efectivo" : undefined}
          >
            <input
              className={fieldCls}
              value={nOp}
              maxLength={40}
              onChange={(e) => setNOp(e.target.value)}
              aria-label="N° de operación"
            />
          </Campo>
          <Campo label="Captura (opcional)">
            <label className={`${btnOutline} w-full cursor-pointer justify-start truncate`}>
              <Upload className="h-4 w-4 shrink-0" />
              <span className="truncate">{file ? file.name : "Subir imagen"}</span>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
          </Campo>
        </div>
        <div className="rounded-lg border bg-muted/20 px-3 py-1">
          <Kv k="Registrado por" v={`${usuario} (tú) · ${acceso.data?.rol ?? ""}`} />
          <Kv k="Vendedora del anticipo" v={anticipo.vendedor.nombre || "—"} />
        </div>
        <Nota>
          Al guardar queda aprobado por ti y se emite{" "}
          {electronico ? "la boleta/factura electrónica de anticipo" : "la constancia de abono"}.
          Puedes enviarla al cliente por WhatsApp.
        </Nota>
        {error && (
          <p className="text-sm font-medium text-red-600" role="alert">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className={btnOutline} onClick={onClose} disabled={guardando}>
            Cancelar
          </button>
          <button type="button" className={btnPrimary} onClick={guardar} disabled={guardando}>
            {guardando && <Loader2 className="h-4 w-4 animate-spin" />} Guardar abono
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
