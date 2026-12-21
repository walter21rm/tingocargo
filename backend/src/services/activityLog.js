/** Registro de actividad en memoria (+ persistencia opcional del repo) */
import { call, repo } from "../config/repo.js";

const activityLog = [];
export const MAX_LOG_ENTRIES = 500;

export const logActivity = (userId, userName, action, resource, detail = "") => {
  if (activityLog.length >= MAX_LOG_ENTRIES) activityLog.shift();
  const entry = {
    id: activityLog.length + 1,
    fecha: new Date().toISOString(),
    userId,
    userName,
    action,
    resource,
    detail
  };
  activityLog.push(entry);
  if (repo.appendAudit) {
    Promise.resolve(repo.appendAudit(entry)).catch((err) => {
      console.error("No se pudo guardar la auditoría:", err.message);
    });
  }
};

export const getRecentActivity = (limit = 50) =>
  activityLog.slice(-limit).reverse();

export const listActivity = async (limit = 50) => {
  const capped = Math.min(parseInt(limit, 10) || 50, MAX_LOG_ENTRIES);
  if (repo.listAudit) {
    return call(repo.listAudit, capped);
  }
  return getRecentActivity(capped);
};
