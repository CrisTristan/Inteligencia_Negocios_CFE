/**
 * Mapa de calor de fallas: filas = subestaciones, columnas = meses del año y
 * el color de cada celda = número de mantenimientos correctivos (verde =
 * pocas fallas → amarillo → naranja → rojo = muchas).
 *
 * Es una tabla HTML que se renderiza en el servidor (no usa Chart.js): el
 * color sale de `color-mix()` entre los tonos de HEAT_STOPS, así que
 * funciona en modo claro y oscuro sin JavaScript.
 *
 *   - Fila roja de punta a punta  → subestación con problemas crónicos.
 *   - Columna roja                → mes problemático en toda la zona.
 *   - Celda roja aislada          → evento puntual que vale investigar.
 *
 * @example
 *   <HeatmapChart data={d.heatmap} />
 */
import { TEMPORADA_LLUVIAS } from "@/config/charts";
import { MONTHS_SHORT } from "@/lib/format";
import type { HeatmapData } from "@/types/charts";

/**
 * Escala de color de menos a más fallas. Son tonos claros (400) para que el
 * número en negro se lea bien en todos, en modo claro y oscuro.
 */
const HEAT_STOPS = ["#4ade80", "#facc15", "#fb923c", "#ef4444"]; // verde, amarillo, naranja, rojo

/**
 * Fondo de una celda con `value` fallas (> 0): 1 falla = verde, el máximo =
 * rojo; los valores intermedios se interpolan entre los colores de la escala.
 */
function heatBg(value: number, max: number): string {
  const t = max <= 1 ? 1 : (value - 1) / (max - 1); // 0..1
  const pos = t * (HEAT_STOPS.length - 1);
  const i = Math.min(Math.floor(pos), HEAT_STOPS.length - 2);
  const pct = Math.round((pos - i) * 100);
  return `color-mix(in oklab, ${HEAT_STOPS[i + 1]} ${pct}%, ${HEAT_STOPS[i]})`;
}

/** Texto de las celdas con color: casi negro en claro, negro en oscuro. */
const HEAT_TEXT = "font-semibold text-slate-900 dark:text-black";

const plural = (n: number) => `${n} ${n === 1 ? "falla" : "fallas"}`;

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
    <div>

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
                {r.values.map((v, i) => (
                  <td
                    key={i}
                    title={`${r.label} · ${MONTHS_SHORT[i]}: ${plural(v)}`}
                    className={`h-9 rounded-[4px] text-center tabular-nums ${
                      v <= 0 ? "bg-slate-50 text-slate-400" : HEAT_TEXT
                    }`}
                    style={v > 0 ? { background: heatBg(v, max) } : undefined}
                  >
                    {v === 0 ? <span aria-label="0">·</span> : v}
                  </td>
                ))}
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
              className={`flex h-5 min-w-7 items-center justify-center rounded-sm px-1 text-[10px] tabular-nums ${HEAT_TEXT}`}
              style={{ background: heatBg(v, max) }}
            >
              {v}
            </span>
          ))}
        </span>
        Más fallas por mes
      </span>
    </div>
  );
}
