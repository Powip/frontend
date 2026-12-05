"use client";

import { useState } from "react";
import {
  Card,
  CardTitle,
  ErrorNotice,
  FieldSelect,
  formatSoles,
} from "@/app/configuracion/integraciones/mercourier/_components/mercourierUi";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  type DinsidesAccount,
  type DinsidesDistrict,
  type DinsidesService,
  type DinsidesSize,
  type DinsidesUiError,
  quoteDinsides,
  toDinsidesUiError,
} from "@/services/dinsidesService";

interface Props {
  account: DinsidesAccount;
  districts: DinsidesDistrict[];
}

/** Consulta cuánto cobra Dinsides por un envío, sin registrar nada. */
export function DinsidesQuoteCard({ account, districts }: Props) {
  const [service, setService] = useState(account.services[0]?.value ?? "entrega");
  const [size, setSize] = useState(account.sizes[0]?.value ?? "estandar");
  const [district, setDistrict] = useState("");
  const [loading, setLoading] = useState(false);
  const [price, setPrice] = useState<{ value: number | null; label: string } | null>(null);
  const [error, setError] = useState<DinsidesUiError | null>(null);

  const agency = service === "agencia";
  const ready = agency || !!district;

  const handleQuote = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready || loading) return;
    setLoading(true);
    setError(null);
    setPrice(null);
    try {
      const value = await quoteDinsides({
        servicio: service as DinsidesService,
        tamano: size as DinsidesSize,
        ...(agency ? {} : { direccion: { distrito: district } }),
      });
      setPrice({ value, label: agency ? "envío a agencia Shalom" : `envío a ${district}` });
    } catch (err) {
      setError(toDinsidesUiError(err, "No se pudo cotizar el envío. Vuelve a intentar."));
    } finally {
      setLoading(false);
    }
  };

  const reset = () => setPrice(null);

  return (
    <Card>
      <CardTitle title="Cotizar un envío" hint="Mira el costo del envío antes de registrarlo." />
      <form
        onSubmit={handleQuote}
        className="grid gap-4 md:grid-cols-[1fr_1fr_1fr_auto] md:items-end"
      >
        <div>
          <Label htmlFor="dins-quote-service" className="mb-2 block">
            Servicio
          </Label>
          <FieldSelect
            id="dins-quote-service"
            value={service}
            onChange={(e) => {
              setService(e.target.value);
              reset();
            }}
          >
            {account.services.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </FieldSelect>
        </div>
        <div>
          <Label htmlFor="dins-quote-size" className="mb-2 block">
            Tamaño
          </Label>
          <FieldSelect
            id="dins-quote-size"
            value={size}
            onChange={(e) => {
              setSize(e.target.value);
              reset();
            }}
          >
            {account.sizes.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </FieldSelect>
        </div>
        <div>
          <Label htmlFor="dins-quote-district" className="mb-2 block">
            Distrito de entrega
          </Label>
          <FieldSelect
            id="dins-quote-district"
            value={district}
            disabled={agency}
            onChange={(e) => {
              setDistrict(e.target.value);
              reset();
            }}
          >
            <option value="">{agency ? "No aplica (agencia)" : "Elige un distrito"}</option>
            {districts.map((item) => (
              <option key={item.name} value={item.name} disabled={!item.hasCoverage}>
                {item.name}
                {item.hasCoverage ? "" : " (sin cobertura)"}
              </option>
            ))}
          </FieldSelect>
        </div>
        <Button type="submit" disabled={!ready || loading}>
          {loading ? "Cotizando…" : "Cotizar"}
        </Button>
      </form>

      <div className="mt-4 space-y-3">
        <ErrorNotice error={error} />
        {price && (
          <div
            className="rounded-lg bg-primary/5 px-4 py-3 text-sm dark:bg-primary/15"
            data-testid="dins-quote-result"
          >
            {price.value === null ? (
              <span>Dinsides no devolvió precio para este {price.label}.</span>
            ) : (
              <span>
                Costo del {price.label}: <b className="text-primary">{formatSoles(price.value)}</b>
              </span>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
