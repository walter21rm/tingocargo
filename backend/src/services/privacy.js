/**
 * Enmascarado de datos personales para seguimiento público (S22, OB-02).
 */

const maskName = (nombre) => {
  const parts = String(nombre || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "";
  if (parts.length === 1) return `${parts[0].slice(0, 1)}***`;
  return `${parts[0]} ${parts[parts.length - 1].slice(0, 1)}.`;
};

const maskPhone = (telefono) => {
  const digits = String(telefono || "").replace(/\D/g, "");
  if (digits.length < 4) return "";
  return `****${digits.slice(-4)}`;
};

const maskDoc = (documento) => {
  const digits = String(documento || "").replace(/\D/g, "");
  if (digits.length < 4) return "****";
  return `****${digits.slice(-4)}`;
};

const maskAddress = (direccion) => {
  const text = String(direccion || "").trim();
  if (!text) return "";
  if (text.length <= 12) return "***";
  return `${text.slice(0, 8)}…`;
};

/**
 * Devuelve una vista pública segura del tracking (sin PII completa).
 */
export const toPublicTracking = (tracking) => {
  if (!tracking) return null;
  const historial = Array.isArray(tracking.historial)
    ? tracking.historial.map((item) => ({
        estado: item.estado,
        fechaHora: item.fechaHora,
        observacion: item.observacion || undefined
        // sin usuarioNombre / usuarioId en vista pública
      }))
    : [];

  return {
    id: tracking.id,
    codigoSeguimiento: tracking.codigoSeguimiento,
    estadoActual: tracking.estadoActual,
    descripcion: tracking.descripcion || "",
    destinoTexto: maskAddress(tracking.destinoTexto || tracking.reprogramacionDireccion),
    reprogramacionFecha: tracking.reprogramacionFecha || null,
    reprogramacionHoraInicio: tracking.reprogramacionHoraInicio || null,
    reprogramacionHoraFin: tracking.reprogramacionHoraFin || null,
    reprogramacionDireccion: tracking.reprogramacionDireccion
      ? maskAddress(tracking.reprogramacionDireccion)
      : null,
    historial,
    destinatario: tracking.destinatario
      ? {
          nombre: maskName(tracking.destinatario.nombre),
          documento: maskDoc(tracking.destinatario.documento),
          telefono: maskPhone(tracking.destinatario.telefono)
          // sin email ni dirección completa
        }
      : null,
    remitente: tracking.remitente
      ? {
          nombre: maskName(tracking.remitente.nombre || tracking.remitente.razonSocial)
        }
      : null,
    sucursalOrigen: tracking.sucursalOrigen
      ? { nombre: tracking.sucursalOrigen.nombre }
      : null,
    sucursalDestino: tracking.sucursalDestino
      ? { nombre: tracking.sucursalDestino.nombre }
      : null
    // sin operador / repartidor PII
  };
};
