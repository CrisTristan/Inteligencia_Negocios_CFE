/**
 * Consultas de LECTURA para la vista /reporter.
 *
 * No son server actions: son funciones normales que llaman los Server
 * Components al renderizar. Las escrituras (crear/actualizar/borrar) viven
 * en src/actions.
 *
 * Seguridad: los nombres de tabla y de columna NO se pueden enviar como
 * parámetros ($1) en SQL, así que se validan antes de interpolarlos:
 *   - la tabla debe estar en TABLE_CATALOG (lista blanca);
 *   - la columna de orden debe existir en esa tabla (information_schema).
 */
import "server-only";
import { query } from "@/lib/db";
import { formatDate, isIsoDate } from "@/lib/format";
import { isCompleteFilter, kindOf, opNeedsValue } from "@/lib/filters";
import { buildFieldCatalog } from "@/lib/reportColumns";
import {
  DEFAULT_TABLE,
  EXPORT_MAX_ROWS,
  FECHA_CORTE,
  PAGE_SIZE,
  TABLE_CATALOG,
} from "@/config/reporter";
import type {
  ColumnInfo,
  FieldCatalog,
  FieldRef,
  FilterOp,
  ForeignKeyInfo,
  Kpis,
  ReportColumn,
  ReporterFilter,
  ReporterQuery,
  Row,
  RowsPage,
  TableInfo,
  TableName,
} from "@/types/reporter";

/** Nombres de las tablas permitidas, en el orden en que se muestran. */
const TABLE_NAMES = Object.keys(TABLE_CATALOG) as TableName[];

/** Traducción de los tipos de PostgreSQL a etiquetas legibles. */
const TYPE_LABELS: Record<string, string> = {
  integer: "entero",
  "character varying": "texto",
  text: "texto largo",
  date: "fecha",
};

/** Indica si un valor de la URL es una tabla de la lista blanca. */
export function isTableName(value: unknown): value is TableName {
  return typeof value === "string" && TABLE_NAMES.includes(value as TableName);
}

/**
 * Sección 03 · Tablas disponibles con su número de campos.
 * El número sale de information_schema, así refleja el esquema real.
 */
export async function getTables(): Promise<TableInfo[]> {
  const rows = await query<{ table_name: TableName; field_count: number }>(
    `SELECT table_name, COUNT(*)::int AS field_count
       FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ANY($1)
      GROUP BY table_name`,
    [TABLE_NAMES],
  );
  const counts = new Map(rows.map((r) => [r.table_name, r.field_count]));

  return TABLE_NAMES.map((name) => ({
    name,
    ...TABLE_CATALOG[name],
    fieldCount: counts.get(name) ?? 0,
  }));
}

/** Llave foránea tal como la declara el esquema. */
interface ForeignKeyRef {
  column: string;
  refTable: TableName;
  refColumn: string;
}

/**
 * Llaves foráneas reales de una tabla (constraints FOREIGN KEY de
 * information_schema). Solo cuentan las que apuntan a tablas de la lista
 * blanca, para que sus nombres puedan usarse en el SQL con seguridad.
 */
async function getForeignKeyRefs(table: TableName): Promise<ForeignKeyRef[]> {
  const rows = await query<{ column_name: string; ref_table: string; ref_column: string }>(
    `SELECT kcu.column_name, ccu.table_name AS ref_table, ccu.column_name AS ref_column
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON kcu.constraint_name = tc.constraint_name AND kcu.table_schema = tc.table_schema
       JOIN information_schema.constraint_column_usage ccu
         ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY'
        AND tc.table_schema = 'public'
        AND tc.table_name = $1`,
    [table],
  );
  return rows
    .filter((r) => isTableName(r.ref_table))
    .map((r) => ({ column: r.column_name, refTable: r.ref_table as TableName, refColumn: r.ref_column }));
}

/**
 * Sección 03 · Campos de una tabla con su tipo de dato.
 * Las llaves foráneas se etiquetan como "relación", igual que en el diseño.
 */
