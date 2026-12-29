"use client";
import Link from "next/link";
import { Gift, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { crmError } from "@/services/crmService";
import { useSavePolicy, useStorePolicy } from "@/hooks/useCrmOrderPanel";
import { storeProductKeys, useStorePromos } from "@/hooks/useCrmStoreProducts";
import type { CorePromo, PromoPriceRule } from "@/types/crmStoreProducts";
import { CRM_UNREACHABLE } from "./ConversationList";
import {
  CRM_PROMO_CHANNEL,
  PRICE_RULE_OPTIONS,
  PRICE_RULE_QUESTION,
  PROMOS_BANNER,
  channelLabel,
  promoChatState,
} from "./corePromos";

const day = (v: string | null): string =>
  v ? new Date(v).toLocaleDateString("es-PE") : "—";

function ChatState({ p }: { p: CorePromo }) {
  const s = promoChatState(p);
  if (s === "applies") return <Badge variant="success">Se aplica</Badge>;
  if (s === "ended") return <Badge variant="secondary">Terminada</Badge>;
  return (
    <span className="text-xs text-muted-foreground">Sin canal POWIP CRM</span>
  );
}

/** «Promociones de Core» en «Productos en venta» (CRM v16, 17.2). Solo lectura: se crean en Core. */
export default function CorePromosTab({
  storeId,
  storeName,
  canEdit,
}: {
  storeId: string;
  storeName: string;
  canEdit: boolean;
}) {
  const qc = useQueryClient();
  const promosQ = useStorePromos(storeId);
  const policyQ = useStorePolicy(storeId, canEdit);
  const save = useSavePolicy();
  const rule = promosQ.data?.priceRule ?? "menor";
  const promos = promosQ.data?.promos ?? [];

  const setRule = (value: PromoPriceRule) => {
    const policy = policyQ.data;
    if (!policy) return;
    const { saved: _saved, ...rest } = policy;
    save.mutate(
      { ...rest, storeId, promoPriceRule: value },
      {
        onSuccess: () =>
          qc.invalidateQueries({ queryKey: storeProductKeys.promos(storeId) }),
        onError: (err) => toast.error(crmError(err).message),
      },
    );
  };

  return (
    <div className="space-y-3" data-testid="core-promos-tab">
      <div className="flex flex-wrap items-start gap-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
        <Gift className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
        <p className="min-w-0 flex-1 basis-56">{PROMOS_BANNER}</p>
        <Button asChild size="sm" variant="outline">
          <Link href="/packs-promos">Abrir en Core</Link>
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-card p-3 text-sm">
        <label htmlFor="promo-price-rule" className="font-medium">
          {PRICE_RULE_QUESTION}
        </label>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          {save.isPending && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          )}
          <select
            id="promo-price-rule"
            className="h-9 w-full max-w-full rounded-md border bg-background px-2 text-sm disabled:opacity-60 sm:w-auto"
            value={rule}
            disabled={
              !canEdit || !policyQ.data || save.isPending || promosQ.isLoading
            }
            onChange={(e) => setRule(e.target.value as PromoPriceRule)}
          >
            {PRICE_RULE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-x-auto rounded-md border bg-card">
        {promosQ.isLoading ? (
          <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando promociones…
          </p>
        ) : promosQ.isError ? (
          <p role="alert" className="p-4 text-sm text-destructive">
            {crmError(promosQ.error).unreachable
              ? CRM_UNREACHABLE
              : crmError(promosQ.error).message}
          </p>
        ) : promos.length === 0 ? (
          <div className="flex flex-col items-center gap-1 p-8 text-center text-sm">
            <Gift className="h-6 w-6 text-muted-foreground" aria-hidden />
            <b>Sin promociones para {storeName || "esta tienda"}</b>
          </div>
        ) : (
          <table className="w-full min-w-[52rem] text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="p-2 font-medium">Tipo</th>
                <th className="p-2 font-medium">Promoción</th>
                <th className="p-2 font-medium">Regla</th>
                <th className="p-2 font-medium">Canales</th>
                <th className="p-2 font-medium">Fechas</th>
                <th className="p-2 font-medium">Productos / SKU</th>
                <th className="p-2 font-medium">Estado</th>
                <th className="p-2 font-medium">En el chat</th>
              </tr>
            </thead>
            <tbody>
              {promos.map((p) => {
                const skus = p.allProducts
                  ? null
                  : p.variantIds.length || p.productIds.length;
                return (
                  <tr
                    key={p.id}
                    className="border-b last:border-0 align-top"
                    data-testid="core-promo-row"
                  >
                    <td className="p-2">
                      <Badge variant="tag">{p.typeLabel}</Badge>
                    </td>
                    <td className="p-2">
                      <b className="break-words">{p.name}</b>
                      {p.combinable && (
                        <p className="text-xs text-muted-foreground">
                          Se puede combinar
                        </p>
                      )}
                    </td>
                    <td className="p-2">
                      <span className="whitespace-nowrap">{p.rule}</span>
                      {p.detail && (
                        <p className="text-xs text-muted-foreground">
                          {p.detail}
                        </p>
                      )}
                    </td>
                    <td className="p-2">
                      <div className="flex flex-wrap gap-1">
                        {p.channels.length === 0 ? (
                          <span className="text-xs text-muted-foreground">
                            Todos
                          </span>
                        ) : (
                          p.channels.map((c) => (
                            <span
                              key={c}
                              className={cn(
                                "rounded-full border px-2 py-0.5 text-[11px]",
                                c === CRM_PROMO_CHANNEL &&
                                  "border-primary bg-primary/10 font-semibold text-primary",
                              )}
                            >
                              {channelLabel(c)}
                            </span>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="p-2 text-xs">
                      {day(p.startsAt)}
                      <p className="text-muted-foreground">
                        hasta {day(p.endsAt)}
                      </p>
                    </td>
                    <td className="p-2 text-xs">
                      {skus === null
                        ? "Todos los productos"
                        : `${skus} ${p.variantIds.length ? "SKU" : "productos"}`}
                    </td>
                    <td className="p-2">
                      <Badge variant="success">Activa</Badge>
                    </td>
                    <td className="p-2">
                      <ChatState p={p} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {!canEdit && (
        <p className="text-xs text-muted-foreground">
          <Badge variant="outline">Solo lectura</Badge> La regla de precio la
          cambia una supervisora o la administradora.
        </p>
      )}
    </div>
  );
}
