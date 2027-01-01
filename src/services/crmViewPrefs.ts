import axiosAuth from "@/lib/axiosAuth";
import { API } from "@/lib/api";

/** CRM v19 (5.2 y 5.3): vista elegida por la persona. `view` null = nunca eligió. */
export interface ViewPrefs {
  view: "focus" | "full" | null;
  detail: boolean;
}

const URL = () => `${API.crm}/crm/view-prefs/me`;

export async function getViewPrefs(): Promise<ViewPrefs | null> {
  const data = (await axiosAuth.get<ViewPrefs>(URL())).data;
  return data && typeof data === "object" ? data : null;
}

export async function saveViewPrefs(patch: Partial<ViewPrefs>): Promise<void> {
  await axiosAuth.put(URL(), patch);
}
