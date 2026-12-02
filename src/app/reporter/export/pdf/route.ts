import type { NextRequest } from "next/server";
import { PDF_MAX_ROWS, TABLE_CATALOG } from "@/config/reporter";
import { formatNumber, todayISO } from "@/lib/format";
import { describeFilters } from "@/lib/filters";
import { buildReportColumns } from "@/lib/reportColumns";
import {
  formatCell,
  getAllRows,
  getColumns,
  getForeignKeys,
  getRows,
  resolveQuery,
  resolveTable,
} from "@/lib/queries/reporter";
import { renderReportPdf } from "@/components/reporter/pdf/ReportPdf";
import type { Row } from "@/types/reporter";

/**
 * GET /reporter/export/pdf · Descarga el reporte de la sección 04 en PDF.
 *
 * Recibe los mismos parámetros que /reporter (y que la exportación a Excel)
 * más `alcance`:
 *   - alcance=pagina&page=N -> solo los registros de esa página de la vista;
 *   - alcance=todos (por defecto) -> todos los registros filtrados, con un
 *     tope de PDF_MAX_ROWS. Si se pasa del tope responde 413: el botón ya lo
 *     impide, pero el límite también se valida aquí.
 * Con `inline=1` se entrega para mostrarse (lo usa el botón Imprimir) en vez
 * de descargarse. El documento siempre termina con las secciones 06 y 07.
 */
export async function GET(request: NextRequest) {
  // URLSearchParams -> objeto como el `searchParams` de la página.
  const params: Record<string, string | string[]> = {};
  for (const key of new Set(request.nextUrl.searchParams.keys())) {
    const values = request.nextUrl.searchParams.getAll(key);
    params[key] = values.length > 1 ? values : values[0];
  }
  const alcance = params.alcance === "pagina" ? "pagina" : "todos";
  // inline=1: el navegador lo muestra en lugar de descargarlo (botón Imprimir).
  const disposition = params.inline === "1" ? "inline" : "attachment";

  try {
    // Mismo flujo que ReporterContent en page.tsx.
    const table = resolveTable(params);
    const [columns, foreignKeys] = await Promise.all([getColumns(table), getForeignKeys(table)]);
    const query = resolveQuery(params, columns, table, foreignKeys);
    const reportColumns = buildReportColumns(query.fields, query.relations, columns, foreignKeys);

    let rows: Row[];
    let scopeText: string;
    let fileSuffix = "";

    if (alcance === "pagina") {
      const data = await getRows(query, columns, reportColumns, foreignKeys);
      const from = data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1;
      const to = Math.min(data.page * data.pageSize, data.total);
      rows = data.rows;
      // "Vista" para no confundirla con las hojas del PDF ("Página X de Y" del pie).
      scopeText = `Vista: página ${data.page} de ${data.totalPages} · registros ${from}-${to} de ${formatNumber(data.total)}`;
      fileSuffix = `-p${data.page}`;
    } else {
      // Se pide uno de más para saber si se rebasó el tope sin un COUNT aparte.
      const raw = await getAllRows(query, columns, reportColumns, foreignKeys, PDF_MAX_ROWS + 1);
      if (raw.length > PDF_MAX_ROWS) {
        return new Response(
          `La consulta tiene más de ${formatNumber(PDF_MAX_ROWS)} registros. ` +
            "Afina los filtros, exporta solo la página actual o usa Exportar Excel.",
          { status: 413, headers: { "Content-Type": "text/plain; charset=utf-8" } },
        );
      }
      rows = raw.map((record) =>
        Object.fromEntries(reportColumns.map((c) => [c.key, formatCell(record[c.key], c.type)])),
      );
      scopeText = `Todos los registros filtrados · ${formatNumber(rows.length)}`;
    }

    const { label } = TABLE_CATALOG[table];
    const fechaEmision = query.emision ?? todayISO();
    const pdf = await renderReportPdf({
      title: `Reporte de ${label.toLowerCase()}`,
      fechaEmision,
      filterText: describeFilters(query.filters, columns, foreignKeys),
      columns: reportColumns,
      rows,
      scopeText,
    });

    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="reporte-${table}-${todayISO()}${fileSuffix}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Error al exportar el reporte a PDF:", error);
    return new Response("No se pudo generar el archivo PDF.", {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}
