"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  quoteMercourier,
  toMercourierUiError,
  type MercourierCatalog,
  type MercourierQuote,
  type MercourierUiError,
} from "@/services/mercourierService";
import { Card, CardTitle, ErrorNotice, FieldSelect, formatSoles } from "./mercourierUi";

interface Props {
  catalog: MercourierCatalog;
}

/** Consulta cuánto cuesta el envío a un distrito, sin registrar nada. */
export function MercourierQuoteCard({ catalog }: Props) {
  const [serviceType, setServiceType] = useState(catalog.services[0]?.value ?? "normal");
  const [district, setDistrict] = useState("");
  const [loading, setLoading] = useState(false);
  const [quote, setQuote] = useState<MercourierQuote | null>(null);
  const [error, setError] = useState<MercourierUiError | null>(null);

  const handleQuote = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!district || loading) return;
    setLoading(true);
    setError(null);
    setQuote(null);
    try {
      setQuote(await quoteMercourier(serviceType, district));
    } catch (err) {
      setError(toMercourierUiError(err, "No se pudo cotizar el envío. Vuelve a intentar."));
    } finally {
      setLoading(false);
    }
  };

  const serviceLabel = catalog.services.find((service) => service.value === quote?.serviceType)?.label ?? quote?.serviceType;

  return (
    <Card>
      <CardTitle title="Cotizar un envío" hint="Mira el costo del envío antes de registrar el pedido." />
      <form onSubmit={handleQuote} className="grid gap-4 md:grid-cols-[1fr_1fr_auto] md:items-end">
        <div>
          <Label htmlFor="merc-quote-service" className="mb-2 block">Tipo de servicio</Label>
          <FieldSelect id="merc-quote-service" value={serviceType} onChange={(e) => { setServiceType(e.target.value); setQuote(null); }}>
            {catalog.services.map((service) => (
              <option key={service.value} value={service.value}>{service.label}</option>
            ))}
          </FieldSelect>
        </div>
        <div>
          <Label htmlFor="merc-quote-district" className="mb-2 block">Distrito de entrega</Label>
          <FieldSelect id="merc-quote-district" value={district} onChange={(e) => { setDistrict(e.target.value); setQuote(null); }}>
            <option value="">Elige un distrito</option>
            {catalog.districts.map((item) => (
              <option key={item.name} value={item.name}>{item.name}</option>
            ))}
          </FieldSelect>
        </div>
        <Button type="submit" disabled={!district || loading}>
          {loading ? "Cotizando…" : "Cotizar"}
        </Button>
      </form>

      <div className="mt-4 space-y-3">
        <ErrorNotice error={error} />
        {quote && (
          <div className="rounded-lg bg-primary/5 px-4 py-3 text-sm dark:bg-primary/15" data-testid="merc-quote-result">
            {quote.shippingCost === null ? (
              <span>El servicio {serviceLabel} no llega a {quote.district}.</span>
            ) : (
              <span>
                Envío {serviceLabel} a <b>{quote.district}</b>:{" "}
                <b className="text-primary">{formatSoles(quote.shippingCost)}</b>
                <span className="mt-1 block text-xs text-gray-500 dark:text-slate-400">
                  Es la tarifa del envío. MERCourier puede sumar un recargo (por ejemplo, «Envío único»): el total
                  exacto que pagas aparece al revisar el pedido.
                </span>
              </span>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
