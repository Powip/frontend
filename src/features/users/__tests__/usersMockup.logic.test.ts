import axiosAuth from "@/lib/axiosAuth";
import { EMPTY_ROLE_SELECTION, resolveRoleSelection, selectionError } from "../RoleCardPicker";
import { type CompanyRole, createCompanyRole, deleteCompanyRole } from "../rolesService";
import { apiErrorCode, getUsersPage, isValidTemporaryPassword } from "../usersMockupService";

jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));
jest.mock("../rolesService", () => ({
  ...jest.requireActual("../rolesService"),
  createCompanyRole: jest.fn(),
  deleteCompanyRole: jest.fn(),
}));

const role = (over: Partial<CompanyRole>): CompanyRole => ({
  id: "r",
  name: "Ventas",
  assignmentName: "VENTAS",
  isSystem: true,
  isCustom: false,
  assignable: true,
  canEditPermissions: false,
  userCount: 0,
  permissionsVersion: 1,
  ...over,
});
const roles = [
  role({ id: "adm", name: "Administrador", assignmentName: "ADMINISTRADOR" }),
  role({ id: "ven" }),
  role({ id: "ops", name: "Operaciones", assignmentName: "OPERACIONES" }),
];
const create = createCompanyRole as jest.Mock;
const remove = deleteCompanyRole as jest.Mock;

beforeEach(() => jest.clearAllMocks());

describe("clave temporal", () => {
  it.each([
    ["abc12345", true],
    ["abcd123", false],
    ["ABCDEFG1", false],
    ["abcdefgh", false],
  ])("%s → %s", (value, ok) => expect(isValidTemporaryPassword(value)).toBe(ok));
});

describe("apiErrorCode", () => {
  it("lee el código de ms-auth y descarta lo demás", () => {
    const error = Object.assign(new Error("x"), {
      isAxiosError: true,
      response: { data: { code: "TOKEN_EXPIRED" } },
    });
    expect(apiErrorCode(error)).toBe("TOKEN_EXPIRED");
    expect(apiErrorCode(new Error("x"))).toBeUndefined();
  });
});

describe("getUsersPage", () => {
  it("envía solo filtros con valor", async () => {
    (axiosAuth.get as jest.Mock).mockResolvedValue({ data: { items: [] } });
    await getUsersPage({ page: 2, pageSize: 25, q: "  ana ", status: "all", roleId: "" });
    expect(axiosAuth.get).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/v1\/auth\/company\/users\/page$/),
      { params: { page: 2, pageSize: 25, q: "ana" }, signal: undefined },
    );
  });
});

describe("tarjetas de rol", () => {
  it("pide elegir rol, nombre y permisos del perfil propio", () => {
    expect(selectionError(EMPTY_ROLE_SELECTION, roles)).toMatch(/Elige un rol/);
    const custom = { ...EMPTY_ROLE_SELECTION, key: "custom" as const };
    expect(selectionError(custom, roles)).toMatch(/nombre del perfil/);
    expect(selectionError({ ...custom, customName: "Caja" }, roles)).toMatch(/al menos un permiso/);
    expect(
      selectionError(
        { ...custom, customName: "Caja", grants: [{ permissionId: "sales", actions: ["read"] }] },
        roles,
      ),
    ).toBeUndefined();
  });

  it("un rol del sistema usa el existente sin crear nada", async () => {
    const result = await resolveRoleSelection({ ...EMPTY_ROLE_SELECTION, key: "ops" }, roles);
    expect(result.assignmentName).toBe("OPERACIONES");
    expect(create).not.toHaveBeenCalled();
  });

  it("Marketing se crea una vez desde la plantilla y luego se reutiliza", async () => {
    create.mockResolvedValue({ id: "m", assignmentName: "CUSTOM_m", permissionsVersion: 1 });
    const first = await resolveRoleSelection({ ...EMPTY_ROLE_SELECTION, key: "mkt" }, roles);
    expect(first.assignmentName).toBe("CUSTOM_m");
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ name: "Marketing" }));
    const withTemplate = [
      ...roles,
      role({
        id: "m",
        name: "Marketing",
        assignmentName: "CUSTOM_m",
        isSystem: false,
        isCustom: true,
      }),
    ];
    create.mockClear();
    await resolveRoleSelection({ ...EMPTY_ROLE_SELECTION, key: "mkt" }, withTemplate);
    expect(create).not.toHaveBeenCalled();
  });

  it("el perfil propio se borra si el alta del usuario falla", async () => {
    create.mockResolvedValue({ id: "p", assignmentName: "CUSTOM_p", permissionsVersion: 3 });
    remove.mockResolvedValue(undefined);
    const result = await resolveRoleSelection(
      {
        key: "ventas",
        customize: true,
        customName: "Ventas sin caja",
        grants: [{ permissionId: "sales", actions: ["read"] }],
      },
      roles,
    );
    expect(result.assignmentName).toBe("CUSTOM_p");
    await result.rollback();
    expect(remove).toHaveBeenCalledWith("p", 3);
  });
});
