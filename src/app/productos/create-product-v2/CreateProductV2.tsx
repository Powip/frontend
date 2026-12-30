"use client";

// Crear producto v2 (mockup de Joel): una sola pantalla, solo nombre y precio obligatorios. Todo se crea en una
// llamada (POST /products/create-complete): producto, variantes, stock inicial, lote y canales.
// La edición (`?edit=`) sigue en el formulario anterior.

import axios from "axios";
import Link from "next/link";
import { type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  FileSpreadsheet,
  ImagePlus,
  Loader2,
  Plus,
  RotateCcw,
  ShoppingBag,
  Star,
  X as XIcon,
} from "lucide-react";
import { HeaderConfig } from "@/components/header/HeaderConfig";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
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
import BrandSelect from "@/components/products/BrandSelect";
import { InitialCostIgv, InventoryCostHint } from "@/components/products/InitialCostIgv";
import CategoryTreeSelect, { NATIVE_SELECT_CLASS } from "@/components/catalog/CategoryTreeSelect";
import CategoryQuickCreate from "@/components/catalog/CategoryQuickCreate";
import { PrintLabelsDialog } from "@/components/labels/PrintLabelsDialog";
import { useAuth } from "@/contexts/AuthContext";
import { canSeeProductCosts } from "@/config/permissions.config";
import { useBusinessInventories } from "@/hooks/useBusinessInventories";
import { useCatalogCategories } from "@/hooks/useCatalogCategories";
import { flattenCategoryTree } from "@/lib/catalog/categoryTree";
import { MAX_PHOTOS, PHOTO_TYPES, photoFileProblem } from "@/lib/catalog/productContent";
import { cn } from "@/lib/utils";
import { assignLot } from "@/services/lotsService";
import { uploadImage } from "@/services/uploadService";
import type { TrackingMode } from "@/services/inventoryTrackingService";
import {
  type ComboRow,
  type FormState,
  MAX_OPTIONS,
  NAME_MAX,
  OPTION_NAME_SUGGESTIONS,
  type OptionDraft,
  PRODUCT_TYPES,
  SHORT_DESCRIPTION_MAX,
  addOptionValue,
  buildBody,
  carryRows,
  cleanSku,
  comboKey,
  combinations,
  emptyRow,
  formatMoney,
  hasTypedData,
  limaToday,
  looksLikeImage,
  marginOf,
  normalizeText,
  parseMoney,
  planForm,
  splitJoinedValue,
  suggestedValues,
  tidy,
  usableOptions,
} from "./createProductV2.logic";
import {
  type CreateCompleteResult,
  type SimilarProduct,
  checkSkuAvailable,
  createCompleteProduct,
  findSimilarProducts,
} from "./createProductV2Service";

const newId = () =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const newOption = (name = "", values: string[] = []): OptionDraft => ({ id: newId(), name, values });

const initialState = (keep?: Partial<FormState>): FormState => ({
  name: "",
  photos: [],
  catalogCategoryId: keep?.catalogCategoryId ?? "",
  productType: keep?.productType ?? "",
  brandId: keep?.brandId ?? "",
  hasVariants: false,
  simple: { price: "", cost: "", stock: "", sku: "", barcode: "" },
  options: [],
  rows: {},
  inventoryId: keep?.inventoryId ?? "",
  tracksLots: false,
  lotNumber: "",
  expiresAt: "",
  channels: { crm: true, web: true },
  shortDescription: "",
  skuBase: "",
  trackingMode: "NONE",
  purchaseUnit: "",
  purchaseFactor: "1",
  attributes: [],
  costsIncludeIgv: keep?.costsIncludeIgv ?? true,
});

type Failure = { stage: "fotos" | "producto"; title: string; message: string };

const TRACKING_CHOICES: { value: TrackingMode; title: string; hint: string }[] = [
  { value: "NONE", title: "Por cantidad", hint: "Lo normal" },
  { value: "SERIAL", title: "N.º de serie", hint: "Cada unidad tiene código" },
  { value: "IMEI", title: "IMEI", hint: "Celulares" },
];

export interface CreateProductV2Props {
  onBack: () => void;
  onExcel: () => void;
  onShopify?: () => void;
}

export default function CreateProductV2(props: CreateProductV2Props) {
  const { auth } = useAuth();
  // Cambiar de empresa o de usuario empieza un formulario limpio.
  return <CreateProductV2Form key={`${auth?.company?.id ?? ""}:${auth?.user?.id ?? ""}`} {...props} />;
}

