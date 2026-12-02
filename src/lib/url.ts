import type { ChartFilters } from "@/types/charts";
import type { ReporterQuery } from "@/types/reporter";

/**
 * URL de /charts con sus filtros (?zona=&tipo=&anio=); los que están en
 * "Todos" se omiten.
 */
export function chartsHref(filters: ChartFilters): string {
  const params = new URLSearchParams();
  if (filters.zona !== null) params.set("zona", filters.zona);
  if (filters.tipo !== null) params.set("tipo", String(filters.tipo));
  if (filters.anio !== null) params.set("anio", String(filters.anio));
  const qs = params.toString();
  return qs ? `/charts?${qs}` : "/charts";
}

/** Datos para acortar la URL omitiendo lo que coincide con los valores por defecto. */
export interface HrefDefaults {
  /** Número de columnas de la tabla: si están todas, se omite `campos`. */
  totalColumns?: number;
  /** Columnas por defecto de cada llave foránea: si coinciden, se omite su `rel`. */
  relations?: Record<string, string[]>;
}

/**
 * Construye la URL de /reporter a partir de la consulta actual y algunos
 * cambios. Todo el estado de la vista vive en la URL, así que cambiar de
 * tabla o de página es solo un <Link>:
 *   ?tabla=&campos=…&rel=llave.columna…&fc=&fo=&fv=&fv2=…&orden=&dir=&emision=&page=
 *
 * @example reporterHref(q, { page: 2 }) -> "/reporter?tabla=equipo&orden=id_equipo&dir=asc&page=2"
 */
export function reporterHref(
  q: ReporterQuery,
  changes: Partial<ReporterQuery> = {},
  defaults: HrefDefaults = {},
): string {
  const next = { ...q, ...changes };
  const params = reporterParams(next, defaults);
  params.set("page", String(next.page));
  return `/reporter?${params.toString()}`;
}

/**
 * URL de descarga del reporte en Excel (route handler /reporter/export):
 * mismos campos, columnas foráneas, filtros y orden que la vista, sin página
 * porque se exportan todos los registros.
 */
export function reporterExportHref(q: ReporterQuery, defaults: HrefDefaults = {}): string {
  return `/reporter/export?${reporterParams(q, defaults).toString()}`;
}

/** Qué registros lleva el PDF: la página visible o todos los filtrados. */
export type PdfScope = "pagina" | "todos";

/**
 * URL de descarga del reporte en PDF (route handler /reporter/export/pdf):
 * misma consulta que la vista más `alcance`; la página solo viaja cuando se
 * exporta la página visible. Con `inline` el PDF se muestra en vez de
 * descargarse (botón Imprimir).
 */
export function reporterPdfHref(
  q: ReporterQuery,
  alcance: PdfScope,
  defaults: HrefDefaults = {},
  { inline = false }: { inline?: boolean } = {},
): string {
  const params = reporterParams(q, defaults);
  params.set("alcance", alcance);
  if (alcance === "pagina") params.set("page", String(q.page));
  if (inline) params.set("inline", "1");
  return `/reporter/export/pdf?${params.toString()}`;
}

/** Parámetros de la consulta (todo menos la página), omitiendo los valores por defecto. */
function reporterParams(next: ReporterQuery, defaults: HrefDefaults): URLSearchParams {
  const params = new URLSearchParams({ tabla: next.table });

  if (defaults.totalColumns === undefined || next.fields.length < defaults.totalColumns) {
    for (const field of next.fields) params.append("campos", field);
  }
  // Columnas de las tablas foráneas: rel=id_tipo.nombre_tipo
  for (const [fk, cols] of Object.entries(next.relations)) {
    const def = defaults.relations?.[fk];
    if (def && def.length === cols.length && def.every((c, i) => c === cols[i])) continue;
    for (const col of cols) params.append("rel", `${fk}.${col}`);
  }
  // Filtros como arreglos paralelos, emparejados por posición.
  for (const f of next.filters) {
    params.append("fc", f.field);
    params.append("fo", f.op);
    params.append("fv", f.value);
    params.append("fv2", f.value2);
  }

  params.set("orden", next.orderBy);
  params.set("dir", next.dir);
  // Fecha de emisión: solo si se editó (sin ella se usa la fecha actual).
  if (next.emision) params.set("emision", next.emision);
  return params;
}
