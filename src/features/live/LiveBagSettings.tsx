"use client";

import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { LiveFieldError } from "./LiveShared";
import type { LiveConfigDraft, LiveConfigErrors } from "./liveSettingsForm";

type SetDraft = <K extends keyof LiveConfigDraft>(key: K, value: LiveConfigDraft[K]) => void;

/**
 * Punto 18: «Clientes que acumulan pedidos». Todo apagado por defecto. Con la bolsa encendida el
 * negocio elige cómo se paga, el plazo, cuándo se cobra el envío y el recargo por bolsa grande.
 * «Separan sin pagar» es la opción `allowAccumulation` de siempre.
 */
export function LiveBagSettings({
  draft,
  errors,
  disabled,
  set,
}: {
  draft: LiveConfigDraft;
  errors: LiveConfigErrors;
  disabled: boolean;
  set: SetDraft;
}) {
  const row = (
    id: string,
    title: string,
    text: string,
    checked: boolean,
    onChange: (checked: boolean) => void,
    extra?: React.ReactNode,
  ) => (
    <div className="border-t py-3">
      <label htmlFor={id} className="flex items-center justify-between gap-4">
        <span>
          <span className="block text-sm font-semibold">{title}</span>
          <span className="mt-1 block text-xs font-normal text-muted-foreground">{text}</span>
        </span>
        <Switch id={id} aria-label={title} checked={checked} disabled={disabled} onCheckedChange={onChange} />
      </label>
      {checked ? extra : null}
    </div>
  );
  return (
    <section
      id="live-bag-settings"
      tabIndex={-1}
      aria-labelledby="live-bag-title"
      className="grid gap-1 rounded-xl border p-4"
    >
      <div>
        <h3 id="live-bag-title" className="font-semibold">
          Clientes que acumulan pedidos
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Para clientes que compran varios modelos en distintos días o lives: todo va a un solo
          pedido y un solo envío. Tú decides cómo pagan, cuánto tiempo y cómo se cobra el envío.
        </p>
      </div>
      <label htmlFor="live-bag-enabled" className="mt-3 flex items-center justify-between gap-4">
        <span>
          <span className="block text-sm font-semibold">
            Juntar compras de varios días en una bolsa
          </span>
          <span className="mt-1 block text-xs font-normal text-muted-foreground">
            Si está apagado, cada día es un pedido y un envío aparte.
          </span>
        </span>
        <Switch
          id="live-bag-enabled"
          aria-label="Juntar compras de varios días en una bolsa"
          checked={draft.bagEnabled}
          disabled={disabled}
          onCheckedChange={(checked) => set("bagEnabled", checked)}
        />
      </label>
      {draft.bagEnabled ? (
        <div className="mt-2 grid gap-1">
          <p className="border-t pt-3 text-sm font-semibold">
            ¿Cómo pueden acumular?{" "}
            <span className="text-xs font-normal text-muted-foreground">Puedes activar varias</span>
          </p>
          {row(
            "live-bag-pay-each",
            "Pagan cada compra",
            "Cualquier cliente paga con Yape lo de cada día; queda pagado y guardado en su bolsa.",
            draft.bagPayEach,
            (checked) => set("bagPayEach", checked),
          )}
          {row(
            "live-bag-deposit",
            "Separan con adelanto",
            "Deja un % de cada compra y paga lo que falta antes del envío.",
            draft.bagDeposit,
            (checked) => set("bagDeposit", checked),
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <label htmlFor="live-bag-deposit-pct">Adelanto de</label>
              <Input
                id="live-bag-deposit-pct"
                className="w-20"
                inputMode="numeric"
                value={draft.bagDepositPct}
                disabled={disabled}
                aria-invalid={errors.bagDepositPct ? true : undefined}
                aria-describedby={errors.bagDepositPct ? "live-bag-deposit-pct-error" : undefined}
                onChange={(event) => set("bagDepositPct", event.target.value)}
              />
              <span>%</span>
              <select
                aria-label="Quién puede dejar adelanto"
                className="h-9 rounded-lg border bg-background px-3 text-sm"
                value={draft.bagDepositFor}
                disabled={disabled}
                onChange={(event) => set("bagDepositFor", event.target.value as "ALL" | "TRUSTED")}
              >
                <option value="ALL">para todos los clientes</option>
                <option value="TRUSTED">solo clientes de confianza</option>
              </select>
              <LiveFieldError id="live-bag-deposit-pct-error" message={errors.bagDepositPct} />
            </div>,
          )}
          {row(
            "live-setting-allowAccumulation",
            "Separan sin pagar",
            "Solo clientes de confianza (los marcas en Apartados). Pagan cuando les envías el link.",
            draft.allowAccumulation,
            (checked) => set("allowAccumulation", checked),
          )}
          <LiveFieldError id="live-bag-mode-error" message={errors.bagMode} />
          <div className="grid gap-2 border-t pt-3 text-sm font-medium">
            <label htmlFor="live-bag-days">Plazo de la bolsa (días)</label>
            <Input
              id="live-bag-days"
              className="w-24"
              inputMode="numeric"
              value={draft.bagDays}
              disabled={disabled}
              aria-invalid={errors.bagDays ? true : undefined}
              aria-describedby={errors.bagDays ? "live-bag-days-error" : "live-bag-days-help"}
              onChange={(event) => set("bagDays", event.target.value)}
            />
            <LiveFieldError id="live-bag-days-error" message={errors.bagDays} />
            <span id="live-bag-days-help" className="text-xs font-normal text-muted-foreground">
              El cliente puede pedir su envío antes. Si no lo pide, se envía al cumplir el plazo;
              antes debe pagar lo que falte.
            </span>
          </div>
          <div className="grid gap-2 border-t pt-3 text-sm font-medium">
            <span>¿Cuándo se cobra el envío?</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  ["FIRST", "Con la primera compra", "Las siguientes compras van sin envío."],
                  [
                    "CLOSING",
                    "Al cerrar la bolsa",
                    "Se suma a lo que falta pagar cuando el cliente pide su envío o se cumple el plazo.",
                  ],
                ] as const
              ).map(([value, label, text]) => (
                <button
                  key={value}
                  type="button"
                  disabled={disabled}
                  aria-pressed={draft.bagShipping === value}
                  onClick={() => set("bagShipping", value)}
                  className="rounded-lg border p-3 text-left aria-pressed:border-primary aria-pressed:bg-primary/5"
                >
                  <span className="block text-sm font-semibold">{label}</span>
                  <span className="mt-1 block text-xs font-normal text-muted-foreground">{text}</span>
                </button>
              ))}
            </div>
          </div>
          {row(
            "live-bag-surcharge",
            "Recargo si la bolsa es grande",
            "Shalom y Olva cobran por peso: suma un monto una sola vez al pasar cierta cantidad de prendas.",
            draft.bagSurcharge,
            (checked) => set("bagSurcharge", checked),
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <label htmlFor="live-bag-surcharge-from">Desde</label>
              <Input
                id="live-bag-surcharge-from"
                className="w-20"
                inputMode="numeric"
                value={draft.bagSurchargeFrom}
                disabled={disabled}
                aria-invalid={errors.bagSurchargeFrom ? true : undefined}
                aria-describedby={errors.bagSurchargeFrom ? "live-bag-surcharge-error" : undefined}
                onChange={(event) => set("bagSurchargeFrom", event.target.value)}
              />
              <span>prendas, sumar S/</span>
              <Input
                id="live-bag-surcharge-amount"
                aria-label="Monto del recargo"
                className="w-24"
                inputMode="decimal"
                value={draft.bagSurchargeAmount}
                disabled={disabled}
                aria-invalid={errors.bagSurchargeFrom ? true : undefined}
                onChange={(event) => set("bagSurchargeAmount", event.target.value)}
              />
              <LiveFieldError id="live-bag-surcharge-error" message={errors.bagSurchargeFrom} />
            </div>,
          )}
        </div>
      ) : null}
    </section>
  );
}
