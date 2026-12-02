import { AxiosError, type AxiosResponse } from "axios";
import {
  getSunatProfileErrorMessage,
  getSunatProfileFieldErrors,
} from "../sunat-profile-error.util";

function backendError(
  data: { code?: string; message?: string; errors?: { field: string; message: string }[] },
  status = 400,
): AxiosError {
  return new AxiosError("Request failed", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    data,
  } as AxiosResponse);
}

describe("getSunatProfileErrorMessage", () => {
  it("explains a wrong certificate password", () => {
    expect(
      getSunatProfileErrorMessage(backendError({ code: "CERTIFICATE_PASSWORD_INVALID" })),
    ).toMatch(/contraseña/i);
  });

  it("tells the user to pick another default before deleting the default profile", () => {
    expect(
      getSunatProfileErrorMessage(
        backendError({ code: "SUNAT_PROFILE_DEFAULT_CANNOT_BE_DELETED" }, 409),
      ),
    ).toMatch(/predeterminado/i);
  });

  it("explains a profile that no longer exists", () => {
    expect(
      getSunatProfileErrorMessage(backendError({ code: "SUNAT_PROFILE_NOT_FOUND" }, 404)),
    ).toMatch(/ya no existe/i);
  });

  it("falls back to the backend message for unknown codes", () => {
    expect(
      getSunatProfileErrorMessage(backendError({ code: "OTHER", message: "Algo específico" })),
    ).toBe("Algo específico");
  });

  it("never leaks raw axios text for non-backend errors", () => {
    expect(getSunatProfileErrorMessage(new Error("Request failed with status code 500"))).toBe(
      "Ocurrió un error. Intenta de nuevo en unos momentos.",
    );
  });
});

describe("getSunatProfileFieldErrors", () => {
  it("returns one message per field of a 400 SUNAT_PROFILE_INVALID", () => {
    const error = backendError({
      code: "SUNAT_PROFILE_INVALID",
      message: "El usuario SOL es obligatorio",
      errors: [
        { field: "solUser", message: "El usuario SOL es obligatorio" },
        { field: "ubigeo", message: "El ubigeo debe tener 6 dígitos" },
        { field: "unknownField", message: "ignored" },
      ],
    });

    expect(getSunatProfileFieldErrors(error)).toEqual([
      { field: "solUser", message: "El usuario SOL es obligatorio" },
      { field: "ubigeo", message: "El ubigeo debe tener 6 dígitos" },
    ]);
    expect(getSunatProfileErrorMessage(error)).toBe("El usuario SOL es obligatorio");
  });

  it.each([
    ["CERTIFICATE_PASSWORD_INVALID", "certificatePassword"],
    ["CERTIFICATE_INVALID", "certificate"],
    ["CERTIFICATE_EXPIRED", "certificate"],
    ["CERTIFICATE_NOT_YET_VALID", "certificate"],
    ["CERTIFICATE_RUC_MISMATCH", "certificate"],
    ["SOL_CREDENTIALS_INVALID", "solPassword"],
  ])("puts %s on the %s field", (code, field) => {
    const [fieldError] = getSunatProfileFieldErrors(
      backendError({ code, message: "Mensaje de ms-sunat" }, 422),
    );

    expect(fieldError?.field).toBe(field);
  });

  it("keeps ms-sunat's own text for date and RUC specific errors", () => {
    const message =
      "El certificado es del RUC 20111111111, no del RUC 20123456789. Sube el certificado de este RUC.";

    expect(
      getSunatProfileFieldErrors(backendError({ code: "CERTIFICATE_RUC_MISMATCH", message }, 422)),
    ).toEqual([{ field: "certificate", message }]);
  });

  it("is empty for errors that aren't about a field", () => {
    expect(getSunatProfileFieldErrors(backendError({ code: "RUC_LIMIT_REACHED" }, 409))).toEqual(
      [],
    );
    expect(getSunatProfileFieldErrors(new Error("boom"))).toEqual([]);
  });
});
