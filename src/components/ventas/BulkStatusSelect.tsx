import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { OrderStatus } from "@/interfaces/IOrder";
import { getStatusDotClass, getStatusLabel } from "@/utils/domain/orders-status-flow";
import { Layers } from "lucide-react";

export interface BulkExtraAction {
  value: string;
  label: string;
  colorClassName?: string;
}

interface BulkStatusSelectProps {
  selectedCount: number;
  onStatusChange: (status: OrderStatus) => void;
  availableStatuses: OrderStatus[];
  disabled?: boolean;
  isLoading?: boolean;
  extraActions?: BulkExtraAction[];
  onExtraAction?: (actionValue: string) => void;
  /** Por qué no se puede cambiar el estado de los elegidos. */
  blockedReason?: string;
}

export function BulkStatusSelect({
  selectedCount,
  onStatusChange,
  availableStatuses,
  disabled = false,
  isLoading = false,
  extraActions,
  onExtraAction,
  blockedReason,
}: BulkStatusSelectProps) {
  const hasActions =
    availableStatuses.length > 0 ||
    (extraActions !== undefined && extraActions.length > 0);

  const isSelectDisabled =
    disabled || isLoading || selectedCount === 0 || !hasActions || !!blockedReason;

  const handleValueChange = (value: string) => {
    const isExtra = extraActions?.some((a) => a.value === value);
    if (isExtra && onExtraAction) {
      onExtraAction(value);
    } else {
      onStatusChange(value as OrderStatus);
    }
  };

  return (
    <div className="flex min-w-0 w-full flex-wrap items-center gap-2 sm:w-auto">
      <Select onValueChange={handleValueChange} disabled={isSelectDisabled}>
        <SelectTrigger
          size="sm"
          className={cn(
            "w-full max-w-full font-semibold transition-colors sm:w-[230px]",
            isSelectDisabled
              ? "bg-muted text-muted-foreground border-border cursor-not-allowed opacity-50"
              : "border-primary bg-primary text-white data-[placeholder]:text-white shadow-sm hover:bg-primary/90 dark:hover:bg-primary",
          )}
        >
          <Layers className="h-4 w-4 mr-2 text-white placeholder:text-white" />
          <SelectValue
            placeholder={
              isLoading
                ? "Actualizando..."
                : `Cambiar estado ${selectedCount > 0 ? `(${selectedCount})` : ""}`
            }
          />
        </SelectTrigger>
        <SelectContent>
          {availableStatuses.map((status) => (
            <SelectItem key={status} value={status}>
              <span className="flex items-center gap-2">
                <span
                  className={cn(
                    "h-2 w-2 shrink-0 rounded-full",
                    getStatusDotClass(status),
                  )}
                />
                {getStatusLabel(status)}
              </span>
            </SelectItem>
          ))}
          {extraActions && extraActions.length > 0 && (
            <>
              {availableStatuses.length > 0 && <SelectSeparator />}
              {extraActions.map((action) => (
                <SelectItem
                  key={action.value}
                  value={action.value}
                  className={action.colorClassName}
                >
                  {action.label}
                </SelectItem>
              ))}
            </>
          )}
        </SelectContent>
      </Select>
      {blockedReason && <p className="text-xs text-muted-foreground">{blockedReason}</p>}
    </div>
  );
}
