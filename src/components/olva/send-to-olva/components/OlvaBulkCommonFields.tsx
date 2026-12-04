"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useFormContext } from "react-hook-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useOlvaArticleCategories } from "@/features/olva/olva-catalog/hooks/use-olva-article-categories";
import { findOlvaPaymentModality } from "@/features/olva/olva-catalog/utils/find-olva-payment-modality";
import { useOlvaSenderProfiles } from "@/features/olva/olva-sender-profile/hooks/use-olva-sender-profiles";
import { OLVA_WHO_PAYS_OPTIONS } from "@/features/olva/shared/constants/olva-enums.constants";
import { SEND_TO_OLVA_DEFAULT_WEIGHT_KG } from "../constants/send-to-olva.constants";
import { useOlvaCardMarks } from "../hooks/use-olva-card-defaults";
import { useSelectedOlvaHeadquarter } from "../hooks/use-selected-olva-headquarter";
import { getOlvaCommonValue, getOlvaRowsToUpdate } from "../utils/apply-olva-common-value";
import { applyOlvaBulkOrigin } from "../utils/apply-olva-origin";
import { toDecimalText } from "../utils/to-decimal-text";
import type { SendToOlvaFormValues } from "./fields/olva-form-types";
import { OlvaSelectField } from "./fields/olva-select-field";
import { OlvaFromCardPill } from "./OlvaFromCardPill";

const OLVA_SETTINGS_HREF = "/configuracion/integraciones/olva";

/**
 * What the whole bulk registration shares. Sender and origin are the same for every row; category
 * and weight only reach the rows that were not edited by hand. The recipient always pays.
 */
