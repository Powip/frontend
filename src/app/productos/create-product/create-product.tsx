"use client";
import { useEffect, useRef, useState } from "react";
import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";
import { useBusinessInventories } from "@/hooks/useBusinessInventories";
import { toast } from "sonner";
import Image from "next/image";
import { Loader2, Plus, Image as ImageIcon, X as XIcon } from "lucide-react";
import { isTracked, type TrackingMode } from "@/services/inventoryTrackingService";
import { uploadImage } from "@/services/uploadService";
// FEAT-32 M1: alta con varias fotos (la galería se guarda en el contenido del producto).
import { saveProductContent } from "@/services/productContentService";
import { MAX_PHOTOS, PHOTO_TYPES, photoFileProblem, plainTextToHtml } from "@/lib/catalog/productContent";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { HeaderConfig } from "@/components/header/HeaderConfig";
import { useAuth } from "@/contexts/AuthContext";
import { canSeeProductCosts } from "@/config/permissions.config";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import BrandSelect from "@/components/products/BrandSelect";
import { InitialCostIgv, InventoryCostHint } from "@/components/products/InitialCostIgv";
import VariantStatusControl from "@/components/products/VariantStatusControl";
import VariantCodes from "@/components/products/VariantCodes";
import VariantCostField from "@/components/products/VariantCostField";
import { isCompanyAdminRole, MAX_PURCHASE_FACTOR, MAX_PURCHASE_UNIT_LENGTH, parseWhole } from "@/lib/purchaseOrders";
import { getStockByVariants, minStockInWarehouse } from "@/services/inventoryItems.service";
import { writtenCost } from "@/lib/catalog/productCost";
import { getVariantCosts } from "@/services/purchasesService";
import { PrintLabelsDialog } from "@/components/labels/PrintLabelsDialog";
import { MAX_ITEM_UNITS, MAX_ITEM_UNITS_MESSAGE, largeQuantityConfirmText, needsQuantityConfirmation } from "@/lib/stockLimits";
import { formatVariantLabel } from "@/lib/variantAttributes";
import CategoryTreeSelect from "@/components/catalog/CategoryTreeSelect";
import CategoryQuickCreate from "@/components/catalog/CategoryQuickCreate";
import { useCatalogCategories } from "@/hooks/useCatalogCategories";
import { apiErrorInfo, buildVariantPatch, duplicateSkuKeys, skuKey } from "@/lib/catalog/catalogPayloads";
import { applyPriceToVariants, takesBulkPrice, type BulkPriceField } from "@/lib/catalog/variantBulkPrice";
import { VariantBulkPrice } from "@/components/products/VariantBulkPrice";

interface Category {
  id: string;
  name: string;
}

interface Subcategory {
  id: string;
  name: string;
}

interface CreateProductBase {
  name: string;
  description: string;
  categoryId: string;
  subcategoryId: string;
  inventory_id: string;
  brandId: string;
  mainImageUrl?: string;
}

interface DefaultAttribute {
  id: string;
  name: string;
  type: string;
  required: boolean;
  options?: any[];
}

interface CustomAttribute {
  id: string; // local id
  name: string;
  rawValues: string; // Valor raw para el input (ej: "S, M, L")
}

interface VariantForm {
  id?: string; // ID de la variante (solo en modo edición)
  attributes: Record<string, string>; // { Talle: "M", Color: "Negro" }
  /** Costo de una variante nueva. El de una guardada es el promedio de Inventario (`variantCosts`). */
  priceBase: number;
  priceVta: number;
  stock: number;
  /** Mínimo de una variante nueva. El de una guardada está en `savedMinStocks`. */
  minStock: number;
  imageFile: File | null;
  // FEAT-24 H0: estado de la variante guardada (FEAT-17: unificada = mergedInto).
  isActive?: boolean;
  mergedInto?: string | null;
  mergedIntoSku?: string | null;
  linkedSources?: string[];
  // FEAT-24 H2-F: códigos de la variante guardada (solo lectura): SKU POWIP y EAN de POWIP.
  sku?: string | null;
  powipEan?: string | null;
  // FEAT-24 H4 (H4-D12): SKU y código de barras propios de cada variante (vacío = se genera / sin código).
  companySku: string;
  barcode: string;
  originalCompanySku?: string;
  originalBarcode?: string;
}

/** FEAT-24 H4 (H4-D7): un producto simple tiene una sola variante sin opciones. */
type ProductKindChoice = "simple" | "variantes";

const emptyVariant = (): VariantForm => ({
  attributes: {}, priceBase: 0, priceVta: 0, stock: 0, minStock: 0, imageFile: null, companySku: "", barcode: "",
});

const optionalCode = (value: string) => value.trim().replace(/\s+/g, " ");

// ---------- util: cartesian product ----------
function generateCartesian(obj: Record<string, string[]>) {
  const entries = Object.entries(obj).filter(([_, arr]) => arr.length > 0);
  if (entries.length === 0) return [];

  const cartesian = (acc: any[], [key, values]: [string, string[]]) =>
    acc.flatMap((a) => values.map((v) => ({ ...a, [key]: v })));

  return entries.reduce(cartesian, [{}]);
}

interface ProductCreateFormProps {
  editVariantId?: string | null;
}

export default function ProductCreateForm(props: ProductCreateFormProps) {
  const { auth } = useAuth();
  return <ProductCreateFormForCompany key={`${auth?.company?.id ?? ""}:${auth?.user?.id ?? ""}:${props.editVariantId ?? "new"}`} {...props} />;
}