export async function getColumns(table: TableName): Promise<ColumnInfo[]> {
  const [rows, fks] = await Promise.all([
    query<{ column_name: string; data_type: string }>(
      `SELECT column_name, data_type
         FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = $1
        ORDER BY ordinal_position`,
      [table],
    ),
    getForeignKeyRefs(table),
  ]);
  const fkColumns = new Set(fks.map((fk) => fk.column));

  return rows.map((r) => ({
    name: r.column_name,
    type: fkColumns.has(r.column_name) ? "relación" : (TYPE_LABELS[r.data_type] ?? r.data_type),
  }));
}

/** Filas que se muestran en la vista previa del panel de tabla foránea. */
const FK_SAMPLE_SIZE = 5;

/**
 * Sección 03 · Panel "Detalles tabla foránea": por cada llave foránea de la
 * tabla, las columnas de la tabla referenciada, su número de registros y
 * una muestra de sus primeras filas.
 */
export async function getForeignKeys(table: TableName): Promise<ForeignKeyInfo[]> {
  const refs = await getForeignKeyRefs(table);

  return Promise.all(
    refs.map(async (ref) => {
      // ref.refTable está en la lista blanca y ref.refColumn viene del esquema.
      const [refColumns, [{ total }], sampleRaw] = await Promise.all([
        getColumns(ref.refTable),
        query<{ total: number }>(`SELECT COUNT(*)::int AS total FROM "${ref.refTable}"`),
        query<Record<string, unknown>>(
          `SELECT * FROM "${ref.refTable}" ORDER BY "${ref.refColumn}" LIMIT $1`,
          [FK_SAMPLE_SIZE],
        ),
      ]);
      const catalog = TABLE_CATALOG[ref.refTable];
      const names = new Set(refColumns.map((c) => c.name));
      const defaults = catalog.displayColumns.filter((c) => names.has(c));

      return {
        ...ref,
        refLabel: catalog.label,
        refDescription: catalog.description,
        refColumns,
        // Sin columnas configuradas: la primera que no sea la llave primaria.
        defaultColumns: defaults.length > 0 ? defaults : [refColumns[1]?.name ?? refColumns[0].name],
        total,
        sample: sampleRaw.map((record) =>
          Object.fromEntries(refColumns.map((c) => [c.name, formatCell(record[c.name], c.type)])),
        ),
      };
    }),
  );
}

/** Formato de una celda: NULL -> "—", fechas -> dd/mm/aaaa, resto -> texto. */
export function formatCell(value: unknown, type: string): string {
  if (value === null || value === undefined) return "—";
  const text = String(value);
  return type === "fecha" ? formatDate(text) : text;
}

/**
 * Convierte los parámetros crudos de la URL en una consulta válida.
 * Cualquier valor desconocido se sustituye por un valor por defecto.
 */
export function resolveQuery(
  params: Record<string, string | string[] | undefined>,
  columns: ColumnInfo[],
  table: TableName,
  foreignKeys: ForeignKeyInfo[],
): ReporterQuery {
  // Si un parámetro viene repetido (?a=1&a=2) se toma el primero.
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

  const orden = first(params.orden);
  const page = Number.parseInt(first(params.page) ?? "1", 10);

  // Campos: solo los que existen, en el orden de la tabla; vacío = todos.
  const requested = new Set(toArray(params.campos));
  const fields = columns.filter((c) => requested.has(c.name)).map((c) => c.name);

  // Filtros y orden aceptan columnas propias y de tablas foráneas (llave.columna).
  const catalog = buildFieldCatalog(columns, foreignKeys);

  return {
    table,
    fields: fields.length > 0 ? fields : columns.map((c) => c.name),
    relations: resolveRelations(params, foreignKeys),
    filters: resolveFilters(params, catalog),
    orderBy: orden !== undefined && catalog.fields.has(orden) ? orden : columns[0].name,
    dir: first(params.dir) === "desc" ? "desc" : "asc",
    page: Number.isFinite(page) && page > 0 ? page : 1,
    // Fecha de emisión editada en la sección 02; si falta o es inválida, hoy.
    emision: isIsoDate(first(params.emision)) ? first(params.emision)! : null,
  };
}

/** Normaliza un parámetro de la URL (ausente, simple o repetido) a arreglo. */
function toArray(v: string | string[] | undefined): string[] {
  if (v === undefined) return [];
  return Array.isArray(v) ? v : [v];
}

