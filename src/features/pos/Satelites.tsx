"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  cameraErrorMessage,
  MAX_CODE_LENGTH,
  normalizeScannedCode,
  startCameraScanner,
} from "@/lib/barcodeScanner";
import { inputCls } from "./PosUi";
import { metodoLabel, soles } from "./posCalc";
import { type MensajePos, useCanal } from "./vender/carrito";

type CarritoCliente = Extract<MensajePos, { tipo: "carrito" }>;

/** Segunda pantalla que mira el cliente. Vive en otra ventana del mismo navegador y escucha la caja. */
export function PantallaCliente() {
  const [c, setC] = useState<CarritoCliente | null>(null);
  const enviar = useCanal(useCallback((m: MensajePos) => m.tipo === "carrito" && setC(m), []));
  // Al abrir pide el carrito actual: la caja pudo empezar la venta antes.
  useEffect(() => {
    enviar({ tipo: "listo" });
  }, [enviar]);
  return (
    <main className="flex min-h-screen flex-col bg-background p-6 text-foreground">
      <h1 className="font-montserrat text-2xl font-bold text-primary">
        {c?.tienda ?? "Punto de venta"}
      </h1>
      <h2 className="mt-4 font-montserrat text-lg font-semibold">Tu compra</h2>
      {!c?.lineas.length ? (
        <p data-testid="pos-cliente-vacio" className="mt-8 text-center text-muted-foreground">
          Esperando que el vendedor agregue productos…
        </p>
      ) : (
        <ul className="mt-3 flex-1 divide-y">
          {c.lineas.map((l, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: lista de solo lectura que se reemplaza entera
            <li key={i} data-testid="pos-cliente-linea" className="flex justify-between gap-3 py-2">
              <span>
                {l.qty} × {l.nombre}
              </span>
              <b>{soles(l.total)}</b>
            </li>
          ))}
        </ul>
      )}
      {!!c?.lineas.length && (
        <div className="mt-4 rounded-xl bg-primary p-4 text-primary-foreground">
          <p className="text-sm">Total a pagar</p>
          <p data-testid="pos-cliente-total" className="font-montserrat text-4xl font-bold">
            {soles(c.total)}
          </p>
        </div>
      )}
      {c?.qr && (
        <div className="mt-4 rounded-xl border p-4 text-center">
          {/* shortcut: QR de muestra sin pasarela, igual que el mockup; cambiar cuando Yape/Plin real entre al POS */}
          <div
            aria-hidden
            className="mx-auto h-40 w-40 rounded-lg border-8 border-foreground bg-[repeating-conic-gradient(var(--foreground)_0_25%,transparent_0_50%)] bg-[length:20px_20px]"
          />
          <p className="mt-3 font-semibold">
            {metodoLabel(c.qr.metodo)} · {soles(c.qr.monto)}
          </p>
          <p className="text-sm text-muted-foreground">Esperando confirmación del vendedor…</p>
        </div>
      )}
    </main>
  );
}

/** Escáner remoto: lee con la cámara o a mano y manda el código a la caja abierta en el mismo navegador. */
export function ScannerRemoto() {
  const enviar = useCanal();
  const video = useRef<HTMLVideoElement>(null);
  const [codigo, setCodigo] = useState("");
  const [ultimo, setUltimo] = useState("");
  const [error, setError] = useState("");
  const mandar = useCallback(
    (raw: string) => {
      const limpio = normalizeScannedCode(raw);
      if (!limpio) return;
      enviar({ tipo: "scan", codigo: limpio });
      setUltimo(limpio);
      setCodigo("");
    },
    [enviar],
  );
  useEffect(() => {
    if (!video.current) return;
    let parar: (() => void) | undefined;
    let vivo = true;
    startCameraScanner(video.current, mandar)
      .then((s) => {
        if (!vivo) return s.stop();
        parar = () => s.stop();
      })
      .catch((e) => vivo && setError(cameraErrorMessage(e)));
    return () => {
      vivo = false;
      parar?.();
    };
  }, [mandar]);
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-4 bg-background p-4 text-foreground">
      <h1 className="font-montserrat text-lg font-bold">
        Scanner remoto · Escanea o escribe el código
      </h1>
      <video
        ref={video}
        playsInline
        muted
        className="aspect-video w-full rounded-xl bg-black object-cover"
      />
      {error && <p className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          mandar(codigo);
        }}
      >
        <input
          data-testid="pos-scanner-codigo"
          aria-label="Código SKU/QR"
          placeholder="Código SKU/QR"
          maxLength={MAX_CODE_LENGTH}
          value={codigo}
          onChange={(e) => setCodigo(e.target.value)}
          className={inputCls}
        />
        <Button data-testid="pos-scanner-enviar" type="submit" disabled={!codigo.trim()}>
          Enviar a la caja
        </Button>
      </form>
      {ultimo && (
        <p data-testid="pos-scanner-ultimo" className="text-sm text-muted-foreground">
          Enviado a la caja: <b className="text-foreground">{ultimo}</b>
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Funciona con la caja abierta en «Vender» en este mismo navegador.
      </p>
    </main>
  );
}
