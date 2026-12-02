/**
 * Mapa de calor de fallas: filas = subestaciones, columnas = meses del año y
 * el color de cada celda = número de mantenimientos correctivos (claro =
 * pocas fallas, oscuro = muchas).
 *
 * Es una tabla HTML que se renderiza en el servidor (no usa Chart.js): el
 * color sale de `color-mix()` entre rojo y amarillo (amarillo → naranja →
 * rojo), así que funciona en modo claro y oscuro sin JavaScript.
 *
 *   - Fila oscura de punta a punta  → subestación con problemas crónicos.
 *   - Columna oscura                → mes problemático en toda la zona.
 *   - Celda oscura aislada          → evento puntual que vale investigar.
 *
 * @example
 *   <HeatmapChart data={d.heatmap} />
 */
import { colorVars } from "./colorVars";
import { TEMPORADA_LLUVIAS } from "@/config/charts";
import { MONTHS_SHORT } from "@/lib/format";
import type { HeatmapData } from "@/types/charts";

/** Intensidad mínima para 1 falla: así se distingue de una celda en cero. */
const MIN_PCT = 15;

/** % de rojo de una celda (0 = sin fallas; de MIN_PCT a 100 según el máximo). */
function intensity(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0;
  return Math.round(MIN_PCT + ((100 - MIN_PCT) * value) / max);
}

/** Fondo de una celda: mezcla del rojo (--heat) con amarillo (pasa por naranja). */
function heatBg(pct: number): string {
  return `color-mix(in oklab, var(--heat) ${pct}%, #fde047)`;
}

/** Sobre los tonos oscuros el número va en blanco. */
const ON_DARK_PCT = 60;

const plural = (n: number) => `${n} ${n === 1 ? "falla" : "fallas"}`;

/** Clases que eligen el tono de --heat según el modo (ver colorVars). */
const HEAT_VARS = "[--heat:var(--c-l)] dark:[--heat:var(--c-d)]";

export function HeatmapChart({ data }: { data: HeatmapData }) {
  const { rows, colTotals, max, total } = data;

  if (rows.length === 0 || total === 0) {
    return (
      <p className="py-8 text-center text-xs text-slate-500">
        Sin mantenimientos correctivos con los filtros elegidos.
      </p>
    );
  }

  const { desde, hasta, nombre } = TEMPORADA_LLUVIAS;
  const inSeason = (i: number) => i + 1 >= desde && i + 1 <= hasta;

  return (
    <div className={HEAT_VARS} style={colorVars({ light: "#dc2626", dark: "#ef4444" })}>

      {/* En pantallas angostas la tabla se desplaza dentro de la tarjeta. */}
      <div className="-mx-1 overflow-x-auto px-1">
        <table className="w-full min-w-[760px] table-fixed border-separate border-spacing-[3px] text-xs">
          <caption className="sr-only">
            Número de mantenimientos correctivos por subestación y mes. Total: {plural(total)}.
          </caption>
          <colgroup>
            <col className="w-44" />
            {MONTHS_SHORT.map((m) => (
              <col key={m} />
            ))}
            <col className="w-14" />
          </colgroup>

          <thead>
            {/* Banda de la temporada de lluvias y huracanes */}
            <tr aria-hidden="true">
              <td />
              {desde > 1 && <td colSpan={desde - 1} />}
              <td
                colSpan={hasta - desde + 1}
                className="rounded-t-md border-b-2 border-slate-300 bg-slate-50 px-2 py-1 text-center text-[10px] font-semibold uppercase tracking-wide text-slate-500"
              >
                {nombre}
              </td>
              {hasta < 12 && <td colSpan={12 - hasta} />}
              <td />
            </tr>
            <tr className="text-[11px] text-slate-500">
              <th scope="col" className="sticky left-0 z-10 bg-surface px-2 py-1 text-left font-semibold">
                Subestación
              </th>
              {MONTHS_SHORT.map((m, i) => (
                <th
                  key={m}
                  scope="col"
                  className={`py-1 text-center font-semibold ${inSeason(i) ? "text-slate-700" : ""}`}
                >
                  {m}
                </th>
              ))}
              <th scope="col" className="py-1 text-right font-semibold">
                Total
              </th>
            </tr>
          </thead>

          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 truncate bg-surface px-2 text-left font-medium text-slate-700"
                  title={r.label}
                >
                  {r.label}
                </th>
                {r.values.map((v, i) => {
                  const pct = intensity(v, max);
                  return (
                    <td
                      key={i}
                      title={`${r.label} · ${MONTHS_SHORT[i]}: ${plural(v)}`}
                      className={`h-9 rounded-[4px] text-center tabular-nums ${
                        pct === 0
                          ? "bg-slate-50 text-slate-400"
                          : pct >= ON_DARK_PCT
                            ? "font-semibold text-white dark:text-black"
                            : "font-semibold text-slate-900 dark:text-black"
                      }`}
                      style={pct > 0 ? { background: heatBg(pct) } : undefined}
                    >
                      {v === 0 ? <span aria-label="0">·</span> : v}
                    </td>
                  );
                })}
                <td className="pr-1 text-right font-semibold tabular-nums text-slate-900">{r.total}</td>
              </tr>
            ))}
          </tbody>

          <tfoot>
            <tr className="text-slate-700">
              <th
                scope="row"
                className="sticky left-0 z-10 border-t border-line bg-surface px-2 pt-2 text-left font-semibold"
              >
                Total
              </th>
              {colTotals.map((v, i) => (
                <td key={i} className="border-t border-line pt-2 text-center font-semibold tabular-nums">
                  {v}
                </td>
              ))}
              <td className="border-t border-line pt-2 pr-1 text-right font-bold tabular-nums text-slate-900">
                {total}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <HeatmapLegend max={max} />
    </div>
  );
}

/**
 * Leyenda discreta: una muestra por valor (o 5 muestras si el máximo es alto),
 * con los mismos tonos que las celdas.
 */
function HeatmapLegend({ max }: { max: number }) {
  const samples =
    max <= 6
      ? Array.from({ length: max }, (_, i) => i + 1)
      : [...new Set([1, 0.25, 0.5, 0.75, 1].map((f, i) => (i === 0 ? 1 : Math.max(1, Math.round(f * max)))))];

  return (
    <div className="mx-auto mt-3 flex w-fit max-w-full flex-wrap items-center justify-center gap-x-5 gap-y-2 rounded-lg border border-line px-4 py-2 text-xs text-slate-700">
      <span className="flex items-center gap-2">
        <span className="h-3 w-5 rounded-sm border border-line bg-slate-50" aria-hidden="true" />
        Sin fallas
      </span>
      <span className="flex items-center gap-2">
        Menos
        <span className="flex gap-0.5" aria-hidden="true">
          {samples.map((v) => (
            <span
              key={v}
              className="flex h-5 min-w-7 items-center justify-center rounded-sm px-1 text-[10px] font-semibold tabular-nums"
              style={{ background: heatBg(intensity(v, max)) }}
            >
              <span
                className={`${intensity(v, max) >= ON_DARK_PCT ? "text-white" : "text-slate-900"} dark:text-black`}
              >
                {v}
              </span>
            </span>
          ))}
        </span>
        Más fallas por mes
      </span>
    </div>
  );
}
