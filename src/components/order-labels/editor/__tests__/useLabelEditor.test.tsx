/**
 * FEAT-40 F3 — `useLabelEditor`: siembra desde el listado, cambios sin guardar, guardar (una sola secuencia a la vez)
 * y restaurar. El borrador queda atado a la empresa con la que se sembró (ruling de la Tarea 5). Rulings R2.
 */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useLabelTemplates } from "@/hooks/useOrderLabels";
import type { LabelTemplateInput, LabelTemplatesResponse } from "@/lib/order-labels/types";
import { tokenStore } from "@/lib/tokenStore";
import { createLabelEditorApi, fetchLabelDefaults, type LabelEditorApi } from "@/services/orderLabelsService";
import { editorStateFrom, toTemplateInput } from "../editorState";
import { saveEditor, type SaveFailure } from "../saveEditor";
import { toggleBlock } from "../templateEdits";
import { useLabelEditor } from "../useLabelEditor";
import { labelTemplateFixture, templatesResponseFixture } from "./fixtures";

jest.mock("@/hooks/useOrderLabels", () => ({ ...jest.requireActual("@/hooks/useOrderLabels"), useLabelTemplates: jest.fn() }));   // las claves (orderLabelsKeys) son las reales
jest.mock("@/services/orderLabelsService", () => ({ fetchLabelDefaults: jest.fn(), createLabelEditorApi: jest.fn() }));
jest.mock("../saveEditor", () => ({ saveEditor: jest.fn() }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

interface TestStore { id: string; name: string; logo_url: string | null }
interface TestCompany { id: string; name: string; stores: TestStore[] }
type Defaults = { picking: LabelTemplateInput; despacho: LabelTemplateInput };

const tpl = labelTemplateFixture;
const P = { tab: "picking" } as const;
const ACME: TestCompany = { id: "c1", name: "ACME", stores: [{ id: "s-kunca", name: "KUNCA", logo_url: null }] };
const OTRA: TestCompany = { id: "c2", name: "OTRA", stores: [{ id: "s-otra", name: "OTRA TIENDA", logo_url: null }] };
const API = { marker: "api" } as unknown as LabelEditorApi;
const DATA_LOGO = "data:image/png;base64,AA";
const KUNCA_LOGO = "https://sb.test/k.png";
const FAILURE: SaveFailure = { step: "plantillas", what: "Etiqueta de picking", message: "Solo un administrador puede editar las etiquetas" };

const saveEditorMock = jest.mocked(saveEditor);
const updateCompany = jest.fn();
const refetch = jest.fn();

let company: TestCompany | null;
let serverData: LabelTemplatesResponse;
let dataUpdatedAt: number;
/** Lo que cambia respecto de «cargado bien» (`{ data: undefined, isPending: true }`, `{ isError: true }`…). */
let queryOverrides: Record<string, unknown>;

/** La sesión (tokenStore) en la empresa `companyId`, como la publica AuthContext. */
const sessionOf = (companyId: string) => tokenStore.set("tok", JSON.stringify(["u-1", companyId]));

/** Datos de otra empresa, distinguibles de los de ACME: encabezado «ambos» y una variante de Olva. */
const otherCompanyData = () => {
  const data = templatesResponseFixture({ variants: [tpl("despacho", { id: "v-olva", courier_id: "c-olva" })] });
  return { ...data, picking: { ...data.picking, header_mode: "ambos" as const } };
};

/** Pasa la pantalla a la empresa OTRA: sesión, `auth.company` y listado (ya cargado). */
const switchToOtherCompany = (data: LabelTemplatesResponse) => {
  company = OTRA;
  sessionOf("c2");
  serverData = data;
  dataUpdatedAt += 1;
};

const defaultsWith = (pickingPatch: Parameters<typeof tpl>[1] = {}): Defaults => ({
  picking: toTemplateInput(tpl("picking", pickingPatch)),
  despacho: toTemplateInput(tpl("despacho")),
});

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidateSpy = jest.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const view = renderHook(() => useLabelEditor(), { wrapper });
  return { ...view, client, invalidateSpy };
}

beforeEach(() => {
  jest.clearAllMocks();
  company = ACME;
  serverData = templatesResponseFixture();
  dataUpdatedAt = 1;
  queryOverrides = {};
  sessionOf("c1");
  jest.mocked(useAuth).mockImplementation(
    () => ({ auth: company ? { company } : null, updateCompany }) as unknown as ReturnType<typeof useAuth>,
  );
  jest.mocked(useLabelTemplates).mockImplementation(
    () =>
      ({ data: serverData, isPending: false, isError: false, refetch, dataUpdatedAt, ...queryOverrides }) as unknown as ReturnType<
        typeof useLabelTemplates
      >,
  );
  jest.mocked(createLabelEditorApi).mockReturnValue(API);
  saveEditorMock.mockImplementation(async (d) => ({ draft: d, saved: d, failures: [] }));
  jest.mocked(fetchLabelDefaults).mockResolvedValue(defaultsWith());
});
afterEach(() => tokenStore.set(null));

describe("useLabelEditor", () => {
  it("siembra desde el listado; enabled false → disabled", () => {
    const { result, rerender } = setup();
    const seeded = editorStateFrom(serverData, ACME.stores);
    expect(result.current.status).toBe("ready");
    expect(result.current.data).toBe(serverData);
    expect(result.current.draft).toEqual(seeded);
    expect(result.current.saved).toEqual(seeded);
    expect(result.current.dirty).toBe(false);
    expect(result.current.saving).toBe(false);
    expect(result.current.failures).toEqual([]);

    serverData = templatesResponseFixture({ enabled: false });
    dataUpdatedAt = 2;
    rerender();
    expect(result.current.status).toBe("disabled");
  });

  it("cargando, sin empresa, error con reintentar; una recarga que falla no tapa el editor", () => {
    queryOverrides = { data: undefined, isPending: true };
    const { result, rerender } = setup();
    expect(result.current.status).toBe("loading");
    expect(result.current.draft).toBeNull();
    expect(result.current.dirty).toBe(false);

    queryOverrides = { data: undefined, isError: true };
    rerender();
    expect(result.current.status).toBe("error");
    act(() => result.current.retry());
    expect(refetch).toHaveBeenCalledTimes(1);

    queryOverrides = {};
    dataUpdatedAt = 2;
    rerender();
    expect(result.current.status).toBe("ready");

    queryOverrides = { isError: true };   // falló una recarga: React Query conserva los datos de la empresa
    rerender();
    expect(result.current.status).toBe("ready");

    company = null;
    queryOverrides = {};
    rerender();
    expect(result.current.status).toBe("loading");
    expect(result.current.draft).toBeNull();
  });

  it("refetch: con cambios no pisa el borrador; sin cambios vuelve a sembrar", () => {
    const { result, rerender } = setup();
    act(() => result.current.update({ tab: "picking" }, (t) => toggleBlock(t, "nota")));
    serverData = { ...serverData, picking: { ...serverData.picking, header_mode: "ambos" } }; dataUpdatedAt = 2; rerender();
    expect(result.current.draft!.picking.header_mode).toBe("tienda");
    expect(result.current.dirty).toBe(true);
    act(() => result.current.update({ tab: "picking" }, (t) => toggleBlock(t, "nota")));   // vuelve a estar limpio
    dataUpdatedAt = 3; rerender();
    expect(result.current.draft!.picking.header_mode).toBe("ambos");
  });

  it("guardar bien: aviso, invalida el listado y actualiza el logo en la sesión", async () => {
    saveEditorMock.mockImplementation(async (d) => ({ draft: { ...d, logos: { "s-kunca": "https://sb.test/k.png" } }, saved: { ...d, logos: { "s-kunca": "https://sb.test/k.png" } }, failures: [] }));
    const { result, invalidateSpy } = setup();
    const blob = new Blob(["png"], { type: "image/png" });
    act(() => {
      result.current.stageFile(DATA_LOGO, blob);
      result.current.updateState((s) => ({ ...s, logos: { ...s.logos, "s-kunca": DATA_LOGO } }));
    });
    expect(result.current.dirty).toBe(true);

    await act(() => result.current.save());

    expect(createLabelEditorApi).toHaveBeenCalledWith("c1");
    expect(saveEditorMock).toHaveBeenCalledTimes(1);
    const [draft, saved, deps] = saveEditorMock.mock.calls[0];
    expect(draft.logos["s-kunca"]).toBe(DATA_LOGO);
    expect(saved.logos["s-kunca"]).toBeNull();
    expect(deps.api).toBe(API);
    expect(deps.files.get(DATA_LOGO)).toBe(blob);
    expect(deps.storeName("s-kunca")).toBe("KUNCA");
    expect(deps.courierName("c-olva")).toBe("Olva Courier");
    expect(toast.success).toHaveBeenCalledWith("Plantillas guardadas. Se usan desde la próxima impresión.");
    expect(toast.error).not.toHaveBeenCalled();
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["order-labels", "templates"] });
    expect(updateCompany).toHaveBeenCalledWith(expect.objectContaining({ stores: [{ id: "s-kunca", name: "KUNCA", logo_url: "https://sb.test/k.png" }] }));
    expect(updateCompany).toHaveBeenCalledWith(expect.objectContaining({ id: "c1", name: "ACME" }));
    expect(result.current.draft!.logos["s-kunca"]).toBe(KUNCA_LOGO);
    expect(result.current.dirty).toBe(false);
    expect(result.current.saving).toBe(false);
  });

  it("guardar a medias: avisa, expone los fallos y sigue con cambios", async () => {
    saveEditorMock.mockImplementation(async (d, s) => ({ draft: d, saved: s, failures: [FAILURE] }));
    const { result, rerender, invalidateSpy } = setup();
    act(() => result.current.update(P, (t) => toggleBlock(t, "nota")));

    await act(() => result.current.save());

    expect(toast.error).toHaveBeenCalledWith("No se guardó todo. Revisa el detalle arriba.");
    expect(toast.success).not.toHaveBeenCalled();
    expect(result.current.failures).toEqual([FAILURE]);
    expect(result.current.dirty).toBe(true);
    expect(result.current.saving).toBe(false);
    expect(updateCompany).not.toHaveBeenCalled();   // ningún logo cambió
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["order-labels", "templates"] });

    dataUpdatedAt = 2;   // la recarga que sigue al guardado no pisa lo que falta guardar
    rerender();
    expect(result.current.dirty).toBe(true);
    expect(result.current.failures).toEqual([FAILURE]);
  });

  it("doble clic en guardar corre una sola secuencia", async () => {
    let release!: () => void;
    saveEditorMock.mockImplementation((d) => new Promise((r) => { release = () => r({ draft: d, saved: d, failures: [] }); }));
    const { result } = setup();
    act(() => result.current.update(P, (t) => toggleBlock(t, "nota")));
    act(() => { void result.current.save(); void result.current.save(); });
    expect(saveEditorMock).toHaveBeenCalledTimes(1);
    expect(result.current.saving).toBe(true);
    await act(async () => release());
    expect(result.current.saving).toBe(false);
    expect(result.current.dirty).toBe(false);
  });

  it("si la secuencia de guardado se rompe: aviso en castellano, borrador intacto y se puede volver a guardar", async () => {
    saveEditorMock.mockRejectedValue(new TypeError("Cannot read properties of undefined (reading 'id')"));
    const { result } = setup();
    act(() => result.current.update(P, (t) => toggleBlock(t, "nota")));
    const before = result.current.draft;

    await act(() => result.current.save());

    expect(result.current.saving).toBe(false);
    expect(toast.error).toHaveBeenCalledWith("No se pudieron guardar los cambios. Intenta de nuevo.");
    expect(toast.success).not.toHaveBeenCalled();
    expect(result.current.draft).toBe(before);
    expect(result.current.dirty).toBe(true);

    saveEditorMock.mockImplementation(async (d) => ({ draft: d, saved: d, failures: [] }));
    await act(() => result.current.save());
    expect(saveEditorMock).toHaveBeenCalledTimes(2);
    expect(result.current.dirty).toBe(false);
  });

  it("no guarda sin cambios ni si la sesión ya es de otra empresa", async () => {
    const { result } = setup();
    await act(() => result.current.save());
    expect(saveEditorMock).not.toHaveBeenCalled();

    act(() => result.current.update(P, (t) => toggleBlock(t, "nota")));
    sessionOf("c2");   // la sesión cambió y la pantalla todavía no se enteró
    await act(() => result.current.save());
    expect(createLabelEditorApi).not.toHaveBeenCalled();
    expect(saveEditorMock).not.toHaveBeenCalled();
    expect(result.current.saving).toBe(false);
    expect(result.current.dirty).toBe(true);
  });

  it("restaurar pide los defaults y reemplaza la plantilla", async () => {
    jest.mocked(fetchLabelDefaults).mockResolvedValue(defaultsWith({ header_mode: "razon" }));
    const { result } = setup();
    await act(() => result.current.restore({ tab: "picking" }));
    expect(fetchLabelDefaults).toHaveBeenCalledWith();
    expect(result.current.draft!.picking.header_mode).toBe("razon");
    expect(result.current.dirty).toBe(true);
    expect(toast.success).toHaveBeenCalledWith("Plantilla restaurada. Guarda para aplicarla.");

    await act(() => result.current.restore({ tab: "despacho", courierId: null }));   // la segunda vez, de la caché
    expect(fetchLabelDefaults).toHaveBeenCalledTimes(1);
  });

  it("si no se pueden traer los defaults, avisa y no cambia nada", async () => {
    jest.mocked(fetchLabelDefaults).mockRejectedValue(new Error("Network Error"));
    const { result } = setup();
    const before = result.current.draft;
    await act(() => result.current.restore(P));
    expect(toast.error).toHaveBeenCalledWith("No se pudo cargar el diseño predeterminado.");
    expect(toast.success).not.toHaveBeenCalled();
    expect(result.current.draft).toBe(before);
    expect(result.current.dirty).toBe(false);
  });

  it("cambio de empresa con cambios sin guardar: descarta borrador y archivos y siembra con la nueva", async () => {
    const { result, rerender } = setup();
    act(() => {
      result.current.stageFile(DATA_LOGO, new Blob(["png"], { type: "image/png" }));
      result.current.updateState((s) => ({ ...s, logos: { ...s.logos, "s-kunca": DATA_LOGO } }));
      result.current.update(P, (t) => toggleBlock(t, "nota"));
    });
    expect(result.current.dirty).toBe(true);

    const other = otherCompanyData();
    company = OTRA;
    sessionOf("c2");
    queryOverrides = { data: undefined, isPending: true };   // el listado de la otra empresa todavía no llegó
    rerender();
    expect(result.current.status).toBe("loading");
    expect(result.current.draft).toBeNull();

    serverData = other;
    queryOverrides = {};
    dataUpdatedAt = 2;
    rerender();
    expect(result.current.status).toBe("ready");
    expect(result.current.draft).toEqual(editorStateFrom(other, OTRA.stores));
    expect(result.current.dirty).toBe(false);

    act(() => result.current.update(P, (t) => toggleBlock(t, "nota")));
    await act(() => result.current.save());
    expect(createLabelEditorApi).toHaveBeenCalledWith("c2");
    expect(saveEditorMock.mock.calls[0][2].files.size).toBe(0);   // el logo preparado para ACME no viaja
  });

  it("un guardado que termina después de cambiar de empresa no se aplica", async () => {
    let release!: () => void;
    saveEditorMock.mockImplementation(
      (d) =>
        new Promise((r) => {
          release = () => r({ draft: { ...d, logos: { "s-kunca": KUNCA_LOGO } }, saved: { ...d, logos: { "s-kunca": KUNCA_LOGO } }, failures: [FAILURE] });
        }),
    );
    const { result, rerender } = setup();
    act(() => {
      result.current.stageFile(DATA_LOGO, new Blob(["png"], { type: "image/png" }));
      result.current.updateState((s) => ({ ...s, logos: { ...s.logos, "s-kunca": DATA_LOGO } }));
    });
    act(() => { void result.current.save(); });
    expect(createLabelEditorApi).toHaveBeenCalledWith("c1");
    expect(result.current.saving).toBe(true);

    const other = otherCompanyData();
    switchToOtherCompany(other);
    rerender();
    await act(async () => release());

    expect(updateCompany).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(result.current.draft).toEqual(editorStateFrom(other, OTRA.stores));
    expect(result.current.failures).toEqual([]);
    expect(result.current.dirty).toBe(false);
    expect(result.current.saving).toBe(false);
  });

  it("unos defaults que llegan después de cambiar de empresa no se aplican", async () => {
    let resolveDefaults!: (d: Defaults) => void;
    jest.mocked(fetchLabelDefaults).mockReturnValue(new Promise<Defaults>((r) => { resolveDefaults = r; }));
    const { result, rerender } = setup();
    let pending!: Promise<void>;
    act(() => { pending = result.current.restore(P); });

    const other = otherCompanyData();
    switchToOtherCompany(other);
    rerender();
    await act(async () => {
      resolveDefaults(defaultsWith({ header_mode: "razon" }));
      await pending;
    });

    expect(result.current.draft).toEqual(editorStateFrom(other, OTRA.stores));
    expect(result.current.dirty).toBe(false);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });
});
