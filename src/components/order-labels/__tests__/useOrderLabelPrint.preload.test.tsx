/**
 * FEAT-40 — `useOrderLabelPrint` descarga el modal al montarse, sin abrirlo (revisión final de PR 2, ruling R23).
 *
 * El modal se carga aparte con `next/dynamic`, que solo baja su código cuando se renderiza. Si la primera descarga ocurre
 * al imprimir y entre medio hubo un deploy, el fragmento ya no existe y la pantalla cae con un ChunkLoadError. Bajarlo al
 * montar el hook lo toma del mismo deploy que la pantalla. Va en su propio archivo: el módulo del modal se cachea por
 * archivo de test, y con otros tests que lo rendericen antes ya no se vería cuándo se evalúa.
 */
import { renderHook, waitFor } from "@testing-library/react";
import { useOrderLabelPrint } from "../useOrderLabelPrint";

const mockLoaded = jest.fn();

jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { user: { id: "u-1" }, company: { id: "co-1" } } }) }));
jest.mock("../OrderLabelPrintDialog", () => {
  mockLoaded();
  return { OrderLabelPrintDialog: () => null };
});

it("montar el hook descarga el modal sin abrirlo", async () => {
  expect(mockLoaded).not.toHaveBeenCalled();
  const { result } = renderHook(() => useOrderLabelPrint());
  await waitFor(() => expect(mockLoaded).toHaveBeenCalledTimes(1));
  expect(result.current.dialog).toBeNull();
});
