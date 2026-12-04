import { render, screen } from "@testing-library/react";
import AuthGuard from "../AuthGuard";
import { useAuth } from "@/contexts/AuthContext";

let mockPathname = "/shopify/vincular";
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockRouter = { push: mockPush, replace: mockReplace };
let mockSession: Pick<ReturnType<typeof useAuth>, "auth" | "loading">;

jest.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => mockRouter,
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => mockSession }));
jest.mock("@/components/shared/PowipPulseLoader", () => ({
  PowipPulseLoader: () => <p>Cargando sesión</p>,
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockSession = { auth: null, loading: false };
});

test("sin sesión, /shopify/vincular se muestra sin redirigir", () => {
  mockPathname = "/shopify/vincular";
  render(<AuthGuard><p>Vincular tienda</p></AuthGuard>);
  expect(screen.getByText("Vincular tienda")).toBeInTheDocument();
  expect(mockPush).not.toHaveBeenCalled();
  expect(mockReplace).not.toHaveBeenCalled();
});

test("mientras se recupera la sesión, /shopify/vincular también se muestra", () => {
  mockPathname = "/shopify/vincular";
  mockSession = { auth: null, loading: true };
  render(<AuthGuard><p>Vincular tienda</p></AuthGuard>);
  expect(screen.getByText("Vincular tienda")).toBeInTheDocument();
  expect(mockPush).not.toHaveBeenCalled();
  expect(mockReplace).not.toHaveBeenCalled();
});

test("el resto de /shopify sigue pidiendo sesión", () => {
  mockPathname = "/shopify/callback";
  render(<AuthGuard><p>Privado</p></AuthGuard>);
  expect(mockPush).toHaveBeenCalledWith("/login");
  expect(screen.queryByText("Privado")).not.toBeInTheDocument();
});
