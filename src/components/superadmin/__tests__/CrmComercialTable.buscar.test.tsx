/**
 * Tests: CrmComercialTable (CRM) — abre con la búsqueda de `?buscar=` (FEAT-37 T6-1): el buscador global de la barra
 * superior lleva a un lead con `/superadmin/crm?buscar=<nombre>`. Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { CrmComercialTable } from "../CrmComercialTable";

let mockQuery = "";
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn() }),
  useSearchParams: () => new URLSearchParams(mockQuery),
}));
jest.mock("@/services/leadService", () => ({ leadService: {} }));
jest.mock("@/hooks/useLeads", () => ({ useUpdateBulkLeads: () => ({ mutate: jest.fn(), isPending: false }) }));

const lead = (id: string, contact_name: string, business_name: string, email: string) => ({
  id,
  contact_name,
  business_name,
  email,
  phone_whatsapp: "999000111",
  source: "landing",
  pipeline_stage: "nuevo",
  created_at: "2026-12-01T15:00:00Z",
  updated_at: "2026-12-01T15:00:00Z",
});

const LEADS = [lead("l1", "Marta Quispe", "Quispe SAC", "marta@quispe.test"), lead("l2", "Pedro Soto", "Soto EIRL", "pedro@soto.test")];

const vista = () => (
  <QueryClientProvider client={new QueryClient()}>
    <CrmComercialTable leads={LEADS} token="t" />
  </QueryClientProvider>
);
const caja = () => screen.getByPlaceholderText("Buscar por nombre, negocio, email, celular...") as HTMLInputElement;

beforeEach(() => {
  mockQuery = "";
});

it("sin ?buscar= la caja arranca vacía y se ven todos los leads", () => {
  render(vista());

  expect(caja().value).toBe("");
  expect(screen.getByText("Marta Quispe")).toBeInTheDocument();
  expect(screen.getByText("Pedro Soto")).toBeInTheDocument();
});

it("abre con la búsqueda de ?buscar= puesta y filtra", () => {
  mockQuery = "buscar=Marta%20Quispe";

  render(vista());

  expect(caja().value).toBe("Marta Quispe");
  expect(screen.getByText("Marta Quispe")).toBeInTheDocument();
  expect(screen.queryByText("Pedro Soto")).not.toBeInTheDocument();
});

it("otra búsqueda global estando en el CRM cambia la caja", () => {
  mockQuery = "buscar=Marta";
  const r = render(vista());
  expect(screen.queryByText("Pedro Soto")).not.toBeInTheDocument();

  mockQuery = "buscar=Pedro";
  r.rerender(vista());

  expect(caja().value).toBe("Pedro");
  expect(screen.getByText("Pedro Soto")).toBeInTheDocument();
  expect(screen.queryByText("Marta Quispe")).not.toBeInTheDocument();
});
