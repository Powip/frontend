import { API_URLS } from "@/config/apiConfig";
import axiosAuth from "@/lib/axiosAuth";

const API_URL = API_URLS.productos;

// El servidor responde la URL como texto: se devuelve sin parsear.
export const uploadImage = async (file: File): Promise<string> => {
  const formData = new FormData();
  formData.append("file", file, file.name);

  try {
    const res = await axiosAuth.post<string>(`${API_URL}/cloudinary/uploadImage`, formData, {
      responseType: "text",
      transformResponse: [(data) => data],
    });
    return res.data;
  } catch (error) {
    const response = (error as { response?: { status?: number; data?: unknown } })?.response;
    const body = response?.data;
    if (typeof body !== "string" || !body) throw error;
    let message = body;
    try {
      message = JSON.parse(body).message ?? body;
    } catch {}
    throw Object.assign(new Error(message), { status: response?.status });
  }
};

/**
 * Texto simple para la persona cuando falla la subida de una foto.
 * No muestra el mensaje crudo del servidor (suele venir en inglés o con detalles técnicos).
 */
export const uploadErrorText = (error: unknown): string => {
  const status = (error as { status?: number; response?: { status?: number } } | null)?.status
    ?? (error as { response?: { status?: number } } | null)?.response?.status;
  if (!status) return "No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.";
  if (status === 413) return "La foto pesa demasiado. Prueba con una más liviana.";
  if (status === 400 || status === 415 || status === 422) return "No se pudo leer el archivo como foto. Prueba con otra imagen (JPG, PNG o WebP).";
  if (status === 401 || status === 403) return "Tu sesión no tiene permiso para subir fotos. Vuelve a entrar e inténtalo otra vez.";
  return "No pudimos guardar la foto ahora. Inténtalo de nuevo en unos minutos.";
};
