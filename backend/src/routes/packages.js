import { call, repo } from "../config/repo.js";
import { TARIFA_PESO_LIMITE, TARIFA_PRECIO, ZONA_HORARIA } from "../config/index.js";
import { ROLES, isStaff } from "../middleware/auth.js";
import { logActivity } from "../services/activityLog.js";
import {
  textValue,
  validatePeso,
  isValidStatusTransition,
  validateReprogramacion
} from "../services/validators.js";

export const registerPackageRoutes = (app) => {
  app.get("/api/packages", async (req, res) => {
    const { status, limit, offset } = req.query;
    const role = req.authUser?.roleName;
    if (role === ROLES.REPARTIDOR && repo.listPackagesByCourier) {
      return res.json(await call(repo.listPackagesByCourier, req.authUser.id));
    }
    if (role === ROLES.CLIENTE && req.authUser?.clienteId && repo.listPackagesByClient) {
      return res.json(await call(repo.listPackagesByClient, req.authUser.clienteId));
    }
    if (!isStaff(role)) {
      return res.status(403).json({ error: "No autorizado" });
    }
    res.json(await call(repo.listPackages, status, { limit, offset }));
  });

  app.get("/api/packages/expanded", async (req, res) => {
    const { status } = req.query;
    const role = req.authUser?.roleName;
    if (role === ROLES.REPARTIDOR && repo.listPackagesByCourier) {
      return res.json(await call(repo.listPackagesByCourier, req.authUser.id));
    }
    if (role === ROLES.CLIENTE && req.authUser?.clienteId && repo.listPackagesByClient) {
      return res.json(await call(repo.listPackagesByClient, req.authUser.clienteId));
    }
    if (!isStaff(role)) {
      return res.status(403).json({ error: "No autorizado" });
    }
    res.json(await call(repo.listPackagesDetailed, status));
  });

  app.get("/api/packages/:id", async (req, res) => {
    const pkg = await call(repo.getPackageDetailsById, req.params.id);
    if (!pkg) {
      return res.status(404).json({ error: "Paquete no encontrado" });
    }
    if (
      req.authUser?.roleName === ROLES.REPARTIDOR &&
      String(pkg.repartidor?.id) !== String(req.authUser.id)
    ) {
      return res.status(403).json({ error: "No autorizado" });
    }
    if (req.authUser?.roleName === ROLES.CLIENTE) {
      const isRemitente =
        String(pkg.remitenteClienteId) === String(req.authUser.clienteId);
      const isDestinatario =
        String(pkg.destinatarioId) === String(req.authUser.clienteId);
      if (!isRemitente && !isDestinatario) {
        return res.status(403).json({ error: "No autorizado" });
      }
    }
    res.json(pkg);
  });

  app.patch("/api/packages/:id/precio", async (req, res) => {
    const roleName = req.authUser?.roleName;
    if (!isStaff(roleName)) {
      return res
        .status(403)
        .json({ error: "Solo operador o admin pueden asignar precio" });
    }
    const { precioEnvio } = req.body || {};
    const precio = parseFloat(precioEnvio);
    if (Number.isNaN(precio) || precio < 0) {
      return res
        .status(400)
        .json({ error: "precioEnvio debe ser un número válido >= 0" });
    }
    const pkg = await call(repo.getPackageById, req.params.id);
    if (!pkg) return res.status(404).json({ error: "Paquete no encontrado" });
    if (!repo.updatePackagePrecio) {
      return res.status(501).json({ error: "Actualización de precio no disponible" });
    }
    const updated = await call(repo.updatePackagePrecio, req.params.id, precio);
    res.json(updated);
  });

  /** D-09: Operador no puede desasignar/alterar operador de paquetes ajenos */
  app.patch("/api/packages/:id/operador", async (req, res) => {
    const roleName = req.authUser?.roleName;
    if (!isStaff(roleName)) {
      return res.status(403).json({ error: "Solo administrador o operador" });
    }
    const { operadorId } = req.body || {};
    const pkg = await call(repo.getPackageById, req.params.id);
    if (!pkg) return res.status(404).json({ error: "Paquete no encontrado" });
    if (roleName === ROLES.OPERADOR) {
      const currentOperadorId = pkg.operadorId || pkg.operador_id;
      if (
        currentOperadorId &&
        String(currentOperadorId) !== String(req.authUser.id)
      ) {
        return res.status(403).json({
          error: "No puedes modificar el operador de un paquete ajeno"
        });
      }
      if (operadorId && String(operadorId) !== String(req.authUser.id)) {
        return res
          .status(403)
          .json({ error: "Solo puedes asignarte a ti mismo" });
      }
    }
    if (operadorId) {
      const operador = await call(repo.getUserById, operadorId);
      if (!operador) return res.status(400).json({ error: "Operador inválido" });
      const role = await call(
        repo.getRoleById,
        operador.rol_id || operador.rolId
      );
      if (role?.nombre !== ROLES.OPERADOR) {
        return res
          .status(400)
          .json({ error: "El usuario debe ser operador logístico" });
      }
    }
    if (!repo.updatePackageOperador) {
      return res.status(501).json({ error: "No disponible" });
    }
    const updated = await call(
      repo.updatePackageOperador,
      req.params.id,
      operadorId || null
    );
    res.json(updated);
  });

  app.patch("/api/packages/:id/repartidor", async (req, res) => {
    const roleName = req.authUser?.roleName;
    if (!isStaff(roleName)) {
      return res.status(403).json({
        error: "Solo administrador o operador pueden asignar repartidor"
      });
    }
    const { repartidorId } = req.body || {};
    const pkg = await call(repo.getPackageById, req.params.id);
    if (!pkg) return res.status(404).json({ error: "Paquete no encontrado" });
    if (roleName === ROLES.OPERADOR) {
      const currentOperadorId = pkg.operadorId || pkg.operador_id;
      if (String(currentOperadorId) !== String(req.authUser.id)) {
        return res.status(403).json({
          error:
            "Solo puedes asignar repartidor a paquetes donde eres el operador"
        });
      }
    }
    if (repartidorId) {
      const repartidor = await call(repo.getUserById, repartidorId);
      if (!repartidor) {
        return res.status(400).json({ error: "Repartidor inválido" });
      }
      const role = await call(
        repo.getRoleById,
        repartidor.rol_id || repartidor.rolId
      );
      if (role?.nombre !== ROLES.REPARTIDOR) {
        return res
          .status(400)
          .json({ error: "El usuario debe ser repartidor" });
      }
    }
    if (!repo.updatePackageRepartidor) {
      return res.status(501).json({ error: "No disponible" });
    }
    const updated = await call(
      repo.updatePackageRepartidor,
      req.params.id,
      repartidorId || null
    );
    res.json(updated);
  });

  /** D-03: Solo Admin/Operador; S15/S16: peso > 0 */
  app.post("/api/packages", async (req, res) => {
    if (!isStaff(req.authUser?.roleName)) {
      return res.status(403).json({ error: "No autorizado" });
    }
    const {
      tipoEnvio,
      remitenteId,
      remitenteClienteId,
      destinatarioId,
      sucursalOrigenId,
      sucursalDestinoId,
      destinoTexto,
      descripcion,
      operadorId,
      repartidorId,
      pesoKg,
      quienPaga
    } = req.body;
    const shippingType = textValue(tipoEnvio || "distribuidora_cliente");
    if (!["distribuidora_cliente", "cliente_cliente"].includes(shippingType)) {
      return res.status(400).json({ error: "tipoEnvio invalido" });
    }
    let operadorFinal = operadorId || null;
    if (!operadorFinal && req.authUser?.roleName === ROLES.OPERADOR) {
      operadorFinal = req.authUser.id;
    }
    if (
      !destinatarioId ||
      !sucursalOrigenId ||
      !sucursalDestinoId ||
      !textValue(destinoTexto) ||
      !textValue(descripcion) ||
      !operadorFinal ||
      !repartidorId
    ) {
      return res.status(400).json({
        error:
          "destinatarioId, sucursalOrigenId, sucursalDestinoId, destinoTexto, descripcion, operadorId y repartidorId son requeridos"
      });
    }
    if (shippingType === "distribuidora_cliente" && !remitenteId) {
      return res.status(400).json({ error: "remitenteId es requerido" });
    }
    if (shippingType === "cliente_cliente" && !remitenteClienteId) {
      return res.status(400).json({ error: "remitenteClienteId es requerido" });
    }
    const remitente =
      shippingType === "cliente_cliente"
        ? await call(repo.getClientById, remitenteClienteId)
        : await call(repo.getDistributorById, remitenteId);
    const destinatario = await call(repo.getClientById, destinatarioId);
    if (!remitente || !destinatario) {
      return res.status(400).json({ error: "Remitente o cliente invalido" });
    }
    if (
      shippingType === "cliente_cliente" &&
      String(remitenteClienteId) === String(destinatarioId)
    ) {
      return res.status(400).json({
        error: "Remitente y destinatario no pueden ser el mismo cliente"
      });
    }
    const origen = await call(repo.getBranchById, sucursalOrigenId);
    const destinoSucursal = await call(repo.getBranchById, sucursalDestinoId);
    if (!origen || !destinoSucursal) {
      return res.status(400).json({ error: "Sucursal inválida" });
    }
    if (operadorFinal) {
      const operador = await call(repo.getUserById, operadorFinal);
      if (!operador) {
        return res.status(400).json({ error: "Operador inválido" });
      }
      const role = await call(
        repo.getRoleById,
        operador.rol_id || operador.rolId
      );
      if (role?.nombre !== ROLES.OPERADOR) {
        return res.status(400).json({ error: "Operador inválido" });
      }
    }
    if (repartidorId) {
      const repartidor = await call(repo.getUserById, repartidorId);
      if (!repartidor) {
        return res.status(400).json({ error: "Repartidor inválido" });
      }
      const role = await call(
        repo.getRoleById,
        repartidor.rol_id || repartidor.rolId
      );
      if (role?.nombre !== ROLES.REPARTIDOR) {
        return res.status(400).json({ error: "Repartidor inválido" });
      }
    }
    const pesoCheck = validatePeso(pesoKg);
    if (!pesoCheck.ok) {
      return res.status(400).json({ error: pesoCheck.error });
    }
    const peso = pesoCheck.peso;
    const precioEnvio =
      peso <= TARIFA_PESO_LIMITE
        ? TARIFA_PRECIO
        : parseFloat(req.body.precioEnvio) || 0;
    const pkg = await call(repo.createPackage, {
      ...req.body,
      tipoEnvio: shippingType,
      remitenteId: shippingType === "distribuidora_cliente" ? remitenteId : null,
      remitenteClienteId:
        shippingType === "cliente_cliente" ? remitenteClienteId : null,
      operadorId: operadorFinal,
      destinoTexto: textValue(destinoTexto),
      descripcion: textValue(descripcion),
      pesoKg: peso,
      precioEnvio,
      quienPaga: quienPaga === "destinatario" ? "destinatario" : "remitente",
      pagado: false,
      sucursalDestinoId,
      actorId: req.authUser?.id,
      actorNombre: req.authUser?.nombre
    });
    logActivity(
      req.authUser.id,
      req.authUser.nombre,
      "create",
      "paquete",
      `Nuevo paquete: ${pkg.codigoSeguimiento}`
    );
    res.status(201).json(pkg);
  });

  /**
   * D-01: transiciones válidas; D-02: cliente no cambia estados ajenos / en general no cambia.
   */
  app.patch("/api/packages/:id/status", async (req, res) => {
    const { id } = req.params;
    const { estado, observacion } = req.body;
    const roleName = req.authUser?.roleName;
    const statuses = await call(repo.listStatuses);
    if (!estado || !statuses.includes(estado)) {
      return res.status(400).json({ error: "Estado inválido" });
    }
    const existing = await call(repo.getPackageById, id);
    if (!existing) {
      return res.status(404).json({ error: "Paquete no encontrado" });
    }

    if (roleName === ROLES.CLIENTE) {
      return res.status(403).json({ error: "No autorizado" });
    }

    if (roleName === ROLES.REPARTIDOR) {
      const repartidorId = existing.repartidor_id || existing.repartidorId;
      if (String(repartidorId) !== String(req.authUser.id)) {
        return res.status(403).json({ error: "No autorizado" });
      }
      if (estado !== "Entregado" && estado !== "Intento fallido") {
        return res.status(403).json({ error: "Acción no permitida" });
      }
    } else if (!isStaff(roleName)) {
      return res.status(403).json({ error: "No autorizado" });
    }

    const current =
      existing.estadoActual || existing.estado_actual || "";
    if (!isValidStatusTransition(current, estado)) {
      return res.status(409).json({
        error: `Transición no permitida: ${current} → ${estado}`
      });
    }

    const actor = { id: req.authUser?.id, nombre: req.authUser?.nombre };
    const pkg = await call(
      repo.updatePackageStatus,
      id,
      estado,
      observacion,
      actor
    );
    logActivity(
      req.authUser.id,
      req.authUser.nombre,
      "status_change",
      "paquete",
      `${pkg.codigoSeguimiento || id}: ${estado}${observacion ? " — " + observacion : ""}`
    );
    res.json(pkg);
  });

  /** D-13: rechaza fechas pasadas / horas invertidas; D-14: normaliza fecha */
  app.patch("/api/packages/:id/reprogramar", async (req, res) => {
    const { id } = req.params;
    const { fecha, horaInicio, horaFin, direccion } = req.body || {};
    const validated = validateReprogramacion(
      { fecha, horaInicio, horaFin },
      ZONA_HORARIA
    );
    if (!validated.ok) {
      return res.status(400).json({ error: validated.error });
    }
    const existing = await call(repo.getPackageById, id);
    if (!existing) {
      return res.status(404).json({ error: "Paquete no encontrado" });
    }
    if (
      existing.estado_actual !== "Intento fallido" &&
      existing.estadoActual !== "Intento fallido"
    ) {
      return res.status(400).json({
        error: "Solo se puede reprogramar un paquete con estado Intento fallido"
      });
    }
    if (req.authUser?.roleName === ROLES.REPARTIDOR) {
      const repartidorId = existing.repartidor_id || existing.repartidorId;
      if (String(repartidorId) !== String(req.authUser.id)) {
        return res.status(403).json({ error: "No autorizado" });
      }
    } else if (
      req.authUser?.roleName !== ROLES.ADMIN &&
      req.authUser?.roleName !== ROLES.OPERADOR &&
      req.authUser?.roleName !== undefined
    ) {
      // authenticated non-staff non-courier
      if (req.authUser?.roleName === ROLES.CLIENTE) {
        return res.status(403).json({ error: "No autorizado" });
      }
    }
    if (!repo.updatePackageReprogramar) {
      return res.status(501).json({ error: "Reprogramación no disponible" });
    }
    const pkg = await call(repo.updatePackageReprogramar, id, {
      fecha: validated.fecha,
      horaInicio: validated.horaInicio,
      horaFin: validated.horaFin,
      direccion: direccion || null,
      actorId: req.authUser?.id,
      actorNombre: req.authUser?.nombre
    });
    res.json(pkg);
  });
};
