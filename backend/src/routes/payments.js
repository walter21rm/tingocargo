import { call, repo } from "../config/repo.js";
import {
  TARIFA_PESO_LIMITE,
  FRONTEND_PUBLIC_URL,
  BACKEND_PUBLIC_URL
} from "../config/index.js";
import { ROLES } from "../middleware/auth.js";
import { logActivity } from "../services/activityLog.js";
import {
  createMpPreference,
  createMpCharge,
  getMpConfig,
  getMpPayment,
  parseExternalReference,
  paymentStatusMessage
} from "../mercadopago.js";

const denyIfNotPayable = (req, pkg) => {
  if (!pkg) return { status: 404, error: "Paquete no encontrado" };
  if (pkg.pagado) return { status: 400, error: "El paquete ya está pagado" };
  if (
    pkg.pesoKg > TARIFA_PESO_LIMITE &&
    (!pkg.precioEnvio || pkg.precioEnvio <= 0)
  ) {
    return { status: 400, error: "El operador debe asignar el precio primero" };
  }
  const roleName = req.authUser?.roleName;
  if (roleName === ROLES.CLIENTE) {
    const isRemitente =
      String(pkg.remitenteClienteId) === String(req.authUser.clienteId);
    const isDestinatario =
      String(pkg.destinatarioId) === String(req.authUser.clienteId);
    if (pkg.quienPaga === "remitente" && !isRemitente) {
      return { status: 403, error: "Solo el remitente puede pagar este paquete" };
    }
    if (pkg.quienPaga === "destinatario" && !isDestinatario) {
      return {
        status: 403,
        error: "Solo el destinatario puede pagar este paquete"
      };
    }
    if (!isRemitente && !isDestinatario) {
      return { status: 403, error: "No autorizado" };
    }
    return null;
  }
  if (roleName === ROLES.REPARTIDOR) {
    const repartidorId = pkg.repartidorId || pkg.repartidor_id;
    if (String(repartidorId) !== String(req.authUser.id)) {
      return {
        status: 403,
        error: "Solo el repartidor asignado puede registrar el pago"
      };
    }
    return null;
  }
  if (roleName === ROLES.ADMIN || roleName === ROLES.OPERADOR) {
    return null;
  }
  return { status: 403, error: "No autorizado" };
};

const applyApprovedMpPayment = async (payment) => {
  if (!payment || payment.status !== "approved") {
    return { ok: false, status: payment?.status || "unknown" };
  }
  const parsed = parseExternalReference(payment.external_reference);
  if (!parsed) return { ok: false, status: "sin_referencia" };
  const pkg = await call(repo.getPackageById, parsed.packageId);
  if (!pkg) return { ok: false, status: "paquete_no_encontrado" };
  if (pkg.pagado) return { ok: true, already: true, pkg };
  const updated = await call(
    repo.markPackagePagado,
    parsed.packageId,
    parsed.metodoPago
  );
  logActivity(
    "mercadopago",
    "Mercado Pago",
    "payment",
    "paquete",
    `Pago MP: ${updated.codigoSeguimiento} — ${parsed.metodoPago} — S/${updated.precioEnvio || 0} — ${payment.id}`
  );
  return { ok: true, pkg: updated, paymentId: payment.id };
};

