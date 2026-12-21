/** Sesiones en memoria con caducidad por inactividad */
import { IDLE_MINUTES } from "../config/index.js";

const authTokens = new Map();
let sessionIdleMs = IDLE_MINUTES * 60 * 1000;

export const setSessionIdleMs = (ms) => {
  sessionIdleMs = ms;
};

export const saveSession = (token, user) => {
  authTokens.set(token, { user, lastSeen: Date.now() });
};

export const readSession = (token) => {
  const session = authTokens.get(token);
  if (!session) return null;
  if (Date.now() - session.lastSeen > sessionIdleMs) {
    authTokens.delete(token);
    return null;
  }
  session.lastSeen = Date.now();
  return session.user;
};

export const sessionCount = () => authTokens.size;

export const sanitizeUser = (user, roleName) => ({
  id: user.id,
  nombre: user.nombre,
  email: user.email,
  rolId: user.rol_id || user.rolId || null,
  roleName: roleName || null,
  sucursalId: user.sucursal_id || user.sucursalId || null,
  clienteId: user.cliente_id || user.clienteId || null,
  activo: user.activo
});
