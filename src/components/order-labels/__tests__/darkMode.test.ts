/** @jest-environment node */
import { readdirSync, readFileSync } from "fs";
import { join } from "path";

/**
 * El módulo de etiquetas se tiene que leer en modo oscuro: un color fijo de modo claro (`bg-white`, `bg-amber-50`,
 * `text-purple-700`…) sin su `dark:` deja texto claro sobre blanco. Los controles usan los tokens del tema
 * (`bg-background`); un color de la paleta va con su variante `dark:` en la misma cadena de clases.
 */
const ROOT = join(__dirname, "..");
const SHIPPING = join(ROOT, "../../features/shipping");
const FILES = [
  ...[ROOT, join(ROOT, "editor")].flatMap((dir) =>
    readdirSync(dir)
      .filter((name) => name.endsWith(".tsx"))
      .map((name) => join(dir, name)),
  ),
  // «Couriers y Tarifas»: la tabla con las columnas de etiqueta y lo que se abre desde ahí.
  ...readdirSync(join(SHIPPING, "couriers"))
    .filter((name) => name.endsWith(".tsx"))
    .map((name) => join(SHIPPING, "couriers", name)),
  join(SHIPPING, "DistrictMultiSelect.tsx"),
  join(SHIPPING, "ShippingZonesTab.tsx"),
];

/** Lo que de verdad es blanco en los dos modos. */
const WHITE_ALLOWED: Record<string, string[]> = {
  // La hoja de la etiqueta: es papel.
  "LabelPreviewStage.tsx": ["pointer-events-none absolute left-0 top-0 border-0 bg-white"],
  // El punto del chip, sobre el círculo de color principal.
  "BlocksPanel.tsx": ["size-1.5 rounded-full bg-white"],
  // Detrás de una imagen: se imprime sobre papel blanco y un logo negro sobre fondo oscuro no se vería.
  "HeaderPanel.tsx": ["bg-white"],
  "CustomFieldsPanel.tsx": ["bg-white"],
};

const PALETTE =
  /^((?:[a-z-]+:)*)(bg|text|border)-(amber|yellow|orange|red|rose|emerald|green|teal|sky|blue|indigo|violet|purple|slate|gray|zinc|neutral)-\d+(?:\/\d+)?$/;

function lightOnlyClasses(file: string): string[] {
  const name = file.split("/").pop() ?? "";
  const source = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const problems: string[] = [];
  for (const [, literal] of source.matchAll(/["'`]([^"'`\n]*)["'`]/g)) {
    const classes = literal.split(/\s+/);
    for (const cls of classes) {
      if (/^(?:[a-z-]+:)*bg-white(?:\/\d+)?$/.test(cls) && !cls.startsWith("dark:")) {
        const paired = classes.some((c) => c.startsWith("dark:") && c.includes("bg-"));
        if (!paired && !(WHITE_ALLOWED[name] ?? []).includes(literal)) problems.push(`${name}: ${cls} en «${literal}»`);
        continue;
      }
      const match = PALETTE.exec(cls);
      if (!match || match[1].includes("dark:")) continue;
      const [, variants, property] = match;
      if (!classes.some((c) => c.startsWith(`dark:${variants}${property}-`))) problems.push(`${name}: ${cls} en «${literal}»`);
    }
  }
  return problems;
}

describe("modo oscuro del módulo de etiquetas", () => {
  it("mira los archivos del módulo", () => {
    expect(FILES.length).toBeGreaterThan(10);
  });

  it.each(FILES.map((file) => [file.split("/").pop() ?? "", file]))("%s no tiene colores solo de modo claro", (_name, file) => {
    expect(lightOnlyClasses(file)).toEqual([]);
  });
});
