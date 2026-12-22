import { DINSIDES_LABELS_MAX, toDinsidesUiError } from "@/services/dinsidesService";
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
 * Baja las etiquetas de a 50 por PDF (así Dinsides las acomoda varias por hoja) y las junta en uno solo. Ese pedido es
 * todo o nada: si un grupo falla, sus etiquetas se piden una por una, las demás igual salen y se avisa cuál faltó.
 * `pdf-lib` se carga solo al usarlo.
 */
export async function downloadMergedLabels(
  trackingCodes: string[],
  fetchLabel: (trackingCode: string) => Promise<Blob>,
  fetchGroup: (trackingCodes: string[]) => Promise<Blob>,
  onProgress?: (done: number, total: number) => void,
): Promise<MergedLabels> {
  const codes = [...new Set(trackingCodes)];
  /** PDF en el orden pedido: uno por grupo, o uno por envío si el grupo falló. */
  const parts: { codes: string[]; bytes: Uint8Array }[] = [];
  const failed: LabelFailure[] = [];
  let done = 0;
  const progress = (count: number) => {
    done += count;
    onProgress?.(done, codes.length);
  };

  for (let from = 0; from < codes.length; from += DINSIDES_LABELS_MAX) {
    const group = codes.slice(from, from + DINSIDES_LABELS_MAX);
    if (group.length > 1) {
      try {
        parts.push({ codes: group, bytes: await blobBytes(await fetchGroup(group)) });
        progress(group.length);
        continue;
      } catch {
        // Una etiqueta que no se puede imprimir tumba al grupo: se piden sueltas para saber cuál es.
      }
    }
    const single = new Map<string, Uint8Array>();
    await runInBatches(
      group,
      async (code) => {
        try {
          single.set(code, await blobBytes(await fetchLabel(code)));
        } catch (err) {
          failed.push({
            trackingCode: code,
            message: toDinsidesUiError(err, "No se pudo obtener la etiqueta.").message,
          });
        }
        progress(1);
      },
      { concurrency: 3, batchSize: 15, batchPauseMs: 500, shouldStop: () => false },
    );
    for (const code of group) {
      const bytes = single.get(code);
      if (bytes) parts.push({ codes: [code], bytes });
    }
  }

  if (!parts.length) return { blob: null, ok: [], failed };
  // Un solo PDF: se entrega tal cual llegó.
  if (parts.length === 1)
    return {
      blob: new Blob([new Uint8Array(parts[0].bytes)], { type: "application/pdf" }),
      ok: parts[0].codes,
      failed,
    };

  const { PDFDocument } = await import("pdf-lib");
  const merged = await PDFDocument.create();
  const ok: string[] = [];
  for (const part of parts) {
    try {
      const source = await PDFDocument.load(part.bytes);
      for (const page of await merged.copyPages(source, source.getPageIndices()))
        merged.addPage(page);
      ok.push(...part.codes);
    } catch {
      for (const code of part.codes)
        failed.push({ trackingCode: code, message: "El PDF de la etiqueta llegó dañado." });
    }
  }
  if (merged.getPageCount() === 0) return { blob: null, ok, failed };
  return {
    blob: new Blob([new Uint8Array(await merged.save())], { type: "application/pdf" }),
    ok,
    failed,
  };
}
