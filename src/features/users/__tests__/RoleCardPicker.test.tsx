import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import RoleCardPicker, { EMPTY_ROLE_SELECTION, type RoleSelection } from "../RoleCardPicker";

jest.mock("../rolesService", () => ({
  ...jest.requireActual("../rolesService"),
  getPermissionCatalog: jest.fn().mockResolvedValue({ groups: [] }),
  getRolePermissions: jest.fn().mockResolvedValue({ grants: [] }),
}));

let last: RoleSelection = EMPTY_ROLE_SELECTION;

function Harness() {
  const [value, setValue] = useState<RoleSelection>(EMPTY_ROLE_SELECTION);
  return (
    <RoleCardPicker
      roles={[]}
      value={value}
      onChange={(next) => {
        last = next;
        setValue(next);
      }}
    />
  );
}

it("al pasar de Personalizado a una plantilla quita la personalización", () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole("radio", { name: /Personalizado/ }));
  expect(last).toMatchObject({ key: "custom", customize: true });
  fireEvent.click(screen.getByRole("radio", { name: /Marketing/ }));
  expect(last).toMatchObject({ key: "mkt", customize: false, grants: [] });
  expect(screen.getByRole("checkbox", { name: /Personalizar permisos/ })).not.toBeChecked();
});
