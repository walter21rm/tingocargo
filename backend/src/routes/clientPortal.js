import { call, repo } from "../config/repo.js";
import { TARIFA_PESO_LIMITE, TARIFA_PRECIO } from "../config/index.js";
import { ROLES } from "../middleware/auth.js";
import { textValue, validatePeso, resolvePhone } from "../services/validators.js";
import { logActivity } from "../services/activityLog.js";

const requireCliente = (req, res) => {
  if (req.authUser?.roleName !== ROLES.CLIENTE || !req.authUser?.clienteId) {
    res.status(403).json({ error: "Solo clientes registrados" });
    return false;
  }
  return true;
};

export const registerClientPortalRoutes = (app) => {
  app.get("/api/client/me/packages", async (req, res) => {
    if (!requireCliente(req, res)) return;
    if (!repo.listPackagesByClient) return res.json([]);
    res.json(await call(repo.listPackagesByClient, req.authUser.clienteId));
  });

  /** Sucursales para el portal (evita listar /api/branches como cliente) */
  app.get("/api/client/branches", async (req, res) => {
    if (!requireCliente(req, res)) return;
    res.json(await call(repo.listBranches));
  });

  /** Destinatarios disponibles para el portal */
  app.get("/api/client/recipients", async (req, res) => {
    if (!requireCliente(req, res)) return;
    const clients = await call(repo.listClients);
    // Excluye al propio cliente remitente
    res.json(
      clients.filter((c) => String(c.id) !== String(req.authUser.clienteId))
    );
  });

  /** D-11: Cliente puede agregar destinatarios desde el portal */
  app.post("/api/client/recipients", async (req, res) => {
    if (!requireCliente(req, res)) return;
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
        return res.status(409).json({ error: "Ya existe un cliente con ese documento" });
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

  app.post("/api/client/packages", async (req, res) => {
    if (!requireCliente(req, res)) return;
    const {
      destinatarioId,
      sucursalOrigenId,
      sucursalDestinoId,
      destinoTexto,
      descripcion,
      pesoKg,
      quienPaga
    } = req.body || {};
    if (
      !destinatarioId ||
      !sucursalOrigenId ||
      !sucursalDestinoId ||
      !textValue(destinoTexto) ||
      !textValue(descripcion)
    ) {
      return res.status(400).json({
        error:
          "destinatarioId, sucursalOrigenId, sucursalDestinoId, destinoTexto y descripcion son requeridos"
      });
    }
    const pesoCheck = validatePeso(pesoKg);
    if (!pesoCheck.ok) return res.status(400).json({ error: pesoCheck.error });
    const origenCliente = await call(repo.getBranchById, sucursalOrigenId);
    const destinoCliente = await call(repo.getBranchById, sucursalDestinoId);
    if (!origenCliente || !destinoCliente) {
      return res.status(400).json({ error: "Sucursal inválida" });
    }
    if (String(destinatarioId) === String(req.authUser.clienteId)) {
      return res
        .status(400)
        .json({ error: "El destinatario debe ser diferente al remitente" });
    }
    const precioEnvio =
      pesoCheck.peso <= TARIFA_PESO_LIMITE ? TARIFA_PRECIO : 0;
    const pkg = await call(repo.createPackage, {
      tipoEnvio: "cliente_cliente",
      remitenteClienteId: req.authUser.clienteId,
      destinatarioId,
      sucursalOrigenId,
      sucursalDestinoId,
      destinoTexto: textValue(destinoTexto),
      actorId: req.authUser?.id,
      actorNombre: req.authUser?.nombre,
      descripcion: textValue(descripcion),
      pesoKg: pesoCheck.peso,
      precioEnvio,
      quienPaga: quienPaga === "destinatario" ? "destinatario" : "remitente",
      pagado: false,
      operadorId: null,
      repartidorId: null
    });
    res.status(201).json(pkg);
  });

  /**
   * D-12: Efectivo del portal → pendiente de cobro (no Pagado).
   */
  app.patch("/api/client/packages/:id/pagar", async (req, res) => {
    if (!requireCliente(req, res)) return;
    const pkg = await call(repo.getPackageById, req.params.id);
    if (!pkg) return res.status(404).json({ error: "Paquete no encontrado" });
    const isRemitente =
      String(pkg.remitenteClienteId) === String(req.authUser.clienteId);
    const isDestinatario =
      String(pkg.destinatarioId) === String(req.authUser.clienteId);
    if (pkg.quienPaga === "remitente" && !isRemitente) {
      return res
        .status(403)
        .json({ error: "Solo el remitente puede pagar este paquete" });
    }
    if (pkg.quienPaga === "destinatario" && !isDestinatario) {
      return res.status(403).json({
        error: "Solo el destinatario puede pagar este paquete al recibir"
      });
    }
    if (!isRemitente && !isDestinatario) {
      return res.status(403).json({ error: "No autorizado" });
    }
    if (pkg.pagado) {
      return res.status(400).json({ error: "El paquete ya está pagado" });
    }
    if (
      pkg.pesoKg > TARIFA_PESO_LIMITE &&
      (!pkg.precioEnvio || pkg.precioEnvio <= 0)
    ) {
      return res.status(400).json({
        error: `El operador debe asignar el precio antes de pagar (paquete > ${TARIFA_PESO_LIMITE} kg)`
      });
    }
    const { metodoPago } = req.body || {};
    if (metodoPago === "tarjeta" || metodoPago === "yape") {
      return res.status(400).json({
        error: "El pago con tarjeta o Yape debe completarse con Mercado Pago"
      });
    }
    if (!repo.markPackagePendienteCobro && !repo.markPackagePagado) {
      return res.status(501).json({ error: "Pago no disponible" });
    }
    const updated = repo.markPackagePendienteCobro
      ? await call(repo.markPackagePendienteCobro, req.params.id, "efectivo")
      : await call(repo.markPackagePagado, req.params.id, "efectivo");
    logActivity(
      req.authUser.id,
      req.authUser.nombre,
      "payment_pending",
      "paquete",
      `Efectivo pendiente de cobro: ${updated.codigoSeguimiento || req.params.id}`
    );
    res.json(updated);
  });
};
