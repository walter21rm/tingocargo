import bcrypt from "bcryptjs";
import { call, repo } from "../config/repo.js";
import {
  seedAdminEmail,
  seedAdminName,
  seedAdminPass
} from "../config/index.js";

export const ensureRoles = async () => {
  if (!repo.listRoles || !repo.createRole) return;
  const required = ["Administrador", "Operador logístico", "Repartidor", "Cliente"];
  const roles = await call(repo.listRoles);
  const existing = new Set(roles.map((role) => role.nombre));
  for (const name of required) {
    if (!existing.has(name)) {
      await call(repo.createRole, name);
    }
  }
};

export const ensureAdminUser = async () => {
  try {
    if (!repo.getUserByEmail || !repo.createUser || !repo.listRoles) return;
    await ensureRoles();
    const existing = await call(repo.getUserByEmail, seedAdminEmail);
    if (existing) return;
    let roles = await call(repo.listRoles);
    let adminRole =
      roles.find((role) => role.nombre === "Administrador") || roles[0];
    if (!adminRole && repo.createRole) {
      try {
        await call(repo.createRole, "Administrador");
        roles = await call(repo.listRoles);
        adminRole =
          roles.find((role) => role.nombre === "Administrador") || roles[0];
      } catch (err) {
        console.error("No se pudo crear el rol Administrador:", err.message);
      }
    }
    const passwordHash = await bcrypt.hash(seedAdminPass, 10);
    await call(repo.createUser, {
      nombre: seedAdminName,
      email: seedAdminEmail,
      rolId: adminRole?.id,
      sucursalId: null,
      activo: true,
      passwordHash
    });
  } catch (err) {
    console.error("No se pudo crear el admin inicial:", err.message);
  }
};
