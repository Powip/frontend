import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { toast } from "sonner";
import {
  AUTO_LOOKUP_DELAY_MS,
  VerifyIdentityButton,
} from "@/app/facturacion/components/VerifyIdentityButton";
import {
  IDENTITY_LOOKUP_DOCUMENT_TYPES,
  type IdentityLookupDocumentType,
} from "@/features/identity-lookup/enums/identity-lookup.enums";
import type { IdentityLookupResult } from "@/features/identity-lookup/models/identity-lookup-result.model";
import { lookupIdentity } from "@/features/identity-lookup/services/lookup-identity.service";

jest.mock("@/features/identity-lookup/services/lookup-identity.service");
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const lookupMock = lookupIdentity as jest.MockedFunction<typeof lookupIdentity>;

function buildResult(
  documentNumber: string,
  fullName = "MARIA QUISPE ROJAS",
): IdentityLookupResult {
  return {
    documentType: IDENTITY_LOOKUP_DOCUMENT_TYPES.DNI,
    documentNumber,
    fullName,
    tradeName: null,
    status: null,
    condition: null,
    address: null,
    ubigeo: null,
    district: null,
    province: null,
    department: null,
  } as IdentityLookupResult;
}

interface Props {
  documentNumber: string;
  documentType?: IdentityLookupDocumentType | null;
  autoLookup?: boolean;
  lookedUpKeys?: Set<string>;
  onVerified?: (result: IdentityLookupResult) => void;
}

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const onVerified = jest.fn();

  const wrap = (node: ReactNode) => (
    <QueryClientProvider client={queryClient}>{node}</QueryClientProvider>
  );
  const element = ({
    documentNumber,
    documentType = IDENTITY_LOOKUP_DOCUMENT_TYPES.DNI,
    autoLookup,
    lookedUpKeys,
    onVerified: handler = onVerified,
  }: Props) =>
    wrap(
      <VerifyIdentityButton
        documentType={documentType}
        documentNumber={documentNumber}
        autoLookup={autoLookup}
        lookedUpKeys={lookedUpKeys}
        // Función nueva en cada render, como hacen los formularios reales.
        onVerified={(result) => handler(result)}
      />,
    );

  const view = (props: Props) => {
    const utils = render(element(props));
    return { ...utils, rerender: (next: Props) => utils.rerender(element(next)) };
  };

  return { view, onVerified };
}

const waitPastDelay = () =>
  act(async () => {
    jest.advanceTimersByTime(AUTO_LOOKUP_DELAY_MS + 50);
  });