/**
 * Columnas elegidas de cada tabla foránea desde ?rel=<llave>.<columna>
 * (repetido). Solo valen llaves foráneas reales y columnas que existan en
 * la tabla referenciada; si una llave se queda sin columnas, usa las de
 * por defecto.
 */
function resolveRelations(
  params: Record<string, string | string[] | undefined>,
  foreignKeys: ForeignKeyInfo[],
): Record<string, string[]> {
  const requested = toArray(params.rel);
  return Object.fromEntries(
    foreignKeys.map((fk) => {
      const chosen = new Set(
        requested
          .filter((r) => r.startsWith(`${fk.column}.`))
          .map((r) => r.slice(fk.column.length + 1)),
      );
      const valid = fk.refColumns.filter((c) => chosen.has(c.name)).map((c) => c.name);
      return [fk.column, valid.length > 0 ? valid : fk.defaultColumns];
    }),
  );
}

/** Máximo de filtros que se aceptan desde la URL. */
const MAX_FILTERS = 10;

/**
 * Filtros desde los arreglos paralelos ?fc=&fo=&fv=&fv2= (emparejados por
 * posición). Se descartan los que tengan un campo inexistente (ni propio ni
 * de una tabla foránea), un operador no permitido para el tipo del campo o
 * un valor inválido.
 */
function resolveFilters(
  params: Record<string, string | string[] | undefined>,
  catalog: FieldCatalog,
): ReporterFilter[] {
  const fc = toArray(params.fc);
  const fo = toArray(params.fo);
  const fv = toArray(params.fv);
  const fv2 = toArray(params.fv2);

  const filters: ReporterFilter[] = [];
  for (let i = 0; i < fc.length && filters.length < MAX_FILTERS; i++) {
    const type = catalog.fields.get(fc[i])?.type;
    if (type === undefined) continue;
    const filter: ReporterFilter = {
      field: fc[i],
      op: (fo[i] ?? "") as FilterOp,
      value: opNeedsValue((fo[i] ?? "") as FilterOp) ? (fv[i] ?? "").trim() : "",
      value2: fo[i] === "entre" ? (fv2[i] ?? "").trim() : "",
    };
    if (!isCompleteFilter(filter, type)) continue;
    // "entre" con los límites invertidos: se ordenan para que el resumen se lea bien.
    if (filter.op === "entre") {
      const swap =
        kindOf(type) === "number"
          ? Number(filter.value) > Number(filter.value2)
          : filter.value > filter.value2; // fechas ISO: el orden de texto es cronológico
      if (swap) [filter.value, filter.value2] = [filter.value2, filter.value];
    }
    filters.push(filter);
  }
  return filters;
}

/** Escapa los comodines de LIKE para buscar el texto literal. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/** Alias SQL de la tabla referenciada por una llave foránea: "r_id_tipo". */
const fkAlias = (fk: string) => `"r_${fk}"`;

/**
 * Expresión SQL de un campo del catálogo. Las columnas propias se califican
 * con el alias `t` (con los JOIN, "id_tipo" existiría en dos tablas); las
 * foráneas, con el alias de su tabla referenciada.
 */
function fieldExpr(field: FieldRef): string {
  return field.fk ? `${fkAlias(field.fk)}."${field.refColumn}"` : `t."${field.value}"`;
}

/**
 * Arma la cláusula WHERE de los filtros (ya validados por resolveFilters).
 * Los nombres de columna están en la lista blanca del catálogo; los valores
 * viajan siempre como parámetros $n, empezando en $1.
 */
