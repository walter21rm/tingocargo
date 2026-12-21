/**
 * ============================================================
 * SERVIDOR PRINCIPAL — TingoCargo (orquestador modular)
 * ============================================================
 * Arranca Express, monta middlewares y registra rutas por dominio.
 * Almacenamiento: USE_DB=true → storageDb.js; si no → storage.js.
 * ============================================================
 */

import express from "express";
import cors from "cors";
import { port, useDb, ZONA_HORARIA } from "./config/index.js";
import { repo, call } from "./config/repo.js";
import { authMiddleware, securityHeaders } from "./middleware/auth.js";
import { setSessionIdleMs } from "./services/sessions.js";
import { logActivity } from "./services/activityLog.js";
import { ensureAdminUser } from "./services/seed.js";
import { availabilityReport, recordAvailability } from "./availability.js";
import { runBackup } from "./backup.js";

import { registerHealthRoutes } from "./routes/health.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerClientPortalRoutes } from "./routes/clientPortal.js";
import { registerPaymentRoutes } from "./routes/payments.js";
import { registerPackageRoutes } from "./routes/packages.js";
import { registerTrackingRoutes } from "./routes/tracking.js";
import { registerCatalogRoutes } from "./routes/catalogs.js";
import { registerUserRoutes } from "./routes/users.js";
import { registerReportRoutes } from "./routes/reports.js";

const app = express();

app.set("trust proxy", 1);
app.use(cors());
app.use(express.json());
app.use(securityHeaders);
app.use(authMiddleware);

registerHealthRoutes(app);
registerAuthRoutes(app);
registerClientPortalRoutes(app);
registerPaymentRoutes(app);
registerPackageRoutes(app);
registerTrackingRoutes(app);
registerCatalogRoutes(app);
registerUserRoutes(app);
registerReportRoutes(app);

app.use((err, req, res, _next) => {
  console.error("Error no controlado:", err);
  logActivity(
    "system",
    "Sistema",
    "error",
    "server",
    `Error: ${err.message || "desconocido"}`
  );
  res.status(500).json({
    error: "Error interno del servidor. Intente nuevamente."
  });
});

const startServer = async () => {
  if (useDb && repo.ensureComplianceSchema) {
    try {
      await repo.ensureComplianceSchema();
    } catch (err) {
      console.error("No se pudo preparar el esquema:", err.message);
    }
  }
  recordAvailability(true);
  const beat = setInterval(() => recordAvailability(true), 4 * 60 * 1000);
  beat.unref?.();
  let lastBackupDay = "";
  const backupBeat = setInterval(async () => {
    if (!useDb || !process.env.DATABASE_URL) return;
    const hour = new Intl.DateTimeFormat("en-US", {
      timeZone: ZONA_HORARIA,
      hour: "2-digit",
      hourCycle: "h23"
    }).format(new Date());
    const day = new Intl.DateTimeFormat("en-CA", {
      timeZone: ZONA_HORARIA,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date());
    if (hour !== "03" || lastBackupDay === day) return;
    lastBackupDay = day;
    try {
      const result = await runBackup(process.env.DATABASE_URL);
      console.log("Respaldo diario escrito", result.file);
    } catch (err) {
      console.error("No se pudo crear el respaldo diario:", err.message);
      lastBackupDay = "";
    }
  }, 60 * 60 * 1000);
  backupBeat.unref?.();
  app.listen(port, "0.0.0.0", () => {
    console.log(`API logística en http://0.0.0.0:${port}`);
    ensureAdminUser();
  });
};

process.on("unhandledRejection", (err) => {
  console.error("Promesa no controlada:", err);
});

if (process.env.NODE_ENV !== "test") {
  startServer();
}

export { app, startServer, setSessionIdleMs, availabilityReport, call };