describe("VerifyIdentityButton - búsqueda automática", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    lookupMock.mockImplementation(async (query) => buildResult(query.documentNumber));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("apagada (por defecto): un DNI válido no busca solo", async () => {
    const { view } = setup();
    view({ documentNumber: "45678912" });

    await waitPastDelay();

    expect(lookupMock).not.toHaveBeenCalled();
  });

  it("encendida: un DNI válido busca una sola vez y llena el nombre", async () => {
    const { view, onVerified } = setup();
    const { rerender } = view({ documentNumber: "4567891", autoLookup: true });

    await waitPastDelay();
    expect(lookupMock).not.toHaveBeenCalled();

    rerender({ documentNumber: "45678912", autoLookup: true });
    await waitPastDelay();

    await waitFor(() => expect(onVerified).toHaveBeenCalledTimes(1));
    expect(lookupMock).toHaveBeenCalledTimes(1);
    expect(lookupMock.mock.calls[0][0]).toEqual({
      documentType: IDENTITY_LOOKUP_DOCUMENT_TYPES.DNI,
      documentNumber: "45678912",
    });
    expect(onVerified.mock.calls[0][0].fullName).toBe("MARIA QUISPE ROJAS");
    expect(toast.success).toHaveBeenCalledWith("Datos encontrados: MARIA QUISPE ROJAS");

    // Re-renders con el mismo número no repiten la búsqueda.
    rerender({ documentNumber: "45678912", autoLookup: true });
    rerender({ documentNumber: "45678912", autoLookup: true });
    await waitPastDelay();
    expect(lookupMock).toHaveBeenCalledTimes(1);
  });

  it("no repite un número ya buscado aunque se borre y se vuelva a escribir", async () => {
    const { view } = setup();
    const { rerender } = view({ documentNumber: "45678912", autoLookup: true });
    await waitPastDelay();
    await waitFor(() => expect(lookupMock).toHaveBeenCalledTimes(1));

    rerender({ documentNumber: "4567891", autoLookup: true });
    await waitPastDelay();
    rerender({ documentNumber: "45678912", autoLookup: true });
    await waitPastDelay();

    expect(lookupMock).toHaveBeenCalledTimes(1);
  });

  it("con la lista del padre no repite el número al desmontar y volver a montar el botón", async () => {
    const { view } = setup();
    const lookedUpKeys = new Set<string>();
    const first = view({ documentNumber: "45678912", autoLookup: true, lookedUpKeys });
    await waitPastDelay();
    await waitFor(() => expect(lookupMock).toHaveBeenCalledTimes(1));
    first.unmount();

    view({ documentNumber: "45678912", autoLookup: true, lookedUpKeys });
    await waitPastDelay();

    expect(lookupMock).toHaveBeenCalledTimes(1);
  });

  it("sin la lista del padre, un botón nuevo sí busca (solo vive mientras está montado)", async () => {
    const { view } = setup();
    const first = view({ documentNumber: "45678912", autoLookup: true });
    await waitPastDelay();
    await waitFor(() => expect(lookupMock).toHaveBeenCalledTimes(1));
    first.unmount();

    view({ documentNumber: "45678912", autoLookup: true });
    await waitPastDelay();

    await waitFor(() => expect(lookupMock).toHaveBeenCalledTimes(2));
  });

  it("un número distinto sí hace una búsqueda nueva", async () => {
    const { view } = setup();
    const { rerender } = view({ documentNumber: "45678912", autoLookup: true });
    await waitPastDelay();
    await waitFor(() => expect(lookupMock).toHaveBeenCalledTimes(1));

    rerender({ documentNumber: "45678913", autoLookup: true });
    await waitPastDelay();

    await waitFor(() => expect(lookupMock).toHaveBeenCalledTimes(2));
    expect(lookupMock.mock.calls[1][0].documentNumber).toBe("45678913");
  });

  it("no busca DNI ni RUC inválidos", async () => {
    const { view } = setup();
    const { rerender } = view({ documentNumber: "4567891A", autoLookup: true });
    await waitPastDelay();
    rerender({ documentNumber: "456789123", autoLookup: true });
    await waitPastDelay();
    rerender({
      documentNumber: "2061614197",
      documentType: IDENTITY_LOOKUP_DOCUMENT_TYPES.RUC,
      autoLookup: true,
    });
    await waitPastDelay();
    rerender({ documentNumber: "45678912", documentType: null, autoLookup: true });
    await waitPastDelay();

    expect(lookupMock).not.toHaveBeenCalled();
  });

  it("busca un RUC de 11 dígitos", async () => {
    const { view } = setup();
    view({
      documentNumber: "20616141971",
      documentType: IDENTITY_LOOKUP_DOCUMENT_TYPES.RUC,
      autoLookup: true,
    });
    await waitPastDelay();

    await waitFor(() => expect(lookupMock).toHaveBeenCalledTimes(1));
    expect(lookupMock.mock.calls[0][0].documentType).toBe(IDENTITY_LOOKUP_DOCUMENT_TYPES.RUC);
  });

  it("si el número cambia antes de la espera, solo busca el último", async () => {
    const { view } = setup();
    const { rerender } = view({ documentNumber: "45678912", autoLookup: true });
    await act(async () => {
      jest.advanceTimersByTime(AUTO_LOOKUP_DELAY_MS / 2);
    });
    rerender({ documentNumber: "45678913", autoLookup: true });
    await waitPastDelay();

    await waitFor(() => expect(lookupMock).toHaveBeenCalledTimes(1));
    expect(lookupMock.mock.calls[0][0].documentNumber).toBe("45678913");
  });

  it("muestra el error como hoy, no reintenta solo y el botón sí reintenta", async () => {
    lookupMock.mockRejectedValueOnce(new Error("caído"));
    const { view, onVerified } = setup();
    view({ documentNumber: "45678912", autoLookup: true });
    await waitPastDelay();

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "No se pudo verificar el documento. Intenta de nuevo.",
      ),
    );
    await waitPastDelay();
    expect(lookupMock).toHaveBeenCalledTimes(1);

    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await user.click(await screen.findByRole("button", { name: /Verificar RENIEC/ }));

    await waitFor(() => expect(lookupMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(onVerified).toHaveBeenCalledTimes(1));
  });

  it("ignora una respuesta tardía de un número que ya cambió", async () => {
    let resolveFirst: (value: IdentityLookupResult) => void = () => {};
    lookupMock.mockImplementationOnce(
      () =>
        new Promise<IdentityLookupResult>((resolve) => {
          resolveFirst = resolve;
        }),
    );
    const { view, onVerified } = setup();
    const { rerender } = view({ documentNumber: "45678912", autoLookup: true });
    await waitPastDelay();
    await waitFor(() => expect(lookupMock).toHaveBeenCalledTimes(1));

    rerender({ documentNumber: "4567891", autoLookup: true });
    await act(async () => {
      resolveFirst(buildResult("45678912", "NOMBRE VIEJO"));
    });

    expect(onVerified).not.toHaveBeenCalled();
  });

  it("con clic funciona igual que antes aunque esté apagada", async () => {
    const { view, onVerified } = setup();
    view({ documentNumber: "45678912" });

    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await user.click(screen.getByRole("button", { name: /Verificar RENIEC/ }));

    await waitFor(() => expect(onVerified).toHaveBeenCalledTimes(1));
    expect(lookupMock).toHaveBeenCalledTimes(1);
  });
});
