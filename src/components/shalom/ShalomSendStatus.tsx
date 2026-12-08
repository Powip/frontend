"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ShalomThrottleWaitState } from "./shalomBatchSend";

const remaining = (resumeAt: number) => Math.max(0, Math.ceil((resumeAt - Date.now()) / 1000));

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

interface ShalomSendStatusProps {
  wait: ShalomThrottleWaitState | null;
  stopping: boolean;
  onStop: () => void;
}

function Countdown({ resumeAt }: { resumeAt: number }) {
  const [seconds, setSeconds] = useState(() => remaining(resumeAt));
  useEffect(() => {
    const timer = setInterval(() => setSeconds(remaining(resumeAt)), 1000);
    return () => clearInterval(timer);
  }, [resumeAt]);
  return <span className="tabular-nums">{clock(seconds)}</span>;
}

/** Estado de un envío largo: la espera que pidió Shalom y el botón para detenerlo. */
export function ShalomSendStatus({ wait, stopping, onStop }: ShalomSendStatusProps) {
  return (
    <div
      role="status"
      className="rounded-xl border border-[#4C2FB5]/30 bg-[#4C2FB5]/5 p-4 flex flex-col sm:flex-row sm:items-center gap-3"
    >
      <div className="flex-1 text-sm text-slate-700 dark:text-slate-200">
        {stopping ? (
          <p className="font-bold">Deteniendo el envío. Termina el grupo que ya salió.</p>
        ) : wait ? (
          <>
            <p className="text-base font-bold text-[#4C2FB5] dark:text-violet-300">
              Shalom pidió esperar, seguimos en <Countdown key={wait.resumeAt} resumeAt={wait.resumeAt} />
            </p>
            <p>
              Van {wait.done} de {wait.total}. Faltan {wait.pending}. No cierres esta ventana: seguimos solos y no
              se duplica ninguna guía.
            </p>
          </>
        ) : (
          <p>
            Enviamos de a pocos para que Shalom no nos frene. No cierres esta ventana hasta que termine.
          </p>
        )}
      </div>
      <Button
        type="button"
        variant="outline"
        onClick={onStop}
        disabled={stopping}
        className="rounded-lg border-[#4C2FB5] bg-white text-[#4C2FB5] hover:bg-[#4C2FB5]/10 hover:text-[#4C2FB5] dark:bg-slate-900 dark:text-violet-300"
      >
        {wait ? "Cancelar espera" : "Detener envío"}
      </Button>
    </div>
  );
}
