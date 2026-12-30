import {
  type FormState,
  addOptionValue,
  buildBody,
  carryRows,
  cleanSku,
  comboKey,
  combinations,
  emptyRow,
  hasTypedData,
  limaToday,
  looksLikeImage,
  marginOf,
  parseMoney,
  parseStock,
  planForm,
  splitJoinedValue,
} from "../createProductV2.logic";

const base = (patch: Partial<FormState> = {}): FormState => ({
  name: "Polo básico",
  photos: [],
  catalogCategoryId: "",
  productType: "",
  brandId: "",
  hasVariants: false,
  simple: { price: "39.90", cost: "", stock: "", sku: "", barcode: "" },
  options: [],
  rows: {},
  inventoryId: "",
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
  costsIncludeIgv: true,
  ...patch,
});
const ctx = { canSeeCosts: true, today: "2026-12-15" };
const extra = { canSeeCosts: true, storeIds: ["store-1"], photoUrls: [], fallbackInventoryId: "inv-fallback" };

describe("parseMoney", () => {
  it.each([
    ["", { ok: true, value: null }],
    ["39.90", { ok: true, value: 39.9 }],
    ["39,90", { ok: true, value: 39.9 }],
    ["0", { ok: true, value: 0 }],
  ])("acepta %p", (raw, expected) => expect(parseMoney(raw, "precio")).toEqual(expected));

  it.each(["abc", "-5", "10.999", "1e3", "999999999"])("rechaza %p con un mensaje", (raw) => {
    const parsed = parseMoney(raw, "precio");
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toMatch(/precio/i);
  });
});

describe("parseStock", () => {
  it("vacío es 0", () => expect(parseStock("")).toEqual({ ok: true, value: 0 }));
  it.each(["-1", "2.5", "abc", "1000000"])("rechaza %p", (raw) => expect(parseStock(raw).ok).toBe(false));
  it("decimal dice que debe ser entero", () => {
    const parsed = parseStock("2.5");
    expect(!parsed.ok && parsed.error).toBe("El stock debe ser un número entero.");
  });
});

describe("marginOf y cleanSku", () => {
  it("calcula el margen y su nivel", () => {
    expect(marginOf(100, 50)).toEqual({ percent: 50, level: "good" });
    expect(marginOf(100, 80)).toEqual({ percent: 20, level: "mid" });
    expect(marginOf(100, 120)).toEqual({ percent: -20, level: "bad" });
    expect(marginOf(null, 10)).toBeNull();
  });
  it("pone el SKU en mayúsculas y rechaza espacios por dentro", () => {
    expect(cleanSku("  pol-001 ")).toEqual({ value: "POL-001", error: null });
    expect(cleanSku("pol 001").error).toMatch(/POL-001/);
  });
});

describe("opciones", () => {
  const talla = { id: "o1", name: "Talla", values: ["S", "M"] };
  const color = { id: "o2", name: "Color", values: ["Negro", "Blanco"] };

  it("agrega valores con coma y no repite (sin importar mayúsculas)", () => {
    const { option, error } = addOptionValue(talla, "l, s");
    expect(option.values).toEqual(["S", "M", "l"]);
    expect(error).toBe("«s» ya está en la opción.");
  });

  it("arma todas las combinaciones en orden", () => {
    expect(combinations([talla, color])).toHaveLength(4);
    expect(combinations([talla, { id: "o3", name: "Vacía", values: [] }])).toHaveLength(2);
  });

  it("al quitar una opción conserva el precio ya escrito", () => {
    const prevCombos = combinations([talla, color]);
    const prevNames = ["Talla", "Color"];
    const rows = Object.fromEntries(prevCombos.map((combo) => [comboKey(combo, prevNames), { ...emptyRow(), price: combo.Talla === "S" ? "10" : "20", sku: "X" }]));
    const next = carryRows(rows, prevCombos, combinations([talla]), prevNames, ["Talla"]);
    expect(next["Talla=S"].price).toBe("10");
    expect(next["Talla=M"].price).toBe("20");
    expect(next["Talla=S"].sku).toBe("");
  });
});

