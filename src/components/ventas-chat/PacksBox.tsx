"use client";
import { useEffect, useState } from "react";
import { Gift, Loader2, Plus, Send } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { errorMessage, money } from "@/components/quotations/quotationHelpers";
import { useCorePacks, usePackSettings } from "@/hooks/useCrmStoreProducts";
import { crmKeys } from "@/lib/crmSse";
import { sendPackToChat } from "@/services/crmService";
import type { PackView } from "@/services/packsService";
import type { MessagePage } from "@/types/crm";
import type { CartLine } from "./chatQuote";
import PackTallasDialog from "./PackTallasDialog";
import {
  markPackLines,
  packAvailable,
  packCartLine,
  packSavings,
  packsForBox,
  packUnits,
  upsertPackLine,
  type CartPackInfo,
} from "./packsChat";

interface Props {
  conversationId: string;
  storeId: string;
  storeName: string;
  inventoryId: string;
  cart: CartLine[];
  setCart: (update: (prev: CartLine[]) => CartLine[]) => void;
}

/**
 * Packs en el panel del pedido (CRM v16, 18.2): «Packs en el pedido» (tallas de cada prenda) y
 * «Packs de {tienda}» con Enviar (foto y precio al cliente) y Agregar (elige tallas y colores).
 */
export default function PacksBox({ conversationId, storeId, storeName, inventoryId, cart, setCart }: Props) {
  const packsQ = useCorePacks(!!storeId);
  const settingsQ = usePackSettings(!!storeId);
  const [editing, setEditing] = useState<{ pack: PackView; line?: CartLine } | null>(null);
  const qc = useQueryClient();
  const packs = packsQ.data ?? [];

  // Un pack agregado desde el buscador normal se marca como pack («a elegir» queda sin tallas).
  useEffect(() => {
    if (packs.length) setCart((prev) => markPackLines(prev, packs));
  }, [packs, cart, setCart]);

  const send = useMutation({
    mutationFn: (pack: PackView) => sendPackToChat(conversationId, pack.id),
    onSuccess: (result) => {
      qc.setQueryData<MessagePage>(crmKeys.messages(conversationId), (old) => {
        if (!old) return old;
        const fresh = result.messages.filter((m) => !old.items.some((o) => o.id === m.id));
        return fresh.length ? { ...old, items: [...old.items, ...fresh] } : old;
      });
      qc.invalidateQueries({ queryKey: crmKeys.conversations });
      qc.invalidateQueries({ queryKey: crmKeys.conversation(conversationId) });
      toast.success(result.photoSent ? "Foto y precio del pack enviados" : "Precio del pack enviado");
    },
    onError: (e) => toast.error(errorMessage(e, "No se pudo enviar el pack.")),
  });

  const packOf = (line: CartLine) => packs.find((p) => p.variantId === line.productVariantId);
  const inCart = cart.filter((l) => l.pack && packOf(l));
  const productIds = new Set(
    cart.filter((l) => !l.pack && l.productId).map((l) => (l.productId as string).toLowerCase()),
  );
  const offered = packsForBox(packs, settingsQ.data?.hiddenPackIds ?? [], productIds);
  if (!inCart.length && !offered.length) return null;

  const accept = (pack: PackView, info: CartPackInfo, line?: CartLine) => {
    const next = packCartLine(pack, info, packAvailable(pack, inventoryId), line?.quantity ?? 1);
    setCart((prev) =>
      line
        ? prev.map((l) => (l.productVariantId === line.productVariantId ? { ...next, promoId: l.promoId } : l))
        : upsertPackLine(prev, next),
    );
    setEditing(null);
    toast.success(`${pack.name} en el pedido`);
  };

  return (
    <>
      {inCart.length > 0 && (
        <section aria-label="Packs en el pedido" className="space-y-1.5 rounded-md border p-2" data-testid="packs-in-cart">
          <p className="flex items-center gap-1 text-sm font-semibold">
            <Gift className="h-4 w-4 text-primary" aria-hidden />
            Packs en el pedido
          </p>
          <ul className="space-y-1.5">
            {inCart.map((l) => {
              const pack = packOf(l)!;
              const missing = !!l.pack?.missingPicks;
              return (
                <li key={l.productVariantId} className="flex items-center justify-between gap-2">
                  <div className="min-w-0 text-sm">
                    <p className="break-words font-medium">
                      {pack.name} ×{l.quantity}
                    </p>
                    <p className={missing ? "text-xs text-destructive" : "break-words text-xs text-muted-foreground"}>
                      {missing ? "Faltan tallas y colores" : (l.pack?.picks ?? []).join(" · ")}
                    </p>
                  </div>
                  {l.pack?.packType === "CHOOSE" && (
                    <Button
                      type="button"
                      size="sm"
                      variant={missing ? "default" : "outline"}
                      disabled={!inventoryId}
                      onClick={() => setEditing({ pack, line: l })}
                    >
                      {missing ? "Elegir tallas" : "Cambiar"}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {offered.length > 0 && (
        <section
          aria-label={`Packs de ${storeName || "la tienda"}`}
          className="space-y-1.5 rounded-md border p-2"
          data-testid="packs-box"
        >
          <p className="flex items-center gap-1 text-sm font-semibold">
            <Gift className="h-4 w-4 text-primary" aria-hidden />
            Packs de {storeName || "la tienda"}
          </p>
          <ul className="space-y-1.5">
            {offered.map(({ pack, includes }) => {
              const available = packAvailable(pack, inventoryId);
              const complete = available === null || available > 0;
              const saving = packSavings(pack);
              return (
                <li key={pack.id} className="flex items-center gap-2" data-testid="pack-offer">
                  {pack.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={pack.imageUrl} alt="" className="h-10 w-10 shrink-0 rounded-md border object-cover" />
                  ) : (
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md border bg-muted">
                      <Gift className="h-4 w-4 text-muted-foreground" aria-hidden />
                    </span>
                  )}
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="break-words font-medium">{pack.name}</p>
                    {includes && (
                      <span className="inline-block whitespace-nowrap rounded-full bg-primary/10 px-1.5 py-0 text-[10.5px] font-medium text-primary">
                        Incluye su producto
                      </span>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {packUnits(pack)} prendas · {money(pack.price)}
                      {saving > 0 && ` · ahorra ${money(saving)}`} ·{" "}
                      {complete ? (
                        available === null ? (
                          "stock sin confirmar"
                        ) : (
                          `${available} disp.`
                        )
                      ) : (
                        <b className="text-destructive">sin stock completo</b>
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      title="Enviar foto y precio"
                      aria-label={`Enviar foto y precio de ${pack.name}`}
                      disabled={!complete || send.isPending}
                      onClick={() => send.mutate(pack)}
                    >
                      {send.isPending && send.variables?.id === pack.id ? <Loader2 className="animate-spin" /> : <Send />}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label={`Agregar ${pack.name}`}
                      disabled={!complete || !inventoryId}
                      onClick={() => setEditing({ pack })}
                    >
                      <Plus />
                      Agregar
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {editing && (
        <PackTallasDialog
          pack={editing.pack}
          storeId={storeId}
          inventoryId={inventoryId}
          initial={editing.line?.pack}
          packs={editing.line?.quantity ?? 1}
          onCancel={() => setEditing(null)}
          onAccept={(info) => accept(editing.pack, info, editing.line)}
        />
      )}
    </>
  );
}