function buildWhere(
  filters: ReporterFilter[],
  catalog: FieldCatalog,
): { sql: string; params: unknown[] } {
  const params: unknown[] = [];
  const add = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };

  const conditions = filters.flatMap((f) => {
    const field = catalog.fields.get(f.field);
    if (field === undefined) return [];
    const type = field.type;
    const col = fieldExpr(field);
    const kind = kindOf(type);
    const cast = kind === "number" ? "::int" : kind === "date" ? "::date" : "";

    switch (f.op) {
      case "vacio":
        return [kind === "text" ? `(${col} IS NULL OR ${col} = '')` : `${col} IS NULL`];
      case "no_vacio":
        return [kind === "text" ? `(${col} IS NOT NULL AND ${col} <> '')` : `${col} IS NOT NULL`];
      case "contiene":
        return [`${col} ILIKE '%' || ${add(escapeLike(f.value))} || '%'`];
      case "empieza":
        return [`${col} ILIKE ${add(escapeLike(f.value))} || '%'`];
      case "igual":
        return [kind === "text" ? `LOWER(${col}) = LOWER(${add(f.value)})` : `${col} = ${add(f.value)}${cast}`];
      case "distinto":
        // IS DISTINCT FROM: los NULL también cuentan como "distintos".
        return [
          kind === "text"
            ? `LOWER(${col}) IS DISTINCT FROM LOWER(${add(f.value)})`
            : `${col} IS DISTINCT FROM ${add(f.value)}${cast}`,
        ];
      case "mayor":
        return [`${col} > ${add(f.value)}${cast}`];
      case "mayor_igual":
        return [`${col} >= ${add(f.value)}${cast}`];
      case "menor":
        return [`${col} < ${add(f.value)}${cast}`];
      case "menor_igual":
        return [`${col} <= ${add(f.value)}${cast}`];
      case "entre": {
        // BETWEEN SYMMETRIC acepta los límites en cualquier orden.
        return [`${col} BETWEEN SYMMETRIC ${add(f.value)}${cast} AND ${add(f.value2)}${cast}`];
      }
      default:
        return [];
    }
  });

  return {
    sql: conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "",
    params,
  };
}

/** Devuelve la tabla de la URL si es válida; si no, la tabla por defecto. */
export function resolveTable(
  params: Record<string, string | string[] | undefined>,
): TableName {
  const tabla = Array.isArray(params.tabla) ? params.tabla[0] : params.tabla;
  return isTableName(tabla) ? tabla : DEFAULT_TABLE;
}

/**
 * SQL compartido por la previsualización (getRows) y la exportación a Excel
 * (getAllRows): SELECT de las columnas finales, JOIN, WHERE y ORDER BY.
 * Todos los identificadores vienen de listas blancas: la tabla de
 * TABLE_CATALOG, las columnas y llaves de information_schema. Los valores
 * de filtro viajan como parámetros.
 */
function buildRowsSql(
  q: ReporterQuery,
  columns: ColumnInfo[],
  reportColumns: ReportColumn[],
  foreignKeys: ForeignKeyInfo[],
) {
  const catalog = buildFieldCatalog(columns, foreignKeys);
  const where = buildWhere(q.filters, catalog);

  // Son LEFT JOIN por llave primaria: nunca duplican ni quitan filas.
  const joinsFor = (fkColumns: Set<string>) =>
    foreignKeys
      .filter((fk) => fkColumns.has(fk.column))
      .map(
        (fk) =>
          `LEFT JOIN "${fk.refTable}" AS ${fkAlias(fk.column)} ON ${fkAlias(fk.column)}."${fk.refColumn}" = t."${fk.column}"`,
      )
      .join("\n       ");

  // Llaves foráneas que necesitan los filtros (campos "llave.columna").
  const filterFks = new Set(
    q.filters.flatMap((f) => {
      const fk = catalog.fields.get(f.field)?.fk;
      return fk ? [fk] : [];
    }),
  );

  // Total de registros que cumplen los filtros, para calcular las páginas.
  // Solo lleva los JOIN que piden los filtros.
  const countSql = `SELECT COUNT(*)::int AS total FROM "${q.table}" AS t ${joinsFor(filterFks)} ${where.sql}`;

  const select = reportColumns
    .map((c) => (c.source === "fk" ? `${fkAlias(c.fk!)}."${c.refColumn}" AS "${c.key}"` : `t."${c.key}"`))
    .join(", ");

  // Orden:
  //  - campo foráneo (id_equipo.clave_equipo) -> su columna en la tabla unida;
  //  - llave foránea mostrada -> su primera columna visible (alfabético por
  //    nombre_marca, no por el número de id_marca);
  //  - columna propia -> t."columna".
  const orderField = catalog.fields.get(q.orderBy) ?? catalog.fields.get(columns[0].name)!;
  const firstFkColumn = reportColumns.find((c) => c.fk === q.orderBy);
  const orderExpr = firstFkColumn
    ? `${fkAlias(q.orderBy)}."${firstFkColumn.refColumn}"`
    : fieldExpr(orderField);

  // JOIN de la consulta principal: columnas mostradas + filtros + orden.
  const usedFks = new Set([
    ...reportColumns.flatMap((c) => (c.fk ? [c.fk] : [])),
    ...filterFks,
    ...(orderField.fk ? [orderField.fk] : []),
  ]);
  const selectSql = `SELECT ${select}
       FROM "${q.table}" AS t
       ${joinsFor(usedFks)}
       ${where.sql}
      ORDER BY ${orderExpr} ${q.dir === "desc" ? "DESC" : "ASC"} NULLS LAST, t."${columns[0].name}"`;

  return { countSql, selectSql, params: where.params };
}

