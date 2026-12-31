"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { mensajeError, validarPagosService, type CuentaTienda } from "@/services/validarPagosService";

const METODOS = ["YAPE", "PLIN", "BCP", "BANCO_NACION", "TRANSFERENCIA", "MERCADO_PAGO"];

/** Lista, alta, cambio de nombre y baja de cuentas. Se usa en el modal de Validar pagos y en Configuración › Medios de pago. */
export function CuentasPanel({ cuentas, onCambio }: { cuentas: CuentaTienda[]; onCambio: () => void }) {
  const [metodo, setMetodo] = useState("YAPE");
  const [numero, setNumero] = useState("");
  const [alias, setAlias] = useState("");
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [nombreNuevo, setNombreNuevo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const empezarEditar = (c: CuentaTienda) => { setEditandoId(c.id); setNombreNuevo(c.alias ?? c.entidad ?? ""); };
  const guardarNombre = async (id: string) => {
    setGuardando(true);
    try {
      await validarPagosService.editarCuenta(id, { alias: nombreNuevo.trim() });
      setEditandoId(null); onCambio();
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo cambiar el nombre."));
    } finally {
      setGuardando(false);
    }
  };
  const crear = async () => {
    try {
      // Si ese número estaba desactivado, el servidor lo vuelve a activar con el nombre nuevo.
      await validarPagosService.crearCuenta({ metodo, numero, alias: alias || undefined });
      setNumero(""); setAlias(""); onCambio();
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo guardar la cuenta."));
    }
  };
  return (
    <div className="space-y-3">
      <ul className="divide-y rounded-lg border text-sm">
        {cuentas.length === 0 && <li className="px-3 py-3 text-[#6B7280]">Aún no hay cuentas.</li>}
        {cuentas.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-2">
            {editandoId === c.id ? (
              <>
                <Input
                  value={nombreNuevo}
                  maxLength={80}
                  onChange={(e) => setNombreNuevo(e.target.value)}
                  aria-label={`Nombre de la cuenta ${c.numero}`}
                  data-testid="cuenta-nombre"
                  className="h-8"
                />
                <div className="flex shrink-0 gap-1">
                  <Button size="sm" disabled={guardando || !nombreNuevo.trim()} onClick={() => guardarNombre(c.id)} data-testid="cuenta-nombre-guardar">Guardar</Button>
                  <Button size="sm" variant="ghost" disabled={guardando} onClick={() => setEditandoId(null)}>Cancelar</Button>
                </div>
              </>
            ) : (
              <>
                <span className="min-w-0 break-words">{c.alias ?? c.entidad} · {c.numero} {!c.activo && <em className="text-xs text-[#6B7280]">(inactiva)</em>}</span>
                {c.activo && (
                  <div className="flex shrink-0 gap-1">
                    <Button size="sm" variant="outline" onClick={() => empezarEditar(c)} data-testid="cuenta-editar">Editar</Button>
                    <Button size="sm" variant="outline" onClick={async () => { try { await validarPagosService.desactivarCuenta(c.id); onCambio(); } catch (e) { toast.error(mensajeError(e, "No se pudo desactivar la cuenta.")); } }}>Desactivar</Button>
                  </div>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-[120px_1fr_1fr_auto] gap-2">
        <select className="h-9 rounded-md border px-2 text-sm" value={metodo} onChange={(e) => setMetodo(e.target.value)}>
          {METODOS.map((m) => <option key={m} value={m}>{m.replace("_", " ")}</option>)}
        </select>
        <Input placeholder="Número o celular" value={numero} onChange={(e) => setNumero(e.target.value)} data-testid="cuenta-numero" />
        <Input placeholder="Alias (opcional)" value={alias} onChange={(e) => setAlias(e.target.value)} />
        <Button disabled={numero.trim().length < 3} onClick={crear} data-testid="cuenta-guardar">Agregar</Button>
      </div>
    </div>
  );
}

export function CuentasAdmin({ abierto, onCerrar, cuentas, onCambio }: { abierto: boolean; onCerrar: () => void; cuentas: CuentaTienda[]; onCambio: () => void }) {
  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="sm:max-w-lg" data-testid="modal-cuentas">
        <DialogHeader>
          <DialogTitle className="font-[Montserrat]">Cuentas de la tienda</DialogTitle>
          <DialogDescription>A dónde llegan los pagos. Sirven para el filtro por cuenta y el precuadre.</DialogDescription>
        </DialogHeader>
        <CuentasPanel cuentas={cuentas} onCambio={onCambio} />
      </DialogContent>
    </Dialog>
  );
}
