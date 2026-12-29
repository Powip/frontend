import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export async function copiarMensaje(texto: string) {
  try {
    await navigator.clipboard.writeText(texto);
    toast.success("Mensaje copiado.");
  } catch {
    toast.error("No se pudo copiar. Selecciona el texto y cópialo a mano.");
  }
}

/** FEAT-44 — lo que se le escribe al cliente sobre su cambio. Solo se copia: no se envía nada. */
export function MensajeCliente({ texto }: { texto: string }) {
  return (
    <details className="rounded-lg border px-4 py-3 text-sm">
      <summary className="cursor-pointer font-semibold">Mensaje para el cliente</summary>
      <p className="my-2 whitespace-pre-line" data-testid="mensaje-cliente">{texto}</p>
      <Button type="button" size="sm" variant="outline" onClick={() => void copiarMensaje(texto)}>Copiar mensaje</Button>
    </details>
  );
}
