import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import StoreDeliverySettings from "@/components/forms/StoreDeliverySettings";
import axiosAuth from "@/lib/axiosAuth";
import { getLiveConsole } from "../liveService";
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), patch: jest.fn() } }));
jest.mock("../liveService", () => ({ getLiveConsole: jest.fn(), liveError: (e: Error) => e.message, liveMoney: (v: number) => `S/ ${v.toFixed(2)}` }));
const agency = { ter_id: 1, nombre: "LIMA / LIMA / MIRAFLORES / MIRAFLORES", departamento: "LIMA", provincia: "LIMA", direccion: "Av. Ejemplo 123", destino: 1, ter_habilitado_OS: 1 };
beforeEach(() => { jest.clearAllMocks(); (getLiveConsole as jest.Mock).mockResolvedValue({ config: { homeShipping: 10, agencyShipping: 10 } }); (axiosAuth.get as jest.Mock).mockResolvedValue({ data: { data: [agency] } }); (axiosAuth.patch as jest.Mock).mockResolvedValue({}); });
it("reviews current merchant prices before saving central coverage", async () => {
  const onSaved = jest.fn();
  render(<StoreDeliverySettings storeId="store-a" initial={[]} onSaved={onSaved} />);
  fireEvent.click(screen.getByRole("button", { name: "Recuperar tarifas actuales de Live" }));
  expect(await screen.findByText("Domicilio: S/ 10.00 · Shalom: S/ 10.00")).toBeInTheDocument();
  expect(getLiveConsole).toHaveBeenCalledWith("store-a");
  expect(axiosAuth.patch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Guardar coberturas importadas" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(axiosAuth.patch).toHaveBeenCalledWith(expect.stringContaining("/stores/store-a"), { deliverySettings: { options: expect.arrayContaining([expect.objectContaining({ price: 10, courier: "SHALOM", agencyId: "1" })]) } });
});
it("does not replace an existing store coverage configuration", () => {
  render(<StoreDeliverySettings storeId="store-a" initial={[{ id: "home", enabled: true, type: "HOME", courier: "MOTORIZADO", department: "Lima", province: "Lima", price: 15 }]} onSaved={jest.fn()} />);
  expect(screen.queryByRole("button", { name: "Recuperar tarifas actuales de Live" })).not.toBeInTheDocument();
  expect(axiosAuth.get).not.toHaveBeenCalled();
});
it("does not import fallback prices or agencies after a provider failure", async () => {
  (axiosAuth.get as jest.Mock).mockRejectedValue(new Error("Servicio de agencias no disponible"));
  render(<StoreDeliverySettings storeId="store-a" initial={[]} onSaved={jest.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Recuperar tarifas actuales de Live" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Servicio de agencias no disponible");
  expect(screen.queryByRole("button", { name: "Guardar coberturas importadas" })).not.toBeInTheDocument();
  expect(axiosAuth.patch).not.toHaveBeenCalled();
});
it("saves a home coverage for the whole province without an empty district", async () => {
  const existing = { id: "home-callao", enabled: true, type: "HOME" as const, courier: "MOTORIZADO" as const, department: "Callao", province: "Callao", price: 12 };
  render(<StoreDeliverySettings storeId="store-a" initial={[existing]} onSaved={jest.fn()} />);
  fireEvent.change(screen.getByLabelText("Departamento"), { target: { value: "Lima" } });
  fireEvent.change(screen.getByLabelText("Provincia"), { target: { value: "Lima" } });
  fireEvent.change(screen.getByLabelText("Tarifa al cliente (S/)"), { target: { value: "10" } });
  fireEvent.click(screen.getByRole("button", { name: "Agregar cobertura" }));
  await waitFor(() => expect(axiosAuth.patch).toHaveBeenCalledTimes(1));
  const sent = (axiosAuth.patch as jest.Mock).mock.calls[0][1].deliverySettings.options;
  const added = sent.find((o: { id: string }) => o.id !== "home-callao");
  expect(added).toMatchObject({ type: "HOME", department: "Lima", province: "Lima", price: 10 });
  expect(added).not.toHaveProperty("district");
});
it("shows which coverage the server rejected, in Spanish", async () => {
  const { AxiosError, AxiosHeaders } = jest.requireActual("axios");
  (axiosAuth.patch as jest.Mock).mockRejectedValue(new AxiosError("Bad Request", "ERR_BAD_REQUEST", undefined, undefined, { status: 400, statusText: "Bad Request", headers: {}, config: { headers: new AxiosHeaders() }, data: { message: ["deliverySettings.options.0.district must be longer than or equal to 1 characters"] } }));
  const existing = { id: "home", enabled: true, type: "HOME" as const, courier: "MOTORIZADO" as const, department: "Lima", province: "Lima", price: 10 };
  render(<StoreDeliverySettings storeId="store-a" initial={[existing]} onSaved={jest.fn()} />);
  fireEvent.click(screen.getByRole("checkbox"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Cobertura 1 (Domicilio · Lima / Lima): el distrito no puede quedar vacío.");
});
it("explains that Live has no shipping prices to recover", async () => {
  (getLiveConsole as jest.Mock).mockResolvedValue({ config: {} });
  render(<StoreDeliverySettings storeId="store-a" initial={[]} onSaved={jest.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Recuperar tarifas actuales de Live" }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("no tiene precios de envío cargados en Live");
  expect(alert).toHaveTextContent("Agregar cobertura");
});
it("explains that every Shalom agency was skipped", async () => {
  (getLiveConsole as jest.Mock).mockResolvedValue({ config: { agencyShipping: 10 } });
  (axiosAuth.get as jest.Mock).mockResolvedValue({ data: { data: [{ ...agency, ter_habilitado_OS: 0 }] } });
  render(<StoreDeliverySettings storeId="store-a" initial={[]} onSaved={jest.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Recuperar tarifas actuales de Live" }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("1 agencia Shalom");
  expect(alert).toHaveTextContent("se omitieron");
});
it("keeps an edited coverage in its place so error numbers match the screen", async () => {
  const rows = ["Lima", "Callao", "Arequipa"].map((place, i) => ({ id: `r${i}`, enabled: true, type: "HOME" as const, courier: "MOTORIZADO" as const, department: place, province: place, price: 10 }));
  render(<StoreDeliverySettings storeId="store-a" initial={rows} onSaved={jest.fn()} />);
  fireEvent.click(screen.getAllByRole("button", { name: "Editar" })[0]);
  fireEvent.change(screen.getByLabelText("Tarifa al cliente (S/)"), { target: { value: "11" } });
  fireEvent.click(screen.getByRole("button", { name: "Guardar cobertura" }));
  await waitFor(() => expect(axiosAuth.patch).toHaveBeenCalledTimes(1));
  const sent = (axiosAuth.patch as jest.Mock).mock.calls[0][1].deliverySettings.options;
  expect(sent.map((o: { id: string }) => o.id)).toEqual(["r0", "r1", "r2"]);
  expect(sent[0]).toMatchObject({ price: 11 });
});
