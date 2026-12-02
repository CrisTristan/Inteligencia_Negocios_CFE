import ExcelJS from "exceljs";
import type { NextRequest } from "next/server";
import { COMPANY, DOCUMENT, TABLE_CATALOG } from "@/config/reporter";
import { formatDate, todayISO } from "@/lib/format";
import { describeFilter } from "@/lib/filters";
import { buildFieldCatalog, buildReportColumns } from "@/lib/reportColumns";
import {
  getAllRows,
  getColumns,
  getForeignKeys,
  resolveQuery,
  resolveTable,
} from "@/lib/queries/reporter";
import type { ReportColumn } from "@/types/reporter";

/**
 * GET /reporter/export · Descarga el reporte de la sección 04 como Excel.
 *
 * Recibe los mismos parámetros de URL que /reporter (tabla, campos, rel,
 * fc/fo/fv/fv2, orden, dir) y los valida igual que la página, así que el
 * archivo trae exactamente las columnas, filtros y orden que se ven en
 * pantalla, pero con TODOS los registros (no solo la página visible).
 */
export async function GET(request: NextRequest) {
  // URLSearchParams -> objeto como el `searchParams` de la página
  // (los parámetros repetidos quedan como arreglo).
  const params: Record<string, string | string[]> = {};
  for (const key of new Set(request.nextUrl.searchParams.keys())) {
    const values = request.nextUrl.searchParams.getAll(key);
    params[key] = values.length > 1 ? values : values[0];
  }

  try {
    // Mismo flujo que ReporterContent en page.tsx.
    const table = resolveTable(params);
    const [columns, foreignKeys] = await Promise.all([getColumns(table), getForeignKeys(table)]);
    const query = resolveQuery(params, columns, table, foreignKeys);
    const reportColumns = buildReportColumns(query.fields, query.relations, columns, foreignKeys);
    const rows = await getAllRows(query, columns, reportColumns, foreignKeys);

    const { label } = TABLE_CATALOG[table];
    const catalog = buildFieldCatalog(columns, foreignKeys);
    const filterText = query.filters
      .map((f) => {
        const field = catalog.fields.get(f.field);
        return describeFilter(f, field?.type ?? "texto", field?.label);
      })
      .join(" · ");

    const buffer = await buildWorkbook({
      title: `Reporte de ${label.toLowerCase()}`,
      fechaEmision: query.emision ?? todayISO(),
      filterText,
      columns: reportColumns,
      rows,
    });

    const today = new Date().toISOString().slice(0, 10);
    return new Response(buffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="reporte-${table}-${today}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Error al exportar el reporte a Excel:", error);
    return new Response("No se pudo generar el archivo de Excel.", {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

/** Color del encabezado de la tabla (--color-navy del diseño). */
const NAVY = "FF16283A";

/**
 * Arma el libro: encabezado del reporte (empresa, título, filtros, emisión)
 * y debajo la tabla con encabezado fijo y autofiltro.
 */
async function buildWorkbook({
  title,
  fechaEmision,
  filterText,
  columns,
  rows,
}: {
  title: string;
  /** "YYYY-MM-DD" */
  fechaEmision: string;
  filterText: string;
  columns: ReportColumn[];
  rows: Record<string, unknown>[];
}): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = COMPANY.empresa;
  wb.created = new Date();
  const ws = wb.addWorksheet("Reporte");

  // ---------- Encabezado del reporte ----------
  ws.addRow([COMPANY.empresa]).font = { bold: true, size: 12 };
  ws.addRow([`${COMPANY.departamento} · ${COMPANY.zona}`]).font = { color: { argb: "FF64748B" } };
  ws.addRow([title]).font = { bold: true, size: 14, color: { argb: "FF1D5A7A" } }; // --color-primary
  ws.addRow([`Documento ${DOCUMENT.numero} · Emisión: ${formatDate(fechaEmision)}`]);
  if (filterText) ws.addRow([`Filtros: ${filterText}`]);
  ws.addRow([`${rows.length} registros`]);
  ws.addRow([]);

  // ---------- Tabla ----------
  const header = ws.addRow(columns.map((c) => c.label));
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    cell.alignment = { vertical: "middle" };
  });
  const headerRow = header.number;

  for (const record of rows) {
    ws.addRow(columns.map((c) => toCellValue(record[c.key], c.type)));
  }

  // Formato y ancho de cada columna según su contenido.
  columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    if (c.type === "fecha") col.numFmt = "dd/mm/yyyy";
    const longest = rows.reduce((max, r) => Math.max(max, displayLength(r[c.key], c.type)), c.label.length);
    col.width = Math.min(Math.max(longest + 2, 10), 50);
  });

  // Encabezado de la tabla fijo al desplazarse y con filtros de Excel.
  ws.views = [{ state: "frozen", ySplit: headerRow }];
  if (columns.length > 0) {
    ws.autoFilter = {
      from: { row: headerRow, column: 1 },
      to: { row: headerRow + rows.length, column: columns.length },
    };
  }

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

/**
 * Valor crudo de PostgreSQL -> celda de Excel con tipo real:
 * entero -> número, fecha "YYYY-MM-DD" -> Date, NULL -> vacía, resto -> texto.
 */
function toCellValue(value: unknown, type: string): ExcelJS.CellValue {
  if (value === null || value === undefined) return null;
  if (type === "entero") {
    const n = Number(value);
    return Number.isFinite(n) ? n : String(value);
  }
  if (type === "fecha") {
    const [y, m, d] = String(value).split("-").map(Number);
    // En UTC para que Excel no recorra el día por la zona horaria.
    return y && m && d ? new Date(Date.UTC(y, m - 1, d)) : String(value);
  }
  return String(value);
}

/** Caracteres aproximados que ocupa un valor en la celda (para el ancho). */
function displayLength(value: unknown, type: string): number {
  if (value === null || value === undefined) return 0;
  return type === "fecha" ? 10 : String(value).length;
}
