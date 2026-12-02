/**
 * Utilidades de formato para mostrar los datos en la vista.
 * Funciones puras: se pueden usar en servidor o cliente.
 */

/** "2026-11-20" -> "20/11/2026". Si no es una fecha ISO, la devuelve igual. */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

/** Zona horaria del departamento (Cancún · Riviera Maya). */
const TIME_ZONE = "America/Cancun";

/** Fecha actual en Cancún como "YYYY-MM-DD" (no depende de la zona del servidor). */
export function todayISO(): string {
  // en-CA formatea como YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date());
}

/**
 * Indica si un texto es una fecha ISO "YYYY-MM-DD" real (2026-02-30 no lo es)
 * con un año razonable. Descarta los valores intermedios de un <input
 * type="date"> mientras se escribe el año (0002, 0020, 0202...).
 */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return y >= 1900 && y <= 2999 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Meses abreviados en español. */
export const MONTHS_SHORT = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

/** Meses completos en español. */
export const MONTHS_LONG = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

/** "2025-01" -> "Ene 25". */
export function monthLabel(yearMonth: string): string {
  const [y, m] = yearMonth.split("-");
  return `${MONTHS_SHORT[Number(m) - 1] ?? m} ${y.slice(-2)}`;
}

/** "2026-11-20" -> "20 nov 2026". */
export function formatDateMedium(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${Number(d)} ${(MONTHS_SHORT[Number(m) - 1] ?? m).toLowerCase()} ${y}`;
}

/** 1234.5 -> "1,234.5" (formato es-MX). */
export function formatNumber(value: number): string {
  return value.toLocaleString("es-MX");
}

/** Iniciales de un nombre: "Rosa Elena Chi Balam" -> "RC". */
export function initials(fullName: string): string {
  const parts = fullName.split(" ").filter(Boolean);
  return `${parts[0]?.[0] ?? ""}${parts[2]?.[0] ?? parts[1]?.[0] ?? ""}`.toUpperCase();
}