describe("planForm", () => {
  it("solo nombre y precio son obligatorios", () => {
    expect(planForm(base(), ctx).errors).toEqual({});
  });

  it.each([
    ["", "Escribe el nombre del producto."],
    ["    ", "Escribe el nombre del producto."],
    ["x".repeat(300), "El nombre puede tener hasta 100 caracteres (tiene 300)."],
  ])("nombre %p da error", (name, message) => expect(planForm(base({ name }), ctx).errors.name).toBe(message));

  it.each(["", "0", "-1", "abc", "1.234"])("precio %p da error", (price) => {
    expect(planForm(base({ simple: { ...base().simple, price } }), ctx).errors["simple.price"]).toBeTruthy();
  });

  it("stock sin almacén pide almacén; con serie el stock se ignora", () => {
    const withStock = base({ simple: { ...base().simple, stock: "5" } });
    expect(planForm(withStock, ctx).errors.inventoryId).toBeTruthy();
    const plan = planForm({ ...withStock, trackingMode: "IMEI" }, ctx);
    expect(plan.errors.inventoryId).toBeUndefined();
    expect(plan.totalStock).toBe(0);
  });

  it("lote: vencimiento obligatorio y no pasado", () => {
    const lot = base({ simple: { ...base().simple, stock: "5" }, inventoryId: "inv", tracksLots: true });
    expect(planForm(lot, ctx).errors.expiresAt).toBe("Ingresa la fecha de vencimiento del stock inicial.");
    expect(planForm({ ...lot, expiresAt: "2026-12-14" }, ctx).errors.expiresAt).toBe("La fecha de vencimiento ya pasó.");
    expect(planForm({ ...lot, expiresAt: "2026-02-30" }, ctx).errors.expiresAt).toBe("La fecha de vencimiento no es válida.");
    expect(planForm({ ...lot, expiresAt: "2026-12-15" }, ctx).errors.expiresAt).toBeUndefined();
  });

  it("variantes: sin valores, todas desmarcadas, sin precio y SKU repetido", () => {
    const empty = base({ hasVariants: true, options: [{ id: "o1", name: "Talla", values: [] }] });
    expect(planForm(empty, ctx).errors.options).toBe("Agrega al menos una opción con un valor.");

    const options = [{ id: "o1", name: "Talla", values: ["S", "M"] }];
    const off = base({ hasVariants: true, options, rows: { "Talla=S": { ...emptyRow(), active: false }, "Talla=M": { ...emptyRow(), active: false } } });
    expect(planForm(off, ctx).errors.options).toBe("Activa al menos una combinación.");

    const noPrice = base({ hasVariants: true, options, rows: { "Talla=S": { ...emptyRow(), price: "10", sku: "A" }, "Talla=M": { ...emptyRow(), sku: "a" } } });
    const errors = planForm(noPrice, ctx).errors;
    expect(errors.rows).toBe("Hay variantes activas sin precio o con un precio que no vale.");
    expect(errors["row.Talla=M.sku"]).toBe("Ese SKU se repite en otra variante.");
  });

  it("desmarcar una combinación la saca de la validación y del alta", () => {
    const options = [{ id: "o1", name: "Talla", values: ["S", "M"] }];
    const plan = planForm(base({ hasVariants: true, options, rows: { "Talla=S": { ...emptyRow(), price: "10" }, "Talla=M": { ...emptyRow(), active: false } } }), ctx);
    expect(plan.errors).toEqual({});
    expect(plan.variants.map((variant) => variant.key)).toEqual(["Talla=S"]);
  });

  it("SKU base tomado y opciones con el mismo nombre", () => {
    expect(planForm(base({ skuBase: "pol-1" }), { ...ctx, skuTaken: true }).errors.skuBase).toBe("Ese SKU ya existe en tu empresa.");
    const twice = base({ hasVariants: true, options: [{ id: "a", name: "Color", values: ["Rojo"] }, { id: "b", name: "color", values: ["Azul"] }] });
    expect(planForm(twice, ctx).errors["option.b.name"]).toBe("Ya hay otra opción con ese nombre.");
  });
});

