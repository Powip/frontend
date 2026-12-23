import { render, screen } from "@testing-library/react";
import { BulkStatusSelect } from "../BulkStatusSelect";

const props = { selectedCount: 2, availableStatuses: ["PREPARADO" as const], onStatusChange: jest.fn() };

it("con un motivo de bloqueo apaga la lista y lo explica", () => {
  render(<BulkStatusSelect {...props} blockedReason="Solo el administrador." />);
  expect(screen.getByRole("combobox")).toBeDisabled();
  expect(screen.getByText("Solo el administrador.")).toBeInTheDocument();
});

it("sin motivo se puede usar", () => {
  render(<BulkStatusSelect {...props} />);
  expect(screen.getByRole("combobox")).toBeEnabled();
});
