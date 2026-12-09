/**
 * Tests: reglas puras de las acciones sobre usuarios del superadmin (FEAT-37 T3-4, FU1). Qué se ofrece deshabilitado y
 * con qué motivo, y cuándo un cambio de rol cambia quién administra la empresa. Datos inventados.
 */
import type { UserSummary } from "../types";
import {
  cambiaAdministrador,
  esDueno,
  esRolProtegido,
  MOTIVO_DUENO,
  MOTIVO_INACTIVA,
  MOTIVO_PROPIA,
  MOTIVO_PROTEGIDA,
  MOTIVO_ROL_PROPIO,
  motivosDeFila,
  ROLES_GLOBALES,
} from "../usuarios";

const user = (over: Partial<UserSummary> = {}): UserSummary => ({
  id: "u1",
  name: "Nombre",
  surname: "Prueba",
  email: "u1@example.test",
  phoneNumber: null,
  companyId: "c1",
  roleName: "VENTAS",
  status: true,
  createdAt: null,
  lastSignInAt: null,
  ...over,
});

const SIN_MOTIVOS = { editar: null, rol: null, estado: null, link: null };

it("los roles globales son los siete de ms-auth, en ese orden", () => {
  expect([...ROLES_GLOBALES]).toEqual(["USUARIO", "ADMINISTRADOR", "VENTAS", "OPERACIONES", "CALLER", "AGENTES", "COURIER"]);
});

describe("esDueno", () => {
  it("es un ADMINISTRADOR con empresa", () => {
    expect(esDueno(user({ roleName: "ADMINISTRADOR" }))).toBe(true);
    expect(esDueno(user({ roleName: " administrador " }))).toBe(true);
  });

  it("sin empresa o con otro rol no lo es", () => {
    expect(esDueno(user({ roleName: "ADMINISTRADOR", companyId: null }))).toBe(false);
    expect(esDueno(user({ roleName: "VENTAS" }))).toBe(false);
    expect(esDueno(user({ roleName: null }))).toBe(false);
  });
});

describe("cambiaAdministrador: el mismo cálculo que ownerChanged de ms-auth", () => {
  const admin = user({ roleName: "ADMINISTRADOR" });
  const ventas = user({ roleName: "VENTAS" });

  it("sale de ADMINISTRADOR con empresa", () => {
    expect(cambiaAdministrador(admin, "VENTAS")).toBe(true);
  });

  it("entra a ADMINISTRADOR con empresa", () => {
    expect(cambiaAdministrador(ventas, "ADMINISTRADOR")).toBe(true);
  });

  it("de un rol que no administra a otro que tampoco, no cambia", () => {
    expect(cambiaAdministrador(ventas, "COURIER")).toBe(false);
  });

  it("el mismo ADMINISTRADOR no cambia", () => {
    expect(cambiaAdministrador(admin, "ADMINISTRADOR")).toBe(false);
  });

  it("sin empresa nunca cambia: un administrador sin empresa no cuenta", () => {
    expect(cambiaAdministrador(user({ roleName: "ADMINISTRADOR", companyId: null }), "VENTAS")).toBe(false);
    expect(cambiaAdministrador(user({ roleName: "VENTAS", companyId: null }), "ADMINISTRADOR")).toBe(false);
  });

  it("no distingue mayúsculas ni espacios, como ms-auth", () => {
    expect(cambiaAdministrador(user({ roleName: " administrador " }), "ventas")).toBe(true);
    expect(cambiaAdministrador(ventas, " Administrador")).toBe(true);
  });

  it("una cuenta sin rol que pasa a ADMINISTRADOR con empresa también cambia", () => {
    expect(cambiaAdministrador(user({ roleName: null }), "ADMINISTRADOR")).toBe(true);
  });
});