export const registerPaymentRoutes = (app) => {
  app.patch("/api/packages/:id/registrar-pago-destino", async (req, res) => {
    const roleName = req.authUser?.roleName;
    if (
      roleName !== ROLES.REPARTIDOR &&
      roleName !== ROLES.OPERADOR &&
      roleName !== ROLES.ADMIN
    ) {
      return res.status(403).json({ error: "No autorizado" });
    }
    const pkg = await call(repo.getPackageById, req.params.id);
    if (!pkg) return res.status(404).json({ error: "Paquete no encontrado" });
    if (roleName === ROLES.REPARTIDOR) {
      const repartidorId = pkg.repartidorId || pkg.repartidor_id;
      if (String(repartidorId) !== String(req.authUser.id)) {
        return res.status(403).json({
          error: "Solo el repartidor asignado puede registrar el pago"
        });
      }
    }
    if (pkg.pagado) {
      return res.status(400).json({ error: "El paquete ya está pagado" });
    }
    if (
      pkg.pesoKg > TARIFA_PESO_LIMITE &&
      (!pkg.precioEnvio || pkg.precioEnvio <= 0)
    ) {
      return res
        .status(400)
        .json({ error: "El operador debe asignar el precio primero" });
    }
    if (!repo.markPackagePagado) {
      return res.status(501).json({ error: "Pago no disponible" });
    }
    const { metodoPago } = req.body || {};
    if (metodoPago === "tarjeta" || metodoPago === "yape") {
      return res.status(400).json({
        error: "El pago con tarjeta o Yape debe completarse con Mercado Pago"
      });
    }
    // Staff confirma cobro en efectivo → Pagado
    const updated = await call(repo.markPackagePagado, req.params.id, "efectivo");
    logActivity(
      req.authUser.id,
      req.authUser.nombre,
      "payment",
      "paquete",
      `Pago registrado: ${updated.codigoSeguimiento || req.params.id} — efectivo — S/${updated.precioEnvio || 0}`
    );
    res.json(updated);
  });

  app.post("/api/packages/:id/pagos/preparar", async (req, res) => {
    const mp = getMpConfig();
    if (!mp.enabled) {
      return res.status(503).json({
        error: "Pagos con tarjeta y Yape no configurados. Agrega MP_ACCESS_TOKEN."
      });
    }
    const pkg = await call(repo.getPackageById, req.params.id);
    const denied = denyIfNotPayable(req, pkg);
    if (denied) return res.status(denied.status).json({ error: denied.error });
    if (!pkg.precioEnvio || Number(pkg.precioEnvio) < 1) {
      return res.status(400).json({ error: "El monto mínimo de pago es S/ 1.00" });
    }
    const metodoPago = req.body?.metodoPago === "yape" ? "yape" : "tarjeta";
    try {
      const pref = await createMpPreference({
        pkg,
        metodoPago,
        payerEmail: req.authUser?.email,
        frontendUrl: FRONTEND_PUBLIC_URL,
        backendUrl: BACKEND_PUBLIC_URL
      });
      res.json({
        checkoutUrl: pref.checkoutUrl,
        preferenceId: pref.preferenceId,
        testMode: pref.testMode,
        codigoSeguimiento: pkg.codigoSeguimiento,
        metodoPago
      });
    } catch (err) {
      res
        .status(err.status || 400)
        .json({ error: err.message || "No se pudo crear el pago" });
    }
  });

  app.post("/api/packages/:id/pagos/procesar", async (req, res) => {
    const mp = getMpConfig();
    if (!mp.enabled) {
      return res.status(503).json({
        error: "Pagos con tarjeta y Yape no configurados. Agrega MP_ACCESS_TOKEN."
      });
    }
    const pkg = await call(repo.getPackageById, req.params.id);
    const denied = denyIfNotPayable(req, pkg);
    if (denied) return res.status(denied.status).json({ error: denied.error });
    const amount = Math.round(Number(pkg.precioEnvio) * 100) / 100;
    if (!amount || amount < 1) {
      return res.status(400).json({ error: "El monto mínimo de pago es S/ 1.00" });
    }
    const metodoPago = req.body?.metodoPago === "yape" ? "yape" : "tarjeta";
    const token = String(req.body?.token || "").trim();
    const paymentMethodId =
      metodoPago === "yape"
        ? "yape"
        : String(req.body?.paymentMethodId || "").trim();
    if (!token || token.length < 8) {
      return res
        .status(400)
        .json({ error: "No se pudo preparar el cobro. Vuelve a intentar." });
    }
    if (
      !paymentMethodId ||
      (metodoPago === "tarjeta" && paymentMethodId === "yape")
    ) {
      return res.status(400).json({ error: "Medio de pago no válido." });
    }
    const email = String(req.body?.email || req.authUser?.email || "").trim();
    try {
      const payment = await createMpCharge({
        token,
        amount,
        description: `Envío ${pkg.codigoSeguimiento}`,
        paymentMethodId,
        installments: req.body?.installments,
        issuerId: req.body?.issuerId,
        email,
        identificationType: req.body?.identificationType,
        identificationNumber: req.body?.identificationNumber,
        externalReference: `pkg:${pkg.id}:${metodoPago}`,
        backendUrl: BACKEND_PUBLIC_URL
      });
      if (payment.status !== "approved") {
        return res.status(402).json({ error: paymentStatusMessage(payment) });
      }
      await applyApprovedMpPayment(payment);
      const updated = await call(repo.getPackageById, req.params.id);
      res.json(updated);
    } catch (err) {
      res
        .status(err.status || 400)
        .json({ error: err.message || "No se pudo completar el pago" });
    }
  });

  app.post("/api/packages/:id/pagos/verificar", async (req, res) => {
    const mp = getMpConfig();
    if (!mp.enabled) {
      return res.status(503).json({ error: "Mercado Pago no configurado." });
    }
    const pkg = await call(repo.getPackageById, req.params.id);
    if (!pkg) return res.status(404).json({ error: "Paquete no encontrado" });
    if (pkg.pagado) return res.json(pkg);
    const denied = denyIfNotPayable(req, pkg);
    if (denied) return res.status(denied.status).json({ error: denied.error });
    const paymentId = req.body?.paymentId;
    if (!paymentId) {
      return res.status(400).json({ error: "Falta paymentId" });
    }
    try {
      const payment = await getMpPayment(paymentId);
      const applied = await applyApprovedMpPayment(payment);
      if (!applied.ok) {
        return res.status(402).json({
          error:
            applied.status === "pending"
              ? "El pago está pendiente (típico de Yape). Se confirmará cuando Mercado Pago lo apruebe."
              : `El pago no fue aprobado (${applied.status}).`
        });
      }
      const updated = await call(repo.getPackageById, req.params.id);
      res.json(updated);
    } catch (err) {
      res
        .status(err.status || 400)
        .json({ error: err.message || "No se pudo verificar el pago" });
    }
  });

  const handleMpWebhook = async (req, res) => {
    const type = req.body?.type || req.query.type || req.query.topic;
    const paymentId =
      req.body?.data?.id || req.query["data.id"] || req.query.id;
    if (type !== "payment" || !paymentId) {
      return res.status(200).json({ ok: true });
    }
    try {
      const payment = await getMpPayment(paymentId);
      await applyApprovedMpPayment(payment);
    } catch (err) {
      console.error("Webhook Mercado Pago:", err.message);
    }
    res.status(200).json({ ok: true });
  };

  app.get("/api/pagos/mercadopago/webhook", handleMpWebhook);
  app.post("/api/pagos/mercadopago/webhook", handleMpWebhook);
};
