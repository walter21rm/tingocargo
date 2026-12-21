/**
 * Utilidades de fecha compartidas (evita "Invalid Date" con ISO / DATE de PG).
 */

export const toDateOnly = (value) => {
  if (!value) return "";
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  const raw = String(value).trim();
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
};

export const formatDateOnly = (value, locale = "es-PE") => {
  const day = toDateOnly(value);
  if (!day) return "";
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y, m - 1, d, 12, 0, 0);
  if (Number.isNaN(date.getTime())) return day;
  return date.toLocaleDateString(locale, {
    day: "2-digit",
    month: "long",
    year: "numeric"
  });
};

export const normalizeDate = (value) => {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const raw = String(value).trim();
  if (!raw) return null;
  // DATE-only → mediodía local para evitar desfase UTC
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split("-").map(Number);
    return new Date(y, m - 1, d, 12, 0, 0);
  }
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const formatDateTime = (value, locale = "es-PE") => {
  const date = normalizeDate(value);
  if (!date) return "";
  return date.toLocaleString(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
};

/** Alias usado por Timeline y páginas */
export const formatDate = formatDateTime;
