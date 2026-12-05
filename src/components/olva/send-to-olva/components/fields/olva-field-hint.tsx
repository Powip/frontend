"use client";

import { Info } from "lucide-react";
import type { ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

interface OlvaFieldHintProps {
  children: ReactNode;
}

/** The ⓘ icon next to a label that shows a short help text in a tooltip. */
export function OlvaFieldHint({ children }: OlvaFieldHintProps) {
  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label="Más información"
            className="text-muted-foreground hover:text-foreground"
          >
            <Info className="size-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">{children}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

interface OlvaFieldLabelRowProps {
  badge?: ReactNode;
  children: ReactNode;
}

/** The label of a field and, when there is one, a badge next to it (outside the label, so its name stays). */
export function OlvaFieldLabelRow({ badge, children }: OlvaFieldLabelRowProps) {
  if (!badge) return <>{children}</>;

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {children}
      {badge}
    </div>
  );
}
