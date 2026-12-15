/**
 * Tests: armazón del superadmin (FEAT-37 T6-1) — menú lateral de 23 secciones, barra superior con título, «Ver como»,
 * Centro de Acción, usuario, tema, cajón en pantalla chica, guarda y «Actualizado». Datos inventados.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import type { InsightsAlert } from "@/lib/superadmin/types";
import { SECCIONES_SA, seccionDe } from "@/lib/superadmin/navegacion";
import { ArmazonSuperadmin } from "../_components/armazon/ArmazonSuperadmin";
import { useTituloPagina } from "../_components/armazon/tituloPagina";

let mockPathname = "/superadmin/clientes";
const mockReplace = jest.fn();
const mockPush = jest.fn();
jest.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ replace: mockReplace, push: mockPush }),
}));

let mockPlatformAdmin = true;
const mockLogout = jest.fn();
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: {
      accessToken: "t",
      user: { id: "u-1", email: "superadmin@example.test", name: "Ana", surname: "Prueba", platformAdmin: mockPlatformAdmin },
    },
    loading: false,
    logout: mockLogout,
  }),
}));

jest.mock("@/hooks/useSuperadminData", () => {
  const listo = { dataUpdatedAt: new Date("2026-12-02T19:32:00Z").getTime(), isSuccess: true, data: undefined };
  return {
    useAdminOverview: () => listo,
    useAdminClients: () => listo,
    usePlatformUsage: () => listo,
    useUsersSummary: () => listo,
    useSuperadminCompanies: () => listo,
    useAdminInsights: () => listo,
    useRefreshSuperadmin: () => jest.fn(),
  };
});
jest.mock("@/hooks/useLeads", () => ({ useLeads: () => ({ data: undefined }) }));

const mockAvisos: { avisos: InsightsAlert[]; cargando: boolean; incompleto: boolean; esperando: boolean } = {
  avisos: [],
  cargando: false,
  incompleto: false,
  esperando: false,
};
jest.mock("@/hooks/useAvisosPanel", () => ({ useAvisosPanel: () => mockAvisos }));

const mockSetTheme = jest.fn();
let mockResolvedTheme = "light";
jest.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: mockResolvedTheme, setTheme: mockSetTheme }),
}));

jest.mock("sonner", () => ({ toast: jest.fn() }));
const mockToast = toast as unknown as jest.Mock;

const aviso = (id: string): InsightsAlert => ({
  id,
  tone: "warn",
  text: `Aviso ${id}`,
  href: `/superadmin/${id}`,
  count: 1,
  amount: null,
});

beforeEach(() => {
  mockReplace.mockReset();
  mockPush.mockReset();
  mockLogout.mockReset();
  mockSetTheme.mockReset();
  mockToast.mockReset();
  mockPlatformAdmin = true;
  mockPathname = "/superadmin/clientes";
  mockResolvedTheme = "light";
  mockAvisos.avisos = [];
  mockAvisos.cargando = false;
  mockAvisos.incompleto = false;
  mockAvisos.esperando = false;
  window.localStorage.clear();
});

afterEach(() => {
  document.body.className = "";
});

const montar = () =>
  render(
    <ArmazonSuperadmin claseFuente="fuente-sa">
      <p>contenido</p>
    </ArmazonSuperadmin>,
  );

const menu = () => screen.getByRole("navigation", { name: "Secciones del superadmin" });
/** El texto de cada link del menú: la etiqueta y, si tiene, la insignia pegada («AdquisiciónLive»). */
const textosDelMenu = () => within(menu()).getAllByRole("link").map((l) => l.textContent);
const conInsignia = (claves?: string[]) =>
  SECCIONES_SA.filter((s) => !claves || claves.includes(s.clave)).map((s) => `${s.etiqueta}${s.insignia ?? ""}`);

it("muestra las 23 entradas con la actual marcada", () => {
  montar();

  expect(textosDelMenu()).toEqual(conInsignia());
  expect(textosDelMenu()).toHaveLength(23);
  expect(within(menu()).getByRole("link", { name: "Empresas" })).toHaveAttribute("aria-current", "page");
  expect(within(menu()).getByRole("link", { name: "Dashboard" })).not.toHaveAttribute("aria-current");
  expect(within(menu()).getByRole("link", { name: /^Partners/ })).toHaveAttribute("href", "/partners/admin");
  expect(within(menu()).getByRole("link", { name: "Empresas" })).toHaveAttribute("href", "/superadmin/clientes");
  expect(screen.getByText("contenido")).toBeInTheDocument();
});

it("título y subtítulo de la sección", () => {
  mockPathname = "/superadmin/ingresos";
  montar();

  expect(screen.getByRole("heading", { level: 1, name: "Finanzas POWIP" })).toBeInTheDocument();
  expect(screen.getByText("Cómo vamos este mes y con cuánto cerramos")).toBeInTheDocument();
});

