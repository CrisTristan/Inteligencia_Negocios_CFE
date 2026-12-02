import { Suspense } from "react";
import { AppBar } from "@/components/layout/AppBar";
import { PageHeader } from "@/components/layout/PageHeader";
import { CompanySection } from "@/components/reporter/CompanySection";
import { DocumentSection } from "@/components/reporter/DocumentSection";
import { QuerySection } from "@/components/reporter/QuerySection";
import { PreviewSection } from "@/components/reporter/PreviewSection";
import { TotalsSection } from "@/components/reporter/TotalsSection";
import { ValidationSection } from "@/components/reporter/ValidationSection";
import { NotesSection } from "@/components/reporter/NotesSection";
import { TABLE_CATALOG } from "@/config/reporter";
import { RememberView } from "@/components/layout/RememberView";
import { buildReportColumns, defaultRelations } from "@/lib/reportColumns";
import { reporterHref } from "@/lib/url";
import { todayISO } from "@/lib/format";
import {
  getColumns,
  getForeignKeys,
  getKpis,
  getRows,
  getTables,
  resolveQuery,
  resolveTable,
} from "@/lib/queries/reporter";

/**
 * Vista /reporter · Constructor de reportes de inventario y mantenimiento.
 *
 * Next.js 16 con `cacheComponents`: todo lo que depende de la petición
 * (searchParams y consultas a la base) debe ir dentro de <Suspense>. Por eso
 * la página se divide en:
 *   - un "shell" estático (barra y encabezado) que se envía de inmediato;
 *   - <ReporterContent>, que lee la URL, consulta PostgreSQL y se transmite
 *     (streaming) cuando los datos están listos.
 */
export default function ReporterPage({ searchParams }: PageProps<"/reporter">) {
  return (
    <>
      <AppBar />
      <main className="mx-auto max-w-[1440px] space-y-4 px-4 py-8 sm:px-8 lg:px-16">
        <PageHeader />
        <Suspense fallback={<ReporterSkeleton />}>
          <ReporterContent searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

/** Lee los parámetros de la URL, consulta la base y arma las 7 secciones. */
async function ReporterContent({
  searchParams,
}: {
  searchParams: PageProps<"/reporter">["searchParams"];
}) {
  const params = await searchParams;

  // 1) Tabla validada contra la lista blanca, sus columnas reales y sus
  //    llaves foráneas (con los detalles de cada tabla referenciada).
  const table = resolveTable(params);
  const [columns, foreignKeys] = await Promise.all([getColumns(table), getForeignKeys(table)]);

  // 2) Campos, columnas foráneas, filtros, orden, dirección y página
  //    validados contra esas columnas.
  const query = resolveQuery(params, columns, table, foreignKeys);

  // 3) Columnas finales de la sección 04: cada llave foránea se sustituye
  //    por las columnas elegidas de su tabla.
  const reportColumns = buildReportColumns(query.fields, query.relations, columns, foreignKeys);

  // 4) Consultas independientes en paralelo.
  const [tables, data, kpis] = await Promise.all([
    getTables(),
    getRows(query, columns, reportColumns, foreignKeys),
    getKpis(),
  ]);

  const { label } = TABLE_CATALOG[table];
  const hrefDefaults = { totalColumns: columns.length, relations: defaultRelations(foreignKeys) };

  // Fecha de emisión: la editada en la sección 02 o, por defecto, la de hoy.
  const today = todayISO();
  const fechaEmision = query.emision ?? today;

  return (
    <>
      {/* La barra de navegación vuelve a esta consulta al regresar al
          reporteador (sin la fecha editada: al volver se emite con la de hoy). */}
      <RememberView base="/reporter" href={reporterHref(query, { emision: null }, hrefDefaults)} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <CompanySection />
        <DocumentSection
          tableLabel={label}
          fechaEmision={fechaEmision}
          today={today}
          query={query}
          hrefDefaults={hrefDefaults}
        />
      </div>
      <QuerySection
        tables={tables}
        columns={columns}
        foreignKeys={foreignKeys}
        query={query}
        hrefDefaults={hrefDefaults}
      />
      <PreviewSection
        title={`Reporte de ${label.toLowerCase()}`}
        columns={reportColumns}
        allColumns={columns}
        foreignKeys={foreignKeys}
        data={data}
        fechaEmision={fechaEmision}
        query={query}
        hrefDefaults={hrefDefaults}
      />
      <TotalsSection totalRegistros={data.total} kpis={kpis} />
      <ValidationSection />
      <NotesSection />
    </>
  );
}

/** Marcadores grises que se muestran mientras llegan los datos. */
function ReporterSkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-label="Cargando reporte">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="h-48 rounded-xl bg-surface" />
        <div className="h-48 rounded-xl bg-surface" />
      </div>
      <div className="h-96 rounded-xl bg-surface" />
      <div className="h-[32rem] rounded-xl bg-surface" />
    </div>
  );
}
