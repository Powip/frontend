import { toDinsidesUiError } from "@/services/dinsidesService";
import { runInBatches } from "./dinsidesBulk";

/** Bytes de un Blob. `Blob.arrayBuffer()` no existe en navegadores viejos: se usa FileReader en ese caso. */
function blobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === "function")
    return blob.arrayBuffer().then((buffer) => new Uint8Array(buffer));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

export interface LabelFailure {
  trackingCode: string;
  message: string;
}

export interface MergedLabels {
  /** Un solo PDF con todas las etiquetas que se pudieron bajar, en el orden pedido. `null` si no hubo ninguna. */
  blob: Blob | null;
  ok: string[];
  failed: LabelFailure[];
}

/**
 * Dinsides da la etiqueta de un envío a la vez (no tiene descarga masiva). Aquí se bajan una por una, de a pocas, y se
 * juntan en un solo PDF. Si una falla, las demás igual salen y se avisa cuál faltó. `pdf-lib` se carga solo al usarlo.
 */
export async function downloadMergedLabels(
  trackingCodes: string[],
  fetchLabel: (trackingCode: string) => Promise<Blob>,
  onProgress?: (done: number, total: number) => void,
): Promise<MergedLabels> {
  const fetched = new Map<string, Uint8Array>();
  const failed: LabelFailure[] = [];
  let done = 0;
  await runInBatches(
    trackingCodes,
    async (code) => {
      try {
        fetched.set(code, await blobBytes(await fetchLabel(code)));
      } catch (err) {
        failed.push({
          trackingCode: code,
          message: toDinsidesUiError(err, "No se pudo obtener la etiqueta.").message,
        });
      }
      onProgress?.(++done, trackingCodes.length);
    },
    { concurrency: 3, batchSize: 15, batchPauseMs: 500, shouldStop: () => false },
  );

  const ok = trackingCodes.filter((code) => fetched.has(code));
  if (!ok.length) return { blob: null, ok, failed };

  const { PDFDocument } = await import("pdf-lib");
  const merged = await PDFDocument.create();
  for (const code of ok) {
    try {
      const source = await PDFDocument.load(fetched.get(code) as Uint8Array);
      for (const page of await merged.copyPages(source, source.getPageIndices()))
        merged.addPage(page);
    } catch {
      failed.push({ trackingCode: code, message: "El PDF de la etiqueta llegó dañado." });
    }
  }
  const failedCodes = new Set(failed.map((item) => item.trackingCode));
  if (merged.getPageCount() === 0)
    return { blob: null, ok: ok.filter((c) => !failedCodes.has(c)), failed };
  return {
    blob: new Blob([new Uint8Array(await merged.save())], { type: "application/pdf" }),
    ok: ok.filter((c) => !failedCodes.has(c)),
    failed,
  };
}
