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
    const body = (error as { response?: { data?: unknown } })?.response?.data;
    if (typeof body !== "string" || !body) throw error;
    let message = body;
    try {
      message = JSON.parse(body).message ?? body;
    } catch {}
    throw new Error(message);
  }
};
