import { formatDateTime } from "../../utils/dates.js";

export const buildBoletaHtml = (pkg) => {
  const fecha = formatDateTime(pkg.creadoEn);
  const fechaPago = pkg.pagadoEn ? formatDateTime(pkg.pagadoEn) : fecha;
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<title>Boleta - ${pkg.codigoSeguimiento}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: 'Segoe UI', system-ui, sans-serif; color: #1e293b; padding: 40px; background: #fff; }
  .boleta { max-width: 700px; margin: 0 auto; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #177a55; padding-bottom: 20px; margin-bottom: 24px; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .brand-icon { width: 48px; height: 48px; background: #177a55; border-radius: 12px; display: flex; align-items: center; justify-content: center; }
  .brand-icon svg { width: 24px; height: 24px; stroke: white; fill: none; stroke-width: 2; }
  .brand-name { font-size: 22px; font-weight: 800; color: #177a55; }
  .brand-sub { font-size: 11px; color: #94a3b8; }
  .boleta-title { text-align: right; }
  .boleta-title h2 { font-size: 24px; font-weight: 800; color: #177a55; text-transform: uppercase; letter-spacing: 2px; }
  .boleta-title p { font-size: 12px; color: #64748b; margin-top: 4px; }
  .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 24px; }
  .info-box { border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; }
  .info-box h4 { font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #94a3b8; font-weight: 700; margin-bottom: 8px; }
  .info-box p { font-size: 13px; color: #334155; line-height: 1.6; }
  .info-box .name { font-size: 15px; font-weight: 700; color: #0f172a; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
  thead th { background: #f1f5f9; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #64748b; font-weight: 700; padding: 10px 16px; text-align: left; }
  thead th:first-child { border-radius: 8px 0 0 8px; }
  thead th:last-child { border-radius: 0 8px 8px 0; text-align: right; }
  tbody td { padding: 12px 16px; font-size: 13px; color: #334155; border-bottom: 1px solid #f1f5f9; }
  tbody td:last-child { text-align: right; font-weight: 600; }
  .totals { display: flex; justify-content: flex-end; margin-bottom: 24px; }
  .totals-box { width: 280px; }
  .totals-row { display: flex; justify-content: space-between; padding: 8px 0; font-size: 13px; color: #475569; }
  .totals-row.total { border-top: 2px solid #177a55; padding-top: 12px; margin-top: 4px; font-size: 16px; font-weight: 800; color: #177a55; }
  .payment-badge { display: inline-flex; align-items: center; gap: 6px; background: #ecfdf5; color: #177a55; border: 1px solid #a7f3d0; border-radius: 20px; padding: 6px 16px; font-size: 12px; font-weight: 700; }
  .footer { border-top: 1px solid #e2e8f0; padding-top: 20px; text-align: center; }
  .footer p { font-size: 11px; color: #94a3b8; line-height: 1.8; }
  .footer .thanks { font-size: 14px; color: #177a55; font-weight: 700; margin-bottom: 8px; }
  @media print { body { padding: 20px; } .no-print { display: none; } }
</style>
</head>
<body>
<div class="boleta">
  <div class="header">
    <div class="brand">
      <div class="brand-icon">
        <svg viewBox="0 0 24 24"><path d="M3 7h11v10H3z"/><path d="M14 10h4l3 3v4h-7z"/><circle cx="7" cy="19" r="1.5"/><circle cx="18" cy="19" r="1.5"/></svg>
      </div>
      <div>
        <div class="brand-name">TingoCargo</div>
        <div class="brand-sub">Tingo María, Huánuco — RUC: 10000000001</div>
      </div>
    </div>
    <div class="boleta-title">
      <h2>Boleta de Venta</h2>
      <p><strong>${pkg.codigoSeguimiento}</strong></p>
      <p>Fecha: ${fechaPago}</p>
    </div>
  </div>
  <div class="info-grid">
    <div class="info-box">
      <h4>Remitente</h4>
      <p class="name">${pkg.remitente?.nombre || "—"}</p>
      <p>${pkg.remitente?.documento ? "Doc: " + pkg.remitente.documento : ""}</p>
      <p>${pkg.remitente?.telefono || ""}</p>
    </div>
    <div class="info-box">
      <h4>Destinatario</h4>
      <p class="name">${pkg.destinatario?.nombre || "—"}</p>
      <p>${pkg.destinatario?.direccion || ""}</p>
      <p>${pkg.destinatario?.telefono || ""}</p>
    </div>
  </div>
  <table>
    <thead><tr><th>Descripción</th><th>Detalle</th><th>Monto</th></tr></thead>
    <tbody>
      <tr>
        <td><strong>Servicio de envío</strong><br><span style="font-size:11px;color:#94a3b8">Código: ${pkg.codigoSeguimiento}</span></td>
        <td>${pkg.descripcion || "Paquete estándar"}${pkg.pesoKg ? "<br>Peso: " + pkg.pesoKg + " kg" : ""}</td>
        <td>S/ ${(pkg.precioEnvio || 0).toFixed(2)}</td>
      </tr>
    </tbody>
  </table>
  <div class="totals">
    <div class="totals-box">
      <div class="totals-row"><span>Subtotal</span><span>S/ ${(pkg.precioEnvio || 0).toFixed(2)}</span></div>
      <div class="totals-row"><span>IGV (incl.)</span><span>S/ ${((pkg.precioEnvio || 0) * 0.18 / 1.18).toFixed(2)}</span></div>
      <div class="totals-row total"><span>Total</span><span>S/ ${(pkg.precioEnvio || 0).toFixed(2)}</span></div>
    </div>
  </div>
  <div style="margin-bottom:20px">
    <span class="payment-badge">✓ Pagado — ${pkg.metodoPago || "N/A"}</span>
    <span style="margin-left:8px;font-size:12px;color:#64748b">Paga: ${pkg.quienPaga === "remitente" ? "Remitente" : "Destinatario"}</span>
  </div>
  <div class="footer">
    <p class="thanks">¡Gracias por confiar en TingoCargo!</p>
    <p>Distribución segura — Tingo María, Perú</p>
    <p>Este documento es una representación impresa de la boleta electrónica.</p>
  </div>
  <div class="no-print" style="text-align:center;margin-top:30px">
    <button onclick="window.print()" style="background:#177a55;color:white;border:none;padding:12px 32px;border-radius:10px;font-size:14px;font-weight:700;cursor:pointer">
      Imprimir / Guardar PDF
    </button>
  </div>
</div>
</body>
</html>`;
};
