import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import ShippingZonesTab from "../ShippingZonesTab";
import { createShippingZone, deleteShippingZone, listShippingZones, updateShippingZone } from "../shippingService";
import type { ShippingZone, ShippingZoneList } from "../types";
import { allDistricts, regionOf } from "../ubigeo";

jest.mock("../shippingService", () => ({
  ...jest.requireActual("../shippingService"),
  listShippingZones: jest.fn(),
  createShippingZone: jest.fn(),
  updateShippingZone: jest.fn(),
  deleteShippingZone: jest.fn(),
}));

const district = (department: string, province: string, name: string, key: string) => ({ key, department, province, district: name });
const limaTop: ShippingZone = {
  id: "z1",
  name: "Lima Top",
  position: 0,
  districts: [district("Lima", "Lima", "Miraflores", "LIMA|LIMA|MIRAFLORES"), district("Lima", "Lima", "San Isidro", "LIMA|LIMA|SAN ISIDRO")],
  usedBy: [{ kind: "COURIER", id: "c1", name: "Yango" }],
};
const list = (zones: ShippingZone[], canManage = true): ShippingZoneList => ({ zones, capabilities: { canManage } });

beforeEach(() => jest.clearAllMocks());

describe("Zonas de envío", () => {
  it("crea una zona con los distritos elegidos", async () => {
    (listShippingZones as jest.Mock).mockResolvedValue(list([]));
    (createShippingZone as jest.Mock).mockResolvedValue(list([limaTop]));
    render(<ShippingZonesTab companyId="co-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Nueva zona" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Nombre de la zona"), { target: { value: "Lima Top" } });
    fireEvent.change(within(dialog).getByRole("searchbox"), { target: { value: "san isidro" } });
    fireEvent.click(within(within(dialog).getByRole("group", { name: "Distritos de Lima / Lima" })).getByRole("checkbox", { name: "San Isidro" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar zona" }));
    await waitFor(() => expect(createShippingZone).toHaveBeenCalledWith("co-1", { name: "Lima Top", districtKeys: ["LIMA|LIMA|SAN ISIDRO"] }));
    expect(await screen.findByRole("row", { name: "Lima Top" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("una zona en uso no se elimina: muestra quién la usa", async () => {
    (listShippingZones as jest.Mock).mockResolvedValue(list([limaTop]));
    (deleteShippingZone as jest.Mock).mockRejectedValue({ response: { status: 409, data: { message: "La zona la usa: Yango" } } });
    render(<ShippingZonesTab companyId="co-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Eliminar Lima Top" }));
    fireEvent.click(await screen.findByRole("button", { name: "Sí, eliminar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("La zona la usa: Yango");
    expect(deleteShippingZone).toHaveBeenCalledWith("co-1", "z1");
    expect(screen.getByRole("row", { name: /Lima Top/ })).toBeInTheDocument();
  });

  it("renombra una zona en la tabla", async () => {
    (listShippingZones as jest.Mock).mockResolvedValue(list([limaTop]));
    (updateShippingZone as jest.Mock).mockResolvedValue(list([{ ...limaTop, name: "Lima Premium" }]));
    render(<ShippingZonesTab companyId="co-1" />);
    const name = await screen.findByLabelText("Nombre de Lima Top");
    fireEvent.change(name, { target: { value: "Lima Premium" } });
    fireEvent.blur(name);
    await waitFor(() => expect(updateShippingZone).toHaveBeenCalledWith("co-1", "z1", { name: "Lima Premium" }));
  });

  it("sin permiso solo se ve: sin botones de edición", async () => {
    (listShippingZones as jest.Mock).mockResolvedValue(list([limaTop], false));
    render(<ShippingZonesTab companyId="co-1" />);
    expect(await screen.findByText("Lima Top")).toBeInTheDocument();
    expect(screen.getByText("La usan").closest("table")).toHaveTextContent("Yango");
    expect(screen.queryByRole("button", { name: "Nueva zona" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Eliminar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Elegir distritos/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Nombre de Lima Top")).not.toBeInTheDocument();
  });

  it("avisa los distritos de Lima y Callao que no están en ninguna zona", async () => {
    (listShippingZones as jest.Mock).mockResolvedValue(list([limaTop]));
    render(<ShippingZonesTab companyId="co-1" />);
    const metro = allDistricts().filter((d) => regionOf(d.department, d.province) !== "PROVINCIA").length;
    expect(await screen.findByText(`${metro - 2} distritos de Lima Metropolitana y Callao sin zona`)).toBeInTheDocument();
  });
});