describe("motivosDeFila", () => {
  it("una cuenta común no tiene nada deshabilitado", () => {
    expect(motivosDeFila(user(), "otro")).toEqual(SIN_MOTIVOS);
  });

  it("la propia cuenta: todo deshabilitado, con el mismo motivo", () => {
    expect(motivosDeFila(user({ id: "yo" }), "yo")).toEqual({
      editar: MOTIVO_PROPIA,
      rol: MOTIVO_PROPIA,
      estado: MOTIVO_PROPIA,
      link: MOTIVO_PROPIA,
    });
  });

  it("sin id de sesión no se adivina cuál es la propia", () => {
    expect(motivosDeFila(user({ id: "yo" }), undefined)).toEqual(SIN_MOTIVOS);
    expect(motivosDeFila(user({ id: "yo" }), null)).toEqual(SIN_MOTIVOS);
  });

  it("el dueño no se desactiva: dice que se use Suspender en la ficha", () => {
    expect(MOTIVO_DUENO).toBe("Es el dueño: usá Suspender en la ficha");
    expect(motivosDeFila(user({ roleName: "ADMINISTRADOR" }), "otro")).toEqual({ ...SIN_MOTIVOS, estado: MOTIVO_DUENO });
  });

  it("al dueño ya desactivado sí se lo puede reactivar (el link no: está desactivado)", () => {
    expect(motivosDeFila(user({ roleName: "ADMINISTRADOR", status: false }), "otro")).toEqual({ ...SIN_MOTIVOS, link: MOTIVO_INACTIVA });
  });

  it("una cuenta desactivada no recibe el link: dice que está desactivada, y lo demás sigue disponible", () => {
    expect(MOTIVO_INACTIVA).toBe("La cuenta está desactivada");
    expect(motivosDeFila(user({ status: false }), "otro")).toEqual({ ...SIN_MOTIVOS, link: MOTIVO_INACTIVA });
  });

  it("la propia cuenta desactivada sigue con el motivo de ser la propia", () => {
    expect(motivosDeFila(user({ id: "yo", status: false }), "yo").link).toBe(MOTIVO_PROPIA);
  });

  it("un administrador sin empresa se puede desactivar", () => {
    expect(motivosDeFila(user({ roleName: "ADMINISTRADOR", companyId: null }), "otro")).toEqual(SIN_MOTIVOS);
  });

  it("un rol propio de la empresa no se cambia desde acá, pero sí se edita, se desactiva y recibe el link", () => {
    expect(MOTIVO_ROL_PROPIO).toBe("Tiene un rol propio de la empresa");
    expect(motivosDeFila(user({ roleName: "CUSTOM_tienda_x" }), "otro")).toEqual({ ...SIN_MOTIVOS, rol: MOTIVO_ROL_PROPIO });
  });

  it("cualquier rol fuera de la lista global cuenta como rol propio; sin rol, no", () => {
    expect(motivosDeFila(user({ roleName: "VENDEDOR_SENIOR" }), "otro").rol).toBe(MOTIVO_ROL_PROPIO);
    expect(motivosDeFila(user({ roleName: null }), "otro").rol).toBeNull();
    for (const rol of ROLES_GLOBALES) expect(motivosDeFila(user({ roleName: rol, companyId: null }), "otro").rol).toBeNull();
  });

  it("una cuenta con rol SYSTEM o SUPERADMIN: las cuatro acciones deshabilitadas con «Cuenta protegida»", () => {
    expect(MOTIVO_PROTEGIDA).toBe("Cuenta protegida");
    for (const rol of ["SYSTEM", "SUPERADMIN", " superadmin ", "system"]) {
      expect(motivosDeFila(user({ roleName: rol }), "otro")).toEqual({
        editar: MOTIVO_PROTEGIDA,
        rol: MOTIVO_PROTEGIDA,
        estado: MOTIVO_PROTEGIDA,
        link: MOTIVO_PROTEGIDA,
      });
    }
  });

  it("protegida gana sobre desactivada, y la propia cuenta gana sobre protegida", () => {
    expect(motivosDeFila(user({ roleName: "SYSTEM", status: false }), "otro").link).toBe(MOTIVO_PROTEGIDA);
    expect(motivosDeFila(user({ id: "yo", roleName: "SUPERADMIN" }), "yo")).toEqual({
      editar: MOTIVO_PROPIA,
      rol: MOTIVO_PROPIA,
      estado: MOTIVO_PROPIA,
      link: MOTIVO_PROPIA,
    });
  });

  it("esRolProtegido: solo SYSTEM y SUPERADMIN, sin distinguir mayúsculas ni espacios", () => {
    expect(esRolProtegido("SYSTEM")).toBe(true);
    expect(esRolProtegido(" Superadmin")).toBe(true);
    expect(esRolProtegido("ADMINISTRADOR")).toBe(false);
    expect(esRolProtegido("CUSTOM_tienda_x")).toBe(false);
    expect(esRolProtegido(null)).toBe(false);
    expect(esRolProtegido(undefined)).toBe(false);
  });

  it("el motivo de la propia cuenta gana sobre el del dueño y el del rol propio", () => {
    const yo = user({ id: "yo", roleName: "CUSTOM_tienda_x" });
    expect(motivosDeFila(yo, "yo").rol).toBe(MOTIVO_PROPIA);
    expect(motivosDeFila(user({ id: "yo", roleName: "ADMINISTRADOR" }), "yo").estado).toBe(MOTIVO_PROPIA);
  });
});
