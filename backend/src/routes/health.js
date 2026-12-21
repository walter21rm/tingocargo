import { availabilityReport, recordAvailability } from "../availability.js";
import { call, repo } from "../config/repo.js";
import {
  TARIFA_PESO_LIMITE,
  TARIFA_PRECIO,
  ESTADOS_PAQUETE,
  PREFIJO_SEGUIMIENTO,
  METODOS_PAGO,
  ZONA_HORARIA,
  IDLE_MINUTES,
  param,
  useDb
} from "../config/index.js";
import { getMpConfig } from "../mercadopago.js";
import { requireAdmin } from "../middleware/auth.js";
import { sessionCount } from "../services/sessions.js";

export const registerHealthRoutes = (app) => {
  app.get("/api/health", async (req, res) => {
    recordAvailability(true);
    const body = await call(repo.getHealth);
    res.json({ ...body, disponibilidad: availabilityReport() });
  });

  app.post("/api/health/ping", (req, res) => {
    recordAvailability(true);
    res.json({ ok: true, disponibilidad: availabilityReport() });
  });

  app.get("/api/config/public", (req, res) => {
    res.json({
      tarifas: {
        precioEstandarSoles: TARIFA_PRECIO,
        pesoLimiteKg: TARIFA_PESO_LIMITE,
        moneda: param.tarifas?.moneda || "soles"
      },
      paquetes: {
        estados: ESTADOS_PAQUETE,
        prefijoSeguimiento: PREFIJO_SEGUIMIENTO,
        metodosPago: METODOS_PAGO
      },
      telefonos: param.telefonos || {
        paisPorDefecto: "PE",
        paises: []
      },
      zonaHoraria: ZONA_HORARIA,
      sesion: { inactividadMinutos: IDLE_MINUTES },
      pagos: {
        mercadopagoEnabled: getMpConfig().enabled,
        testMode: getMpConfig().testMode,
        publicKey: getMpConfig().publicKey
      }
    });
  });

  app.get("/api/health/detailed", requireAdmin, async (req, res) => {
    const checks = {
      server: true,
      database: false,
      activeTokens: sessionCount(),
      uptime: Math.floor(process.uptime()),
      memoryMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024)
    };
    try {
      if (useDb) {
        await call(repo.listRoles);
        checks.database = true;
      } else {
        checks.database = true;
      }
    } catch {
      checks.database = false;
    }
    const status = checks.database ? "healthy" : "degraded";
    res.json({ status, ...checks });
  });
};
