import bcrypt from "bcryptjs";
import { call, repo } from "../config/repo.js";
import { requireAdmin } from "../middleware/auth.js";
import { logActivity } from "../services/activityLog.js";
import { textValue, resolvePhone } from "../services/validators.js";

export const registerUserRoutes = (app) => {
  app.get("/api/users", requireAdmin, async (req, res) => {
    res.json(await call(repo.listUsers));
  });

  /** D-07: devolver teléfono desencriptado */
  app.get("/api/users/:id", requireAdmin, async (req, res) => {
    const user = await call(repo.getUserById, req.params.id);
    if (!user) {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }
    res.json({
      id: user.id,
      nombre: user.nombre,
      email: user.email,
      telefono: user.telefono || "",
      rolId: user.rol_id || user.rolId || null,
      sucursalId: user.sucursal_id || user.sucursalId || null,
      activo: user.activo,
      placa: user.placa || null,
      vehiculo: user.vehiculo || null
    });
  });

  /** D-05: email duplicado → 409 */
  app.post("/api/users", requireAdmin, async (req, res) => {
    const { nombre, email, rolId, sucursalId, password } = req.body || {};
    if (
      !textValue(nombre) ||
      !textValue(email) ||
      !textValue(password) ||
      !rolId ||
      !sucursalId
    ) {
      return res.status(400).json({
        error:
          "nombre, email, telefonoPais, telefonoNumero, contraseña, rolId y sucursalId son requeridos"
      });
    }
    if (rolId && !(await call(repo.getRoleById, rolId))) {
      return res.status(400).json({ error: "Rol inválido" });
    }
    if (sucursalId && !(await call(repo.getBranchById, sucursalId))) {
      return res.status(400).json({ error: "Sucursal inválida" });
    }
    const existingEmail = await call(repo.getUserByEmail, email);
    if (existingEmail) {
      return res.status(409).json({ error: "El email ya está registrado" });
    }
    const phone = resolvePhone(req.body || {});
    if (!phone.ok) return res.status(400).json({ error: phone.error });
    const passwordHash = await bcrypt.hash(password, 10);
    try {
      const user = await call(repo.createUser, {
        ...req.body,
        nombre: textValue(nombre),
        email: textValue(email),
        telefono: phone.e164,
        passwordHash
      });
      res.status(201).json(user);
    } catch (err) {
      if (String(err.message || "").toLowerCase().includes("unique")) {
        return res.status(409).json({ error: "El email ya está registrado" });
      }
      throw err;
    }
  });

  app.put("/api/users/:id", requireAdmin, async (req, res) => {
    const { id } = req.params;
    const { nombre, email, rolId, sucursalId, activo, password } = req.body;
    const existing = await call(repo.getUserById, id);
    if (!existing) {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }
    if (rolId && !(await call(repo.getRoleById, rolId))) {
      return res.status(400).json({ error: "Rol inválido" });
    }
    if (sucursalId && !(await call(repo.getBranchById, sucursalId))) {
      return res.status(400).json({ error: "Sucursal inválida" });
    }
    if (!textValue(nombre) || !textValue(email) || !rolId || !sucursalId) {
      return res.status(400).json({
        error:
          "nombre, email, telefonoPais, telefonoNumero, rolId y sucursalId son requeridos"
      });
    }
    if (textValue(email).toLowerCase() !== String(existing.email || "").toLowerCase()) {
      const clash = await call(repo.getUserByEmail, email);
      if (clash && String(clash.id) !== String(id)) {
        return res.status(409).json({ error: "El email ya está registrado" });
      }
    }
    const phone = resolvePhone(req.body || {});
    if (!phone.ok) return res.status(400).json({ error: phone.error });
    const passwordHash = password ? await bcrypt.hash(password, 10) : null;
    const { placa, vehiculo } = req.body || {};
    const updated = await call(repo.updateUser, id, {
      nombre: textValue(nombre),
      email: textValue(email),
      telefono: phone.e164,
      rolId,
      sucursalId,
      activo,
      passwordHash,
      placa: placa !== undefined ? placa || null : undefined,
      vehiculo: vehiculo !== undefined ? vehiculo || null : undefined
    });
    if (!updated) {
      return res.status(400).json({ error: "No se pudo actualizar" });
    }
    res.json(updated);
  });

  /** D-06: no eliminar usuario con paquetes asignados */
  app.delete("/api/users/:id", requireAdmin, async (req, res) => {
    const userToDelete = await call(repo.getUserById, req.params.id);
    if (!userToDelete) {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }
    if (repo.countPackagesByUser) {
      const linked = await call(repo.countPackagesByUser, req.params.id);
      if (linked > 0) {
        return res.status(409).json({
          error:
            "No se puede eliminar: el usuario tiene paquetes asignados como operador o repartidor"
        });
      }
    }
    try {
      const removed = await call(repo.deleteUser, req.params.id);
      if (!removed) {
        return res.status(404).json({ error: "Usuario no encontrado" });
      }
      logActivity(
        req.authUser.id,
        req.authUser.nombre,
        "delete",
        "usuario",
        `Eliminó usuario: ${userToDelete?.nombre || req.params.id}`
      );
      res.json({ ok: true });
    } catch (err) {
      if (
        String(err.code) === "23503" ||
        String(err.message || "").toLowerCase().includes("foreign key")
      ) {
        return res.status(409).json({
          error:
            "No se puede eliminar: el usuario tiene paquetes asignados como operador o repartidor"
        });
      }
      throw err;
    }
  });
};
