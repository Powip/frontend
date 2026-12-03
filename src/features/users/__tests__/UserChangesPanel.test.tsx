import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import UserChangesPanel from "../UserChangesPanel";
import { getUserChanges } from "../userChangesService";

jest.mock("../userChangesService", () => ({ getUserChanges: jest.fn() }));

const change = (over: Record<string, unknown> = {}) => ({
  id: "1",
  companyId: "c",
  actorId: "a",
  actorEmail: "jefe@example.com",
  targetUserId: "u",
  targetEmail: "ana@example.com",
  action: "ROLE_CHANGED",
  field: "role",
  oldValue: "VENTAS",
  newValue: "Asesor catálogo",
  createdAt: "2026-12-02T15:30:00Z",
  ...over,
});

beforeEach(() => jest.clearAllMocks());

test("lista los cambios con quién y a quién", async () => {
  jest.mocked(getUserChanges).mockResolvedValue({
    items: [
      change(),
      change({ id: "2", action: "USER_CREATED", oldValue: null, newValue: "VENTAS" }),
      change({
        id: "3",
        action: "STATUS_CHANGED",
        field: "status",
        oldValue: "ACTIVO",
        newValue: "INACTIVO",
      }),
    ],
    page: 0,
    size: 20,
    total: 3,
  });
  render(<UserChangesPanel />);
  expect(await screen.findByText("Rol: VENTAS → Asesor catálogo")).toBeInTheDocument();
  expect(screen.getByText("Se creó el usuario con el rol VENTAS.")).toBeInTheDocument();
  expect(screen.getByText("Estado: ACTIVO → INACTIVO")).toBeInTheDocument();
  expect(screen.getAllByText(/jefe@example.com/).length).toBe(3);
  expect(getUserChanges).toHaveBeenCalledWith({ page: 0, size: 20 }, expect.anything());
});

test("sin cambios muestra el estado vacío", async () => {
  jest.mocked(getUserChanges).mockResolvedValue({ items: [], page: 0, size: 20, total: 0 });
  render(<UserChangesPanel />);
  expect(await screen.findByText("Aún no hay cambios registrados.")).toBeInTheDocument();
});

test("403 muestra aviso de permiso y pagina cuando hay más de 20", async () => {
  jest.mocked(getUserChanges).mockRejectedValueOnce({
    isAxiosError: true,
    response: { status: 403 },
  });
  const view = render(<UserChangesPanel />);
  await screen.findByRole("alert");
  view.unmount();

  jest
    .mocked(getUserChanges)
    .mockResolvedValue({ items: [change()], page: 0, size: 20, total: 45 });
  render(<UserChangesPanel />);
  await screen.findByText(/Página 1 de 3 · 45 cambios/);
  fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
  await waitFor(() =>
    expect(getUserChanges).toHaveBeenLastCalledWith({ page: 1, size: 20 }, expect.anything()),
  );
});
