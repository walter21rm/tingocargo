/**
 * Carga de configuración centralizada (config.json + variables de entorno).
 */
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { readFileSync } from "fs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const configPath = path.resolve(__dirname, "../../../config.json");
let cfg;
try {
  cfg = JSON.parse(readFileSync(configPath, "utf-8"));
} catch {
  console.warn("config.json no encontrado, usando valores por defecto");
  cfg = { configuracion: {}, parametrizacion: {} };
}

export const conf = cfg.configuracion || {};
export const param = cfg.parametrizacion || {};

export const port = process.env.PORT || conf.servidor?.puerto || 4000;

export const useDb =
  process.env.USE_DB !== undefined
    ? process.env.USE_DB === "true"
    : (conf.baseDatos?.usar ?? false);

if (useDb && !process.env.DATABASE_URL && !conf.baseDatos?.url) {
  console.error("DATABASE_URL no está configurado en backend/.env ni en config.json");
  process.exit(1);
}
if (useDb && !process.env.DATABASE_URL && conf.baseDatos?.url) {
  process.env.DATABASE_URL = conf.baseDatos.url;
}

export const adminUser = process.env.ADMIN_USER || conf.auth?.adminUser || "admin";
export const adminPass = process.env.ADMIN_PASS || conf.auth?.adminPass || "admin123";
export const seedAdminName = process.env.ADMIN_SEED_NAME || conf.auth?.seedNombre || "Walter";
export const seedAdminEmail =
  process.env.ADMIN_SEED_EMAIL || conf.auth?.seedEmail || "admin@example.com";
export const seedAdminPass = process.env.ADMIN_SEED_PASS || conf.auth?.seedPassword || "changeme";
export const dniApiUrl =
  process.env.DNI_API_URL || conf.api?.dniUrl || "https://api.decolecta.com/v1/reniec/dni";
export const dniApiToken = process.env.DNI_API_TOKEN || conf.api?.dniToken || "";

export const TARIFA_PRECIO = param.tarifas?.precioEstandarSoles ?? 10;
export const TARIFA_PESO_LIMITE = param.tarifas?.pesoLimiteKg ?? 2;
export const METODOS_PAGO = param.paquetes?.metodosPago || ["tarjeta", "yape", "efectivo"];
export const PREFIJO_SEGUIMIENTO = param.paquetes?.prefijoSeguimiento || "TM-";
export const ESTADOS_PAQUETE =
  param.paquetes?.estados || ["En Almacén", "En Tránsito", "Entregado", "Intento fallido"];
export const ZONA_HORARIA = conf.servidor?.zonaHoraria || "America/Lima";
export const FRONTEND_PUBLIC_URL =
  process.env.FRONTEND_URL || "https://tingocargo-web.onrender.com";
export const BACKEND_PUBLIC_URL =
  process.env.BACKEND_URL || process.env.RENDER_EXTERNAL_URL || "";
export const IDLE_MINUTES = Number(
  process.env.INACTIVIDAD_MINUTOS || conf.auth?.inactividadMinutos || 30
);
