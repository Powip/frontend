"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShalomAgencyField } from "@/components/shalom/ShalomAgencyField";
import DistrictPicker from "../DistrictPicker";
import { selectClass } from "../couriers/fields";
import { quoteShipping, shippingErrorMessage } from "../shippingService";
import type { ShippingQuote, ShippingRuleInput, ShippingRulesList } from "../types";
import { findDistrict } from "../ubigeo";
import { parseMoney, soles } from "./ruleDraft";

/** Espera antes de cotizar mientras se escribe (ms). */
export const SIMULATOR_DEBOUNCE_MS = 400;

const REGION_LABEL = { LIMA: "Lima", CALLAO: "Callao", PROVINCIA: "Provincia" } as const;
const STATUS_TONE: Record<string, string> = {
  OK: "text-emerald-700",
  NO_ATIENDE: "text-muted-foreground",
  SIN_TARIFA: "text-amber-700",
  POR_VIAJE: "text-muted-foreground",
};

/**
 * FEAT-39 T3 — «Probar una venta»: cotiza con la regla que está en pantalla (sin guardar) y la MISMA ruta que usará
 * Registrar venta, así el simulador y la venta dan lo mismo. Costo y margen solo si ms-courier los manda (permiso).
 */
export default function RuleSimulator({
  companyId,
  storeId,
  channelId,
  draft,
  couriers,
}: {
  companyId: string;
  storeId: string;
  channelId: string | null;
  /** null = el borrador tiene un error: no se cotiza. */
  draft: ShippingRuleInput | null;
  couriers: ShippingRulesList["couriers"];
}) {
  const [districtKey, setDistrictKey] = useState<string | null>(null);
  const [purchase, setPurchase] = useState("100");
  const [courierId, setCourierId] = useState("");
  const [cod, setCod] = useState(false);
  const [agency, setAgency] = useState<{ key: string; name: string; apiName: string } | null>(null);
  const [quote, setQuote] = useState<ShippingQuote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const district = districtKey ? findDistrict(districtKey) : null;
  const courier = couriers.find((c) => c.courierId === courierId) ?? null;
  const purchaseAmount = parseMoney(purchase);
  const draftKey = JSON.stringify(draft);

  useEffect(() => {
    if (!district || !draft || purchaseAmount == null || Number.isNaN(purchaseAmount)) {
      // Sin datos para cotizar: nada en curso ni un error viejo en pantalla.
      setQuote(null);
      setLoading(false);
      setError(null);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      setError(null);
      quoteShipping(
        companyId,
        {
          storeId,
          channelId,
          courierId: courierId || null,
          destination: {
            department: district.department,
            province: district.province,
            district: district.district,
            agencyKey: agency?.key ?? null,
            agencyName: agency?.name ?? null,
          },
          purchaseAmount,
          cod,
          draft,
        },
        controller.signal,
      )
        .then(setQuote)
        .catch((err) => {
          if (controller.signal.aborted) return;
          setQuote(null);
          setError(shippingErrorMessage(err, "No se pudo calcular el envío"));
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, SIMULATOR_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // draftKey resume el borrador: el objeto cambia en cada render del editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId, storeId, channelId, districtKey, purchaseAmount, courierId, cod, agency?.key, agency?.name, draftKey]);

  return (
    <section aria-label="Probar una venta" className="space-y-3 rounded-lg border bg-muted/30 p-3">
      <div>
        <h3 className="text-sm font-semibold">Probar una venta</h3>
        <p className="text-xs text-muted-foreground">Con lo que está en pantalla, sin guardar: da lo mismo que Registrar venta.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <DistrictPicker
          id="rule-sim-district"
          label="Distrito del cliente"
          value={districtKey}
          onChange={(d) => {
            setDistrictKey(d?.key ?? null);
            setAgency(null);
          }}
        />
        <div className="space-y-1.5">
          <Label htmlFor="rule-sim-purchase">Monto de la compra (S/)</Label>
          <Input id="rule-sim-purchase" inputMode="decimal" value={purchase} onChange={(e) => setPurchase(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rule-sim-courier">Courier</Label>
          <select
            id="rule-sim-courier"
            className={selectClass}
            value={courierId}
            onChange={(e) => {
              setCourierId(e.target.value);
              setAgency(null);
            }}
          >
            <option value="">Sin elegir</option>
            {couriers.map((c) => (
              <option key={c.courierId} value={c.courierId}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" checked={cod} onChange={(e) => setCod(e.target.checked)} />
          Contra entrega
        </label>
        {courier?.integration === "SHALOM" && district && (
          <div className="sm:col-span-2">
            <ShalomAgencyField
              label="Agencia de destino (opcional)"
              selectedAgency={agency?.apiName ?? ""}
              location={{ department: district.department, province: district.province, district: district.district }}
              onSelect={(a) => setAgency({ key: a.id_agencia, name: a.nombre_agencia, apiName: a.api_name })}
              onClear={() => setAgency(null)}
            />
          </div>
        )}
      </div>

      {!draft && <p className="text-sm text-amber-700">Corrige la regla para probarla.</p>}
      {draft && !district && <p className="text-sm text-muted-foreground">Elige un distrito para ver cuánto se cobra.</p>}
      {draft && district && (purchaseAmount == null || Number.isNaN(purchaseAmount)) && (
        <p className="text-sm text-amber-700">Escribe el monto de la compra.</p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {loading && !quote && <p className="text-sm text-muted-foreground">Calculando…</p>}
      {quote && district && (
        <div aria-live="polite" className={loading ? "space-y-2 opacity-60" : "space-y-2"}>
          <p className="text-base">
            {quote.status === "NO_ENVIO" ? (
              <strong className="text-red-700">No hay envío a este destino</strong>
            ) : quote.charged == null ? (
              <strong className="text-amber-700">Envío por coordinar</strong>
            ) : (
              <>
                Se le cobra al cliente: <strong>{quote.charged === 0 ? "Gratis" : soles(quote.charged)}</strong>
              </>
            )}
          </p>
          <p className="text-xs text-muted-foreground">
            {quote.rule.label} · {REGION_LABEL[quote.region]}
            {quote.rule.scope === "STORE" && " · regla de «Toda la tienda»"}
          </p>
          {quote.estimate && (
            <p className="text-sm">
              Te cuesta: {quote.estimate.cost == null ? quote.estimate.label : soles(quote.estimate.cost)}
              {quote.estimate.codCommission ? ` (incluye comisión ${soles(quote.estimate.codCommission)})` : ""}
              {quote.margin != null && (
                <>
                  {" · "}Margen:{" "}
                  <span className={quote.margin < 0 ? "font-medium text-red-700" : "font-medium text-emerald-700"}>
                    {quote.margin < 0 ? `-${soles(-quote.margin)}` : soles(quote.margin)}
                  </span>
                </>
              )}
            </p>
          )}
          {quote.couriers.length > 0 && (
            <ul aria-label="Couriers para este destino" className="divide-y rounded-md border bg-background text-sm">
              {quote.couriers.map((c) => (
                <li key={c.courierId} className="flex items-center justify-between gap-3 px-3 py-1.5">
                  <span>{c.name}</span>
                  <span className={STATUS_TONE[c.status] ?? ""}>
                    {c.noShipping ? "No envío (excepción)" : c.label}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