it("Seguridad marca Configuración y lleva su propio título", () => {
  mockPathname = "/superadmin/seguridad";
  montar();

  expect(within(menu()).getByRole("link", { name: "Configuración" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("heading", { level: 1, name: "Seguridad" })).toBeInTheDocument();
});

it("Ver como filtra el menú y lo recuerda", () => {
  montar();
  expect(screen.queryByText(/Estás viendo la plataforma como/)).not.toBeInTheDocument();

  fireEvent.change(screen.getByRole("combobox", { name: "Ver como" }), { target: { value: "finanzas" } });

  expect(textosDelMenu()).toEqual(["Dashboard", "Finanzas POWIP", "Unit Economics", "Suscripciones", "Facturación"]);
  expect(window.localStorage.getItem("superadmin.verComo")).toBe("finanzas");
  expect(screen.getByRole("status")).toHaveTextContent(
    "Estás viendo la plataforma como Finanzas. Este rol solo ve sus módulos permitidos.",
  );
});

it("Ver como manda al Dashboard si la sección no está", () => {
  mockPathname = "/superadmin/usuarios";
  montar();

  fireEvent.change(screen.getByRole("combobox", { name: "Ver como" }), { target: { value: "soporte" } });

  expect(mockPush).toHaveBeenCalledWith("/superadmin");
});

it("Ver como no mueve de la sección si el rol la ve", () => {
  mockPathname = "/superadmin/clientes";
  montar();

  fireEvent.change(screen.getByRole("combobox", { name: "Ver como" }), { target: { value: "soporte" } });

  expect(mockPush).not.toHaveBeenCalled();
});

it("un rol guardado se recuerda al volver", () => {
  window.localStorage.setItem("superadmin.verComo", "ventas");
  montar();

  expect(screen.getByRole("combobox", { name: "Ver como" })).toHaveValue("ventas");
  expect(textosDelMenu()).toEqual(conInsignia(["dashboard", "adquisicion", "seguimiento", "partners"]));
  expect(screen.getByRole("status")).toHaveTextContent("Estás viendo la plataforma como Ventas / Comercial.");
});

it("un rol guardado que no existe vuelve a Super Admin", () => {
  window.localStorage.setItem("superadmin.verComo", "jefe");
  montar();

  expect(textosDelMenu()).toHaveLength(23);
  expect(screen.getByRole("combobox", { name: "Ver como" })).toHaveValue("super");
  expect(screen.queryByText(/Estás viendo la plataforma como/)).not.toBeInTheDocument();
});

it("la tarjeta Centro de Acción cuenta los avisos reales", () => {
  mockAvisos.avisos = [aviso("a"), aviso("b"), aviso("c"), aviso("d")];
  montar();

  const tarjeta = screen.getByRole("link", { name: /Centro de Acción/ });
  expect(tarjeta).toHaveTextContent("4 tareas pendientes");
  expect(tarjeta).toHaveAttribute("href", "/superadmin#centro-de-accion");
  expect(tarjeta).not.toHaveTextContent("No se pudieron leer todos los datos");
});

it("Centro de Acción sin datos completos y sin avisos no inventa un cero", () => {
  mockAvisos.incompleto = true;
  montar();

  const tarjeta = screen.getByRole("link", { name: /Centro de Acción/ });
  expect(tarjeta).toHaveTextContent("—");
  expect(tarjeta).not.toHaveTextContent(/\d/);
  expect(tarjeta).toHaveTextContent("No se pudieron leer todos los datos");
});

it("Centro de Acción con datos incompletos cuenta lo que llegó y lo avisa", () => {
  mockAvisos.avisos = [aviso("a"), aviso("b")];
  mockAvisos.incompleto = true;
  montar();

  const tarjeta = screen.getByRole("link", { name: /Centro de Acción/ });
  expect(tarjeta).toHaveTextContent("2 tareas pendientes");
  expect(tarjeta).toHaveTextContent("No se pudieron leer todos los datos");
});

it("la tarjeta Centro de Acción espera mientras cargan los avisos", () => {
  mockAvisos.cargando = true;
  mockAvisos.esperando = true;
  montar();

  const tarjeta = screen.getByRole("link", { name: /Centro de Acción/ });
  expect(tarjeta).toHaveTextContent("…");
  expect(tarjeta).not.toHaveTextContent(/tareas pendientes/);
  expect(tarjeta).not.toHaveTextContent("No se pudieron leer");
});

it("Centro de Acción esperando otra consulta (insights ya llegó) muestra «…», sin número ni línea roja", () => {
  mockAvisos.esperando = true;
  montar();

  const tarjeta = screen.getByRole("link", { name: /Centro de Acción/ });
  expect(tarjeta).toHaveTextContent("…");
  expect(tarjeta).not.toHaveTextContent(/\d/);
  expect(tarjeta).not.toHaveTextContent("No se pudieron leer");
});

it("Centro de Acción esperando con avisos que ya llegaron igual muestra «…» (no un número a medias)", () => {
  mockAvisos.avisos = [aviso("a")];
  mockAvisos.esperando = true;
  montar();

  const tarjeta = screen.getByRole("link", { name: /Centro de Acción/ });
  expect(tarjeta).toHaveTextContent("…");
  expect(tarjeta).not.toHaveTextContent(/tarea/);
  expect(tarjeta).not.toHaveTextContent("No se pudieron leer");
});

const abrirMenuDeUsuario = () =>
  fireEvent.keyDown(screen.getByRole("button", { name: /Ana Prueba.*Super Admin/ }), { key: "Enter" });

it("Cerrar sesión llama a logout", () => {
  montar();

  abrirMenuDeUsuario();
  fireEvent.click(screen.getByRole("menuitem", { name: "Cerrar sesión" }));

  expect(mockLogout).toHaveBeenCalledTimes(1);
});

it("Volver a Powip lleva a /", () => {
  montar();

  abrirMenuDeUsuario();

  const volver = screen.getByRole("menuitem", { name: "Volver a Powip" });
  expect(volver).toHaveAttribute("href", "/");
  // El menú no usa Portal: sin color propio heredaría el gris claro del menú lateral sobre fondo blanco.
  expect(volver).toHaveClass("text-pc-text");
  expect(screen.getByRole("menu")).toHaveClass("text-pc-text");
});

it("la luna cambia el tema", () => {
  montar();

  fireEvent.click(screen.getByRole("button", { name: "Cambiar a modo oscuro" }));

  expect(mockSetTheme).toHaveBeenCalledWith("dark");
});

it("en oscuro el botón vuelve a claro", () => {
  mockResolvedTheme = "dark";
  montar();

  fireEvent.click(screen.getByRole("button", { name: "Cambiar a modo claro" }));

  expect(mockSetTheme).toHaveBeenCalledWith("light");
});

it("Ayuda muestra el aviso", () => {
  montar();

  fireEvent.click(screen.getByRole("button", { name: "Ayuda" }));

  expect(mockToast).toHaveBeenCalledWith("Centro de ayuda — documentación y soporte");
});

it("en pantalla chica el menú se abre con ☰ y se cierra al elegir", () => {
  montar();
  const cajon = menu().closest("[data-abierto]");
  expect(cajon).toHaveAttribute("data-abierto", "false");

  fireEvent.click(screen.getByRole("button", { name: "Abrir menú" }));
  expect(cajon).toHaveAttribute("data-abierto", "true");

  fireEvent.click(within(menu()).getByRole("link", { name: "Empresas" }));
  expect(cajon).toHaveAttribute("data-abierto", "false");
});

it("el cajón abierto se cierra con Escape", () => {
  montar();
  const cajon = menu().closest("[data-abierto]");

  fireEvent.click(screen.getByRole("button", { name: "Abrir menú" }));
  fireEvent.keyDown(document, { key: "Escape" });

  expect(cajon).toHaveAttribute("data-abierto", "false");
});

it("pone el tema en body", () => {
  const { unmount } = montar();

  expect(document.body).toHaveClass("sa-tema", "fuente-sa");

  unmount();

  expect(document.body).not.toHaveClass("sa-tema");
  expect(document.body).not.toHaveClass("fuente-sa");
});

it("quien no es superadmin vuelve al inicio sin ver nada", () => {
  mockPlatformAdmin = false;
  montar();

  expect(mockReplace).toHaveBeenCalledWith("/");
  expect(screen.queryByText("contenido")).not.toBeInTheDocument();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
});

it("conserva Actualizado", () => {
  montar();

  expect(screen.getByText(/Actualizado 14:32/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Actualizar datos" })).toBeInTheDocument();
});

it("la barra muestra el subtítulo entero al pasar el mouse", () => {
  mockPathname = "/superadmin/crm";
  montar();

  expect(screen.getByText("Leads y pagos que llegan por la web — para abordar al momento")).toHaveAttribute(
    "title",
    "Leads y pagos que llegan por la web — para abordar al momento",
  );
});

it("la barra trae el buscador y la campana", () => {
  mockAvisos.avisos = [aviso("a"), aviso("b")];
  montar();

  expect(screen.getByRole("combobox", { name: "Buscar en el panel" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Avisos (2)" })).toBeInTheDocument();
});

describe("título propio de la página", () => {
  const RUTA_PERFIL = "/superadmin/clientes/c1";
  const SUBTITULO = "Perfil 360 del negocio · RUC 20600000001";

  /** Una página que pone su título en la barra, como hará el Perfil 360. */
  function Pagina({ titulo, subtitulo = SUBTITULO }: { titulo: string | null; subtitulo?: string }) {
    useTituloPagina(titulo, subtitulo);
    return <p>página</p>;
  }

  const armazon = (hijo: ReactNode) => <ArmazonSuperadmin claseFuente="fuente-sa">{hijo}</ArmazonSuperadmin>;

  it("una página pone su título en la barra y al salir vuelve el de la sección", () => {
    mockPathname = RUTA_PERFIL;
    const { rerender } = render(armazon(<Pagina titulo="Kunca" />));

    expect(screen.getByRole("heading", { level: 1, name: "Kunca" })).toBeInTheDocument();
    const subtitulo = screen.getByText(SUBTITULO);
    expect(subtitulo).toHaveAttribute("title", SUBTITULO);

    rerender(armazon(<p>contenido</p>));

    const seccion = seccionDe(RUTA_PERFIL);
    expect(screen.getByRole("heading", { level: 1, name: seccion.titulo })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: "Kunca" })).not.toBeInTheDocument();
    expect(screen.getByText(seccion.subtitulo)).toBeInTheDocument();
    expect(screen.queryByText(SUBTITULO)).not.toBeInTheDocument();
  });

  it("al navegar a otra sección sin la página, se ve el título de la sección nueva", () => {
    mockPathname = RUTA_PERFIL;
    const { rerender } = render(armazon(<Pagina titulo="Kunca" />));
    expect(screen.getByRole("heading", { level: 1, name: "Kunca" })).toBeInTheDocument();

    mockPathname = "/superadmin/ingresos";
    rerender(armazon(<p>contenido</p>));

    expect(screen.getByRole("heading", { level: 1, name: "Finanzas POWIP" })).toBeInTheDocument();
    expect(screen.getByText("Cómo vamos este mes y con cuánto cerramos")).toBeInTheDocument();
  });

  it("al navegar a otra página con título propio se ve el suyo, no el de la sección ni el anterior", () => {
    mockPathname = RUTA_PERFIL;
    const { rerender } = render(armazon(<Pagina key="c1" titulo="Kunca" />));
    expect(screen.getByRole("heading", { level: 1, name: "Kunca" })).toBeInTheDocument();

    mockPathname = "/superadmin/clientes/c2";
    rerender(armazon(<Pagina key="c2" titulo="Livii" subtitulo="Perfil 360 del negocio · RUC 20600000002" />));

    expect(screen.getByRole("heading", { level: 1, name: "Livii" })).toBeInTheDocument();
    expect(screen.getByText("Perfil 360 del negocio · RUC 20600000002")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: "Kunca" })).not.toBeInTheDocument();
  });

  it("una página que se monta en la ruta nueva no pierde su título al cambiar la ruta", () => {
    mockPathname = "/superadmin/clientes";
    const { rerender } = render(armazon(<p>lista</p>));
    expect(screen.getByRole("heading", { level: 1, name: seccionDe("/superadmin/clientes").titulo })).toBeInTheDocument();

    mockPathname = RUTA_PERFIL;
    rerender(armazon(<Pagina titulo="Kunca" />));

    expect(screen.getByRole("heading", { level: 1, name: "Kunca" })).toBeInTheDocument();
    expect(screen.getByText(SUBTITULO)).toBeInTheDocument();
  });

  it("una página que sigue montada al cambiar la ruta vuelve a poner su título en la ruta nueva", () => {
    mockPathname = RUTA_PERFIL;
    const { rerender } = render(armazon(<Pagina titulo="Kunca" />));

    mockPathname = "/superadmin/clientes/c2";
    rerender(armazon(<Pagina titulo="Kunca" />));

    expect(screen.getByRole("heading", { level: 1, name: "Kunca" })).toBeInTheDocument();
  });

  it("si cambia el título de la misma página, la barra lo sigue", () => {
    mockPathname = RUTA_PERFIL;
    const { rerender } = render(armazon(<Pagina titulo="Kunca" />));

    rerender(armazon(<Pagina titulo="Kunca SAC" />));

    expect(screen.getByRole("heading", { level: 1, name: "Kunca SAC" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: "Kunca" })).not.toBeInTheDocument();
  });

  it("con título null (todavía cargando) la barra muestra el de la sección", () => {
    mockPathname = RUTA_PERFIL;
    const { rerender } = render(armazon(<Pagina titulo={null} />));
    const seccion = seccionDe(RUTA_PERFIL);
    expect(screen.getByRole("heading", { level: 1, name: seccion.titulo })).toBeInTheDocument();

    rerender(armazon(<Pagina titulo="Kunca" />));
    expect(screen.getByRole("heading", { level: 1, name: "Kunca" })).toBeInTheDocument();

    rerender(armazon(<Pagina titulo={null} />));
    expect(screen.getByRole("heading", { level: 1, name: seccion.titulo })).toBeInTheDocument();
  });
});