/**
 * Sección 04 · Filas de la tabla elegida con las columnas finales del
 * reporte (las llaves foráneas ya sustituidas por las columnas de su tabla
 * mediante LEFT JOIN), filtradas, ordenadas y paginadas. Los valores se
 * devuelven como texto listo para mostrar.
 *
 * @param columns todas las columnas de la tabla (para validar los filtros).
 * @param reportColumns columnas finales (ver buildReportColumns).
 */
export async function getRows(
  q: ReporterQuery,
  columns: ColumnInfo[],
  reportColumns: ReportColumn[],
  foreignKeys: ForeignKeyInfo[],
): Promise<RowsPage> {
  const { countSql, selectSql, params } = buildRowsSql(q, columns, reportColumns, foreignKeys);

  const [{ total }] = await query<{ total: number }>(countSql, params);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(q.page, totalPages); // evita páginas fuera de rango

  // LIMIT y OFFSET también viajan como parámetros.
  const n = params.length;
  const raw = await query<Record<string, unknown>>(
    `${selectSql}
      LIMIT $${n + 1} OFFSET $${n + 2}`,
    [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE],
  );

  const rows: Row[] = raw.map((record) =>
    Object.fromEntries(reportColumns.map((c) => [c.key, formatCell(record[c.key], c.type)])),
  );

  return { rows, total, page, pageSize: PAGE_SIZE, totalPages };
}

/**
 * Exportación (Excel / PDF) · TODOS los registros que cumplen los filtros
 * (sin paginar, hasta `limit`), con las mismas columnas y el mismo orden que
 * la sección 04. Los valores se devuelven crudos (enteros como número,
 * fechas como "YYYY-MM-DD", NULL como null) para que la hoja use tipos reales.
 */
export async function getAllRows(
  q: ReporterQuery,
  columns: ColumnInfo[],
  reportColumns: ReportColumn[],
  foreignKeys: ForeignKeyInfo[],
  limit: number = EXPORT_MAX_ROWS,
): Promise<Record<string, unknown>[]> {
  const { selectSql, params } = buildRowsSql(q, columns, reportColumns, foreignKeys);
  return query<Record<string, unknown>>(
    `${selectSql}
      LIMIT $${params.length + 1}`,
    [...params, limit],
  );
}

/**
 * Sección 05 · Indicadores consolidados del departamento.
 * El cumplimiento considera solo los mantenimientos programados hasta la
 * fecha de corte (los futuros todavía no pueden estar realizados).
 */
export async function getKpis(): Promise<Kpis> {
  const [row] = await query<{
    equipos: number;
    equipos_con_falla: number;
    mantenimientos_pendientes: number;
    cumplimiento: number | null;
  }>(
    `SELECT
       (SELECT COUNT(*) FROM equipo)::int AS equipos,
       (SELECT COUNT(*)
          FROM equipo e
          JOIN estado_operativo s ON s.id_estado = e.id_estado
         WHERE s.nombre_estado IN ('Con falla', 'Fuera de servicio'))::int AS equipos_con_falla,
       (SELECT COUNT(*) FROM mantenimiento WHERE estatus = 'Pendiente')::int AS mantenimientos_pendientes,
       (SELECT ROUND(100.0 * COUNT(*) FILTER (WHERE estatus = 'Realizado') / NULLIF(COUNT(*), 0), 1)
          FROM mantenimiento
         WHERE fecha_programada <= $1)::float AS cumplimiento`,
    [FECHA_CORTE],
  );

  return {
    equipos: row.equipos,
    equiposConFalla: row.equipos_con_falla,
    mantenimientosPendientes: row.mantenimientos_pendientes,
    cumplimiento: row.cumplimiento ?? 0,
  };
}
