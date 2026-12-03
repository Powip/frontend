import type { User } from "@/interfaces/IUser";

const HEADERS = [
  "Nombre",
  "Apellido",
  "Correo",
  "Documento",
  "Teléfono",
  "Distrito",
  "Provincia",
  "Rol",
  "Estado",
  "Último acceso",
];

/** Escapa una celda y neutraliza fórmulas de hoja de cálculo (=, +, -, @). */
function cell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function formatLastAccess(value?: string | null): string {
  if (!value) return "Nunca";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Nunca";
  return new Intl.DateTimeFormat("es-PE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Lima",
  }).format(date);
}

export function buildUsersCsv(users: User[], roleLabel: (user: User) => string): string {
  const rows = users.map((user) =>
    [
      user.name,
      user.surname,
      user.email,
      user.identityDocument,
      user.phoneNumber,
      user.district,
      user.province,
      roleLabel(user),
      user.status ? "Activo" : "Inactivo",
      formatLastAccess(user.lastSignInAt),
    ]
      .map(cell)
      .join(","),
  );
  return `\uFEFF${[HEADERS.map(cell).join(","), ...rows].join("\r\n")}`;
}

export function downloadCsv(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
