import { AxiosError, AxiosHeaders } from "axios";
import { deliverySettingsErrors } from "../storeDeliveryErrors";
import type { StoreDeliveryOption } from "@/features/live/types";

const home: StoreDeliveryOption = { id: "h", enabled: true, type: "HOME", courier: "MOTORIZADO", department: "Lima", province: "Lima", price: 10 };
const agency: StoreDeliveryOption = { id: "a", enabled: true, type: "AGENCY", courier: "SHALOM", department: "Junín", province: "Satipo", district: "Pangoa", agency: "Pangoa", agencyId: "12", address: "Jr. 1", price: 15 };
const badRequest = (message: unknown) =>
  new AxiosError("Bad Request", "ERR_BAD_REQUEST", undefined, undefined, {
    status: 400, statusText: "Bad Request", headers: {}, config: { headers: new AxiosHeaders() }, data: { message },
  });

it("names the coverage and the missing district in Spanish", () => {
  expect(deliverySettingsErrors(badRequest(["deliverySettings.options.0.district must be longer than or equal to 1 characters"]), [home])).toEqual([
    "Cobertura 1 (Domicilio · Lima / Lima): el distrito no puede quedar vacío.",
  ]);
});

it("explains a value that is too long with its limit", () => {
  expect(deliverySettingsErrors(badRequest(["deliverySettings.options.1.agencyId must be shorter than or equal to 100 characters"]), [home, agency])).toEqual([
    "Cobertura 2 (Shalom · Pangoa · Junín / Satipo / Pangoa): el código de agencia es demasiado largo (máximo 100 caracteres).",
  ]);
});

it("keeps the server's own coverage rule text", () => {
  const rule = "Domicilio solo en Lima Metropolitana/Callao; agencia requiere courier, distrito, código, nombre y dirección.";
  expect(deliverySettingsErrors(badRequest([`deliverySettings.options.0.${rule}`]), [home])).toEqual([`Cobertura 1 (Domicilio · Lima / Lima): ${rule}`]);
});

it("lists one line per failing coverage", () => {
  const lines = deliverySettingsErrors(
    badRequest(["deliverySettings.options.0.price must not be less than 0", "deliverySettings.options.1.address should not be empty"]),
    [home, agency],
  );
  expect(lines).toEqual([
    "Cobertura 1 (Domicilio · Lima / Lima): la tarifa no puede ser negativa.",
    "Cobertura 2 (Shalom · Pangoa · Junín / Satipo / Pangoa): la dirección de la agencia no puede quedar vacía.",
  ]);
});

it("returns null for errors that are not coverage validation", () => {
  expect(deliverySettingsErrors(badRequest("Tienda no encontrada"), [home])).toBeNull();
  expect(deliverySettingsErrors(new Error("Network Error"), [home])).toBeNull();
});

it("keeps a general server message that comes with coverage errors", () => {
  expect(
    deliverySettingsErrors(
      badRequest(["deliverySettings.options.0.district must be longer than or equal to 1 characters", "deliverySettings.options must contain no more than 1000 elements"]),
      [home],
    ),
  ).toEqual(["Cobertura 1 (Domicilio · Lima / Lima): el distrito no puede quedar vacío.", "deliverySettings.options must contain no more than 1000 elements"]);
});
