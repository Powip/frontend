import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useRetornosPedido } from "@/hooks/useRetornos";
import { Aviso } from "../piezas";
import { avisoPedido } from "./textos";

/** FEAT-48 §11 — en el pedido: en qué va su retorno, o cómo terminó. */
export function AvisoRetorno({ orderId }: { orderId: string }) {
  const r = useRetornosPedido(orderId, true).data?.retornos.find((x) => x.estado !== "cancelado");
  if (!r) return null;
  const { titulo, detalle, cerrado } = avisoPedido(r);
  const vista = cerrado ? "&vista=cerrados" : r.estado === "recibido" ? "&vista=resolver" : r.estado === "por_pedir" ? "" : "&vista=retornos";
  return (
    <Aviso
      icono="📦"
      testId="aviso-retorno"
      titulo={titulo}
      accion={
        <Button asChild size="sm" variant="outline">
          <Link href={`/operaciones/guias?tab=por-recoger${vista}${vista ? `&q=${encodeURIComponent(r.orderNumber)}` : ""}`}>{cerrado ? "Ver historial" : "Ver seguimiento"}</Link>
        </Button>
      }
    >
      {detalle}
    </Aviso>
  );
}
