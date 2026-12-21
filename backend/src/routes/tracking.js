import { call, repo } from "../config/repo.js";
import { ZONA_HORARIA, dniApiUrl, dniApiToken } from "../config/index.js";
import { toPublicTracking } from "../services/privacy.js";
import {
  textValue,
  normalizeDniData,
  validateReprogramacion
} from "../services/validators.js";

export const registerTrackingRoutes = (app) => {
  app.post("/api/tracking/:code/reprogramar", async (req, res) => {
    const { code } = req.params;
    const { fecha, horaInicio, horaFin, direccion } = req.body || {};
    const validated = validateReprogramacion(
      { fecha, horaInicio, horaFin },
      ZONA_HORARIA
    );
    if (!validated.ok) {
      return res.status(400).json({ error: validated.error });
    }
    const tracking = await call(repo.getTrackingByCode, code);
    if (!tracking) {
      return res.status(404).json({ error: "Código no encontrado" });
    }
    if (tracking.estadoActual !== "Intento fallido") {
      return res.status(400).json({
        error: "Solo se puede reprogramar un paquete con estado Intento fallido"
      });
    }
    if (!repo.updatePackageReprogramar) {
      return res.status(501).json({ error: "Reprogramación no disponible" });
    }
    await call(repo.updatePackageReprogramar, tracking.id, {
      fecha: validated.fecha,
      horaInicio: validated.horaInicio,
      horaFin: validated.horaFin,
      direccion: direccion || null
    });
    const updated = await call(repo.getTrackingByCode, code);
    res.json(toPublicTracking(updated));
  });

  /** S22 / OB-02: seguimiento público sin PII completa */
  app.get("/api/tracking/:code", async (req, res) => {
    const tracking = await call(repo.getTrackingByCode, req.params.code);
    if (!tracking) {
      return res.status(404).json({ error: "Código no encontrado" });
    }
    res.json(toPublicTracking(tracking));
  });

  app.get("/api/dni/:dni", async (req, res) => {
    const dni = textValue(req.params.dni).replace(/\D/g, "");
    if (!/^\d{8}$/.test(dni)) {
      return res
        .status(400)
        .json({ error: "DNI invalido. Debe tener 8 digitos" });
    }
    if (!dniApiToken) {
      return res.status(503).json({
        error:
          "Consulta DNI no configurada. Define DNI_API_TOKEN en backend/.env"
      });
    }
    try {
      const response = await fetch(
        `${dniApiUrl}?numero=${encodeURIComponent(dni)}`,
        {
          headers: {
            Authorization: `Bearer ${dniApiToken}`,
            Accept: "application/json"
          }
        }
      );
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        return res.status(502).json({
          error: data?.message || data?.error || "No se pudo consultar el DNI"
        });
      }
      const normalized = normalizeDniData(data, dni);
      if (!normalized.nombreCompleto) {
        return res
          .status(404)
          .json({ error: "No se encontraron datos para el DNI consultado" });
      }
      return res.json(normalized);
    } catch (err) {
      return res
        .status(500)
        .json({ error: err.message || "Error consultando API de DNI" });
    }
  });
};
