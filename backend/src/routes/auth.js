import crypto from "crypto";
import bcrypt from "bcryptjs";
import { call, repo } from "../config/repo.js";
import { adminUser, adminPass } from "../config/index.js";
import { logActivity } from "../services/activityLog.js";
import {
  checkLoginThrottle,
  clearLoginAttempts,
  recordFailedLogin,
  LOGIN_BLOCK_MINUTES
} from "../services/loginThrottle.js";
import { saveSession, sanitizeUser } from "../services/sessions.js";
import { ensureRoles } from "../services/seed.js";
import { resolvePhone, textValue } from "../services/validators.js";

export const registerAuthRoutes = (app) => {
  app.post("/api/auth/login", (req, res) => {
    const { usuario, password } = req.body || {};
    if (!usuario || !password) {
      return res.status(400).json({ error: "Usuario y contraseña requeridos" });
    }
    const throttleKey = (usuario || "").toLowerCase();
    const throttle = checkLoginThrottle(throttleKey);
    if (throttle.blocked) {
      logActivity(
        "system",
        "Sistema",
        "login_blocked",
        "auth",
        `Cuenta bloqueada: ${usuario} (${throttle.minutesLeft} min restantes)`
      );
      return res.status(429).json({
        error: `Demasiados intentos. Cuenta bloqueada por ${throttle.minutesLeft} minutos.`
      });
    }
    if (usuario === adminUser && password === adminPass) {
      clearLoginAttempts(throttleKey);
      const token = crypto.randomUUID();
      const userData = {
        id: "admin-env",
        nombre: "Administrador Sistema",
        email: adminUser,
        rolId: null,
        roleName: "Administrador",
        sucursalId: null,
        activo: true
      };
      saveSession(token, userData);
      logActivity(
        "admin-env",
        "Administrador Sistema",
        "login",
        "auth",
        "Inicio de sesión exitoso"
      );
      return res.json({ token, user: userData });
    }
    return call(repo.getUserByEmail, usuario)
      .then(async (user) => {
        if (!user || user.activo === false) {
          throw new Error("Credenciales inválidas");
        }
        const ok = await bcrypt.compare(
          password,
          user.password_hash || user.passwordHash || ""
        );
        if (!ok) {
          throw new Error("Credenciales inválidas");
        }
        clearLoginAttempts(throttleKey);
        const roleId = user.rol_id || user.rolId;
        const role = roleId ? await call(repo.getRoleById, roleId) : null;
        const roleName = role?.nombre || null;
        const token = crypto.randomUUID();
        saveSession(token, sanitizeUser(user, roleName));
        logActivity(
          user.id,
          user.nombre,
          "login",
          "auth",
          `Inicio de sesión exitoso (${roleName})`
        );
        return res.json({ token, user: sanitizeUser(user, roleName) });
      })
      .catch(() => {
        recordFailedLogin(throttleKey);
        const remaining = checkLoginThrottle(throttleKey).remaining;
        logActivity(
          "system",
          "Sistema",
          "login_failed",
          "auth",
          `Intento fallido: ${usuario} (${remaining} intentos restantes)`
        );
        return res.status(401).json({
          error:
            remaining > 0
              ? `Credenciales inválidas. ${remaining} intentos restantes.`
              : `Demasiados intentos. Cuenta bloqueada por ${LOGIN_BLOCK_MINUTES} minutos.`
        });
      });
  });

  /**
   * Registro de cliente (D-05: email 409; D-10: vincula cliente existente por documento).
   */
  app.post("/api/auth/register", async (req, res) => {
    const {
      nombre,
      email,
      password,
      tipo,
      documento,
      direccion
    } = req.body || {};
    if (!textValue(nombre) || !textValue(email) || !textValue(password)) {
      return res
        .status(400)
        .json({ error: "nombre, email y contraseña son requeridos" });
    }
    if (!textValue(documento) || !textValue(direccion)) {
      return res
        .status(400)
        .json({ error: "documento y direccion son requeridos" });
    }
    if (password.length < 6) {
      return res
        .status(400)
        .json({ error: "La contraseña debe tener al menos 6 caracteres" });
    }
    const phone = resolvePhone(req.body || {});
    if (!phone.ok) return res.status(400).json({ error: phone.error });
    const existing = await call(repo.getUserByEmail, email);
    if (existing) {
      return res.status(409).json({ error: "El email ya está registrado" });
    }
    await ensureRoles();
    const roles = await call(repo.listRoles);
    const clientRole = roles.find((r) => r.nombre === "Cliente");
    if (!clientRole) {
      return res.status(500).json({ error: "Rol Cliente no disponible" });
    }
    let cliente;
    const existingClient = repo.getClientByDocumento
      ? await call(repo.getClientByDocumento, documento)
      : null;
    if (existingClient) {
      // D-10: no crear cliente duplicado; vincular el existente
      if (repo.listUsers) {
        const users = await call(repo.listUsers);
        const alreadyLinked = users.find(
          (u) =>
            String(u.clienteId || u.cliente_id) === String(existingClient.id)
        );
        if (alreadyLinked) {
          return res.status(409).json({
            error: "Ya existe una cuenta vinculada a este documento"
          });
        }
      }
      cliente = {
        id: existingClient.id,
        tipo: existingClient.tipo,
        nombre: existingClient.nombre,
        documento: existingClient.documento,
        telefono: existingClient.telefono,
        email: existingClient.email,
        direccion: existingClient.direccion
      };
      if (repo.updateClient) {
        await call(repo.updateClient, existingClient.id, {
          nombre: textValue(nombre),
          telefono: phone.e164,
          email: textValue(email),
          direccion: textValue(direccion)
        });
      }
    } else {
      cliente = await call(repo.createClient, {
        tipo: textValue(tipo) || "persona",
        nombre: textValue(nombre),
        documento: textValue(documento),
        telefono: phone.e164,
        email: textValue(email),
        direccion: textValue(direccion)
      });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await call(repo.createUser, {
      nombre: textValue(nombre),
      email: textValue(email),
      telefono: phone.e164,
      rolId: clientRole.id,
      sucursalId: null,
      clienteId: cliente.id,
      activo: true,
      passwordHash
    });
    const token = crypto.randomUUID();
    saveSession(
      token,
      sanitizeUser({ ...user, clienteId: cliente.id }, "Cliente")
    );
    res.status(201).json({
      token,
      user: {
        ...sanitizeUser({ ...user, clienteId: cliente.id }, "Cliente"),
        clienteId: cliente.id
      }
    });
  });
};
