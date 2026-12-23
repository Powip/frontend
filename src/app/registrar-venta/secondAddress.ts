import type { OrderDeliveryAddress, OrderDeliverySnapshot } from "@/interfaces/IOrder";

import { normalizeGoogleMapsUrl } from "./clientForm";

/** Una dirección tal como se escribe en la venta. */
export type AddressForm = {
  department: string;
  province: string;
  district: string;
  address: string;
  reference: string;
  latitude: string;
  longitude: string;
  googleMapsUrl: string;
};

export const emptyAddressForm: AddressForm = {
  department: "",
  province: "",
  district: "",
  address: "",
  reference: "",
  latitude: "",
  longitude: "",
  googleMapsUrl: "",
};

/** Solo los campos de dirección de un formulario más grande (el del cliente). */
export const addressOf = (form: AddressForm): AddressForm => ({
  department: form.department,
  province: form.province,
  district: form.district,
  address: form.address,
  reference: form.reference,
  latitude: form.latitude,
  longitude: form.longitude,
  googleMapsUrl: form.googleMapsUrl,
});

export const addressFormFromSaved = (saved: OrderDeliveryAddress): AddressForm => ({
  department: saved.department ?? "",
  province: saved.province ?? "",
  district: saved.district ?? "",
  address: saved.address ?? "",
  reference: saved.reference ?? "",
  latitude: saved.latitude != null ? String(saved.latitude) : "",
  longitude: saved.longitude != null ? String(saved.longitude) : "",
  googleMapsUrl: saved.googleMapsUrl ?? "",
});

/**
 * Las dos direcciones de un pedido guardado. En el pedido, los datos principales son SIEMPRE el destino elegido;
 * `chosen` es lo que la pantalla muestra como principal (el formulario del cliente).
 */
export function orderAddresses(chosen: AddressForm, snapshot?: OrderDeliverySnapshot | null) {
  const other = snapshot?.alternate ? addressFormFromSaved(snapshot.alternate) : null;
  if (other && snapshot?.secondChosen) return { first: other, second: chosen, secondChosen: true };
  return { first: chosen, second: other, secondChosen: false };
}

export function addressPayload(form: AddressForm) {
  const link = normalizeGoogleMapsUrl(form.googleMapsUrl);
  return {
    department: form.department.trim(),
    province: form.province.trim(),
    district: form.district.trim(),
    address: form.address.trim(),
    reference: form.reference.trim() || null,
    latitude: form.latitude.trim() ? Number(form.latitude) : null,
    longitude: form.longitude.trim() ? Number(form.longitude) : null,
    googleMapsUrl: link.valid ? link.url : form.googleMapsUrl,
  };
}

/** Lo que viaja a ms-ventas: el destino elegido arriba y la otra dirección en `alternate`. */
export function destinationPayload(
  first: AddressForm,
  second: AddressForm | null,
  secondChosen: boolean,
) {
  if (!second) return { ...addressPayload(first), alternate: null, secondChosen: false };
  return secondChosen
    ? { ...addressPayload(second), alternate: addressPayload(first), secondChosen: true }
    : { ...addressPayload(first), alternate: addressPayload(second), secondChosen: false };
}

export function secondAddressError(second: AddressForm | null, agency: boolean): string | null {
  if (!second) return null;
  if (!second.department || !second.province || !second.district)
    return "Completa departamento, provincia y distrito de la segunda dirección, o quítala";
  if (!agency && !second.address.trim()) return "Escribe la segunda dirección, o quítala";
  if (!normalizeGoogleMapsUrl(second.googleMapsUrl).valid)
    return "Revisa el link de Google Maps de la segunda dirección";
  return null;
}