function ProductCreateFormForCompany({ editVariantId }: ProductCreateFormProps) {
  const { auth } = useAuth();
  // El costo solo lo ven y lo escriben Administrador y Operaciones. Quien no lo ve crea
  // variantes con costo 0 (el servidor lo acepta) y las variantes que ya existen conservan el suyo.
  const canSeeCosts = canSeeProductCosts(auth?.user);
  const warehouseQuery = useBusinessInventories();
  const inventories = warehouseQuery.inventories;
  const companyId = auth?.company?.id ?? "";
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [isLoadingProduct, setIsLoadingProduct] = useState(false);
  const [editProductId, setEditProductId] = useState<string | null>(null);
  const editLoadComplete = useRef(false);
  // Categoría y subcategoría que puso la carga de edición (ya trajo sus subcategorías, atributos y variantes).
  // Los efectos de «cambió la categoría/subcategoría» no las toman como un cambio del usuario: si la carga
  // termina antes de que React pinte (respuesta muy rápida), el guard de `editLoadComplete` no alcanzaba y
  // se vaciaban las variantes recién cargadas. Se olvidan en cuanto el usuario cambia la categoría.
  const editLoaded = useRef<{ categoryId: string | null; subcategoryId: string | null }>({ categoryId: null, subcategoryId: null });

  const [form, setForm] = useState<CreateProductBase>({
    name: "",
    description: "",
    categoryId: "",
    subcategoryId: "",
    inventory_id: "",
    brandId: "",
    mainImageUrl: "",
  });

  const [mainImageFile, setMainImageFile] = useState<File | null>(null);
  // FEAT-32 M1: fotos adicionales del alta (la principal sigue siendo `mainImageFile`).
  const [extraImageFiles, setExtraImageFiles] = useState<File[]>([]);
  /** Valida y reparte los archivos elegidos: el primero es la principal si todavía no hay, el resto adicionales (hasta 12). */
  const pickPhotos = (files: FileList | null) => {
    const list = Array.from(files ?? []);
    const valid = list.filter((file) => {
      const problem = photoFileProblem(file);
      if (problem) toast.error(problem);
      return !problem;
    });
    if (!valid.length) return;
    const hasMain = Boolean(mainImageFile || form.mainImageUrl);
    const main = hasMain ? null : valid[0];
    const rest = hasMain ? valid : valid.slice(1);
    if (main) setMainImageFile(main);
    if (isEditMode) return;
    const room = MAX_PHOTOS - 1 - extraImageFiles.length;
    if (rest.length > room) toast.error(`Solo entran ${MAX_PHOTOS} fotos en total.`);
    if (rest.length && room > 0) setExtraImageFiles((prev) => [...prev, ...rest.slice(0, room)]);
  };
  const [isUploading, setIsUploading] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);

  const [defaultAttributes, setDefaultAttributes] = useState<
    DefaultAttribute[]
  >([]);

  const [attributeValues, setAttributeValues] = useState<
    Record<string, string>
  >({});

  const [customAttributes, setCustomAttributes] = useState<CustomAttribute[]>(
    [],
  );

  const [variants, setVariants] = useState<VariantForm[]>([]);
  // El costo escrito incluye IGV. En la edición solo vale para las variantes nuevas.
  const [costsIncludeIgv, setCostsIncludeIgv] = useState(true);
  const [trackingMode, setTrackingMode] = useState<TrackingMode>("NONE");
  // FEAT-24 H5-L: «Maneja lotes» en el alta (en la edición se cambia en la ficha). No con IMEI/serie.
  const [tracksLots, setTracksLots] = useState(false);
  const [companySku, setCompanySku] = useState("");
  // FEAT-24 H3: unidad de compra del producto («Caja» × 12). Vacía = se compra por unidad.
  const [purchaseUnit, setPurchaseUnit] = useState("");
  const [purchaseFactor, setPurchaseFactor] = useState("1");
  const loadedPurchase = useRef<{ unit: string; factor: string }>({ unit: "", factor: "1" });
  // FEAT-24 H3 (H3-D17): costo promedio de las variantes guardadas (Map) o "error" si no se pudo leer.
  const [variantCosts, setCostsByVariant] = useState<Map<string, number | null> | "error" | undefined>(undefined);
  /** Costo escrito al crear de cada variante guardada: se muestra si todavía no hay promedio. */
  const [writtenCosts, setWrittenCosts] = useState<Map<string, number | null>>(new Map());
  // Stock mínimo guardado en el almacén del producto (la variante que falta no se pudo leer) y lo escrito.
  const [savedMinStocks, setSavedMinStocks] = useState<Map<string, number> | undefined>(undefined);
  const [minStockDrafts, setMinStockDrafts] = useState<Record<string, string>>({});
  /** Un pack no tiene costo ni stock propios: salen de sus componentes. */
  const [isPackProduct, setIsPackProduct] = useState(false);
  const canEditCosts = canSeeCosts && isCompanyAdminRole(auth?.user?.role);
  // FEAT-24 H4: tipo de producto (solo en el alta), categoría propia y SKU base guardados (edición).
  const [productKind, setProductKind] = useState<ProductKindChoice>("variantes");
  const [simpleVariant, setSimpleVariant] = useState<VariantForm>(emptyVariant);
  const [catalogCategoryId, setCatalogCategoryId] = useState("");
  const [originalCatalogCategoryId, setOriginalCatalogCategoryId] = useState("");
  const [originalCompanySku, setOriginalCompanySku] = useState("");
  const catalogCategories = useCatalogCategories();
  const [message, setMessage] = useState("");
  const [confirmLargeStock, setConfirmLargeStock] = useState(false);
  // FEAT-24 H7 — etiquetas de las variantes del producto (solo en edición).
  const [printingLabels, setPrintingLabels] = useState(false);

  // =========================
  // Cargar categorías
  // =========================
  useEffect(() => {
    if (!auth?.company?.id) return;
    axiosAuth
      .get(`${(process.env.NEXT_PUBLIC_API_PRODUCTOS || GATEWAY.products)}/categories`)
      .then((res) => setCategories(res.data))
      .catch((err) => console.error("Error al cargar categorías", err));
  }, [auth?.company?.id]);

  // =========================
  // Cargar datos del producto si está en modo edición
  // =========================
  useEffect(() => {
    if (!editVariantId || !companyId) return;
    let cancelled = false;

    const loadProductForEdit = async () => {
      setIsLoadingProduct(true);
      setIsEditMode(true);

      try {
        // Obtener la variante y su producto
        const { data: variants } = await axiosAuth.post(
          `${(process.env.NEXT_PUBLIC_API_PRODUCTOS || GATEWAY.products)}/product-variant/multiple/by-ids`,
          { ids: [editVariantId] },
        );

        if (cancelled) return;
        if (variants.length === 0) {
          toast.error("No se encontró el producto");
          return;
        }

        const variant = variants[0];
        const product = variant.product;
        if (product?.companyId !== companyId) throw new Error("El producto no pertenece al negocio activo.");
        setEditProductId(product.id);
        setTrackingMode(product.trackingMode ?? "NONE");

        // Obtener detalles completos del producto CON relaciones (subcategory, etc.)
        const { data: productDetailsArray } = await axiosAuth.post(
          `${(process.env.NEXT_PUBLIC_API_PRODUCTOS || GATEWAY.products)}/products/details`,
          { productIds: [product.id] },
        );

        if (cancelled) return;
        if (!productDetailsArray || productDetailsArray.length === 0) {
          toast.error("No se encontraron detalles del producto");
          setIsLoadingProduct(false);
          return;
        }

        const productDetails = productDetailsArray[0];

        // Obtener subcategoryId de la relación
        const subcategoryId = productDetails.subcategory?.id;

        if (!subcategoryId) {
          console.error(
            "No se encontró subcategoryId en productDetails:",
            productDetails,
          );
          toast.error("No se pudo obtener la subcategoría del producto");
          setIsLoadingProduct(false);
          return;
        }

        // Obtener la categoría de la subcategoría (ya viene incluida en productDetails)
        const categoryId = productDetails.subcategory?.category?.id;

        // Cargar subcategorías de la categoría para el select
        const { data: subcategoriesData } = await axiosAuth.get(
          `${(process.env.NEXT_PUBLIC_API_PRODUCTOS || GATEWAY.products)}/subcategories/category/${categoryId}`,
        );
        setSubcategories(subcategoriesData);

        // Obtener atributos default de la subcategoría
        const { data: subcategoryData } = await axiosAuth.get(
          `${(process.env.NEXT_PUBLIC_API_PRODUCTOS || GATEWAY.products)}/subcategories/${subcategoryId}`,
        );

        if (cancelled) return;
        // Cargar atributos default de la subcategoría
        const attrs: DefaultAttribute[] =
          subcategoryData.defaultAttributes || [];
        setDefaultAttributes(attrs);

        // Llenar el formulario
        editLoaded.current = { categoryId: categoryId || null, subcategoryId: subcategoryId || null };
        setForm({
          name: product.name || "",
          description: product.description || "",
          categoryId: categoryId || "",
          subcategoryId: subcategoryId || "",
          inventory_id: product.inventory_id || "",
          brandId: productDetails.brand?.id || "",
          mainImageUrl: product.imageUrl || "",
        });

        // Cargar companySku si existe
        setCompanySku(product.companySku || "");
        setOriginalCompanySku(product.companySku || "");
        const ownCategory = productDetails.categoryId ?? product.categoryId ?? "";
        setCatalogCategoryId(ownCategory);
        setOriginalCatalogCategoryId(ownCategory);

        setIsPackProduct((productDetails.type ?? product.type) === "pack");

        // FEAT-24 H3: unidad de compra del producto.
        const unit = String(productDetails.purchaseUnit ?? product.purchaseUnit ?? "");
        const factor = String(Number(productDetails.purchaseFactor ?? product.purchaseFactor) || 1);
        loadedPurchase.current = { unit, factor };
        setPurchaseUnit(unit);
        setPurchaseFactor(factor);

        // Obtener TODAS las variantes del producto para mostrarlas
        const { data: allVariants } = await axiosAuth.get(
          `${(process.env.NEXT_PUBLIC_API_PRODUCTOS || GATEWAY.products)}/product-variant/by-product/${product.id}`,
        );

        // Llenar las variantes con sus valores
        const variantForms: VariantForm[] = allVariants.map((v: any) => ({
          id: v.id,
          attributes: v.attributeValues || {},
          priceBase: Number(v.priceBase) || 0,
          priceVta: Number(v.priceVta) || 0,
          stock: Number(v.stock) || 0,
          minStock: 0,
          imageFile: null,
          isActive: v.isActive !== false,
          mergedInto: v.mergedInto ?? null,
          mergedIntoSku: v.mergedIntoSku ?? null,
          linkedSources: v.linkedSources ?? [],
          sku: v.sku ?? null,
          powipEan: v.powipEan ?? null,
          companySku: v.companySku ?? "",
          barcode: v.barcode ?? "",
          originalCompanySku: v.companySku ?? "",
          originalBarcode: v.barcode ?? "",
        }));
        setVariants(variantForms);
        setWrittenCosts(new Map(allVariants.map((v: any) => [v.id, writtenCost(v)])));

        // Llenar los valores de atributos de forma agregada para permitir "regenerar" o ver qué valores existen
        const attrVals: Record<string, string[]> = {};
        allVariants.forEach((v: any) => {
          if (v.attributeValues) {
            Object.entries(v.attributeValues).forEach(([name, val]) => {
              if (!attrVals[name]) attrVals[name] = [];
              if (!attrVals[name].includes(val as string)) {
                attrVals[name].push(val as string);
              }
            });
          }
        });

        // Convertir arrays de valores a strings separados por coma para los inputs
        const finalAttrVals: Record<string, string> = {};
        attrs.forEach((attr) => {
          const vals = attrVals[attr.name] || [];
          finalAttrVals[attr.id] = vals.join(", ");
        });
        setAttributeValues(finalAttrVals);

        // Cargar atributos personalizados: los que aparecen en las variantes
        // pero no corresponden a ningún atributo default de la subcategoría
        const defaultAttrNames = new Set(attrs.map((a: DefaultAttribute) => a.name));
        const customAttrsFromVariants = Object.entries(attrVals)
          .filter(([name]) => !defaultAttrNames.has(name))
          .map(([name, vals], idx) => ({
            id: `custom_edit_${idx}_${Date.now()}`,
            name,
            rawValues: vals.join(", "),
          }));
        if (customAttrsFromVariants.length > 0) {
          setCustomAttributes(customAttrsFromVariants);
        }

        editLoadComplete.current = true;
      } catch (error) {
        if (cancelled) return;
        console.error("Error cargando producto para editar:", error);
        toast.error("Error al cargar el producto");
      } finally {
        if (!cancelled) setIsLoadingProduct(false);
      }
    };

    loadProductForEdit();
    return () => { cancelled = true; };
  }, [editVariantId, companyId]);

  // Auto-seleccionar inventario si solo hay uno
  useEffect(() => {
    if (
      inventories.length === 1 &&
      !isEditMode &&
      form.inventory_id !== inventories[0].id
    ) {
      setForm((prev) => ({
        ...prev,
        inventory_id: inventories[0].id,
      }));
    }
  }, [inventories, isEditMode, form.inventory_id]);

  // =========================
  // Cargar subcategorías al cambiar categoría
  // =========================
  useEffect(() => {
    if (isEditMode && !editLoadComplete.current) return;
    if (form.categoryId && form.categoryId === editLoaded.current.categoryId) return;
    editLoaded.current = { categoryId: null, subcategoryId: null };

    setSubcategories([]);
    setDefaultAttributes([]);
    setAttributeValues({});
    setCustomAttributes([]);
    setVariants([]);

    if (!form.categoryId) return;

    axiosAuth
      .get(
        `${(process.env.NEXT_PUBLIC_API_PRODUCTOS || GATEWAY.products)}/subcategories/category/${form.categoryId}`,
      )
      .then((res) => setSubcategories(res.data))
      .catch((err) => console.error("Error al cargar subcategorías", err));
  }, [form.categoryId, isEditMode]);

  // =========================
  // Cargar atributos default al cambiar subcategoría
  // =========================
  useEffect(() => {
    if (isEditMode && !editLoadComplete.current) return;
    if (form.subcategoryId && form.subcategoryId === editLoaded.current.subcategoryId) return;
    editLoaded.current = { ...editLoaded.current, subcategoryId: null };

    setDefaultAttributes([]);
    setAttributeValues({});
    setCustomAttributes([]);
    setVariants([]);

    if (!form.subcategoryId) return;

    axiosAuth
      .get(
        `${(process.env.NEXT_PUBLIC_API_PRODUCTOS || GATEWAY.products)}/subcategories/${form.subcategoryId}`,
      )
      .then((res) => {
        const attrs: DefaultAttribute[] = res.data.defaultAttributes || [];
        setDefaultAttributes(attrs);

        if (!isEditMode) {
          const initialValues: Record<string, string> = {};
          attrs.forEach((attr) => {
            initialValues[attr.id] = "";
          });
          setAttributeValues(initialValues);
        }
      })
      .catch((err) => console.error("Error cargando atributos default", err));
  }, [form.subcategoryId, isEditMode]);

  // =========================
  // Manejo inputs base
  // =========================
  const handleChange = (
    e: React.ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >,
  ) => {
    const { name, value } = e.target;

    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  // =========================
  // Manejo atributos default (multi valor)
  // =========================
  const handleAttributeChange = (attrId: string, rawValue: string) => {
    setAttributeValues((prev) => ({
      ...prev,
      [attrId]: rawValue,
    }));
  };

  const parseAttributeValues = (rawValue: string): string[] => {
    return rawValue
      .split(",")
      .map((v) => v.trim())
      .filter((v) => v.length > 0);
  };

  // =========================
  // Atributos CUSTOM
  // =========================
  const handleAddCustomAttribute = () => {
    const newAttr: CustomAttribute = {
      id: `custom_${Date.now()}`,
      name: "",
      rawValues: "",
    };
    setCustomAttributes((prev) => [...prev, newAttr]);
  };

  const handleCustomAttrNameChange = (id: string, name: string) => {
    setCustomAttributes((prev) =>
      prev.map((attr) => (attr.id === id ? { ...attr, name } : attr)),
    );
  };

  const handleCustomAttrValuesChange = (id: string, rawValues: string) => {
    setCustomAttributes((prev) =>
      prev.map((attr) => (attr.id === id ? { ...attr, rawValues } : attr)),
    );
  };

  // Parsear valores raw a array (usado al generar variantes)
  const parseCustomAttrValues = (rawValues: string): string[] => {
    return rawValues
      .split(",")
      .map((v) => v.trim())
      .filter((v) => v.length > 0);
  };

  const handleRemoveCustomAttr = (id: string) => {
    setCustomAttributes((prev) => prev.filter((a) => a.id !== id));
  };

  // =========================
  // Generar variantes
  // =========================
  const handleGenerateVariants = () => {
    const mapByName: Record<string, string[]> = {};

    defaultAttributes.forEach((attr) => {
      const rawValue = attributeValues[attr.id] || "";
      const parsed = parseAttributeValues(rawValue);
      if (parsed.length > 0) {
        mapByName[attr.name] = parsed;
      }
    });

    customAttributes.forEach((attr) => {
      const values = parseCustomAttrValues(attr.rawValues);
      if (attr.name && values.length > 0) {
        mapByName[attr.name] = values;
      }
    });

    const combos = generateCartesian(mapByName);

    const newVariants: VariantForm[] = combos.map((combo) => {
      const comboAttrs = combo as Record<string, string>;
      const comboKeys = Object.keys(comboAttrs);

      // En edit mode: preservar id y precios si la combinación ya existe en BD
      const existing = isEditMode
        ? variants.find(
            (v) =>
              v.id &&
              comboKeys.length === Object.keys(v.attributes).length &&
              comboKeys.every((key) => v.attributes[key] === comboAttrs[key]),
          )
        : undefined;

      return {
        id: existing?.id,
        attributes: comboAttrs,
        priceBase: existing?.priceBase ?? 0,
        priceVta: existing?.priceVta ?? 0,
        stock: existing?.stock ?? 0,
        minStock: existing?.minStock ?? 0,
        imageFile: null,
        companySku: existing?.companySku ?? "",
        barcode: existing?.barcode ?? "",
        originalCompanySku: existing?.originalCompanySku,
        originalBarcode: existing?.originalBarcode,
      };
    });

    setVariants(newVariants);
    setMessage(`✅ ${newVariants.length} variantes generadas`);
  };

  // =========================
  // Manejo de campos de cada variante
  // =========================
  const updateVariantField = (
    index: number,
    field: keyof Omit<VariantForm, "attributes">,
    value: any,
  ) => {
    setVariants((prev) =>
      prev.map((v, i) =>
        i === index
          ? {
              ...v,
              [field]:
                field === "priceBase" ||
                field === "priceVta" ||
                field === "stock" ||
                field === "minStock"
                  ? Number(value)
                  : value,
            }
          : v,
      ),
    );
  };

  // «Mismo precio para todas»: copia el precio de venta o el costo a todas las variantes editables.
  const applyBulkPrice = (field: BulkPriceField, price: number) => {
    const { variants: next, applied } = applyPriceToVariants(variants, field, price);
    setVariants(next);
    const label = field === "priceBase" ? "Costo" : "Precio venta";
    const onlyNew = applied < editableVariantCount;
    const target = applied === 1 ? `1 variante${onlyNew ? " nueva" : ""}` : `las ${applied} variantes${onlyNew ? " nuevas" : ""}`;
    toast.success(`${label} S/ ${price.toFixed(2)} aplicado a ${target}.`);
  };
  const editableVariantCount = variants.filter((v) => !v.mergedInto).length;
  const bulkCostCount = canSeeCosts ? variants.filter((v) => takesBulkPrice(v, "priceBase")).length : 0;

  const resetForm = () => {
    setForm({
      name: "",
      categoryId: "",
      description: "",
      subcategoryId: "",
      inventory_id: "",
      brandId: "",
    });

    setDefaultAttributes([]);
    setAttributeValues({});
    setCustomAttributes([]);
    setVariants([]);
    setCompanySku("");
    setPurchaseUnit("");
    setPurchaseFactor("1");
    setCatalogCategoryId("");
    setSimpleVariant(emptyVariant());
    setTrackingMode("NONE");
    setTracksLots(false);
    setMessage("");
    setMainImageFile(null);
    setExtraImageFiles([]);
  };

  const handleVariantImageChange = (
    index: number,
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0] || null;
    updateVariantField(index, "imageFile", file);
  };

  const handleRemoveVariant = (index: number) => {
    setVariants((prev) => prev.filter((_, i) => i !== index));
  };

  // FEAT-24 H3 (H3-D17): el costo promedio de las variantes guardadas (solo roles con costos).
  const savedVariantIds = variants
    .filter((variant) => variant.id && !variant.mergedInto)
    .map((variant) => variant.id as string)
    .join(",");
  useEffect(() => {
    if (!canSeeCosts || !isEditMode || isPackProduct || !savedVariantIds) return;
    let cancelled = false;
    getVariantCosts(savedVariantIds.split(","))
      .then((rows) => {
        if (!cancelled) setCostsByVariant(new Map(rows.map((row) => [row.variantId, row.averageCost])));
      })
      .catch(() => {
        if (!cancelled) setCostsByVariant("error");
      });
    return () => {
      cancelled = true;
    };
  }, [canSeeCosts, isEditMode, isPackProduct, savedVariantIds]);

  // El stock mínimo se guarda por almacén: aquí se ve y se cambia el del almacén del producto.
  useEffect(() => {
    if (!isEditMode || isPackProduct || !savedVariantIds) return;
    let cancelled = false;
    getStockByVariants(savedVariantIds.split(","))
      .then((rows) => {
        if (!cancelled) setSavedMinStocks(minStockInWarehouse(rows, form.inventory_id));
      })
      .catch(() => {
        if (!cancelled) setSavedMinStocks(new Map());
      });
    return () => {
      cancelled = true;
    };
  }, [isEditMode, isPackProduct, savedVariantIds, form.inventory_id]);

  /** Mínimo que se ve en una variante guardada; vacío si no se pudo leer. */
  const savedMinStockText = (variantId: string) => {
    const saved = savedMinStocks?.get(variantId);
    return saved === undefined ? "" : (minStockDrafts[variantId] ?? String(saved));
  };
  const productWarehouse = inventories.find((inventory) => inventory.id === form.inventory_id)?.name;
  const minStockNote = (variantId?: string) => {
    if (isPackProduct) return "Un pack no tiene stock mínimo propio.";
    if (variantId && savedMinStocks && !savedMinStocks.has(variantId)) return "No se pudo leer el stock mínimo de este almacén.";
    return productWarehouse ? `Del almacén ${productWarehouse}.` : "Del almacén del producto.";
  };
  /** Mínimo a enviar: siempre el de una nueva; el de una guardada solo si cambió. `null` = no es válido. */
  const minStockToSend = (variant: VariantForm): number | null | undefined => {
    if (isPackProduct || variant.mergedInto) return undefined;
    if (!variant.id) return parseWhole(String(variant.minStock), 0, MAX_ITEM_UNITS);
    const saved = savedMinStocks?.get(variant.id);
    if (saved === undefined) return undefined;
    // Borrar el campo es quitar el mínimo.
    const next = parseWhole(savedMinStockText(variant.id).trim() || "0", 0, MAX_ITEM_UNITS);
    return next === saved ? undefined : next;
  };

  // =========================
  // Submit
  // =========================
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage("");
    if (!companyId || !auth?.accessToken) { toast.error("Selecciona un negocio e inicia sesión antes de guardar."); return; }
    if (isEditMode && !editProductId) { toast.error("No se pudo validar el producto a editar."); return; }

    if (!isEditMode && !inventories.some((inv) => inv.id === form.inventory_id)) {
      toast.error("Debe seleccionar un inventario.");
      return;
    }

    if (!form.name || !form.categoryId || !form.subcategoryId) {
      toast.error("Completa nombre, categoría y subcategoría.");
      return;
    }

    // FEAT-24 H4 (H4-D7): un producto simple lleva una sola variante sin opciones.
    const isSimple = !isEditMode && productKind === "simple";
    const submitVariants = isSimple ? [{ ...simpleVariant, attributes: {} }] : variants;

    if (submitVariants.length === 0) {
      toast.error("Genera al menos una variante.");
      return;
    }

    // FEAT-24 H4: el SKU de cada variante es único en la empresa; dentro del producto, lo validamos acá.
    const repeatedSkus = duplicateSkuKeys(submitVariants.filter((v) => !v.mergedInto).map((v) => v.companySku));
    if (repeatedSkus.size > 0) {
      toast.error(`Hay variantes con el mismo SKU: ${[...repeatedSkus].join(", ")}.`);
      return;
    }

    // Validar precios (y stock solo en modo creación)
    for (const v of submitVariants) {
      // El costo de una variante guardada se registra aparte (Inventario): que falte no impide guardar.
      const needsCost = canSeeCosts && !v.id && v.priceBase <= 0;
      if (needsCost || v.priceVta <= 0) {
        toast.error(
          !canSeeCosts || (isEditMode && v.priceVta <= 0)
            ? "Todas las variantes deben tener precio de venta mayor a 0."
            : isEditMode
              ? "Las variantes nuevas deben tener costo mayor a 0."
              : "Todas las variantes deben tener costo y precio de venta mayor a 0.",
        );
        return;
      }
      if (minStockToSend(v) === null) {
        toast.error(`El stock mínimo va de 0 a ${MAX_ITEM_UNITS.toLocaleString("es-PE")}, sin decimales.`);
        return;
      }
      // Solo validar stock en modo creación
      if (!isEditMode && v.stock < 0) {
        toast.error("El stock no puede ser negativo.");
        return;
      }
      if (!isEditMode && Number(v.stock) > MAX_ITEM_UNITS) {
        toast.error(MAX_ITEM_UNITS_MESSAGE);
        return;
      }
    }

    // FEAT-24 H3: unidad de compra.
    const factorValue = parseWhole(purchaseFactor, 1, MAX_PURCHASE_FACTOR);
    if (factorValue === null) {
      toast.error(`Las unidades por unidad de compra van de 1 a ${MAX_PURCHASE_FACTOR.toLocaleString("es-PE")}.`);
      return;
    }
    if (purchaseUnit.trim().length > MAX_PURCHASE_UNIT_LENGTH) {
      toast.error(`La unidad de compra tiene hasta ${MAX_PURCHASE_UNIT_LENGTH} caracteres.`);
      return;
    }
    const unitValue = purchaseUnit.trim() || null;
    if (!unitValue && factorValue > 1) {
      toast.error("Escribe la unidad de compra (ej. Caja) o deja 1 unidad por unidad de compra.");
      return;
    }
    // Solo se manda si cambió (o, al crear, si no es «por unidad»): un servidor anterior a H3 no la conoce.
    const purchaseChanged =
      (unitValue ?? "") !== loadedPurchase.current.unit || String(factorValue) !== loadedPurchase.current.factor;
    const purchasePayload = purchaseChanged ? { purchaseUnit: unitValue, purchaseFactor: factorValue } : {};

    // FEAT-24 H0: una carga grande pide confirmar antes de enviar.
    const largestStock = isEditMode || isTracked(trackingMode) ? 0 : Math.max(0, ...submitVariants.map((v) => Number(v.stock) || 0));
    if (needsQuantityConfirmation(largestStock) && !confirmLargeStock) {
      setConfirmLargeStock(true);
      return;
    }
    setConfirmLargeStock(false);

    setIsSubmitting(true);

    // Armar payload "teórico" para el backend
    const attributesPayload = isSimple ? [] : [
      // default attributes
      ...defaultAttributes.map((attr, index) => ({
        attributeId: attr.id,
        isActive: true,
        sortOrder: index,
      })),
      // custom attributes
      ...customAttributes
        .filter((a) => a.name && parseCustomAttrValues(a.rawValues).length > 0)
        .map((attr, idx) => {
          const values = parseCustomAttrValues(attr.rawValues);
          return {
            customAttribute: {
              name: attr.name,
              type: "input",
              required: true,
              options: values.map((v: string) => ({ value: v })),
            },
            isActive: true,
            sortOrder: defaultAttributes.length + idx,
          };
        }),
    ];

    // FEAT-24 H4 (H4-D12): cada variante manda su SKU y su código de barras; vacío = el servidor lo genera.
    const variantsPayload = submitVariants.map((v) => ({
      attributeValues: v.attributes,
      priceBase: v.priceBase,
      priceVta: v.priceVta,
      stock: isTracked(trackingMode) ? 0 : v.stock,
      minStock: Number(v.minStock),
      images: [],
      ...(optionalCode(v.companySku) ? { companySku: optionalCode(v.companySku) } : {}),
      ...(v.barcode.replace(/\s+/g, "") ? { barcode: v.barcode.replace(/\s+/g, "") } : {}),
    }));

    const payload = {
      ...(isTracked(trackingMode) ? { trackingMode } : {}),
      ...(tracksLots && !isTracked(trackingMode) ? { tracksLots: true } : {}),
      name: form.name,
      description: form.description,
      companySku: companySku.trim() || undefined,
      companyId: auth?.company?.id,
      subcategoryId: form.subcategoryId,
      ...(catalogCategoryId ? { categoryId: catalogCategoryId } : {}),
      inventory_id: form.inventory_id,
      brandId: form.brandId || null,
      ...purchasePayload,
      attributes: attributesPayload,
      variants: variantsPayload,
      // Con algún costo se manda siempre, sí o no: sin la opción el servidor no registra el costo en Inventario.
      ...(canSeeCosts && submitVariants.some((v) => v.priceBase > 0) ? { costsIncludeIgv } : {}),
      imageUrl: form.mainImageUrl,
    };

    try {
      // Si hay un nuevo archivo, subirlo primero
      if (mainImageFile) {
        setIsUploading(true);
        try {
          const uploadedUrl = await uploadImage(mainImageFile);
          payload.imageUrl = uploadedUrl;
        } catch (err) {
          toast.error("Error al subir la imagen principal");
          setIsSubmitting(false);
          setIsUploading(false);
          return;
        }
      }
      if (isEditMode && editProductId) {
        const productPayload = {
          name: form.name,
          description: form.description,
          brandId: form.brandId || null,
          ...purchasePayload,
          // FEAT-24 H4: categoría propia y SKU base, solo si cambiaron.
          ...((catalogCategoryId || null) !== (originalCatalogCategoryId || null) ? { categoryId: catalogCategoryId || null } : {}),
          ...(skuKey(companySku) !== skuKey(originalCompanySku) ? { companySku: companySku.trim() || null } : {}),
        };

        await axiosAuth.patch(
          `${(process.env.NEXT_PUBLIC_API_PRODUCTOS || GATEWAY.products)}/products/${editProductId}`,
          productPayload,
        );

        await Promise.all(
          // FEAT-24 H0: una variante unificada no se edita (ms-products responde 409).
          variants.filter((v) => !v.mergedInto).map((v) => {
            const codes = v.id
              ? buildVariantPatch({ companySku: v.originalCompanySku ?? "", barcode: v.originalBarcode ?? "" }, { companySku: v.companySku, barcode: v.barcode }).patch
              : { ...(optionalCode(v.companySku) ? { companySku: optionalCode(v.companySku) } : {}), ...(v.barcode.trim() ? { barcode: v.barcode.replace(/\s+/g, "") } : {}) };
            const minStock = minStockToSend(v);
            const variantPayload = {
              priceVta: Number(v.priceVta),
              attributeValues: v.attributes,
              // Una variante nueva nace con mínimo 0: solo viaja si se escribió otro.
              ...(typeof minStock === "number" && (v.id || minStock > 0) ? { minStock } : {}),
              ...codes,
            };

            if (v.id) {
              return axiosAuth.patch(
                `${(process.env.NEXT_PUBLIC_API_PRODUCTOS || GATEWAY.products)}/product-variant/${v.id}`,
                variantPayload,
              );
            } else {
              return axiosAuth.post(
                `${(process.env.NEXT_PUBLIC_API_PRODUCTOS || GATEWAY.products)}/product-variant`,
                // En este camino la opción va dentro de cada variante.
                { ...variantPayload, priceBase: Number(v.priceBase), ...(canSeeCosts && Number(v.priceBase) > 0 ? { costsIncludeIgv } : {}), productId: editProductId },
              );
            }
          }),
        );

        toast.success("¡Producto actualizado exitosamente!");
        window.history.back();
      } else {
        // Modo creación
        const res = await axiosAuth.post(
          `${(process.env.NEXT_PUBLIC_API_PRODUCTOS || GATEWAY.products)}/products/with-variants`,
          payload,
        );

        toast.success("¡Producto creado exitosamente!");
        // FEAT-32 M1: con más de una foto, la galería completa va al contenido del producto (la primera es la
        // principal). Si falla, el producto ya está creado: se avisa y las fotos se suben en la ficha › Contenido.
        const productId: string | undefined = res?.data?.productId;
        if (productId && extraImageFiles.length) {
          try {
            setIsUploading(true);
            const extras = await Promise.all(extraImageFiles.map(async (file) => ({ file, url: await uploadImage(file) })));
            const photos = [
              ...(payload.imageUrl ? [{ url: payload.imageUrl, file: mainImageFile }] : []),
              ...extras,
            ];
            await saveProductContent(productId, {
              title: form.name.trim(),
              shortDescription: "",
              descriptionHtml: plainTextToHtml(form.description ?? ""),
              features: [],
              media: photos.map((photo) => ({
                id: crypto.randomUUID(),
                kind: "photo" as const,
                url: photo.url,
                origin: "uploaded" as const,
                fileName: photo.file?.name.slice(0, 200) ?? null,
                sizeBytes: photo.file?.size ?? null,
              })),
              overrides: [],
            });
          } catch {
            toast.warning("El producto se creó, pero no se pudieron guardar las fotos adicionales: súbelas en la ficha del producto › Contenido.");
          } finally {
            setIsUploading(false);
          }
        }
        resetForm();
      }
    } catch (error) {
      console.error("❌ Error al guardar producto:", error);
      // FEAT-24 H4: el 409 (SKU repetido) y el 400 traen un mensaje claro del servidor: se muestra tal cual.
      const fallback = isEditMode ? "Error al actualizar el producto." : "Error al crear el producto. Intenta nuevamente.";
      const info = apiErrorInfo(error, fallback);
      toast.error(info.status && info.status < 500 ? info.message : fallback);
    } finally {
      setIsSubmitting(false);
    }
  };

  // =========================
  return (
    <form onSubmit={handleSubmit} className="w-full px-6 pb-6">
      <HeaderConfig
        title="Productos"
        description={isEditMode ? "Editar producto" : "Crear nuevo producto"}
      >
        {isEditMode && editProductId && !isLoadingProduct ? (
          <Button type="button" variant="outline" onClick={() => setPrintingLabels(true)}>
            Imprimir etiquetas
          </Button>
        ) : null}
      </HeaderConfig>
      {printingLabels && editProductId ? (
        <PrintLabelsDialog
          open
          source={{ kind: "products", productIds: [editProductId], title: form.name || undefined }}
          onOpenChange={setPrintingLabels}
        />
      ) : null}

      {isLoadingProduct ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <span className="ml-3 text-muted-foreground">
            Cargando datos del producto...
          </span>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Card 1: Información básica */}
          <Card>
            <CardHeader>
              <CardTitle>Información básica</CardTitle>
              <CardDescription>
                Completa los datos principales del producto
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="product-tracking-mode">Control de unidades</Label>
                <select id="product-tracking-mode" className="w-full rounded-md border p-2" value={trackingMode} disabled={isEditMode || isSubmitting} onChange={(event) => {
                  const next = event.target.value as TrackingMode;
                  setTrackingMode(next);
                  if (isTracked(next)) setVariants((previous) => previous.map((variant) => ({ ...variant, stock: 0 })));
                }}><option value="NONE">Por cantidad (sin código único)</option><option value="SERIAL">Número de serie por unidad</option><option value="IMEI">IMEI por unidad</option></select>
                <p className="text-sm text-muted-foreground">{isEditMode ? "El modo no se cambia desde esta edición. Para asociar códigos al stock existente, abre Almacén y elige Asociar IMEI/series." : isTracked(trackingMode) ? "El producto se creará con stock 0. Registra después una compra con un código por unidad." : "El inventario se administra por cantidades."}</p>
              </div>
              {!isEditMode ? (
                <div className="space-y-2">
                  <Label id="product-kind-label">Tipo de producto</Label>
                  <div role="radiogroup" aria-labelledby="product-kind-label" className="flex flex-wrap gap-2">
                    {([["simple", "Simple"], ["variantes", "Con variantes"]] as const).map(([value, text]) => (
                      <Button key={value} type="button" role="radio" aria-checked={productKind === value} variant={productKind === value ? "default" : "outline"} disabled={isSubmitting} onClick={() => setProductKind(value)}>
                        {text}
                      </Button>
                    ))}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {productKind === "simple"
                      ? "Una sola presentación: un SKU, un código de barras y un precio."
                      : "Varias presentaciones (talla, color…): cada variante tiene su SKU y su código de barras."}
                  </p>
                </div>
              ) : null}
              {!isEditMode ? (
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <input
                      id="product-tracks-lots"
                      type="checkbox"
                      className="h-4 w-4"
                      checked={tracksLots && !isTracked(trackingMode)}
                      disabled={isSubmitting || isTracked(trackingMode)}
                      onChange={(event) => setTracksLots(event.target.checked)}
                    />
                    <Label htmlFor="product-tracks-lots" className="font-normal">Este producto maneja lotes (lote y vencimiento)</Label>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {isTracked(trackingMode)
                      ? "Un producto con IMEI o serie no maneja lotes."
                      : tracksLots
                        ? "Al recibir una compra se pide el lote y la fecha de vencimiento. El stock inicial entra sin lote: regístralo después en la ficha (pestaña Lotes)."
                        : "Actívalo en productos con fecha de vencimiento (cremas, suplementos, alimentos)."}
                  </p>
                </div>
              ) : null}
              {/* Row: Inventario + Categoría */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="inventory_id">Almacén del stock inicial</Label>
                  {warehouseQuery.isPending ? <p>Cargando almacenes...</p> : warehouseQuery.isError ? <p role="alert">No se pudieron cargar los almacenes. <Button type="button" variant="outline" onClick={() => void warehouseQuery.refetch()}>Reintentar</Button></p> : null}
                  <Select
                    value={form.inventory_id || undefined}
                    onValueChange={(value) =>
                      setForm((prev) => ({ ...prev, inventory_id: value }))
                    }
                    disabled={isEditMode || warehouseQuery.isPending || warehouseQuery.isError || inventories.length === 1}
                  >
                    <SelectTrigger id="inventory_id">
                      <SelectValue placeholder="Seleccionar almacén..." />
                    </SelectTrigger>
                    <SelectContent>
                      {inventories.map((inv) => (
                        <SelectItem key={inv.id} value={inv.id}>
                          {inv.name}{inv.storeName ? ` · ${inv.storeName}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Imagen del producto</Label>
                  <div className="flex flex-wrap items-center gap-4">
                    {mainImageFile || form.mainImageUrl ? (
                      <div className="relative h-20 w-20 rounded-lg border overflow-hidden">
                        <Image
                          src={
                            mainImageFile
                              ? URL.createObjectURL(mainImageFile)
                              : form.mainImageUrl || ""
                          }
                          alt="Preview"
                          width={80}
                          height={80}
                          className="h-full w-full object-cover"
                          unoptimized={!!mainImageFile}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setMainImageFile(null);
                            setForm((prev) => ({ ...prev, mainImageUrl: "" }));
                          }}
                          className="absolute top-1 right-1 bg-destructive text-destructive-foreground rounded-full p-0.5 hover:bg-destructive/90"
                        >
                          <XIcon className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center h-20 w-20 rounded-lg border border-dashed hover:bg-muted/50 cursor-pointer transition-colors">
                        <ImageIcon className="h-6 w-6 text-muted-foreground" />
                        <span className="text-[10px] text-muted-foreground mt-1 text-center">
                          Subir foto
                        </span>
                        <input
                          type="file"
                          accept={PHOTO_TYPES.join(",")}
                          multiple={!isEditMode}
                          className="hidden"
                          aria-label="Fotos del producto"
                          onChange={(e) => {
                            pickPhotos(e.target.files);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    )}
                    {!isEditMode && (mainImageFile || form.mainImageUrl) ? (
                      <>
                        {extraImageFiles.map((file, index) => (
                          <div key={`${file.name}-${index}`} className="relative h-20 w-20 overflow-hidden rounded-lg border">
                            {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local */}
                            <img src={URL.createObjectURL(file)} alt={file.name} className="h-full w-full object-cover" />
                            <span className="absolute bottom-1 left-1 rounded bg-white/90 px-1 text-[10px] font-bold">{index + 2}</span>
                            <button
                              type="button"
                              aria-label={`Quitar ${file.name}`}
                              onClick={() => setExtraImageFiles((prev) => prev.filter((_, i) => i !== index))}
                              className="absolute top-1 right-1 rounded-full bg-destructive p-0.5 text-destructive-foreground hover:bg-destructive/90"
                            >
                              <XIcon className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                        {extraImageFiles.length < MAX_PHOTOS - 1 ? (
                          <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed transition-colors hover:bg-muted/50">
                            <Plus className="h-5 w-5 text-muted-foreground" />
                            <span className="mt-1 text-center text-[10px] text-muted-foreground">Más fotos</span>
                            <input
                              type="file"
                              accept={PHOTO_TYPES.join(",")}
                              multiple
                              className="hidden"
                              aria-label="Más fotos del producto"
                              onChange={(e) => {
                                pickPhotos(e.target.files);
                                e.target.value = "";
                              }}
                            />
                          </label>
                        ) : null}
                      </>
                    ) : null}
                    <div className="flex-1 text-xs text-muted-foreground">
                      <p>JPG, PNG o WebP de hasta 5 MB.</p>
                      <p>{isEditMode ? "Las fotos, los videos y la descripción se editan en la ficha del producto › Contenido." : `Hasta ${MAX_PHOTOS} fotos: la primera es la principal. Videos y colores de cada foto, después en la ficha › Contenido.`}</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* FEAT-24 H4 (H4-D4): categoría propia de la empresa (árbol de hasta 3 niveles). */}
              <div className="space-y-2">
                <Label htmlFor="catalogCategoryId">Categoría</Label>
                <div className="flex gap-2">
                  <CategoryTreeSelect id="catalogCategoryId" className="flex-1" tree={catalogCategories.tree} value={catalogCategoryId} disabled={isSubmitting} onChange={setCatalogCategoryId} />
                  {/* Correcciones 11-20 (B1): crearla sin salir del formulario (solo Administrador). */}
                  <CategoryQuickCreate tree={catalogCategories.tree} disabled={isSubmitting} onCreated={setCatalogCategoryId} />
                </div>
                <p className="text-xs text-muted-foreground">Ordena tu catálogo (ej.: Ropa › Polos). Se administran en Catálogo › Categorías.</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="categoryId">Categoría POWIP (atributos)</Label>
                <Select
                  value={form.categoryId}
                  onValueChange={(value) =>
                    setForm((prev) => ({ ...prev, categoryId: value }))
                  }
                >
                  <SelectTrigger id="categoryId">
                    <SelectValue placeholder="Seleccionar categoría..." />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <BrandSelect
                value={form.brandId}
                onChange={(brandId) => setForm((prev) => ({ ...prev, brandId }))}
              />

              {/* FEAT-24 H3: unidad de compra (las órdenes de compra la proponen) */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="purchase-unit">Unidad de compra (opcional)</Label>
                  <Input
                    id="purchase-unit"
                    maxLength={MAX_PURCHASE_UNIT_LENGTH}
                    placeholder="Ej: Caja"
                    value={purchaseUnit}
                    onChange={(e) => setPurchaseUnit(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="purchase-factor">Unidades por unidad de compra</Label>
                  <Input
                    id="purchase-factor"
                    inputMode="numeric"
                    value={purchaseFactor}
                    onChange={(e) => setPurchaseFactor(e.target.value)}
                  />
                </div>
                <p className="col-span-2 text-xs text-muted-foreground">
                  Cómo lo compras (ej. Caja × 12): la orden de compra lo propone y se puede cambiar en cada compra.
                </p>
              </div>

              {/* Nombre */}
              <div className="space-y-2">
                <Label htmlFor="name">Nombre</Label>
                <Input
                  id="name"
                  name="name"
                  value={form.name}
                  onChange={handleChange}
                  placeholder="Ej: Remera Oversize Premium"
                  required
                />
              </div>

              {/* SKU base de la empresa (opcional, FEAT-24 H4-D1/D3) */}
              <div className="space-y-2">
                <Label htmlFor="companySku">
                  SKU base{" "}
                  <span className="text-xs text-muted-foreground font-normal">
                    (opcional)
                  </span>
                </Label>
                <Input
                  id="companySku"
                  name="companySku"
                  value={companySku}
                  onChange={(e) => setCompanySku(e.target.value)}
                  placeholder="Se genera solo si lo dejas vacío"
                  maxLength={50}
                />
                <p className="text-xs text-muted-foreground">
                  Si lo dejas vacío, POWIP lo genera solo (3 letras del nombre y un número, ej.: POL0042).
                  Es único en tu empresa y cada variante tiene su propio SKU.
                </p>
              </div>

              {/* Subcategoría */}
              <div className="space-y-2">
                <Label htmlFor="subcategoryId">Subcategoría POWIP (atributos)</Label>
                <Select
                  value={form.subcategoryId}
                  onValueChange={(value) =>
                    setForm((prev) => ({ ...prev, subcategoryId: value }))
                  }
                  disabled={!form.categoryId}
                >
                  <SelectTrigger id="subcategoryId">
                    <SelectValue
                      placeholder={
                        !form.categoryId
                          ? "Selecciona categoría primero..."
                          : "Seleccionar subcategoría..."
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {subcategories.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">Definen los atributos sugeridos (talla, color…). Para ordenar tu catálogo usa «Categoría».</p>
              </div>

              {/* Descripción */}
              <div className="space-y-2">
                <Label htmlFor="description">Descripción</Label>
                <Textarea
                  id="description"
                  name="description"
                  value={form.description}
                  onChange={handleChange}
                  rows={3}
                  placeholder="Ej: Remera unisex de algodón premium, modelo oversize."
                />
              </div>
            </CardContent>
          </Card>

          {/* FEAT-24 H4 (H4-D7): producto simple, una sola variante sin opciones (sin tabla de variantes). */}
          {!isEditMode && productKind === "simple" ? (
            <Card>
              <CardHeader>
                <CardTitle>Precio, stock y códigos</CardTitle>
                <CardDescription>Un producto simple tiene un solo SKU y un solo código de barras.</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {canSeeCosts ? (
                  <div className="space-y-1">
                    <Label htmlFor="simple-base-price">Costo</Label>
                    <Input id="simple-base-price" type="number" value={simpleVariant.priceBase || ""} onChange={(e) => setSimpleVariant((prev) => ({ ...prev, priceBase: Number(e.target.value) }))} />
                    <InitialCostIgv includesIgv={costsIncludeIgv} onChange={setCostsIncludeIgv} cost={simpleVariant.priceBase} disabled={isSubmitting} />
                  </div>
                ) : null}
                <div className="space-y-1">
                  <Label htmlFor="simple-sale-price">Precio venta</Label>
                  <Input id="simple-sale-price" type="number" value={simpleVariant.priceVta || ""} onChange={(e) => setSimpleVariant((prev) => ({ ...prev, priceVta: Number(e.target.value) }))} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="simple-stock">Stock</Label>
                  <Input id="simple-stock" type="number" value={isTracked(trackingMode) ? 0 : simpleVariant.stock || ""} disabled={isTracked(trackingMode)} onChange={(e) => setSimpleVariant((prev) => ({ ...prev, stock: Number(e.target.value) }))} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="simple-min-stock">Stock mínimo</Label>
                  <Input id="simple-min-stock" type="number" value={simpleVariant.minStock || ""} onChange={(e) => setSimpleVariant((prev) => ({ ...prev, minStock: Number(e.target.value) }))} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="simple-sku">SKU <span className="text-xs font-normal text-muted-foreground">(opcional)</span></Label>
                  <Input id="simple-sku" className="font-mono" maxLength={60} placeholder="Se genera solo" value={simpleVariant.companySku} onChange={(e) => setSimpleVariant((prev) => ({ ...prev, companySku: e.target.value }))} />
                  <p className="text-xs text-muted-foreground">Vacío = el SKU base.</p>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="simple-barcode">Código de barras <span className="text-xs font-normal text-muted-foreground">(opcional)</span></Label>
                  <Input id="simple-barcode" className="font-mono" maxLength={64} placeholder="EAN de fábrica" value={simpleVariant.barcode} onChange={(e) => setSimpleVariant((prev) => ({ ...prev, barcode: e.target.value }))} />
                  <p className="text-xs text-muted-foreground">Si no tiene, POWIP le asigna su propio EAN.</p>
                </div>
              </CardContent>
            </Card>
          ) : (
          <Card>
            <CardHeader>
              <CardTitle>Atributos del producto</CardTitle>
              <CardDescription>
                Selecciona una subcategoría para ver los atributos por defecto.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Default attributes */}
              {defaultAttributes.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {defaultAttributes.map((attr) => (
                    <div key={attr.id} className="space-y-2">
                      <Label>
                        {attr.name} {attr.required && "*"}{" "}
                        <span className="text-xs text-muted-foreground">
                          (separa valores con coma)
                        </span>
                      </Label>
                      <Input
                        value={attributeValues[attr.id] || ""}
                        onChange={(e) =>
                          handleAttributeChange(attr.id, e.target.value)
                        }
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Botón generar variantes */}
              {(defaultAttributes.length > 0 ||
                customAttributes.length > 0) && (
                <Button
                  type="button"
                  onClick={handleGenerateVariants}
                  className="bg-blue-600 hover:bg-blue-700"
                >
                  Generar variantes
                </Button>
              )}

              {/* Custom attributes header */}
              <div className="flex items-center justify-between pt-2">
                <Label className="text-base">Atributos personalizados</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddCustomAttribute}
                  className="gap-1"
                >
                  <Plus className="h-4 w-4" />
                  Agregar atributo
                </Button>
              </div>

              {customAttributes.length === 0 && (
                <div className="rounded-lg border border-dashed p-6 text-center">
                  <p className="text-sm text-muted-foreground">
                    No hay atributos personalizados. Haz clic en &quot;Agregar
                    atributo&quot; para añadir uno.
                  </p>
                </div>
              )}

              {customAttributes.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {customAttributes.map((attr) => (
                    <div
                      key={attr.id}
                      className="border rounded-lg p-4 space-y-3 bg-muted/30"
                    >
                      <div className="space-y-2">
                        <Label>Nombre del atributo</Label>
                        <Input
                          value={attr.name}
                          onChange={(e) =>
                            handleCustomAttrNameChange(attr.id, e.target.value)
                          }
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>Valores (separados por coma)</Label>
                        <Input
                          value={attr.rawValues}
                          onChange={(e) =>
                            handleCustomAttrValuesChange(
                              attr.id,
                              e.target.value,
                            )
                          }
                          placeholder="Ej: S, M, L, XL"
                        />
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950"
                        onClick={() => handleRemoveCustomAttr(attr.id)}
                      >
                        Eliminar atributo
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              {/* Variantes generadas */}
              {variants.length > 0 && (
                <div className="border-t pt-4 space-y-3">
                  <h3 className="font-semibold">Variantes generadas</h3>

                  {canSeeCosts && variants.some((variant) => !variant.id) && (
                    <InitialCostIgv includesIgv={costsIncludeIgv} onChange={setCostsIncludeIgv} disabled={isSubmitting} />
                  )}

                  {editableVariantCount >= 2 && (
                    <VariantBulkPrice
                      editableCount={editableVariantCount}
                      costCount={bulkCostCount}
                      onApply={applyBulkPrice}
                    />
                  )}

                  {variants.map((variant, index) => (
                    <div
                      key={index}
                      className="border rounded-lg p-4 bg-muted/30 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <p className="font-semibold text-sm">
                          Variante {index + 1}
                        </p>
                        {variant.id ? (
                          <VariantStatusControl
                            variant={{
                              id: variant.id,
                              isActive: variant.isActive !== false,
                              mergedInto: variant.mergedInto,
                              mergedIntoSku: variant.mergedIntoSku,
                              linkedSources: variant.linkedSources,
                            }}
                            onChanged={(isActive) =>
                              setVariants((prev) => prev.map((v, i) => (i === index ? { ...v, isActive } : v)))
                            }
                          />
                        ) : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-red-600 hover:text-red-700"
                            onClick={() => handleRemoveVariant(index)}
                          >
                            Eliminar
                          </Button>
                        )}
                      </div>

                      {/* Atributos de la variante */}
                      <p className="text-s text-muted-foreground">
                        {formatVariantLabel(variant.attributes, " | ")}
                      </p>

                      {variant.id ? (
                        <VariantCodes sku={variant.sku} barcode={variant.originalBarcode} powipEan={variant.powipEan} />
                      ) : null}

                      {/* FEAT-24 H3 (H3-D17): costo promedio; solo el Administrador lo carga a mano */}
                      {variant.id && canSeeCosts && !variant.mergedInto && !isPackProduct ? (
                        variantCosts === "error" ? (
                          <p className="text-xs text-muted-foreground">No se pudo leer el costo promedio.</p>
                        ) : (
                          <VariantCostField
                            variantId={variant.id}
                            cost={variantCosts === undefined ? undefined : (variantCosts.get(variant.id) ?? null)}
                            writtenCost={writtenCosts.get(variant.id) ?? null}
                            canEdit={canEditCosts}
                            onSaved={(cost) =>
                              setCostsByVariant((current) => {
                                const next = new Map(current instanceof Map ? current : []);
                                next.set(variant.id as string, cost);
                                return next;
                              })
                            }
                          />
                        )
                      ) : null}

                      {/* Datos de la variante */}
                      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                        {canSeeCosts && !variant.id && (
                        <div className="space-y-1">
                          <Label htmlFor={`variant-${index}-base-price`} className="text-xs">Costo</Label>
                          <Input
                            id={`variant-${index}-base-price`}
                            type="number"
                            value={variant.priceBase || ""}
                            onChange={(e) =>
                              updateVariantField(
                                index,
                                "priceBase",
                                e.target.value,
                              )
                            }
                          />
                          <InventoryCostHint includesIgv={costsIncludeIgv} cost={variant.priceBase} />
                        </div>
                        )}

                        <div className="space-y-1">
                          <Label htmlFor={`variant-${index}-sale-price`} className="text-xs">Precio venta</Label>
                          <Input
                            id={`variant-${index}-sale-price`}
                            type="number"
                            disabled={Boolean(variant.mergedInto)}
                            value={variant.priceVta || ""}
                            onChange={(e) =>
                              updateVariantField(
                                index,
                                "priceVta",
                                e.target.value,
                              )
                            }
                          />
                        </div>

                        <div className="space-y-1">
                          <Label htmlFor={`variant-${index}-stock`} className="text-xs">Stock</Label>
                          <Input
                            id={`variant-${index}-stock`}
                            type="number"
                            value={isTracked(trackingMode) && !isEditMode ? 0 : variant.stock || ""}
                            disabled={isEditMode || isTracked(trackingMode)}
                            onChange={(e) =>
                              updateVariantField(index, "stock", e.target.value)
                            }
                          />
                          {isEditMode && (
                            <p className="text-[10px] text-muted-foreground mt-1">
                              El stock solo se puede modificar mediante compras.
                            </p>
                          )}
                        </div>

                        <div className="space-y-1">
                          <Label htmlFor={`variant-${index}-min-stock`} className="text-xs">
                            Stock mínimo (Alerta por stock mínimo)
                          </Label>
                          <Input
                            id={`variant-${index}-min-stock`}
                            type="number"
                            disabled={isPackProduct || Boolean(variant.mergedInto) || (Boolean(variant.id) && !savedMinStocks?.has(variant.id as string))}
                            value={variant.id ? savedMinStockText(variant.id) : variant.minStock || ""}
                            onChange={(e) =>
                              variant.id
                                ? setMinStockDrafts((prev) => ({ ...prev, [variant.id as string]: e.target.value }))
                                : updateVariantField(index, "minStock", e.target.value)
                            }
                          />
                          {isEditMode && !variant.mergedInto ? (
                            <p className="text-[10px] text-muted-foreground mt-1">{minStockNote(variant.id)}</p>
                          ) : null}
                        </div>

                        {/* FEAT-24 H4 (H4-D12): SKU y código de barras propios de la variante. */}
                        <div className="space-y-1">
                          <Label htmlFor={`variant-${index}-sku`} className="text-xs">SKU</Label>
                          <Input
                            id={`variant-${index}-sku`}
                            className="font-mono"
                            maxLength={60}
                            placeholder="Se genera solo"
                            disabled={Boolean(variant.mergedInto)}
                            value={variant.companySku}
                            onChange={(e) => updateVariantField(index, "companySku", e.target.value)}
                          />
                        </div>

                        <div className="space-y-1">
                          <Label htmlFor={`variant-${index}-barcode`} className="text-xs">Código de barras</Label>
                          <Input
                            id={`variant-${index}-barcode`}
                            className="font-mono"
                            maxLength={64}
                            placeholder="EAN de fábrica"
                            disabled={Boolean(variant.mergedInto)}
                            value={variant.barcode}
                            onChange={(e) => updateVariantField(index, "barcode", e.target.value)}
                          />
                        </div>

                        {/*  <div className="space-y-1">
                        <Label className="text-xs">Imagen (opcional)</Label>
                        <input
                          type="file"
                          accept="image/*"
                          className="w-full text-xs file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-xs file:bg-muted file:text-foreground"
                          onChange={(e) => handleVariantImageChange(index, e)}
                        />
                        {variant.imageFile && (
                          <p className="text-[10px] text-muted-foreground mt-1">
                            {variant.imageFile.name}
                          </p>
                        )}
                      </div> */}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
          )}
        </div>
      )}

      {confirmLargeStock ? (
        <div className="mt-6 rounded-md border border-amber-300 p-3 text-sm">
          <p>{largeQuantityConfirmText(Math.max(0, ...(!isEditMode && productKind === "simple" ? [simpleVariant] : variants).map((v) => Number(v.stock) || 0)))}</p>
          <Button type="submit" size="sm" className="mt-2" disabled={isSubmitting}>
            Sí, confirmar
          </Button>
        </div>
      ) : null}

      {/* Submit buttons */}
      <div className="flex items-center justify-end gap-3 mt-6">
        <Button
          type="button"
          variant="outline"
          onClick={() => window.history.back()}
          disabled={isSubmitting}
        >
          Cancelar
        </Button>
        <Button
          type="submit"
          className="bg-teal-600 hover:bg-teal-700"
          disabled={isSubmitting}
        >
          {isSubmitting ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              {isEditMode ? "Actualizando..." : "Creando..."}
            </>
          ) : isEditMode ? (
            "Actualizar Producto"
          ) : (
            "Crear Producto"
          )}
        </Button>
      </div>

    </form>
  );
}
