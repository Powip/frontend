/**
 * Tests: las 11 rutas nuevas del menú del superadmin (FEAT-37 T6-1, Task 7) — cada una abre una página provisoria con
 * «Próximamente», con el nombre y la descripción de su sección en `SECCIONES_SA`. Operación de Red suma el enlace a
 * Integraciones, donde hoy vive la operación de la red.
 */
import { render, screen, within } from "@testing-library/react";
import type { ComponentType } from "react";
import { SECCIONES_SA } from "@/lib/superadmin/navegacion";

/** Carpeta de la ruta y nombre con el que aparece en el menú. */
const RUTAS: ReadonlyArray<readonly [string, string]> = [
  ["seguimiento", "Seguimiento"],
  ["operacion", "Operación de Red"],
  ["suscripciones", "Suscripciones"],
  ["facturacion", "Facturación"],
  ["equipo", "Equipo & Permisos"],
  ["marketplace", "Marketplace"],
  ["campanas", "Campañas"],
  ["agentes", "Agentes IA"],
  ["soporte", "Soporte"],
  ["reportes", "Reportes"],
  ["logs", "Logs del sistema"],
];

async function cargarPagina(carpeta: string): Promise<ComponentType> {
  const modulo = await import(`../${carpeta}/page`);
  return modulo.default;
}

describe("rutas nuevas del menú del superadmin", () => {
  it.each(RUTAS)("/superadmin/%s muestra «Próximamente» con su título", async (carpeta, etiqueta) => {
    const Pagina = await cargarPagina(carpeta);
    render(<Pagina />);

    const tarjeta = screen.getByRole("region", { name: etiqueta });
    expect(within(tarjeta).getByRole("heading", { name: etiqueta })).toBeInTheDocument();
    expect(within(tarjeta).getByText("Próximamente")).toBeInTheDocument();
  });

  it.each(RUTAS)("/superadmin/%s repite la descripción de su sección del menú", async (carpeta) => {
    const seccion = SECCIONES_SA.find((s) => s.href === `/superadmin/${carpeta}`);
    expect(seccion).toBeDefined();

    const Pagina = await cargarPagina(carpeta);
    render(<Pagina />);

    expect(screen.getByText(seccion!.subtitulo)).toBeInTheDocument();
  });

  it("Operación de Red manda a Integraciones mientras tanto", async () => {
    const Pagina = await cargarPagina("operacion");
    render(<Pagina />);

    expect(screen.getByText(/Mientras tanto, la operación de la red está en/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Integraciones" })).toHaveAttribute("href", "/superadmin/integraciones");
  });

  it.each(RUTAS.filter(([carpeta]) => carpeta !== "operacion"))(
    "/superadmin/%s no ofrece ningún enlace",
    async (carpeta) => {
      const Pagina = await cargarPagina(carpeta);
      render(<Pagina />);

      expect(screen.queryByRole("link")).not.toBeInTheDocument();
      expect(screen.queryByText(/Mientras tanto/)).not.toBeInTheDocument();
    },
  );
});
