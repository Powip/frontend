"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { mensajeError, validarPagosService, type CuentaTienda } from "@/services/validarPagosService";

const METODOS = ["YAPE", "PLIN", "BCP", "BANCO_NACION", "TRANSFERENCIA", "MERCADO_PAGO"];

export function CuentasAdmin({ abierto, onCerrar, cuentas, onCambio }: { abierto: boolean; onCerrar: () => void; cuentas: CuentaTienda[]; onCambio: () => void }) {
  const [metodo, setMetodo] = useState("YAPE");
  const [numero, setNumero] = useState("");
  const [alias, setAlias] = useState("");
  const crear = async () => {
    try {
      await validarPagosService.crearCuenta({ metodo, numero, alias: alias || undefined });
      setNumero(""); setAlias(""); onCambio();
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo guardar la cuenta."));
    }
  };
  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="sm:max-w-lg" data-testid="modal-cuentas">
        <DialogHeader>
          <DialogTitle className="font-[Montserrat]">Cuentas de la tienda</DialogTitle>
          <DialogDescription>A dónde llegan los pagos. Sirven para el filtro por cuenta y el precuadre.</DialogDescription>
        </DialogHeader>
        <ul className="divide-y rounded-lg border text-sm">
          {cuentas.length === 0 && <li className="px-3 py-3 text-[#6B7280]">Aún no hay cuentas.</li>}
          {cuentas.map((c) => (
            <li key={c.id} className="flex items-center justify-between px-3 py-2">
              <span>{c.alias ?? c.entidad} · {c.numero} {!c.activo && <em className="text-xs text-[#6B7280]">(inactiva)</em>}</span>
              {c.activo && <Button size="sm" variant="outline" onClick={async () => { await validarPagosService.desactivarCuenta(c.id); onCambio(); }}>Desactivar</Button>}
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
      </DialogContent>
    </Dialog>
  );
}
