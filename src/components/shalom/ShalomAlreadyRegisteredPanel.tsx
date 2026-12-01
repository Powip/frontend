"use client";

import React, { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export interface ShalomAlreadyRegisteredRow {
  orderId: string;
  orderNumber: string;
  customerName: string;
  guideNumber?: string;
  pickupKeyUnknown?: boolean;
}

interface ShalomAlreadyRegisteredPanelProps {
  rows: ShalomAlreadyRegisteredRow[];
  disabled?: boolean;
  /** Registra una guía nueva para el pedido. Solo se llama tras confirmar. */
  onRegisterAnother: (orderId: string) => Promise<void>;
}

/**
 * Pedidos que ya tenían guía de Shalom: se muestra la que tienen y no se registra otra. Pedir una
 * nueva exige confirmar, porque la anterior sigue viva en Shalom hasta que se anule allá.
 */
export default function ShalomAlreadyRegisteredPanel({
  rows,
  disabled,
  onRegisterAnother,
}: ShalomAlreadyRegisteredPanelProps) {
  const [confirming, setConfirming] = useState<ShalomAlreadyRegisteredRow | null>(null);

  if (rows.length === 0) return null;

  return (
    <div
      data-testid="shalom-already-registered"
      className="mt-2 p-3 bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded-lg text-left w-full max-w-md"
    >
      <p className="text-xs font-bold text-sky-700 dark:text-sky-400 mb-2">
        Ya tenían guía de Shalom (no se registró otra):
      </p>
      <div className="space-y-2 max-h-48 overflow-y-auto">
        {rows.map((row) => (
          <div key={row.orderId} className="text-xs text-sky-800 dark:text-sky-300">
            <div className="flex justify-between items-center gap-2">
              <span className="truncate">
                {row.orderNumber} — {row.customerName}
              </span>
              <span className="font-mono font-bold shrink-0">{row.guideNumber || "—"}</span>
            </div>
            {row.pickupKeyUnknown && (
              <p className="text-amber-700 dark:text-amber-400">
                Powip no guardó su clave de recojo: revísala en Shalom Pro antes de dársela al cliente.
              </p>
            )}
            <button
              type="button"
              disabled={disabled}
              onClick={() => setConfirming(row)}
              className="underline underline-offset-2 disabled:opacity-50"
            >
              Registrar otra guía
            </button>
          </div>
        ))}
      </div>

      <AlertDialog
        open={!!confirming}
        onOpenChange={(next) => {
          if (!next) setConfirming(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Registrar otra guía para {confirming?.orderNumber}?</AlertDialogTitle>
            <AlertDialogDescription>
              Este pedido ya tiene la guía {confirming?.guideNumber || "de Shalom"}. Se creará una
              guía nueva y Shalom puede cobrarla: anula antes la anterior en Shalom Pro.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirming) void onRegisterAnother(confirming.orderId);
              }}
            >
              Sí, registrar otra
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
