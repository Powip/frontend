export interface Role {
  id: string;
  name: string;
  description?: string;
}

export interface User {
  id: string;
  identityDocument: string;
  name: string;
  surname: string;
  email: string;
  address?: string;
  department?: string;
  /** Departamento tal como lo devuelve ms-auth. */
  city?: string;
  province?: string;
  district?: string;
  phoneNumber?: string;
  status: boolean;
  lastSignInAt?: string | null;
  role: Role | null;
}
