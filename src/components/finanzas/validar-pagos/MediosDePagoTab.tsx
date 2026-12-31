"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { mensajeError, validarPagosService } from "@/services/validarPagosService";
import { CuentasPanel } from "./CuentasAdmin";

/**
 * Configuración › Medios de pago: cada empresa crea sus propios medios («Yape Christian», «BCP Soles»…),
 * los renombra o los desactiva. Son las mismas cuentas de Finanzas › Validar pagos › Cuentas.
 * Al vender o registrar un pago se elige el medio por su nombre; se guarda el método base y la cuenta.
 */
export default function MediosDePagoTab() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["vp-cuentas"],
    queryFn: () => validarPagosService.cuentas(),
    retry: false,
  });
  const refrescar = () => {
    qc.invalidateQueries({ queryKey: ["vp-cuentas"] });
    qc.invalidateQueries({ queryKey: ["payment-store-accounts"] });
    qc.invalidateQueries({ queryKey: ["sale-store-accounts"] });
  };

  return (
    <Card data-testid="medios-de-pago-tab">
      <CardHeader>
        <CardTitle>Medios de pago</CardTitle>
        <p className="text-sm text-muted-foreground">
          Crea los medios por donde te pagan, con el nombre que usa tu equipo (por ejemplo «Yape Christian»). Después se eligen por su
          nombre en Registrar venta y en la ventana de pagos del pedido. Si no creas ninguno, todo sigue como hoy.
        </p>
      </CardHeader>
      <CardContent>
        {q.isLoading ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : q.isError ? (
          <p className="text-sm text-destructive" data-testid="medios-de-pago-error">
            {mensajeError(q.error, "Solo quien administra los pagos puede ver y cambiar los medios de pago.")}
          </p>
        ) : (
          <CuentasPanel cuentas={q.data ?? []} onCambio={refrescar} />
        )}
      </CardContent>
    </Card>
  );
}
