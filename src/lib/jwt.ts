import { jwtDecode } from "jwt-decode";

export interface DecodedToken {
  role: string;
  id: string;
  email: string;
  companyId?: string;
  permissions?: string[];
  name?: string;
  surname?: string;
  /** Superadmin de la plataforma (FEAT-37 T3-1): solo lo pone ms-auth, y siempre en true. */
  platformAdmin?: unknown;
  exp: number;
  iat: number;
}

export const decodeToken = (token: string): DecodedToken | null => {
  try {
    return jwtDecode(token);
  } catch {
    return null;
  }
};

export const isExpired = (exp: number) => {
  const now = Math.floor(Date.now() / 1000);
  return exp < now;
};