export function OlvaBulkCommonFields() {
  const { getValues, setValue } = useFormContext<SendToOlvaFormValues>();
  const profiles = useOlvaSenderProfiles();
  const categories = useOlvaArticleCategories();
  const { headquarters, headquarterId, headquarter } = useSelectedOlvaHeadquarter();
  const readRows = (field: "articleId" | "weightKg") =>
    getValues("items").map((item) => String(item.package[field] ?? ""));
  // It is mounted again to retry the rejected orders: start from what the rows already share
  const [category, setCategory] = useState(() => getOlvaCommonValue(readRows("articleId"), ""));
  const [weight, setWeight] = useState(() =>
    getOlvaCommonValue(readRows("weightKg"), String(SEND_TO_OLVA_DEFAULT_WEIGHT_KG)),
  );
  const [weightText, setWeightText] = useState(weight);
  // FEAT-39 T6: once committed here, the card no longer moves «Peso para todos»
  const weightCommitted = useRef(false);
  // Until it is committed, «Peso para todos» is still what it was on mount
  const weightAtMount = useRef(weight);
  const cardMarks = useOlvaCardMarks();
  // Mounted again to retry, the rows already say what is common: only a card applied meanwhile moves it
  const packagesAtMount = useRef(cardMarks.packages);
  const originFromCard =
    Boolean(cardMarks.headquarterId) && headquarterId === cardMarks.headquarterId;
  const categoryId = useId();
  const weightId = useId();
  const onlyHeadquarter = headquarters.data?.length === 1 ? headquarters.data[0] : undefined;
  const refusesDestination =
    headquarter && !findOlvaPaymentModality(headquarter, OLVA_WHO_PAYS_OPTIONS.DESTINATION);

  const applyOrigin = useCallback(
    (id: string) => applyOlvaBulkOrigin({ getValues, setValue }, id),
    [getValues, setValue],
  );

  // With a single origin there is nothing to choose
  useEffect(() => {
    if (onlyHeadquarter && !headquarterId) applyOrigin(onlyHeadquarter.id);
  }, [onlyHeadquarter, headquarterId, applyOrigin]);

  // The card filled the weight of the rows: if every row now has that weight, «Peso para todos» follows them.
  // What was being typed (not committed yet) stays in the field and, once committed, reaches those rows.
  useEffect(() => {
    if (weightCommitted.current || cardMarks.packages === packagesAtMount.current) return;

    const fromCard = new Set(
      [...cardMarks.packages.values()].flatMap((mark) =>
        mark.weightKg === undefined ? [] : [mark.weightKg],
      ),
    );

    if (fromCard.size !== 1) return;

    const [cardWeight] = fromCard;
    const rows = getValues("items").map((item) => String(item.package.weightKg ?? ""));

    if (getOlvaCommonValue(rows, "") !== cardWeight) return;

    setWeight(cardWeight);
    setWeightText((text) => (text === weightAtMount.current ? cardWeight : text));
  }, [cardMarks.packages, getValues]);

  const applyToFollowers = (
    field: "articleId" | "weightKg",
    previous: string,
    next: string,
  ): void => {
    for (const index of getOlvaRowsToUpdate(readRows(field), previous, next)) {
      setValue(`items.${index}.package.${field}`, next, { shouldDirty: true });
    }
  };

  const changeCategory = (next: string) => {
    applyToFollowers("articleId", category, next);
    setCategory(next);
  };

  // Not on every key: on the way to «2.5» it would be «2» and catch a row edited by hand to that
  const commitWeight = () => {
    // Leaving the field without changing it is not a decision: it keeps following the card
    if (weightText === weight) return;
    weightCommitted.current = true;
    applyToFollowers("weightKg", weight, weightText);
    setWeight(weightText);
  };

  if (profiles.isPending || headquarters.isPending) return <Skeleton className="h-32 w-full" />;

  if (profiles.isError || headquarters.isError) {
    return (
      <Alert variant="destructive">
        <AlertTitle>No se pudo cargar la configuración de Olva</AlertTitle>
        <AlertDescription>
          Cierra y vuelve a abrir este panel para intentarlo de nuevo.
        </AlertDescription>
      </Alert>
    );
  }

  if (profiles.data.length === 0) {
    return (
      <Alert>
        <AlertTitle>Aún no tienes un remitente</AlertTitle>
        <AlertDescription>
          Olva necesita un remitente para registrar envíos.{" "}
          <Link href={OLVA_SETTINGS_HREF} className="font-medium underline">
            Crear remitente
          </Link>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <Card>
      <CardContent className="grid gap-4">
        <p className="text-sm">
          <span className="font-semibold">Para todos los pedidos.</span>{" "}
          <span className="text-muted-foreground">
            Recojo en agencia: el destinatario paga el envío al recoger. Lo que edites en un pedido
            no se cambia desde aquí.
          </span>
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <OlvaSelectField
            name="senderProfileId"
            label="Remitente"
            emptyLabel="Remitente predeterminado"
            clearToUndefined
            options={profiles.data.map((profile) => ({
              value: profile.id,
              label: `${profile.label}${profile.isDefault ? " (predeterminado)" : ""}`,
            }))}
          />
          <OlvaSelectField
            name="items.0.origin.headquarterId"
            label="Sede de origen"
            placeholder="Elige la sede"
            badge={originFromCard ? <OlvaFromCardPill /> : undefined}
            options={headquarters.data.map((item) => ({
              value: item.id,
              label: item.headquarterName,
            }))}
            onValueChange={applyOrigin}
          />
          <div className="grid min-w-0 content-start gap-2">
            <Label htmlFor={categoryId}>Categoría para todos</Label>
            <Select value={category} onValueChange={changeCategory}>
              <SelectTrigger id={categoryId} className="w-full min-w-0">
                <SelectValue placeholder="Elige una categoría" />
              </SelectTrigger>
              <SelectContent>
                {(categories.data ?? []).map((item) => (
                  <SelectItem key={item.id} value={String(item.id)}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid content-start gap-2">
            <Label htmlFor={weightId}>Peso para todos (kg)</Label>
            <Input
              id={weightId}
              inputMode="decimal"
              value={weightText}
              onChange={(event) => setWeightText(toDecimalText(event.target.value))}
              onBlur={commitWeight}
              onKeyDown={(event) => event.key === "Enter" && commitWeight()}
            />
          </div>
        </div>
        {refusesDestination ? (
          <Alert variant="destructive">
            <AlertDescription>
              La sede elegida no acepta que pague el destinatario. Elige otra sede o registra estos
              pedidos desde su guía.
            </AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}
