/**
 * Middlewares de autenticación y autorización por rol.
 */
import { readSession } from "../services/sessions.js";

export const ROLES = {
  ADMIN: "Administrador",
  OPERADOR: "Operador logístico",
  REPARTIDOR: "Repartidor",
  CLIENTE: "Cliente"
};

export const requireAdmin = (req, res, next) => {
  if (req.authUser?.roleName !== ROLES.ADMIN) {
    return res.status(403).json({ error: "Solo administrador" });
  }
  return next();
};

export const requireRoles = (...roles) => (req, res, next) => {
  if (!roles.includes(req.authUser?.roleName)) {
    return res.status(403).json({ error: "No autorizado" });
  }
  return next();
};

export const isStaff = (roleName) =>
  roleName === ROLES.ADMIN || roleName === ROLES.OPERADOR;

export const isPublicRoute = (req) => {
  if (!req.path.startsWith("/api")) return true;
  if (req.path === "/api/health" || req.path === "/api/health/ping") return true;
  if (req.path === "/api/config/public") return true;
  if (req.path === "/api/auth/login") return true;
  if (req.path === "/api/auth/register") return true;
  if (req.path.startsWith("/api/tracking/")) return true;
  if (/^\/api\/dni\/\d+$/.test(req.path)) return true;
  if (req.path === "/api/pagos/mercadopago/webhook") return true;
  return false;
};

export const authMiddleware = (req, res, next) => {
  if (isPublicRoute(req)) return next();
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const sessionUser = token ? readSession(token) : null;
  if (!sessionUser) {
    return res.status(401).json({ error: "No autorizado" });
  }
  req.authUser = sessionUser;
  return next();
};

export const securityHeaders = (req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  if (process.env.NODE_ENV === "production") {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains"
    );
    if (req.headers["x-forwarded-proto"] === "http") {
      return res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
    }
  }
  next();
};