function CreateProductV2Form({ onBack, onExcel, onShopify }: CreateProductV2Props) {
  const { auth } = useAuth();
  const canSeeCosts = canSeeProductCosts(auth?.user);
  const storeIds = useMemo(() => (auth?.company?.stores ?? []).map((store) => store.id).filter(Boolean), [auth?.company?.stores]);
  const warehouses = useBusinessInventories();
  const inventories = warehouses.inventories;
  const catalogCategories = useCatalogCategories();

  const [state, setState] = useState<FormState>(() => initialState());
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [showErrors, setShowErrors] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [optionDrafts, setOptionDrafts] = useState<Record<string, string>>({});
  const [bulk, setBulk] = useState({ price: "", cost: "", stock: "" });
  const [similar, setSimilar] = useState<SimilarProduct[]>([]);
  const [similarDismissedFor, setSimilarDismissedFor] = useState("");
  const [skuCheck, setSkuCheck] = useState<{ sku: string; taken: boolean; reason: string | null; checking: boolean } | null>(null);
  const [submitting, setSubmitting] = useState<"" | "fotos" | "producto">("");
  const [failure, setFailure] = useState<Failure | null>(null);
  const [result, setResult] = useState<CreateCompleteResult | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [lotRetrying, setLotRetrying] = useState(false);
  const submittingRef = useRef(false);
  const idempotencyRef = useRef<{ body: string; key: string } | null>(null);
  const uploadedRef = useRef(new Map<string, string>());
  const today = limaToday();

  const update = useCallback((patch: Partial<FormState>) => setState((prev) => ({ ...prev, ...patch })), []);
  const touch = (field: string) => setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));

  // Un solo almacén: se preselecciona.
  useEffect(() => {
    if (!state.inventoryId && inventories.length === 1) update({ inventoryId: inventories[0].id });
  }, [inventories, state.inventoryId, update]);

  // Las vistas previas de las fotos se liberan al salir.
  const photosRef = useRef(state.photos);
  photosRef.current = state.photos;
  useEffect(
    () => () => {
      for (const photo of photosRef.current) URL.revokeObjectURL(photo.previewUrl);
    },
    [],
  );

  const plan = useMemo(
    () => planForm(state, { canSeeCosts, today, skuTaken: Boolean(skuCheck?.taken && skuCheck.sku === cleanSku(state.skuBase).value) }),
    [state, canSeeCosts, today, skuCheck],
  );
  const errorOf = (field: string) => (showErrors || touched[field] ? plan.errors[field] : undefined);
  const tracked = state.trackingMode === "SERIAL" || state.trackingMode === "IMEI";
  const typed = hasTypedData(state);

  // Aviso del navegador si cierra la pestaña con datos escritos.
  useEffect(() => {
    if (!typed || result) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [typed, result]);

  // Productos parecidos (mientras escribe el nombre, con pausa).
  const normalizedName = normalizeText(state.name);
  const searchName = tidy(state.name);
  useEffect(() => {
    const words = normalizeText(searchName).split(" ").filter((word) => word.length >= 3);
    if (!words.length) {
      setSimilar([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      findSimilarProducts(searchName, controller.signal)
        .then(setSimilar)
        .catch(() => setSimilar([]));
    }, 450);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [searchName]);
  const showSimilar = similar.length > 0 && similarDismissedFor !== normalizedName && Boolean(normalizedName);

  // ---------------------------------------------------------------------------------------------------------
  // Fotos
  // ---------------------------------------------------------------------------------------------------------
  const addPhotos = async (files: FileList | null) => {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    const accepted: FormState["photos"] = [];
    let room = MAX_PHOTOS - state.photos.length;
    for (const file of list) {
      const problem = photoFileProblem(file);
      if (problem) {
        toast.error(problem);
        continue;
      }
      if (!(await looksLikeImage(file))) {
        toast.error(`«${file.name}» no es una imagen JPG, PNG o WebP válida.`);
        continue;
      }
      if (room <= 0) {
        toast.error(`Solo entran ${MAX_PHOTOS} fotos en total.`);
        break;
      }
      room -= 1;
      accepted.push({ id: newId(), file, previewUrl: URL.createObjectURL(file) });
    }
    if (accepted.length) setState((prev) => ({ ...prev, photos: [...prev.photos, ...accepted].slice(0, MAX_PHOTOS) }));
  };
  const makeMain = (id: string) =>
    setState((prev) => {
      const photo = prev.photos.find((item) => item.id === id);
      return photo ? { ...prev, photos: [photo, ...prev.photos.filter((item) => item.id !== id)] } : prev;
    });
  const removePhoto = (id: string) =>
    setState((prev) => {
      const photo = prev.photos.find((item) => item.id === id);
      if (photo) URL.revokeObjectURL(photo.previewUrl);
      return { ...prev, photos: prev.photos.filter((item) => item.id !== id) };
    });

  // ---------------------------------------------------------------------------------------------------------
  // Opciones y combinaciones
  // ---------------------------------------------------------------------------------------------------------
  const setOptions = (build: (options: OptionDraft[]) => OptionDraft[]) =>
    setState((prev) => {
      const options = build(prev.options);
      const previousCombos = combinations(prev.options);
      const nextCombos = combinations(options);
      const rows = carryRows(
        prev.rows,
        previousCombos,
        nextCombos,
        usableOptions(prev.options).map((option) => tidy(option.name)),
        usableOptions(options).map((option) => tidy(option.name)),
      );
      return { ...prev, options, rows };
    });
  const updateOption = (id: string, patch: Partial<OptionDraft>) =>
    setOptions((options) => options.map((option) => (option.id === id ? { ...option, ...patch } : option)));
  const commitOptionValue = (option: OptionDraft, raw: string) => {
    const { option: next, error } = addOptionValue(option, raw);
    if (error) toast.error(error);
    if (next.values.length !== option.values.length) updateOption(option.id, { values: next.values });
    setOptionDrafts((prev) => ({ ...prev, [option.id]: "" }));
    // Item 235: «XS-S-M-L-XL» en un solo valor da una sola variante; ofrecer separarlo.
    const added = next.values.slice(option.values.length);
    const joined = added.map((value) => ({ value, parts: splitJoinedValue(value) })).find((item) => item.parts);
    if (joined?.parts) {
      const parts = joined.parts;
      toast.info(`«${joined.value}» quedó como un solo valor y dará una sola variante.`, {
        description: `Si son ${parts.length} valores distintos, sepáralos.`,
        duration: 12000,
        action: {
          label: "Separar",
          onClick: () =>
            setOptions((options) =>
              options.map((current) => {
                if (current.id !== option.id) return current;
                const rest = current.values.filter((value) => value !== joined.value);
                return addOptionValue({ ...current, values: rest }, parts.join(",")).option;
              }),
            ),
        },
      });
    }
  };
  const onValueKey = (event: KeyboardEvent<HTMLInputElement>, option: OptionDraft) => {
    const draft = optionDrafts[option.id] ?? "";
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      commitOptionValue(option, draft);
    } else if (event.key === "Backspace" && !draft && option.values.length) {
      updateOption(option.id, { values: option.values.slice(0, -1) });
    }
  };
  const addOption = (name = "", values: string[] = []) => {
    if (state.options.length >= MAX_OPTIONS) {
      toast.error(`Puedes usar hasta ${MAX_OPTIONS} opciones.`);
      return;
    }
    if (name && state.options.some((option) => normalizeText(option.name) === normalizeText(name))) {
      toast.error(`Ya tienes la opción «${name}».`);
      return;
    }
    setOptions((options) => [...options, newOption(name, values)]);
  };
  const removeOption = (id: string) => setOptions((options) => options.filter((option) => option.id !== id));
  const setVariantsMode = (hasVariants: boolean) => {
    if (hasVariants === state.hasVariants) return;
    setState((prev) => ({ ...prev, hasVariants, options: hasVariants && !prev.options.length ? [newOption()] : prev.options }));
  };

  const usableNames = usableOptions(state.options).map((option) => tidy(option.name));
  const combos = state.hasVariants ? combinations(state.options) : [];
  const rowOf = (key: string): ComboRow => state.rows[key] ?? emptyRow();
  const setRow = (key: string, patch: Partial<ComboRow>) =>
    setState((prev) => ({ ...prev, rows: { ...prev.rows, [key]: { ...(prev.rows[key] ?? emptyRow()), ...patch } } }));
  const setAllActive = (active: boolean) =>
    setState((prev) => {
      const rows = { ...prev.rows };
      for (const combo of combinations(prev.options)) {
        const key = comboKey(combo, usableOptions(prev.options).map((option) => tidy(option.name)));
        rows[key] = { ...(rows[key] ?? emptyRow()), active };
      }
      return { ...prev, rows };
    });
  const applyBulk = () => {
    const patch: Partial<ComboRow> = {};
    if (bulk.price.trim()) patch.price = bulk.price.trim();
    if (canSeeCosts && bulk.cost.trim()) patch.cost = bulk.cost.trim();
    if (!tracked && bulk.stock.trim()) patch.stock = bulk.stock.trim();
    if (!Object.keys(patch).length) {
      toast.error("Escribe un precio, costo o stock para aplicar");
      return;
    }
    let count = 0;
    setState((prev) => {
      const rows = { ...prev.rows };
      for (const combo of combinations(prev.options)) {
        const key = comboKey(combo, usableOptions(prev.options).map((option) => tidy(option.name)));
        const row = rows[key] ?? emptyRow();
        if (!row.active) continue;
        rows[key] = { ...row, ...patch };
      }
      return { ...prev, rows };
    });
    count = combos.filter((combo) => rowOf(comboKey(combo, usableNames)).active).length;
    toast.success(`Aplicado a ${count} variante${count === 1 ? "" : "s"} activa${count === 1 ? "" : "s"}`);
  };

  // ---------------------------------------------------------------------------------------------------------
  // Control de unidades y SKU
  // ---------------------------------------------------------------------------------------------------------
  const setTracking = (mode: TrackingMode) => {
    const nextTracked = mode === "SERIAL" || mode === "IMEI";
    const hadStock = Boolean(state.simple.stock.trim()) || Object.values(state.rows).some((row) => row.stock.trim());
    if (nextTracked && hadStock) toast.info("Con serie o IMEI, el stock se ingresa desde Inventario escaneando cada unidad. Aquí se queda en 0.");
    setState((prev) => ({
      ...prev,
      trackingMode: mode,
      tracksLots: nextTracked ? false : prev.tracksLots,
      simple: nextTracked ? { ...prev.simple, stock: "" } : prev.simple,
      rows: nextTracked ? Object.fromEntries(Object.entries(prev.rows).map(([key, row]) => [key, { ...row, stock: "" }])) : prev.rows,
    }));
  };

  const verifySku = async () => {
    touch("skuBase");
    const { value, error } = cleanSku(state.skuBase);
    if (value !== state.skuBase) update({ skuBase: value });
    if (!value || error) {
      setSkuCheck(null);
      return;
    }
    setSkuCheck({ sku: value, taken: false, reason: null, checking: true });
    try {
      const answer = await checkSkuAvailable(value);
      setSkuCheck({ sku: value, taken: !answer.available, reason: answer.reason ?? null, checking: false });
    } catch {
      setSkuCheck(null);
    }
  };

  // ---------------------------------------------------------------------------------------------------------
  // Crear
  // ---------------------------------------------------------------------------------------------------------
  const resetForm = () => {
    for (const photo of state.photos) URL.revokeObjectURL(photo.previewUrl);
    uploadedRef.current.clear();
    idempotencyRef.current = null;
    setState(initialState({ catalogCategoryId: state.catalogCategoryId, productType: state.productType, brandId: state.brandId, inventoryId: state.inventoryId, costsIncludeIgv: state.costsIncludeIgv }));
    setTouched({});
    setShowErrors(false);
    setOptionDrafts({});
    setBulk({ price: "", cost: "", stock: "" });
    setSimilar([]);
    setSimilarDismissedFor("");
    setSkuCheck(null);
    setFailure(null);
    setResult(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const focusFirstError = () => {
    window.setTimeout(() => {
      const field = document.querySelector<HTMLElement>("[data-create-v2] [aria-invalid='true']");
      field?.scrollIntoView({ behavior: "smooth", block: "center" });
      field?.focus({ preventScroll: true });
    }, 50);
  };

  const submit = async (another: boolean) => {
    if (submittingRef.current) return;
    setShowErrors(true);
    if (Object.keys(plan.errors).length) {
      toast.error("Revisa los campos marcados");
      focusFirstError();
      return;
    }
    const fallbackInventoryId = state.inventoryId || inventories[0]?.id || "";
    if (!fallbackInventoryId) {
      setFailure({ stage: "producto", title: "No se creó el producto", message: "Tu empresa no tiene almacenes. Crea uno en Almacenes y vuelve a intentarlo." });
      return;
    }
    submittingRef.current = true;
    setFailure(null);
    let stage: Failure["stage"] = "fotos";
    let currentPhoto = "";
    try {
      setSubmitting("fotos");
      const photoUrls: { url: string; fileName: string }[] = [];
      for (const photo of state.photos) {
        currentPhoto = photo.file.name;
        let url = uploadedRef.current.get(photo.id);
        if (!url) {
          url = await uploadImage(photo.file);
          uploadedRef.current.set(photo.id, url);
        }
        photoUrls.push({ url, fileName: photo.file.name });
      }
      stage = "producto";
      setSubmitting("producto");
      const body = buildBody(state, plan, { canSeeCosts, storeIds, photoUrls, fallbackInventoryId });
      const bodyJson = JSON.stringify(body);
      // Mismo cuerpo = misma clave: reintentar después de un corte no crea un segundo producto.
      if (idempotencyRef.current?.body !== bodyJson) idempotencyRef.current = { body: bodyJson, key: newId() };
      const created = await createCompleteProduct(body, idempotencyRef.current.key);
      idempotencyRef.current = null;
      toast.dismiss();
      if (another && !created.lotPending) {
        toast.success(`«${created.name}» creado (${created.companySku}). Listo para el siguiente.`);
        resetForm();
      } else {
        setResult(created);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch (error) {
      setFailure(describeFailure(error, stage, currentPhoto));
    } finally {
      submittingRef.current = false;
      setSubmitting("");
    }
  };

  const retryLot = async () => {
    if (!result?.lotPending || !result.lot) return;
    setLotRetrying(true);
    const pending = { ...result.lotPending.operationIds };
    let lastError = "";
    for (const [variantId, operationId] of Object.entries(pending)) {
      const variant = result.variants.find((item) => item.id === variantId);
      if (!variant || variant.stock <= 0) {
        delete pending[variantId];
        continue;
      }
      try {
        await assignLot({
          inventoryId: result.inventoryId,
          variantId,
          quantity: variant.stock,
          lotNumber: result.lot.number,
          expiresAt: result.lot.expiresAt,
          comment: "Stock inicial al crear el producto",
          operationId,
        });
        delete pending[variantId];
      } catch (error) {
        lastError = axios.isAxiosError(error) ? String((error.response?.data as { message?: unknown })?.message ?? error.message) : String(error);
      }
    }
    setLotRetrying(false);
    if (!Object.keys(pending).length) {
      toast.success("Lote registrado.");
      setResult({ ...result, lotPending: null });
    } else {
      toast.error(`El lote sigue sin registrarse: ${lastError}`);
      setResult({ ...result, lotPending: { message: lastError || result.lotPending.message, operationIds: pending } });
    }
  };

  const cancel = () => {
    if (typed) setConfirmCancel(true);
    else onBack();
  };

  // ---------------------------------------------------------------------------------------------------------
  // Pantalla de éxito
  // ---------------------------------------------------------------------------------------------------------
  if (result) {
    const channelText = [result.channels.crm ? "POWIP CRM" : null, result.channels.web ? "Catálogo web" : null].filter(Boolean).join(" y ");
    const warehouse = inventories.find((item) => item.id === result.inventoryId)?.name;
    return (
      <div className="w-full px-4 pb-10 sm:px-6" data-create-v2>
        <div className="mx-auto mt-6 max-w-xl rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
          <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300">
            <Check className="size-7" aria-hidden />
          </div>
          <h2 className="mt-4 text-center text-xl font-semibold">Producto creado</h2>
          <p className="mt-1 text-center text-sm text-muted-foreground">
            «{result.name}» · SKU {result.companySku} · {result.variants.length} variante{result.variants.length === 1 ? "" : "s"}
          </p>
          <p className="mt-1 text-center text-sm text-muted-foreground">
            {channelText ? `Ya está disponible en ${channelText}.` : "No está en ningún canal (actívalo en la ficha › Canales)."}
            {result.totalStock > 0 ? ` ${result.totalStock} unidad${result.totalStock === 1 ? "" : "es"} en ${warehouse ?? "el almacén elegido"}.` : ""}
          </p>
          {result.duplicate ? <p className="mt-2 text-center text-xs text-muted-foreground">Ya se había creado con el intento anterior: no se duplicó.</p> : null}

          {result.lotPending ? (
            <div role="alert" className="mt-5 rounded-xl border border-yellow-300 bg-yellow-50 p-4 text-sm dark:border-yellow-500/40 dark:bg-yellow-500/10">
              <p className="font-medium">El producto y su stock se crearon, pero el lote {result.lot?.number} no se registró.</p>
              <p className="mt-1 text-muted-foreground">{result.lotPending.message}</p>
              <Button type="button" size="sm" className="mt-3" onClick={retryLot} disabled={lotRetrying}>
                {lotRetrying ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RotateCcw className="size-4" aria-hidden />}
                Registrar lote
              </Button>
            </div>
          ) : null}

          <div className="mt-6 space-y-2">
            <SuccessLink href={`/productos/${result.productId}?tab=contenido`} title="Completar contenido" hint="Más fotos, video y descripción completa para los canales" />
            <button type="button" onClick={() => setPrinting(true)} className="flex w-full items-center justify-between rounded-lg border px-4 py-3 text-left transition hover:border-primary hover:bg-primary/5">
              <span>
                <span className="block text-sm font-medium">Imprimir etiquetas</span>
                <span className="block text-xs text-muted-foreground">Código de barras de cada variante</span>
              </span>
              <span aria-hidden>→</span>
            </button>
            <SuccessLink href={`/productos/${result.productId}`} title="Ver ficha" hint="Canales, precios por canal, stock por almacén" />
          </div>
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onBack}>
              Volver al catálogo
            </Button>
            <Button type="button" onClick={resetForm}>
              Crear otro producto
            </Button>
          </div>
        </div>
        {printing ? <PrintLabelsDialog open source={{ kind: "products", productIds: [result.productId], title: result.name }} onOpenChange={setPrinting} /> : null}
      </div>
    );
  }

  // ---------------------------------------------------------------------------------------------------------
  // Formulario
  // ---------------------------------------------------------------------------------------------------------
  const busy = Boolean(submitting);
  const simplePrice = parseMoney(state.simple.price, "precio");
  const simpleCost = parseMoney(state.simple.cost, "costo");
  const previewPrice = state.hasVariants
    ? plan.variants.map((variant) => variant.price).filter((price): price is number => price !== null && price > 0)
    : simplePrice.ok && simplePrice.value ? [simplePrice.value] : [];
  const minPrice = previewPrice.length ? Math.min(...previewPrice) : null;
  const maxPrice = previewPrice.length ? Math.max(...previewPrice) : null;
  const categoryName = flattenCategoryTree(catalogCategories.tree).find((option) => option.id === state.catalogCategoryId)?.path;
  const hasCost = state.hasVariants ? plan.variants.some((variant) => variant.cost !== null) : simpleCost.ok && simpleCost.value !== null;
  const required = [
    { label: "Nombre", done: !plan.errors.name },
    { label: "Precio de venta", done: state.hasVariants ? plan.variants.length > 0 && !plan.errors.rows && !plan.errors.options : !plan.errors["simple.price"] },
  ];
  const recommended = [
    { label: "Foto principal", done: state.photos.length > 0 },
    { label: "Categoría", done: Boolean(state.catalogCategoryId) },
    ...(canSeeCosts ? [{ label: "Costo (para ver tu margen)", done: hasCost }] : []),
    { label: "Stock inicial", done: plan.totalStock > 0 || tracked },
    { label: "Al menos un canal", done: state.channels.crm || state.channels.web },
  ];
  const doneCount = [...required, ...recommended].filter((item) => item.done).length;
  const progress = Math.round((doneCount / (required.length + recommended.length)) * 100);
  const readyToCreate = required.every((item) => item.done);
  const typeOptions = PRODUCT_TYPES.find((type) => type.id === state.productType)?.options ?? [];

  return (
    <div className="w-full px-4 pb-4 sm:px-6" data-create-v2>
      <HeaderConfig title="Crear producto" description="Solo el nombre y el precio son obligatorios. Lo demás lo puedes completar después en la ficha.">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onExcel} className="text-primary">
            <FileSpreadsheet className="size-4" aria-hidden />
            Importar desde Excel
          </Button>
          {onShopify ? (
            <Button type="button" variant="ghost" size="sm" onClick={onShopify} className="text-primary">
              <ShoppingBag className="size-4" aria-hidden />
              Sincronizar Shopify
            </Button>
          ) : null}
          <Button type="button" variant="outline" size="sm" onClick={cancel}>
            Volver al catálogo
          </Button>
        </div>
      </HeaderConfig>

      <div className="mx-auto grid w-full max-w-6xl gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-6">
          {/* 1. Qué vas a vender */}
          <Section step={1} done={!plan.errors.name} title="¿Qué vas a vender?" subtitle="Lo que identifica al producto en tu catálogo">
            <Field id="cp2-name" label="Nombre del producto" required error={errorOf("name")} hint={state.name.length > NAME_MAX - 20 ? `${tidy(state.name).length} / ${NAME_MAX}` : undefined}>
              <Input
                id="cp2-name"
                autoComplete="off"
                placeholder="Ej: Zapatilla urbana Kunca"
                value={state.name}
                aria-invalid={Boolean(errorOf("name"))}
                onChange={(event) => update({ name: event.target.value })}
                onBlur={() => touch("name")}
                disabled={busy}
              />
            </Field>
            {showSimilar ? (
              <div className="rounded-xl border border-yellow-300 bg-yellow-50 p-3 text-sm dark:border-yellow-500/40 dark:bg-yellow-500/10" role="status">
                <p className="flex items-center gap-2 font-medium">
                  <AlertTriangle className="size-4 text-yellow-700 dark:text-yellow-300" aria-hidden />
                  ¿Ya lo tienes? Hay productos con un nombre parecido:
                </p>
                <ul className="mt-2 space-y-1">
                  {similar.map((item) => (
                    <li key={item.productId} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-background/70 px-2 py-1.5">
                      <span className="min-w-0 break-words">
                        <span className="font-medium">{item.name}</span>
                        <span className="text-muted-foreground">
                          {" "}
                          · {item.companySku ?? "sin SKU"} · {item.hasOptions ? `${item.variantCount} variante${item.variantCount === 1 ? "" : "s"}` : "simple"}
                        </span>
                      </span>
                      <Link href={`/productos/${item.productId}`} target="_blank" className="text-xs font-medium text-primary hover:underline">
                        Ver ficha
                      </Link>
                    </li>
                  ))}
                </ul>
                <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => setSimilarDismissedFor(normalizedName)}>
                  No, es un producto nuevo
                </Button>
              </div>
            ) : null}

            <div className="space-y-2">
              <Label>
                Fotos <span className="font-normal text-muted-foreground">(opcional · hasta {MAX_PHOTOS}, la primera es la principal)</span>
              </Label>
              <div className="flex flex-wrap gap-2">
                {state.photos.map((photo, index) => (
                  <div key={photo.id} className={cn("group relative size-20 overflow-hidden rounded-lg border", index === 0 && "ring-2 ring-primary")}>
                    <button type="button" className="size-full" onClick={() => makeMain(photo.id)} title={index === 0 ? "Foto principal" : "Usar como principal"} disabled={busy}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local antes de subir */}
                      <img src={photo.previewUrl} alt={photo.file.name} className="size-full object-cover" />
                    </button>
                    {index === 0 ? (
                      <span className="absolute bottom-1 left-1 flex items-center gap-0.5 rounded bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
                        <Star className="size-2.5" aria-hidden /> Principal
                      </span>
                    ) : null}
                    <button
                      type="button"
                      aria-label={`Quitar ${photo.file.name}`}
                      onClick={() => removePhoto(photo.id)}
                      disabled={busy}
                      className="absolute top-1 right-1 rounded-full bg-background/90 p-0.5 text-foreground shadow hover:bg-destructive hover:text-white"
                    >
                      <XIcon className="size-3" />
                    </button>
                  </div>
                ))}
                {state.photos.length < MAX_PHOTOS ? (
                  <label className={cn("flex size-20 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed text-muted-foreground transition hover:border-primary hover:text-primary", busy && "pointer-events-none opacity-50")}>
                    <ImagePlus className="size-5" aria-hidden />
                    <span className="mt-1 text-[10px]">{state.photos.length ? "Más fotos" : "Subir fotos"}</span>
                    <input
                      type="file"
                      accept={PHOTO_TYPES.join(",")}
                      multiple
                      className="sr-only"
                      aria-label="Fotos del producto"
                      onChange={(event) => {
                        void addPhotos(event.target.files);
                        event.target.value = "";
                      }}
                    />
                  </label>
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground">
                JPG, PNG o WebP de hasta 5 MB. Toca una foto para hacerla principal. {state.photos.length ? `${state.photos.length} / ${MAX_PHOTOS}` : ""}
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="cp2-category">
                  Categoría <span className="font-normal text-muted-foreground">(recomendado)</span>
                </Label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <CategoryTreeSelect id="cp2-category" className="min-w-0 flex-1" tree={catalogCategories.tree} value={state.catalogCategoryId} disabled={busy} onChange={(catalogCategoryId) => update({ catalogCategoryId })} />
                  <CategoryQuickCreate tree={catalogCategories.tree} disabled={busy} onCreated={(catalogCategoryId) => update({ catalogCategoryId })} />
                </div>
                <p className="text-xs text-muted-foreground">Se administran en Catálogo › Categorías.</p>
              </div>
              <BrandSelect value={state.brandId} disabled={busy} onChange={(brandId) => update({ brandId })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cp2-type">
                ¿A qué tipo de producto se parece? <span className="font-normal text-muted-foreground">(para sugerirte tallas, colores, etc.)</span>
              </Label>
              <select id="cp2-type" className={NATIVE_SELECT_CLASS} value={state.productType} disabled={busy} onChange={(event) => update({ productType: event.target.value })}>
                <option value="">Elegir tipo…</option>
                {PRODUCT_TYPES.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.label}
                  </option>
                ))}
              </select>
            </div>
          </Section>

          {/* 2. Variantes */}
          <Section step={2} done={required[1].done} title="¿Tiene variantes?" subtitle="Tallas, colores, presentaciones… cada combinación tiene su propio SKU, precio y stock">
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="¿Tiene variantes?">
              <ChoiceCard selected={!state.hasVariants} onClick={() => setVariantsMode(false)} title="No, es un solo producto" hint="Un precio y un stock" disabled={busy} />
              <ChoiceCard selected={state.hasVariants} onClick={() => setVariantsMode(true)} title="Sí, tiene variantes" hint="Ej: tallas S, M, L o colores" disabled={busy} />
            </div>

            {!state.hasVariants ? (
              <div className="grid gap-4 sm:grid-cols-3">
                <Field id="cp2-price" label="Precio de venta" required error={errorOf("simple.price")}>
                  <MoneyInput id="cp2-price" value={state.simple.price} invalid={Boolean(errorOf("simple.price"))} disabled={busy} onChange={(price) => update({ simple: { ...state.simple, price } })} onBlur={() => touch("simple.price")} />
                </Field>
                {canSeeCosts ? (
                  <div className="space-y-2">
                    <Field id="cp2-cost" label="Costo" optional="recomendado" error={errorOf("simple.cost")}>
                      <MoneyInput id="cp2-cost" value={state.simple.cost} invalid={Boolean(errorOf("simple.cost"))} disabled={busy} onChange={(cost) => update({ simple: { ...state.simple, cost } })} onBlur={() => touch("simple.cost")} />
                    </Field>
                    <InitialCostIgv includesIgv={state.costsIncludeIgv} cost={simpleCost.ok ? simpleCost.value : null} disabled={busy} onChange={(costsIncludeIgv) => update({ costsIncludeIgv })} />
                  </div>
                ) : null}
                <Field id="cp2-stock" label="Stock inicial" optional="unidades" error={errorOf("simple.stock")} hint={tracked ? "Con serie o IMEI, el stock se ingresa desde Inventario." : undefined}>
                  <Input
                    id="cp2-stock"
                    inputMode="numeric"
                    placeholder="0"
                    value={tracked ? "" : state.simple.stock}
                    aria-invalid={Boolean(errorOf("simple.stock"))}
                    disabled={busy || tracked}
                    onChange={(event) => update({ simple: { ...state.simple, stock: event.target.value } })}
                    onBlur={() => touch("simple.stock")}
                  />
                </Field>
                <div className="sm:col-span-3">
                  <MarginHint price={simplePrice.ok ? simplePrice.value : null} cost={canSeeCosts && simpleCost.ok ? simpleCost.value : null} />
                </div>
                <Field id="cp2-barcode" label="Código de barras" optional="opcional" error={errorOf("simple.barcode")} className="sm:col-span-1">
                  <Input id="cp2-barcode" autoComplete="off" placeholder="Ej: 7750000000000" value={state.simple.barcode} aria-invalid={Boolean(errorOf("simple.barcode"))} disabled={busy} onChange={(event) => update({ simple: { ...state.simple, barcode: event.target.value } })} onBlur={() => touch("simple.barcode")} />
                </Field>
              </div>
            ) : (
              <div className="space-y-4">
                {typeOptions.length ? (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-muted-foreground">Sugeridas:</span>
                    {typeOptions.map((option) => (
                      <button
                        key={option.name}
                        type="button"
                        disabled={busy || state.options.some((item) => normalizeText(item.name) === normalizeText(option.name))}
                        onClick={() => {
                          const blank = state.options.find((item) => !item.name.trim() && !item.values.length);
                          if (blank) updateOption(blank.id, { name: option.name, values: option.values });
                          else addOption(option.name, option.values);
                        }}
                        className="rounded-full border border-primary/40 px-2.5 py-1 text-primary transition hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        + {option.name} ({option.values.join(", ")})
                      </button>
                    ))}
                  </div>
                ) : null}

                {state.options.map((option, index) => {
                  const nameError = errorOf(`option.${option.id}.name`);
                  const valuesError = errorOf(`option.${option.id}.values`);
                  const suggestions = suggestedValues(option.name, state.productType, option.values).slice(0, 8);
                  return (
                    <div key={option.id} className="rounded-xl border p-3">
                      <div className="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)_auto]">
                        <Field id={`cp2-opt-${option.id}`} label={`Opción ${index + 1}`} error={nameError}>
                          <Input
                            id={`cp2-opt-${option.id}`}
                            list="cp2-option-names"
                            placeholder="Ej: Talla"
                            value={option.name}
                            maxLength={60}
                            aria-invalid={Boolean(nameError)}
                            disabled={busy}
                            onChange={(event) => updateOption(option.id, { name: event.target.value })}
                            onBlur={() => touch(`option.${option.id}.name`)}
                          />
                        </Field>
                        <Field id={`cp2-val-${option.id}`} label="Valores" optional="Enter o coma para agregar" error={valuesError}>
                          <div className={cn("flex min-h-9 flex-wrap items-center gap-1 rounded-md border bg-background px-2 py-1 focus-within:border-primary", valuesError && "border-destructive")}>
                            {option.values.map((value) => (
                              <span key={value} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">
                                {value}
                                <button type="button" aria-label={`Quitar ${value}`} disabled={busy} onClick={() => updateOption(option.id, { values: option.values.filter((item) => item !== value) })}>
                                  <XIcon className="size-3" />
                                </button>
                              </span>
                            ))}
                            <input
                              id={`cp2-val-${option.id}`}
                              className="min-w-[90px] flex-1 bg-transparent text-sm outline-none"
                              placeholder={option.values.length ? "" : "Ej: S, M, L"}
                              value={optionDrafts[option.id] ?? ""}
                              aria-invalid={Boolean(valuesError)}
                              disabled={busy}
                              onChange={(event) => {
                                const text = event.target.value;
                                if (text.includes(",")) commitOptionValue(option, text);
                                else setOptionDrafts((prev) => ({ ...prev, [option.id]: text }));
                              }}
                              onKeyDown={(event) => onValueKey(event, option)}
                              onBlur={() => {
                                if ((optionDrafts[option.id] ?? "").trim()) commitOptionValue(option, optionDrafts[option.id] ?? "");
                                touch(`option.${option.id}.values`);
                              }}
                            />
                          </div>
                        </Field>
                        <div className="flex items-end">
                          <Button type="button" variant="ghost" size="icon" aria-label={`Quitar la opción ${option.name || index + 1}`} disabled={busy} onClick={() => removeOption(option.id)}>
                            <XIcon className="size-4" />
                          </Button>
                        </div>
                      </div>
                      {suggestions.length ? (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {suggestions.map((value) => (
                            <button key={value} type="button" disabled={busy} onClick={() => commitOptionValue(option, value)} className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground transition hover:border-primary hover:text-primary">
                              + {value}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
                <datalist id="cp2-option-names">
                  {OPTION_NAME_SUGGESTIONS.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="button" variant="outline" size="sm" onClick={() => addOption()} disabled={busy || state.options.length >= MAX_OPTIONS}>
                    <Plus className="size-4" aria-hidden /> Agregar opción
                  </Button>
                  <span className="text-xs text-muted-foreground">{state.options.length >= MAX_OPTIONS ? `Llegaste al máximo de ${MAX_OPTIONS} opciones.` : `Hasta ${MAX_OPTIONS} opciones.`}</span>
                </div>
                {errorOf("options") ? <ErrorText id="cp2-options-error">{errorOf("options")}</ErrorText> : null}

                {combos.length ? (
                  <div className="space-y-3">
                    {canSeeCosts ? <InitialCostIgv includesIgv={state.costsIncludeIgv} disabled={busy} onChange={(costsIncludeIgv) => update({ costsIncludeIgv })} /> : null}
                    <div className="rounded-xl bg-muted/50 p-3">
                      <p className="mb-2 text-xs font-medium">Aplicar a todas las variantes activas</p>
                      <div className="flex flex-wrap items-end gap-2">
                        <div className="w-28">
                          <Label htmlFor="cp2-bulk-price" className="text-xs">Precio</Label>
                          <MoneyInput id="cp2-bulk-price" value={bulk.price} disabled={busy} onChange={(price) => setBulk((prev) => ({ ...prev, price }))} />
                        </div>
                        {canSeeCosts ? (
                          <div className="w-28">
                            <Label htmlFor="cp2-bulk-cost" className="text-xs">Costo</Label>
                            <MoneyInput id="cp2-bulk-cost" value={bulk.cost} disabled={busy} onChange={(cost) => setBulk((prev) => ({ ...prev, cost }))} />
                          </div>
                        ) : null}
                        <div className="w-24">
                          <Label htmlFor="cp2-bulk-stock" className="text-xs">Stock</Label>
                          <Input id="cp2-bulk-stock" inputMode="numeric" placeholder="0" value={tracked ? "" : bulk.stock} disabled={busy || tracked} onChange={(event) => setBulk((prev) => ({ ...prev, stock: event.target.value }))} />
                        </div>
                        <Button type="button" size="sm" variant="outline" onClick={applyBulk} disabled={busy}>
                          Aplicar a todas
                        </Button>
                      </div>
                    </div>

                    <div className="overflow-x-auto rounded-xl border">
                      <table className="w-full min-w-[900px] text-sm">
                        <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                          <tr>
                            <th className="sticky left-0 z-[1] w-10 bg-muted px-3 py-2">
                              <Checkbox
                                aria-label="Activar o desactivar todas"
                                checked={plan.activeCount === combos.length ? true : plan.activeCount === 0 ? false : "indeterminate"}
                                disabled={busy}
                                onCheckedChange={(value) => setAllActive(value === true)}
                              />
                            </th>
                            <th className="sticky left-10 z-[1] bg-muted px-2 py-2 font-medium">Variante</th>
                            <th className="px-2 py-2 font-medium">Precio *</th>
                            {canSeeCosts ? <th className="px-2 py-2 font-medium">Costo</th> : null}
                            {canSeeCosts ? <th className="px-2 py-2 font-medium">Margen</th> : null}
                            <th className="px-2 py-2 font-medium">Stock</th>
                            <th className="px-2 py-2 font-medium">SKU</th>
                            <th className="px-2 py-2 font-medium">Código de barras</th>
                          </tr>
                        </thead>
                        <tbody>
                          {combos.map((combo) => {
                            const key = comboKey(combo, usableNames);
                            const row = rowOf(key);
                            const label = usableNames.map((name) => combo[name]).join(" / ");
                            const price = parseMoney(row.price, "precio");
                            const cost = parseMoney(row.cost, "costo");
                            const margin = marginOf(price.ok ? price.value : null, cost.ok ? cost.value : null);
                            const cellError = (field: string) => (row.active ? errorOf(`row.${key}.${field}`) : undefined);
                            return (
                              <tr key={key} className={cn("border-t align-top", !row.active && "bg-muted/30 text-muted-foreground")}>
                                <td className={cn("sticky left-0 z-[1] w-10 px-3 py-2", row.active ? "bg-card" : "bg-muted")}>
                                  <Checkbox aria-label={`Crear ${label}`} checked={row.active} disabled={busy} onCheckedChange={(value) => setRow(key, { active: value === true })} />
                                </td>
                                <td className={cn("sticky left-10 z-[1] px-2 py-2 font-medium whitespace-nowrap shadow-[1px_0_0_var(--border)]", row.active ? "bg-card" : "bg-muted")}>{label}</td>
                                <td className="w-32 min-w-[7.5rem] px-2 py-1.5">
                                  <MoneyInput value={row.price} ariaLabel={`Precio de ${label}`} invalid={Boolean(cellError("price"))} title={cellError("price")} disabled={busy || !row.active} onChange={(value) => setRow(key, { price: value })} onBlur={() => touch(`row.${key}.price`)} />
                                </td>
                                {canSeeCosts ? (
                                  <td className="w-32 min-w-[7.5rem] px-2 py-1.5">
                                    <MoneyInput value={row.cost} ariaLabel={`Costo de ${label}`} invalid={Boolean(cellError("cost"))} title={cellError("cost")} disabled={busy || !row.active} onChange={(value) => setRow(key, { cost: value })} onBlur={() => touch(`row.${key}.cost`)} />
                                    <InventoryCostHint includesIgv={state.costsIncludeIgv} cost={row.active && cost.ok ? cost.value : null} />
                                  </td>
                                ) : null}
                                {canSeeCosts ? (
                                  <td className="w-16 px-2 py-2">
                                    <MarginBadge margin={margin} />
                                  </td>
                                ) : null}
                                <td className="w-20 min-w-[5rem] px-2 py-1.5">
                                  <Input aria-label={`Stock de ${label}`} inputMode="numeric" placeholder="0" value={tracked ? "" : row.stock} aria-invalid={Boolean(cellError("stock"))} title={cellError("stock")} disabled={busy || !row.active || tracked} onChange={(event) => setRow(key, { stock: event.target.value })} onBlur={() => touch(`row.${key}.stock`)} />
                                </td>
                                <td className="w-36 min-w-[8.5rem] px-2 py-1.5">
                                  <Input aria-label={`SKU de ${label}`} placeholder="Se genera solo" value={row.sku} aria-invalid={Boolean(cellError("sku"))} title={cellError("sku")} disabled={busy || !row.active} onChange={(event) => setRow(key, { sku: event.target.value })} onBlur={() => setRow(key, { sku: row.sku.trim().toUpperCase() })} />
                                </td>
                                <td className="w-36 min-w-[8.5rem] px-2 py-1.5">
                                  <Input aria-label={`Código de barras de ${label}`} placeholder="Opcional" value={row.barcode} aria-invalid={Boolean(cellError("barcode"))} title={cellError("barcode")} disabled={busy || !row.active} onChange={(event) => setRow(key, { barcode: event.target.value })} />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <RowErrors errors={plan.variants.flatMap((variant) => ["price", "cost", "stock", "sku", "barcode"].map((field) => errorOf(`row.${variant.key}.${field}`) && `${variant.key.split("|").map((part) => part.split("=")[1]).join(" / ")}: ${errorOf(`row.${variant.key}.${field}`)}`)).filter((item): item is string => Boolean(item))} />
                    <p className="text-xs text-muted-foreground">
                      {plan.activeCount} de {combos.length} combinaciones se crean. Desmarca las que no vendes.
                    </p>
                  </div>
                ) : null}
              </div>
            )}
          </Section>

          {/* 3. Stock */}
          <Section step={3} done={!plan.errors.inventoryId && !plan.errors.expiresAt} title="¿Dónde está el stock inicial?" subtitle="Solo si estás ingresando unidades ahora. Puedes dejarlo en 0 y registrar una compra después.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="cp2-warehouse" label="Almacén" required={plan.totalStock > 0} error={errorOf("inventoryId") ?? (showErrors || plan.totalStock > 0 ? plan.errors.inventoryId : undefined)} hint={warehouses.isError ? "No se pudieron cargar los almacenes." : undefined}>
                <select id="cp2-warehouse" className={NATIVE_SELECT_CLASS} value={state.inventoryId} aria-invalid={Boolean(plan.errors.inventoryId && (showErrors || plan.totalStock > 0))} disabled={busy} onChange={(event) => update({ inventoryId: event.target.value })}>
                  <option value="">Seleccionar almacén…</option>
                  {inventories.map((inventory) => (
                    <option key={inventory.id} value={inventory.id}>
                      {inventory.name}
                      {inventory.storeName ? ` · ${inventory.storeName}` : ""}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="flex items-end">
                <p className="text-sm">
                  Stock inicial total: <span className="font-semibold">{tracked ? 0 : plan.totalStock}</span> unidad{plan.totalStock === 1 ? "" : "es"}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl border p-3">
              <Switch id="cp2-lots" checked={state.tracksLots && !tracked} disabled={busy || tracked} onCheckedChange={(tracksLots) => update({ tracksLots })} />
              <div className="text-sm">
                <Label htmlFor="cp2-lots">Este producto maneja lotes</Label>
                <p className="text-xs text-muted-foreground">{tracked ? "Un producto con serie o IMEI no maneja lotes." : "Para cremas, suplementos o alimentos. Sale primero lo que vence antes."}</p>
              </div>
            </div>
            {state.tracksLots && !tracked ? (
              plan.totalStock > 0 ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="cp2-lot" label="Lote del stock inicial" optional="opcional" error={errorOf("lotNumber")} hint={`Si lo dejas vacío: INICIAL-${today.replaceAll("-", "")}`}>
                    <Input id="cp2-lot" placeholder="Ej: L-2412" maxLength={60} value={state.lotNumber} disabled={busy} onChange={(event) => update({ lotNumber: event.target.value })} />
                  </Field>
                  <Field id="cp2-expires" label="Vence el" required error={errorOf("expiresAt")}>
                    <Input id="cp2-expires" type="date" min={today} value={state.expiresAt} aria-invalid={Boolean(errorOf("expiresAt"))} disabled={busy} onChange={(event) => update({ expiresAt: event.target.value })} onBlur={() => touch("expiresAt")} />
                  </Field>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">Sin stock inicial no se registra lote ahora: se pide al ingresar la compra.</p>
              )
            ) : null}
          </Section>

          {/* 4. Canales */}
          <Section step={4} done={state.channels.crm || state.channels.web} title="¿Dónde lo vas a vender?" subtitle="Puedes cambiarlo y ajustar el precio por canal en la ficha › Canales">
            <ChannelRow id="cp2-ch-crm" checked={state.channels.crm} disabled={busy} onChange={(crm) => update({ channels: { ...state.channels, crm } })} code="CRM" title="POWIP CRM" hint="Catálogo del chat · precio igual al de tienda" badge={<Badge variant="success">Al instante</Badge>} />
            <ChannelRow id="cp2-ch-web" checked={state.channels.web} disabled={busy} onChange={(web) => update({ channels: { ...state.channels, web } })} code="WEB" title="Catálogo web" hint="Tu catálogo en línea · precio igual al de tienda" badge={<Badge variant="success">Al instante</Badge>} />
            <ChannelRow code="LIVE" title="POWIP Live" hint="Se agrega desde POWIP Live › Productos del live, con hasta 3 fotos elegidas" badge={<Badge variant="tag">Desde Live</Badge>} />
            <ChannelRow code="SH" title="Shopify" hint="Crear productos en Shopify desde POWIP llega en una próxima fase" badge={<Badge variant="outline">Próximamente</Badge>} />
          </Section>

          {/* Más opciones */}
          <section className="rounded-xl border bg-card">
            <button type="button" className="flex w-full items-center justify-between gap-3 p-4 text-left sm:p-5" aria-expanded={moreOpen} onClick={() => setMoreOpen((open) => !open)}>
              <span>
                <span className="block font-semibold">Más opciones</span>
                <span className="block text-xs text-muted-foreground">Descripción corta, SKU base, control por serie o IMEI, unidad de compra y atributos</span>
              </span>
              <ChevronDown className={cn("size-5 shrink-0 transition", moreOpen && "rotate-180")} aria-hidden />
            </button>
            <div className={cn("space-y-5 border-t p-4 sm:p-5", !moreOpen && "hidden")}>
              <Field id="cp2-short" label="Descripción corta" optional="una o dos líneas" error={errorOf("shortDescription")} hint={`${state.shortDescription.length} / ${SHORT_DESCRIPTION_MAX} · Se ve en la tarjeta del producto en el live, el chat y el catálogo.`}>
                <Textarea id="cp2-short" rows={2} maxLength={SHORT_DESCRIPTION_MAX} placeholder="Ej: Zapatilla urbana de cuero sintético, suela antideslizante." value={state.shortDescription} disabled={busy} onChange={(event) => update({ shortDescription: event.target.value })} />
              </Field>
              <Field
                id="cp2-sku"
                label="SKU base"
                error={errorOf("skuBase") ?? (skuCheck?.taken && skuCheck.sku === cleanSku(state.skuBase).value ? (skuCheck.reason ?? "Ese SKU ya existe en tu empresa.") : undefined)}
                hint={skuCheck?.checking ? "Revisando…" : skuCheck && !skuCheck.taken && skuCheck.sku === cleanSku(state.skuBase).value ? "Disponible." : "Si lo dejas vacío, POWIP lo genera (3 letras del nombre y un número). Es único en tu empresa."}
              >
                <Input id="cp2-sku" autoComplete="off" placeholder="Se genera solo" maxLength={60} value={state.skuBase} aria-invalid={Boolean(errorOf("skuBase"))} disabled={busy} onChange={(event) => update({ skuBase: event.target.value })} onBlur={verifySku} />
              </Field>
              <div className="space-y-2">
                <Label>Control de unidades</Label>
                <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Control de unidades">
                  {TRACKING_CHOICES.map((choice) => (
                    <ChoiceCard key={choice.value} selected={state.trackingMode === choice.value} onClick={() => setTracking(choice.value)} title={choice.title} hint={choice.hint} disabled={busy} />
                  ))}
                </div>
                {tracked ? <p className="text-xs text-muted-foreground">Con serie o IMEI, el stock inicial se registra en Inventario escaneando cada unidad. Aquí se queda en 0.</p> : null}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="cp2-unit" label="Unidad de compra" optional="opcional" error={errorOf("purchaseUnit")}>
                  <Input id="cp2-unit" placeholder="Ej: Caja" maxLength={30} value={state.purchaseUnit} disabled={busy} onChange={(event) => update({ purchaseUnit: event.target.value })} />
                </Field>
                <Field id="cp2-factor" label="Unidades por unidad de compra" error={errorOf("purchaseFactor")}>
                  <Input id="cp2-factor" inputMode="numeric" value={state.purchaseFactor} aria-invalid={Boolean(errorOf("purchaseFactor"))} disabled={busy} onChange={(event) => update({ purchaseFactor: event.target.value })} onBlur={() => touch("purchaseFactor")} />
                </Field>
                <p className="-mt-2 text-xs text-muted-foreground sm:col-span-2">Cómo lo compras (ej: Caja × 12). La orden de compra lo propone y se puede cambiar en cada compra.</p>
              </div>
              <div className="space-y-2">
                <Label>
                  Atributos adicionales <span className="font-normal text-muted-foreground">(no generan variantes: material, origen, garantía…)</span>
                </Label>
                {state.attributes.map((attribute) => (
                  <div key={attribute.id} className="space-y-1">
                    <div className="flex gap-2">
                      <Input aria-label="Nombre del atributo" placeholder="Ej: Material" maxLength={60} value={attribute.name} disabled={busy} onChange={(event) => update({ attributes: state.attributes.map((item) => (item.id === attribute.id ? { ...item, name: event.target.value } : item)) })} />
                      <Input aria-label="Valor del atributo" placeholder="Ej: Cuero" maxLength={140} value={attribute.value} aria-invalid={Boolean(errorOf(`attribute.${attribute.id}`))} disabled={busy} onChange={(event) => update({ attributes: state.attributes.map((item) => (item.id === attribute.id ? { ...item, value: event.target.value } : item)) })} onBlur={() => touch(`attribute.${attribute.id}`)} />
                      <Button type="button" variant="ghost" size="icon" aria-label="Quitar atributo" disabled={busy} onClick={() => update({ attributes: state.attributes.filter((item) => item.id !== attribute.id) })}>
                        <XIcon className="size-4" />
                      </Button>
                    </div>
                    {errorOf(`attribute.${attribute.id}`) ? <ErrorText>{errorOf(`attribute.${attribute.id}`)}</ErrorText> : null}
                  </div>
                ))}
                <Button type="button" variant="ghost" size="sm" className="text-primary" disabled={busy} onClick={() => update({ attributes: [...state.attributes, { id: newId(), name: "", value: "" }] })}>
                  <Plus className="size-4" aria-hidden /> Agregar atributo
                </Button>
              </div>
            </div>
          </section>
        </div>

        {/* Vista previa y checklist */}
        <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          <div className="overflow-hidden rounded-xl border bg-card">
            <div className="flex aspect-[4/3] items-center justify-center bg-muted text-sm text-muted-foreground">
              {state.photos[0] ? (
                // eslint-disable-next-line @next/next/no-img-element -- vista previa local antes de subir
                <img src={state.photos[0].previewUrl} alt="Foto principal" className="size-full object-cover" />
              ) : (
                "Sin foto"
              )}
            </div>
            <div className="space-y-1 p-4">
              <p className={cn("break-words font-semibold", !tidy(state.name) && "text-muted-foreground")}>{tidy(state.name) || "Nombre del producto"}</p>
              <p className="text-xs text-muted-foreground">{categoryName ?? "Sin categoría"}</p>
              <p className="text-lg font-semibold text-primary">{minPrice === null ? "S/ —" : minPrice === maxPrice ? formatMoney(minPrice) : `${formatMoney(minPrice)} – ${formatMoney(maxPrice ?? minPrice)}`}</p>
              <p className="text-xs text-muted-foreground">
                {state.hasVariants ? `${plan.activeCount} variante${plan.activeCount === 1 ? "" : "s"} · ` : ""}
                {tracked ? "stock por unidad (serie/IMEI)" : `${plan.totalStock} en stock`}
              </p>
            </div>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <h3 className="font-semibold">Listo para vender</h3>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} />
            </div>
            <p className="mt-3 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Obligatorio</p>
            <Checklist items={required} />
            <p className="mt-3 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Recomendado</p>
            <Checklist items={recommended} />
          </div>
        </aside>
      </div>

      {failure ? (
        <div role="alert" className="mx-auto mt-6 flex max-w-6xl flex-col gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm sm:flex-row sm:items-center sm:justify-between dark:border-red-500/40 dark:bg-red-500/10">
          <div>
            <p className="font-semibold text-red-700 dark:text-red-300">{failure.title}</p>
            <p className="mt-1">{failure.message}</p>
          </div>
          <Button type="button" variant="outline" onClick={() => submit(false)} disabled={busy}>
            <RotateCcw className="size-4" aria-hidden /> Reintentar
          </Button>
        </div>
      ) : null}

      {/* Pie fijo */}
      <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        {/* pr-20: deja libre la burbuja flotante de ayuda (abajo a la derecha). */}
        <div className="mx-auto flex max-w-6xl flex-col gap-3 pr-16 sm:flex-row sm:items-center sm:justify-between sm:pr-20">
          <p className="hidden text-sm text-muted-foreground sm:block">
            {readyToCreate
              ? `${plan.activeCount} variante${plan.activeCount === 1 ? "" : "s"} · ${tracked ? 0 : plan.totalStock} unidad${plan.totalStock === 1 ? "" : "es"} de stock inicial`
              : "Completa el nombre y el precio para crear el producto"}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Button type="button" variant="ghost" onClick={cancel} disabled={busy}>
              Cancelar
            </Button>
            <Button type="button" variant="outline" onClick={() => submit(true)} disabled={busy} aria-label="Crear y agregar otro">
              <span className="sm:hidden">Crear y otro</span>
              <span className="hidden sm:inline">Crear y agregar otro</span>
            </Button>
            <Button type="button" onClick={() => submit(false)} disabled={busy} className="order-first col-span-2 sm:order-none sm:col-span-1">
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              {submitting === "fotos" ? "Subiendo fotos…" : submitting === "producto" ? "Creando…" : "Crear producto"}
            </Button>
          </div>
        </div>
      </div>

      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Descartar este producto?</AlertDialogTitle>
            <AlertDialogDescription>Lo que escribiste no se guarda.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Seguir editando</AlertDialogCancel>
            <AlertDialogAction onClick={onBack}>Descartar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Mensaje claro de dónde falló y que no quedó nada a medias. */
export function describeFailure(error: unknown, stage: "fotos" | "producto", photoName: string): Failure {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;
  const raw = axios.isAxiosError(error) ? (error.response?.data as { message?: unknown } | undefined)?.message : error instanceof Error ? error.message : undefined;
  const serverMessage = Array.isArray(raw) ? raw.filter((item) => typeof item === "string").join(" ") : typeof raw === "string" ? raw : "";
  if (stage === "fotos") {
    return {
      stage,
      title: "Falló la subida de fotos",
      message: `No se pudo subir «${photoName}»${serverMessage ? `: ${serverMessage}` : ""}. Todavía no se creó nada. Reintenta o quita esa foto.`,
    };
  }
  if (axios.isAxiosError(error) && !error.response) {
    return {
      stage,
      title: "Se cortó la conexión",
      message: "POWIP no llegó a confirmar el alta. Pulsa Reintentar: si el producto ya se había creado, no se duplica.",
    };
  }
  if (status === 401) return { stage, title: "Tu sesión venció", message: "Vuelve a iniciar sesión y reintenta. No se creó nada." };
  if (status === 403) return { stage, title: "Sin permiso para crear productos", message: `${serverMessage || "Tu usuario no puede crear productos."} Pídeselo al administrador de tu empresa. No se creó nada.` };
  if (status && status < 500) return { stage, title: "No se creó el producto", message: `${serverMessage || "Revisa los datos."} No se creó nada.` };
  return { stage, title: "Falló al crear el producto", message: "El servidor no pudo crearlo y no quedó nada a medias. Pulsa Reintentar en unos segundos." };
}

// ---------------------------------------------------------------------------------------------------------
// Piezas
// ---------------------------------------------------------------------------------------------------------

function Section({ step, done, title, subtitle, children }: { step: number; done: boolean; title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-4 sm:p-5">
      <div className="mb-4 flex items-start gap-3">
        <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold", done ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary")}>{done ? <Check className="size-4" aria-hidden /> : step}</span>
        <div>
          <h2 className="font-semibold">{title}</h2>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function Field({ id, label, required, optional, error, hint, className, children }: { id: string; label: string; required?: boolean; optional?: string; error?: string; hint?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id}>
        {label} {required ? <span className="text-destructive">*</span> : null}
        {optional ? <span className="font-normal text-muted-foreground">({optional})</span> : null}
      </Label>
      {children}
      {error ? <ErrorText id={`${id}-error`}>{error}</ErrorText> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function ErrorText({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <p id={id} className="text-xs text-destructive">
      {children}
    </p>
  );
}

function RowErrors({ errors }: { errors: string[] }) {
  if (!errors.length) return null;
  return (
    <ul className="space-y-0.5 text-xs text-destructive">
      {errors.slice(0, 6).map((error) => (
        <li key={error}>{error}</li>
      ))}
      {errors.length > 6 ? <li>y {errors.length - 6} más.</li> : null}
    </ul>
  );
}

function MoneyInput({ id, value, onChange, onBlur, invalid, disabled, ariaLabel, title }: { id?: string; value: string; onChange: (value: string) => void; onBlur?: () => void; invalid?: boolean; disabled?: boolean; ariaLabel?: string; title?: string }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs text-muted-foreground">S/</span>
      <Input id={id} aria-label={ariaLabel} title={title} inputMode="decimal" placeholder="0.00" className="pl-7" value={value} aria-invalid={invalid} disabled={disabled} onChange={(event) => onChange(event.target.value)} onBlur={onBlur} />
    </div>
  );
}

function MarginHint({ price, cost }: { price: number | null; cost: number | null }) {
  const margin = marginOf(price, cost);
  if (!margin || price === null || cost === null) return null;
  const color = margin.level === "good" ? "text-green-700 dark:text-green-300" : margin.level === "mid" ? "text-yellow-700 dark:text-yellow-300" : "text-red-600 dark:text-red-300";
  return (
    <p className={cn("text-xs", color)}>
      Margen: {margin.percent}% ({formatMoney(price - cost)} por unidad).
      {cost > price ? " El costo es mayor que el precio: perderías dinero." : margin.level === "bad" ? " El margen es bajo para COD (envío y devoluciones aparte)." : ""}
    </p>
  );
}

function MarginBadge({ margin }: { margin: ReturnType<typeof marginOf> }) {
  if (!margin) return <span className="text-xs text-muted-foreground">—</span>;
  return <Badge variant={margin.level === "good" ? "success" : margin.level === "mid" ? "warning" : "error"}>{margin.percent}%</Badge>;
}

function ChoiceCard({ selected, onClick, title, hint, disabled }: { selected: boolean; onClick: () => void; title: string; hint: string; disabled?: boolean }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: tarjeta elegible con título y ayuda; se comporta como radio
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onClick}
      className={cn("flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition hover:border-primary disabled:cursor-not-allowed disabled:opacity-60", selected && "border-primary bg-primary/5")}
    >
      <span className={cn("flex size-4 shrink-0 items-center justify-center rounded-full border", selected ? "border-primary" : "border-muted-foreground/40")}>{selected ? <span className="size-2 rounded-full bg-primary" /> : null}</span>
      <span>
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </button>
  );
}

function ChannelRow({ id, checked, onChange, disabled, code, title, hint, badge }: { id?: string; checked?: boolean; onChange?: (value: boolean) => void; disabled?: boolean; code: string; title: string; hint: string; badge: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border px-3 py-2.5">
      <div className="w-9 shrink-0">{onChange ? <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} aria-label={title} /> : null}</div>
      <span className="flex h-7 w-11 shrink-0 items-center justify-center rounded-md bg-primary/10 text-[10px] font-bold text-primary">{code}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <div className="hidden shrink-0 sm:block">{badge}</div>
    </div>
  );
}

function Checklist({ items }: { items: { label: string; done: boolean }[] }) {
  return (
    <ul className="mt-1 space-y-1 text-sm">
      {items.map((item) => (
        <li key={item.label} className={cn("flex items-center gap-2", item.done ? "text-foreground" : "text-muted-foreground")}>
          <span className={cn("flex size-4 items-center justify-center rounded-full border", item.done ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40")}>{item.done ? <Check className="size-3" aria-hidden /> : null}</span>
          {item.label}
        </li>
      ))}
    </ul>
  );
}

function SuccessLink({ href, title, hint }: { href: string; title: string; hint: string }) {
  return (
    <Link href={href} className="flex items-center justify-between rounded-lg border px-4 py-3 transition hover:border-primary hover:bg-primary/5">
      <span>
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
      <span aria-hidden>→</span>
    </Link>
  );
}
