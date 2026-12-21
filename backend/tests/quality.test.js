/**
 * Pruebas de defectos D-01..D-14, autorización por rol, peso, efectivo y privacidad.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

const request = async (baseUrl, urlPath, options = {}) => {
  const response = await fetch(`${baseUrl}${urlPath}`, options);
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: response.status, body };
};

const jsonHeaders = { "Content-Type": "application/json" };

describe("Calidad — defectos y seguridad", () => {
  let server;
  let baseUrl;
  let adminToken;
  let operatorToken;
  let courierToken;
  let clientToken;
  let clientId;
  let operatorId;
  let courierId;
  let packageId;
  let roles;
  let branchId;

  const auth = (token) => ({ Authorization: `Bearer ${token}` });

  before(async () => {
    process.env.USE_DB = "false";
    process.env.ADMIN_USER = "admin";
    process.env.ADMIN_PASS = "admin123";
    const module = await import("../src/server.js");
    server = module.app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const login = await request(baseUrl, "/api/auth/login", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ usuario: "admin", password: "admin123" })
    });
    adminToken = login.body.token;

    const rolesRes = await request(baseUrl, "/api/roles", {
      headers: auth(adminToken)
    });
    roles = rolesRes.body;
    const branches = await request(baseUrl, "/api/branches", {
      headers: auth(adminToken)
    });
    branchId = branches.body[0].id;
    const role = (name) => roles.find((r) => r.nombre === name).id;

    const op = await request(baseUrl, "/api/users", {
      method: "POST",
      headers: { ...jsonHeaders, ...auth(adminToken) },
      body: JSON.stringify({
        nombre: "Operador Calidad",
        email: "operador.calidad@test.pe",
        telefonoPais: "PE",
        telefonoNumero: "911111111",
        rolId: role("Operador logístico"),
        sucursalId: branchId,
        password: "prueba123",
        activo: true
      })
    });
    operatorId = op.body.id;
    const courier = await request(baseUrl, "/api/users", {
      method: "POST",
      headers: { ...jsonHeaders, ...auth(adminToken) },
      body: JSON.stringify({
        nombre: "Repartidor Calidad",
        email: "repartidor.calidad@test.pe",
        telefonoPais: "PE",
        telefonoNumero: "922222222",
        rolId: role("Repartidor"),
        sucursalId: branchId,
        password: "prueba123",
        activo: true
      })
    });
    courierId = courier.body.id;

    const opLogin = await request(baseUrl, "/api/auth/login", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        usuario: "operador.calidad@test.pe",
        password: "prueba123"
      })
    });
    operatorToken = opLogin.body.token;
    const courierLogin = await request(baseUrl, "/api/auth/login", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        usuario: "repartidor.calidad@test.pe",
        password: "prueba123"
      })
    });
    courierToken = courierLogin.body.token;

    const reg = await request(baseUrl, "/api/auth/register", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        nombre: "Cliente Calidad",
        email: "cliente.calidad@test.pe",
        password: "prueba123",
        telefonoPais: "PE",
        telefonoNumero: "933333333",
        documento: "55556666",
        direccion: "Jr. Calidad 1"
      })
    });
    clientToken = reg.body.token;
    clientId = reg.body.user.clienteId;

    const pkg = await request(baseUrl, "/api/packages", {
      method: "POST",
      headers: { ...jsonHeaders, ...auth(adminToken) },
      body: JSON.stringify({
        remitenteId: "d1",
        destinatarioId: "c1",
        sucursalOrigenId: "b1",
        sucursalDestinoId: "b2",
        destinoTexto: "Jr. Destino Calidad",
        descripcion: "Caja calidad",
        pesoKg: 1.5,
        operadorId: operatorId,
        repartidorId: courierId
      })
    });
    packageId = pkg.body.id;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it("D-01 rechaza transición inválida de estado", async () => {
    const res = await request(baseUrl, `/api/packages/${packageId}/status`, {
      method: "PATCH",
      headers: { ...jsonHeaders, ...auth(adminToken) },
      body: JSON.stringify({ estado: "Entregado" })
    });
    assert.equal(res.status, 409);
  });

  it("D-02 cliente no puede cambiar estado de paquete ajeno", async () => {
    const res = await request(baseUrl, `/api/packages/${packageId}/status`, {
      method: "PATCH",
      headers: { ...jsonHeaders, ...auth(clientToken) },
      body: JSON.stringify({ estado: "En Tránsito" })
    });
    assert.equal(res.status, 403);
  });

  it("D-03 cliente no puede crear paquete por ruta admin", async () => {
    const res = await request(baseUrl, "/api/packages", {
      method: "POST",
      headers: { ...jsonHeaders, ...auth(clientToken) },
      body: JSON.stringify({
        remitenteId: "d1",
        destinatarioId: "c1",
        sucursalOrigenId: "b1",
        sucursalDestinoId: "b2",
        destinoTexto: "x",
        descripcion: "y",
        pesoKg: 1,
        operadorId: operatorId,
        repartidorId: courierId
      })
    });
    assert.equal(res.status, 403);
  });

  it("S08 cliente no lista catálogos sensibles", async () => {
    for (const path of [
      "/api/clients",
      "/api/branches",
      "/api/distributors",
      "/api/operators",
      "/api/couriers"
    ]) {
      const res = await request(baseUrl, path, { headers: auth(clientToken) });
      assert.equal(res.status, 403, path);
    }
  });

  it("sin sesión → 401 en rutas protegidas", async () => {
    const res = await request(baseUrl, "/api/packages");
    assert.equal(res.status, 401);
  });

  it("D-05 email duplicado → 409", async () => {
    const res = await request(baseUrl, "/api/users", {
      method: "POST",
      headers: { ...jsonHeaders, ...auth(adminToken) },
      body: JSON.stringify({
        nombre: "Dup",
        email: "operador.calidad@test.pe",
        telefonoPais: "PE",
        telefonoNumero: "944444444",
        rolId: roles.find((r) => r.nombre === "Operador logístico").id,
        sucursalId: branchId,
        password: "prueba123",
        activo: true
      })
    });
    assert.equal(res.status, 409);
  });

  it("D-08 DNI duplicado → 409", async () => {
    const res = await request(baseUrl, "/api/clients", {
      method: "POST",
      headers: { ...jsonHeaders, ...auth(adminToken) },
      body: JSON.stringify({
        tipo: "persona",
        nombre: "Dup DNI",
        documento: "55556666",
        telefonoPais: "PE",
        telefonoNumero: "955555555",
        email: "dup.dni@test.pe",
        direccion: "Jr. Dup"
      })
    });
    assert.equal(res.status, 409);
  });

  it("D-11 cliente puede crear destinatario en portal", async () => {
    const res = await request(baseUrl, "/api/client/recipients", {
      method: "POST",
      headers: { ...jsonHeaders, ...auth(clientToken) },
      body: JSON.stringify({
        tipo: "persona",
        nombre: "Destinatario Portal",
        documento: "77778888",
        telefonoPais: "PE",
        telefonoNumero: "966666666",
        email: "dest.portal@test.pe",
        direccion: "Jr. Dest 9"
      })
    });
    assert.equal(res.status, 201);
    assert.ok(res.body?.id);
  });

  it("D-12 efectivo del portal queda pendiente de cobro", async () => {
    const recipients = await request(baseUrl, "/api/client/recipients", {
      headers: auth(clientToken)
    });
    const dest = recipients.body[0];
    const created = await request(baseUrl, "/api/client/packages", {
      method: "POST",
      headers: { ...jsonHeaders, ...auth(clientToken) },
      body: JSON.stringify({
        destinatarioId: dest.id,
        sucursalOrigenId: "b1",
        sucursalDestinoId: "b2",
        destinoTexto: "Jr. Pago",
        descripcion: "Caja pago",
        pesoKg: 1,
        quienPaga: "remitente"
      })
    });
    assert.equal(created.status, 201);
    const pay = await request(
      baseUrl,
      `/api/client/packages/${created.body.id}/pagar`,
      {
        method: "PATCH",
        headers: { ...jsonHeaders, ...auth(clientToken) },
        body: JSON.stringify({ metodoPago: "efectivo" })
      }
    );
    assert.equal(pay.status, 200);
    assert.equal(pay.body.pagado, false);
    assert.equal(pay.body.metodoPago, "efectivo");
    assert.equal(pay.body.estadoPago, "Pendiente de cobro");
  });

  it("S15/S16 rechaza peso <= 0 en registro administrativo", async () => {
    for (const pesoKg of [0, -3]) {
      const res = await request(baseUrl, "/api/packages", {
        method: "POST",
        headers: { ...jsonHeaders, ...auth(adminToken) },
        body: JSON.stringify({
          remitenteId: "d1",
          destinatarioId: "c1",
          sucursalOrigenId: "b1",
          sucursalDestinoId: "b2",
          destinoTexto: "Jr. Peso",
          descripcion: "Peso inválido",
          pesoKg,
          operadorId: operatorId,
          repartidorId: courierId
        })
      });
      assert.equal(res.status, 400);
    }
  });

  it("D-13 rechaza reprogramación con fecha pasada", async () => {
    await request(baseUrl, `/api/packages/${packageId}/status`, {
      method: "PATCH",
      headers: { ...jsonHeaders, ...auth(adminToken) },
      body: JSON.stringify({ estado: "En Tránsito" })
    });
    await request(baseUrl, `/api/packages/${packageId}/status`, {
      method: "PATCH",
      headers: { ...jsonHeaders, ...auth(courierToken) },
      body: JSON.stringify({ estado: "Intento fallido", observacion: "Ausente" })
    });
    const res = await request(baseUrl, `/api/packages/${packageId}/reprogramar`, {
      method: "PATCH",
      headers: { ...jsonHeaders, ...auth(adminToken) },
      body: JSON.stringify({
        fecha: "2020-01-01",
        horaInicio: "15:00",
        horaFin: "09:00"
      })
    });
    assert.equal(res.status, 400);
  });

  it("D-14 reprogramación válida normaliza fecha YYYY-MM-DD", async () => {
    const res = await request(baseUrl, `/api/packages/${packageId}/reprogramar`, {
      method: "PATCH",
      headers: { ...jsonHeaders, ...auth(adminToken) },
      body: JSON.stringify({
        fecha: "2099-06-15",
        horaInicio: "10:00",
        horaFin: "13:00",
        direccion: "Jr. Reprog"
      })
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.reprogramacionFecha, "2099-06-15");
  });

  it("S22 seguimiento público enmascara PII", async () => {
    const res = await request(baseUrl, "/api/tracking/TM-2026-0001");
    assert.equal(res.status, 200);
    assert.ok(res.body.codigoSeguimiento);
    assert.ok(Array.isArray(res.body.historial));
    assert.equal(res.body.operador, undefined);
    assert.equal(res.body.repartidor, undefined);
    assert.equal(res.body.destinatario?.email, undefined);
    assert.equal(res.body.destinatario?.direccion, undefined);
    if (res.body.destinatario?.documento) {
      assert.match(String(res.body.destinatario.documento), /\*/);
    }
  });

  it("D-06 no elimina repartidor con paquetes asignados", async () => {
    const res = await request(baseUrl, `/api/users/${courierId}`, {
      method: "DELETE",
      headers: auth(adminToken)
    });
    assert.equal(res.status, 409);
  });

  it("D-09 operador no desasigna operador ajeno", async () => {
    const op2 = await request(baseUrl, "/api/users", {
      method: "POST",
      headers: { ...jsonHeaders, ...auth(adminToken) },
      body: JSON.stringify({
        nombre: "Operador Dos",
        email: "operador2.calidad@test.pe",
        telefonoPais: "PE",
        telefonoNumero: "977777777",
        rolId: roles.find((r) => r.nombre === "Operador logístico").id,
        sucursalId: branchId,
        password: "prueba123",
        activo: true
      })
    });
    assert.equal(op2.status, 201);
    const pkgAdmin = await request(baseUrl, "/api/packages", {
      method: "POST",
      headers: { ...jsonHeaders, ...auth(adminToken) },
      body: JSON.stringify({
        remitenteId: "d1",
        destinatarioId: "c1",
        sucursalOrigenId: "b1",
        sucursalDestinoId: "b2",
        destinoTexto: "Jr. Op2",
        descripcion: "Caja op2",
        pesoKg: 1,
        operadorId: op2.body.id,
        repartidorId: courierId
      })
    });
    assert.equal(pkgAdmin.status, 201);
    const res = await request(
      baseUrl,
      `/api/packages/${pkgAdmin.body.id}/operador`,
      {
        method: "PATCH",
        headers: { ...jsonHeaders, ...auth(operatorToken) },
        body: JSON.stringify({ operadorId: null })
      }
    );
    assert.equal(res.status, 403);
    assert.ok(clientId);
  });
});
