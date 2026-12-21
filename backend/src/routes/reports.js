import { call, repo } from "../config/repo.js";
import { ROLES } from "../middleware/auth.js";
import { ZONA_HORARIA } from "../config/index.js";
import { escapeCsv, formatDate } from "../services/validators.js";
import { buildXlsxBuffer } from "../services/xlsx.js";

export const registerReportRoutes = (app) => {
  app.get("/api/reports/packages", async (req, res) => {
    if (req.authUser?.roleName !== ROLES.ADMIN) {
      return res.status(403).json({ error: "Solo administrador" });
    }
    const format = String(req.query.format || "csv").toLowerCase();
    if (!["csv", "xlsx"].includes(format)) {
      return res.status(400).json({ error: "Formato no soportado" });
    }
    const packages = await call(repo.listPackagesDetailed);
    const packagesWithHistory = await Promise.all(
      packages.map(async (pkg) => {
        if (repo.getPackageDetailsById) {
          const full = await call(repo.getPackageDetailsById, pkg.id);
          return full || pkg;
        }
        return pkg;
      })
    );
    const headers = [
      "ID",
      "Codigo",
      "Tipo Envio",
      "Tipo Remitente",
      "Estado",
      "Descripcion",
      "Destino",
      "Distribuidora",
      "Razon Social Distribuidora",
      "Telefono Distribuidora",
      "Direccion Distribuidora",
      "Cliente",
      "Documento Cliente",
      "Telefono Cliente",
      "Email Cliente",
      "Direccion Cliente",
      "Sucursal Origen",
      "Direccion Sucursal Origen",
      "Sucursal Destino",
      "Direccion Sucursal Destino",
      "Creado En",
      "Ultima Actualizacion",
      "Ultima Observacion",
      "Reprogramacion Fecha",
      "Reprogramacion Hora Inicio",
      "Reprogramacion Hora Fin",
      "Reprogramacion Direccion",
      "Historial Estados"
    ];
    const rows = packagesWithHistory.map((pkg) => {
      const history = Array.isArray(pkg.historial) ? pkg.historial : [];
      const lastEntry = history.length ? history[history.length - 1] : null;
      const historyText = history
        .map(
          (item) =>
            `${item.estado} (${formatDate(item.fechaHora, ZONA_HORARIA) || "sin fecha"})${
              item.observacion ? ` - ${item.observacion}` : ""
            }`
        )
        .join(" | ");
      return [
        pkg.id,
        pkg.codigoSeguimiento,
        pkg.tipoEnvio || "",
        pkg.remitenteTipo || "",
        pkg.estadoActual,
        pkg.descripcion,
        pkg.destinoTexto,
        pkg.remitente?.nombre || "",
        pkg.remitente?.razonSocial || "",
        pkg.remitente?.telefono || "",
        pkg.remitente?.direccion || "",
        pkg.destinatario?.nombre || "",
        pkg.destinatario?.documento || "",
        pkg.destinatario?.telefono || "",
        pkg.destinatario?.email || "",
        pkg.destinatario?.direccion || "",
        pkg.sucursalOrigen?.nombre || "",
        pkg.sucursalOrigen?.direccion || "",
        pkg.sucursalDestino?.nombre || "",
        pkg.sucursalDestino?.direccion || "",
        formatDate(pkg.creadoEn, ZONA_HORARIA),
        formatDate(lastEntry?.fechaHora, ZONA_HORARIA),
        lastEntry?.observacion || "",
        pkg.reprogramacionFecha || "",
        pkg.reprogramacionHoraInicio || "",
        pkg.reprogramacionHoraFin || "",
        pkg.reprogramacionDireccion || "",
        historyText
      ];
    });
    if (format === "xlsx") {
      const buffer = await buildXlsxBuffer("Paquetes", [headers, ...rows]);
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      );
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="reporte-paquetes.xlsx"'
      );
      res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
      res.send(buffer);
      return;
    }

    const csv = [headers, ...rows]
      .map((row) => row.map(escapeCsv).join(","))
      .join("\n");

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="reporte-paquetes.csv"'
    );
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
    res.send(`\uFEFF${csv}`);
  });
};
