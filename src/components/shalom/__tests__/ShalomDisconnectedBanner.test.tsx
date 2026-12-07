import { render, screen, waitFor } from "@testing-library/react";
import { ShalomDisconnectedBanner } from "../ShalomDisconnectedBanner";
import { getShalomStatus } from "@/services/shalomService";

let mockAuth: unknown;
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: mockAuth }) }));
jest.mock("@/services/shalomService", () => ({ getShalomStatus: jest.fn() }));

const status = getShalomStatus as jest.Mock;
const owner = { accessToken: "t", company: { id: "c1" }, user: { role: "ADMINISTRADOR", permissions: [] } };

beforeEach(() => {
  mockAuth = owner;
  status.mockReset();
});

it("avisa y enlaza a la reconexión si la sesión no está activa", async () => {
  status.mockResolvedValue({ isLoggedIn: false, username: null, hasInstance: true });
  render(<ShalomDisconnectedBanner />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Shalom desconectado");
  expect(screen.getByRole("link", { name: "Reconectar Shalom" })).toHaveAttribute(
    "href",
    "/configuracion/integraciones/shalom",
  );
  expect(status).toHaveBeenCalledWith("t", "c1");
});

it.each([
  ["sesión activa", { isLoggedIn: true, username: "u", hasInstance: true }],
  ["sin Shalom configurado", { isLoggedIn: false, username: null, hasInstance: false }],
])("no muestra nada con %s", async (_caso, response) => {
  status.mockResolvedValue(response);
  const { container } = render(<ShalomDisconnectedBanner />);
  await waitFor(() => expect(status).toHaveBeenCalled());
  await Promise.resolve();
  expect(container).toBeEmptyDOMElement();
});

it("no muestra nada si la consulta falla", async () => {
  status.mockRejectedValue(new Error("red"));
  const { container } = render(<ShalomDisconnectedBanner />);
  await waitFor(() => expect(status).toHaveBeenCalled());
  await Promise.resolve();
  expect(container).toBeEmptyDOMElement();
});

it("no consulta sin empresa", () => {
  mockAuth = { ...owner, company: null };
  const { container } = render(<ShalomDisconnectedBanner />);
  expect(status).not.toHaveBeenCalled();
  expect(container).toBeEmptyDOMElement();
});