describe("buildBody", () => {
  it("producto simple sin almacén usa el de respaldo y no manda costo si no lo ve", () => {
    const state = base({ simple: { ...base().simple, cost: "20" } });
    const body = buildBody(state, planForm(state, { ...ctx, canSeeCosts: false }), { ...extra, canSeeCosts: false });
    expect(body.inventoryId).toBe("inv-fallback");
    expect(body.variants).toEqual([{ attributeValues: {}, priceVta: 39.9, stock: 0 }]);
    expect(body.channels).toEqual({ crm: true, web: true, storeIds: ["store-1"] });
    expect(body.initialLot).toBeUndefined();
  });

  it("IMEI fuerza stock 0 y sin lote; lote solo con stock", () => {
    const tracked = base({ trackingMode: "IMEI", tracksLots: true, simple: { ...base().simple, stock: "4" }, inventoryId: "inv" });
    const body = buildBody(tracked, planForm(tracked, ctx), extra);
    expect(body.variants[0].stock).toBe(0);
    expect(body.tracksLots).toBe(false);
    expect(body.initialLot).toBeUndefined();

    const lot = base({ tracksLots: true, simple: { ...base().simple, stock: "4" }, inventoryId: "inv", expiresAt: "2027-01-31" });
    expect(buildBody(lot, planForm(lot, ctx), extra).initialLot).toEqual({ expiresAt: "2027-01-31" });
  });

  it("fotos: la primera es la principal y la galería va al contenido si hay más de una", () => {
    const photoUrls = [
      { url: "https://x/1.jpg", fileName: "1.jpg" },
      { url: "https://x/2.jpg", fileName: "2.jpg" },
    ];
    const state = base({ shortDescription: " Suave ", attributes: [{ id: "a", name: "Material", value: "Algodón" }] });
    const body = buildBody(state, planForm(state, ctx), { ...extra, photoUrls });
    expect(body.imageUrl).toBe("https://x/1.jpg");
    expect(body.content).toEqual({
      shortDescription: "Suave",
      media: photoUrls.map((photo) => ({ kind: "photo", url: photo.url, origin: "uploaded", fileName: photo.fileName })),
      features: ["Material: Algodón"],
    });
  });
});

describe("otros", () => {
  it("hasTypedData detecta lo escrito", () => {
    expect(hasTypedData(base({ name: "", simple: { price: "", cost: "", stock: "", sku: "", barcode: "" } }))).toBe(false);
    expect(hasTypedData(base())).toBe(true);
  });

  it("limaToday usa la hora de Lima", () => {
    expect(limaToday(new Date("2026-12-16T03:00:00Z"))).toBe("2026-12-15");
  });

  it("looksLikeImage reconoce JPG/PNG/WebP y rechaza un PDF renombrado", async () => {
    const fake = (bytes: number[]) => ({ slice: () => ({ arrayBuffer: async () => new Uint8Array(bytes).buffer }) }) as unknown as Blob;
    expect(await looksLikeImage(fake([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(await looksLikeImage(fake([0x89, 0x50, 0x4e, 0x47]))).toBe(true);
    expect(await looksLikeImage(fake([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBP")]))).toBe(true);
    expect(await looksLikeImage(fake([...Buffer.from("%PDF-1.7")]))).toBe(false);
  });
});

describe("splitJoinedValue (item 235)", () => {
  it("detecta tallas o números unidos en un solo valor", () => {
    expect(splitJoinedValue("XS-S-M-L-XL")).toEqual(["XS", "S", "M", "L", "XL"]);
    expect(splitJoinedValue("36/37/38")).toEqual(["36", "37", "38"]);
    expect(splitJoinedValue("S | M | L")).toEqual(["S", "M", "L"]);
  });
  it("no toca valores normales", () => {
    expect(splitJoinedValue("Azul-marino")).toBeNull();
    expect(splitJoinedValue("6-12 meses")).toBeNull();
    expect(splitJoinedValue("Verde pistacho")).toBeNull();
    expect(splitJoinedValue("XS-S")).toBeNull();
    expect(splitJoinedValue("ROSA: XS-S-M-L-XL")).toBeNull();
  });
});

describe("buildBody: IGV del costo", () => {
  it("manda que el costo incluye IGV solo si hay algún costo y se eligió así", () => {
    const withCost = base({ simple: { ...base().simple, cost: "36.10" } });
    const body = buildBody(withCost, planForm(withCost, ctx), extra);
    expect(body.costsIncludeIgv).toBe(true);
    expect(body.variants[0].priceBase).toBe(36.1);

    const without = base({ simple: { ...base().simple, cost: "36.10" }, costsIncludeIgv: false });
    expect(buildBody(without, planForm(without, ctx), extra)).not.toHaveProperty("costsIncludeIgv");
  });

  it("no manda la opción de IGV si nadie puso costo o si no ve costos", () => {
    const empty = base();
    expect(buildBody(empty, planForm(empty, ctx), extra)).not.toHaveProperty("costsIncludeIgv");

    const hidden = base({ simple: { ...base().simple, cost: "20" } });
    const plan = planForm(hidden, { ...ctx, canSeeCosts: false });
    expect(buildBody(hidden, plan, { ...extra, canSeeCosts: false })).not.toHaveProperty("costsIncludeIgv");
  });
});
