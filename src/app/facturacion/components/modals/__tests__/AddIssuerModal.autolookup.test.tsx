import { render } from "@testing-library/react";
import { AddIssuerModal } from "@/app/facturacion/components/modals/AddIssuerModal";
import { useIdentityAutoLookupEnabled } from "@/features/identity-lookup/hooks/use-identity-auto-lookup-enabled";

const buttonProps = jest.fn();

// Solo interesa qué le pasa el modal al botón; la búsqueda en sí se prueba en VerifyIdentityButton.
jest.mock("@/app/facturacion/components/VerifyIdentityButton", () => ({
  VerifyIdentityButton: (props: { autoLookup?: boolean }) => {
    buttonProps(props);
    return null;
  },
}));
jest.mock("@/features/identity-lookup/hooks/use-identity-auto-lookup-enabled");

const autoEnabledMock = useIdentityAutoLookupEnabled as jest.MockedFunction<
  typeof useIdentityAutoLookupEnabled
>;

function renderModal() {
  render(
    <AddIssuerModal
      isOpen
      onClose={jest.fn()}
      onConfirm={jest.fn()}
      pricePerRuc={15}
      requiresPayment
      renewingRucs={0}
      existingRucs={[]}
    />,
  );
}

describe("AddIssuerModal — búsqueda automática del RUC", () => {
  beforeEach(() => jest.clearAllMocks());

  it("la enciende en el botón solo si la empresa la tiene activa", () => {
    autoEnabledMock.mockReturnValue(true);
    renderModal();
    expect(buttonProps).toHaveBeenLastCalledWith(expect.objectContaining({ autoLookup: true }));
  });

  it("apagada por defecto: el botón queda como hoy", () => {
    autoEnabledMock.mockReturnValue(false);
    renderModal();
    expect(buttonProps).toHaveBeenLastCalledWith(expect.objectContaining({ autoLookup: false }));
  });
});
