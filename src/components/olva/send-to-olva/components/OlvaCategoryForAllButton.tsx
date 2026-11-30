"use client";

import { useFormContext, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/button";
import type { SendToOlvaFormValues } from "./fields/olva-form-types";

interface OlvaCategoryForAllButtonProps {
  index: number;
}

/** Copies the category of one order to the rest of the lot. Hidden when there is nothing to copy. */
export function OlvaCategoryForAllButton({ index }: OlvaCategoryForAllButtonProps) {
  const { control, getFieldState, setValue } = useFormContext<SendToOlvaFormValues>();
  const items = useWatch({ control, name: "items" });
  const category = items[index]?.package.articleId;

  if (!category || items.every((item) => item.package.articleId === category)) return null;

  const copyToAll = () => {
    items.forEach((_, position) => {
      const name = `items.${position}.package.articleId` as const;

      setValue(name, category, { shouldDirty: true, shouldValidate: getFieldState(name).invalid });
    });
  };

  return (
    <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={copyToAll}>
      Usar esta categoría en todos los pedidos
    </Button>
  );
}
