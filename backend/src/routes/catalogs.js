import { call, repo } from "../config/repo.js";
import { ROLES, isStaff, requireAdmin } from "../middleware/auth.js";
import { textValue, resolvePhone } from "../services/validators.js";
import { listActivity } from "../services/activityLog.js";

export const registerCatalogRoutes = (app) => {
  /** GET clientes — solo staff (cliente usa /api/client/recipients) */
  app.get("/api/clients", async (req, res) => {
    if (!isStaff(req.authUser?.roleName)) {
      return res.status(403).json({ error: "No autorizado" });
    }
    res.json(await call(repo.listClients));
  });

  /** POST clientes — Admin/Operador; D-08: DNI duplicado → 409 */
  app.post("/api/clients", async (req, res) => {
    if (!isStaff(req.authUser?.roleName)) {
      return res.status(403).json({ error: "No autorizado" });
    }
    const { tipo, nombre, documento, email, direccion } = req.body || {};
    if (
      !textValue(tipo) ||
      !textValue(nombre) ||
      !textValue(documento) ||
      !textValue(email) ||
      !textValue(direccion)
    ) {
      return res.status(400).json({
        error:
          "tipo, nombre, documento, telefonoPais, telefonoNumero, email y direccion son requeridos"
      });
    }
    const phone = resolvePhone(req.body || {});
    if (!phone.ok) return res.status(400).json({ error: phone.error });
    if (repo.getClientByDocumento) {
      const dup = await call(repo.getClientByDocumento, documento);
      if (dup) {
        return res
          .status(409)
          .json({ error: "Ya existe un cliente con ese documento" });
      }
    }
    const client = await call(repo.createClient, {
      tipo: textValue(tipo),
      nombre: textValue(nombre),
      documento: textValue(documento),
      telefono: phone.e164,
      email: textValue(email),
      direccion: textValue(direccion)
    });
    res.status(201).json(client);
  });

  app.get("/api/operators/phone", async (req, res) => {
    if (!isStaff(req.authUser?.roleName) && req.authUser?.roleName !== ROLES.REPARTIDOR) {
      return res.status(403).json({ error: "No autorizado" });
    }
    if (!repo.getOperatorPhone) {
      return res.json({ telefono: "" });
    }
    const telefono = await call(repo.getOperatorPhone);
    res.json({ telefono: telefono || "" });
  });

  app.get("/api/operators", async (req, res) => {
    if (!isStaff(req.authUser?.roleName)) {
      return res.status(403).json({ error: "No autorizado" });
    }
    if (!repo.listOperators) return res.json([]);
    res.json(await call(repo.listOperators));
  });

  app.get("/api/couriers", async (req, res) => {
    if (!isStaff(req.authUser?.roleName)) {
      return res.status(403).json({ error: "No autorizado" });
    }
    if (!repo.listCouriers) return res.json([]);
    res.json(await call(repo.listCouriers));
  });

  app.get("/api/couriers/me/packages", async (req, res) => {
    if (req.authUser?.roleName !== ROLES.REPARTIDOR) {
      return res.status(403).json({ error: "No autorizado" });
    }
    if (!repo.listPackagesByCourier) return res.json([]);
    res.json(await call(repo.listPackagesByCourier, req.authUser.id));
  });

  app.get("/api/activity-log", requireAdmin, async (req, res) => {
    res.json(await listActivity(req.query.limit));
  });

  app.get("/api/roles", async (req, res) => {
    if (req.authUser?.roleName !== ROLES.ADMIN) {
      return res.status(403).json({ error: "No autorizado" });
    }
    res.json(await call(repo.listRoles));
  });

  app.get("/api/branches", async (req, res) => {
    if (!isStaff(req.authUser?.roleName)) {
      return res.status(403).json({ error: "No autorizado" });
    }
    res.json(await call(repo.listBranches));
  });

  app.post("/api/branches", async (req, res) => {
    if (req.authUser?.roleName !== ROLES.ADMIN) {
      return res.status(403).json({ error: "Solo administrador" });
    }
    const { nombre, direccion } = req.body;
    if (!textValue(nombre) || !textValue(direccion)) {
      return res.status(400).json({ error: "nombre y direccion son requeridos" });
    }
    const branch = await call(repo.createBranch, {
      nombre: textValue(nombre),
      direccion: textValue(direccion)
    });
    res.status(201).json(branch);
  });

  app.get("/api/statuses", async (req, res) => {
    if (
      !isStaff(req.authUser?.roleName) &&
      req.authUser?.roleName !== ROLES.REPARTIDOR
    ) {
      return res.status(403).json({ error: "No autorizado" });
    }
    res.json(await call(repo.listStatuses));
  });

  app.get("/api/distributors", async (req, res) => {
    if (!isStaff(req.authUser?.roleName)) {
      return res.status(403).json({ error: "No autorizado" });
    }
    res.json(await call(repo.listDistributors));
  });

  app.post("/api/distributors", async (req, res) => {
    if (req.authUser?.roleName !== ROLES.ADMIN) {
      return res.status(403).json({ error: "Solo administrador" });
    }
    const { nombre, razonSocial, direccion } = req.body || {};
    if (!textValue(nombre) || !textValue(razonSocial) || !textValue(direccion)) {
      return res.status(400).json({
        error:
          "nombre, razonSocial, telefonoPais, telefonoNumero y direccion son requeridos"
      });
    }
    const phone = resolvePhone(req.body || {});
    if (!phone.ok) return res.status(400).json({ error: phone.error });
    const distributor = await call(repo.createDistributor, {
      nombre: textValue(nombre),
      razonSocial: textValue(razonSocial),
      telefono: phone.e164,
      direccion: textValue(direccion)
    });
    res.status(201).json(distributor);
  });
};
