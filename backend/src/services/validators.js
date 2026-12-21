/**
 * Validadores de negocio compartidos (teléfono, estados, reprogramación, peso).
 */

export const PHONE_RULES = {
  PE: { name: "Peru", dialCode: "51", digits: 9 },
  CL: { name: "Chile", dialCode: "56", digits: 9 },
  CO: { name: "Colombia", dialCode: "57", digits: 10 },
  EC: { name: "Ecuador", dialCode: "593", digits: 9 },
  MX: { name: "Mexico", dialCode: "52", digits: 10 },
  US: { name: "Estados Unidos", dialCode: "1", digits: 10 },
  BO: { name: "Bolivia", dialCode: "591", digits: 8 },
  AR: { name: "Argentina", dialCode: "54", digits: 10 },
  BR: { name: "Brasil", dialCode: "55", digits: 11 }
};

export const textValue = (value) => String(value || "").trim();

/** Transiciones de estado permitidas (D-01) */
export const ALLOWED_STATUS_TRANSITIONS = {
  "En Almacén": ["En Tránsito"],
  "En Tránsito": ["Entregado", "Intento fallido"],
  "Intento fallido": ["En Tránsito"],
  Entregado: []
};

export const isValidStatusTransition = (from, to) => {
  if (!from || !to) return false;
  if (from === to) return false;
  const allowed = ALLOWED_STATUS_TRANSITIONS[from];
  if (!allowed) return false;
  return allowed.includes(to);
};

export const resolvePhone = (payload) => {
  const countryIso = textValue(payload.telefonoPais).toUpperCase();
  const source = textValue(payload.telefonoNumero || payload.telefono);
  if (!countryIso || !source) {
    return { ok: false, error: "telefonoPais y telefonoNumero son requeridos" };
  }
  const rule = PHONE_RULES[countryIso];
  if (!rule) {
    return { ok: false, error: "Pais de telefono no soportado" };
  }
  const digitsOnly = source.replace(/\D/g, "");
  const local =
    digitsOnly.startsWith(rule.dialCode) &&
    digitsOnly.length === rule.dialCode.length + rule.digits
      ? digitsOnly.slice(rule.dialCode.length)
      : digitsOnly;
  if (local.length !== rule.digits) {
    return {
      ok: false,
      error: `El telefono para ${rule.name} debe tener ${rule.digits} digitos`
    };
  }
  return {
    ok: true,
    countryIso,
    local,
    e164: `+${rule.dialCode}${local}`
  };
};

export const normalizeDniData = (rawData, dni) => {
  const data = rawData || {};
  const nombres = textValue(data.nombres || data.name || data.first_name);
  const apellidoPaterno = textValue(
    data.apellidoPaterno ||
      data.apellido_paterno ||
      data.father_last_name ||
      data.first_last_name
  );
  const apellidoMaterno = textValue(
    data.apellidoMaterno ||
      data.apellido_materno ||
      data.mother_last_name ||
      data.second_last_name
  );
  const nombreCompleto = textValue(
    data.nombreCompleto ||
      data.nombre_completo ||
      data.full_name ||
      [nombres, apellidoPaterno, apellidoMaterno].filter(Boolean).join(" ")
  );
  return {
    dni,
    nombres,
    apellidoPaterno,
    apellidoMaterno,
    nombreCompleto
  };
};

/** Valida peso > 0 (S15, S16) */
export const validatePeso = (pesoKg) => {
  const peso = parseFloat(pesoKg);
  if (Number.isNaN(peso) || peso <= 0) {
    return { ok: false, error: "El peso debe ser mayor a 0", peso: 0 };
  }
  return { ok: true, peso };
};

/**
 * Valida fecha/horas de reprogramación (D-13).
 * Rechaza fechas pasadas y horaFin <= horaInicio.
 * Normaliza fecha a YYYY-MM-DD (D-14).
 */
export const validateReprogramacion = ({ fecha, horaInicio, horaFin }, zonaHoraria = "America/Lima") => {
  if (!fecha || !horaInicio || !horaFin) {
    return { ok: false, error: "fecha, horaInicio y horaFin son requeridos" };
  }
  const fechaOnly = toDateOnly(fecha);
  if (!fechaOnly) {
    return { ok: false, error: "fecha inválida; use formato YYYY-MM-DD" };
  }
  if (!/^\d{2}:\d{2}$/.test(String(horaInicio)) || !/^\d{2}:\d{2}$/.test(String(horaFin))) {
    return { ok: false, error: "horaInicio y horaFin deben tener formato HH:mm" };
  }
  if (String(horaFin) <= String(horaInicio)) {
    return { ok: false, error: "horaFin debe ser posterior a horaInicio" };
  }
  const today = todayInZone(zonaHoraria);
  if (fechaOnly < today) {
    return { ok: false, error: "La fecha de reprogramación no puede ser pasada" };
  }
  return { ok: true, fecha: fechaOnly, horaInicio: String(horaInicio), horaFin: String(horaFin) };
};

export const toDateOnly = (value) => {
  if (!value) return "";
  const raw = String(value).trim();
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) {
    const [y, m, d] = match[1].split("-").map(Number);
    const probe = new Date(Date.UTC(y, m - 1, d));
    if (
      probe.getUTCFullYear() !== y ||
      probe.getUTCMonth() !== m - 1 ||
      probe.getUTCDate() !== d
    ) {
      return "";
    }
    return match[1];
  }
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
};

export const todayInZone = (zonaHoraria) => {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: zonaHoraria,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
};

export const formatDate = (value, zonaHoraria = "America/Lima") => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("es-PE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: zonaHoraria,
    hour12: true
  }).format(date);
};

export const escapeCsv = (value) => {
  if (value === null || value === undefined) return "";
  const str = String(value);
  return `"${str.replace(/"/g, '""')}"`;
};

export const normalizeDoc = (d) => String(d || "").replace(/\D/g, "");
