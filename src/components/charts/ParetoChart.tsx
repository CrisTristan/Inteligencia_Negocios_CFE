"use client";
/**
 * Diagrama de Pareto: barras de frecuencia ordenadas de mayor a menor y la
 * línea del % acumulado, con todos los elementos del diagrama clásico:
 *
 *   - eje izquierdo: número de fallas, de 0 al TOTAL;
 *   - eje derecho: % acumulado, de 0 a 100 %. Como el total equivale al 100 %,
 *     los dos ejes son la MISMA escala con dos lecturas (no dos medidas
 *     distintas), y la línea arranca justo en la punta de la primera barra;
 *   - línea punteada del umbral 80 % y corte vertical entre los "pocos
 *     vitales" (barras azules) y los "muchos triviales" (barras grises, zona
 *     sombreada);
 *   - el número de fallas en cada barra y el % acumulado en cada punto.
 *
 * @example
 *   <ParetoChart rows={d.pareto.rows} total={d.pareto.totalFallas} vitales={d.pareto.vitales} />
 */
import type { CSSProperties } from "react";
import { Chart as ChartJs } from "react-chartjs-2";
import type { ChartData, ChartOptions, Plugin } from "chart.js";
import "./setup";
import { useChartTheme } from "./useChartTheme";
import { NEUTRAL, PARETO_UMBRAL, SERIES } from "@/config/charts";
import type { ChartColor, ParetoRow } from "@/types/charts";

interface ParetoChartProps {
  rows: ParetoRow[];
  /** Total de fallas (= 100 %). */
  total: number;
  /** Cuántas causas son "pocos vitales". */
  vitales: number;
  /** Alto en px (por defecto 420). */
  height?: number;
}

/** Espacio arriba del área de la gráfica para los rótulos de zona. */
const TOP_PADDING = 44;

/** Parte una etiqueta larga en renglones de ~16 caracteres (eje X sin rotar). */
function wrap(text: string, max = 16): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line && (line + " " + word).length > max) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Texto con halo del color de la tarjeta, para que se lea sobre líneas y barras. */
function haloText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, halo: string) {
  ctx.lineJoin = "round";
  ctx.lineWidth = 4;
  ctx.strokeStyle = halo;
  ctx.strokeText(text, x, y);
  ctx.fillText(text, x, y);
}

/**
 * Dibuja las anotaciones del Pareto: zona sombreada de los triviales (antes
 * de las barras) y, encima de todo, umbral 80 %, corte vertical, rótulos de
 * zona, valores de las barras y % acumulado de cada punto.
 */
const paretoMarks: Plugin<"bar" | "line"> = {
  id: "paretoMarks",

  beforeDatasetsDraw(chart, _args, opts) {
    if (!opts || !("umbral" in opts)) return;
    const bars = chart.getDatasetMeta(0).data;
    const { top, bottom, right } = chart.chartArea;
    if (opts.vitales <= 0 || opts.vitales >= bars.length) return;

    const cutX = (bars[opts.vitales - 1].x + bars[opts.vitales].x) / 2;
    const { ctx } = chart;
    ctx.save();
    ctx.fillStyle = opts.zone;
    ctx.fillRect(cutX, top, right - cutX, bottom - top);
    ctx.restore();
  },

  afterDatasetsDraw(chart, _args, opts) {
    if (!opts || !("umbral" in opts)) return;
    const { ctx, chartArea, scales } = chart;
    const { top, bottom, left, right } = chartArea;
    const bars = chart.getDatasetMeta(0).data;
    const points = chart.getDatasetMeta(1).data;
    const counts = chart.data.datasets[0].data as number[];
    const acum = chart.data.datasets[1].data as number[];
    const font = (weight: number, size: number) => `${weight} ${size}px ${opts.font}`;

    ctx.save();

    // ---- Umbral 80 % (horizontal, punteada) ----
    const yUmbral = scales.y2.getPixelForValue(opts.umbral);
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = opts.muted;
    ctx.beginPath();
    ctx.moveTo(left, yUmbral);
    ctx.lineTo(right, yUmbral);
    ctx.stroke();

    ctx.font = font(600, 11);
    ctx.fillStyle = opts.muted;
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    haloText(ctx, `Regla ${opts.umbral}/${100 - opts.umbral}`, left + 6, yUmbral - 4, opts.surface);

    // ---- Corte vertical entre vitales y triviales ----
    const hasCut = opts.vitales > 0 && opts.vitales < bars.length;
    const cutX = hasCut ? (bars[opts.vitales - 1].x + bars[opts.vitales].x) / 2 : right;
    if (hasCut) {
      ctx.strokeStyle = opts.muted; // haloText dejó el trazo en el color de la tarjeta
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cutX, top - 18);
      ctx.lineTo(cutX, bottom);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // ---- Rótulos de zona (en el margen superior) ----
    ctx.font = font(700, 10);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = opts.text;
    const zoneY = top - 30;
    const nVital = Math.min(opts.vitales, bars.length);
    if (nVital > 0) {
      ctx.fillText(
        `POCOS VITALES · ${nVital} ${nVital === 1 ? "CAUSA" : "CAUSAS"}`,
        (left + cutX) / 2,
        zoneY,
      );
    }
    if (hasCut) {
      const nTrivial = bars.length - nVital;
      ctx.fillStyle = opts.muted;
      ctx.fillText(
        `MUCHOS TRIVIALES · ${nTrivial}`,
        (cutX + right) / 2,
        zoneY,
      );
    }

    // ---- Número de fallas dentro de cada barra (o encima si es muy baja) ----
    ctx.font = font(700, 11);
    ctx.textAlign = "center";
    bars.forEach((bar, i) => {
      const { x, y, base } = bar.getProps(["x", "y", "base"]) as { x: number; y: number; base: number };
      const label = String(counts[i] ?? "");
      // Dentro de la barra, debajo del punto de la línea (que en la primera
      // barra cae justo en la punta).
      if (base - y >= 26) {
        ctx.textBaseline = "top";
        ctx.fillStyle = i < opts.vitales ? opts.onBar : opts.text;
        ctx.fillText(label, x, y + 10);
      } else {
        ctx.textBaseline = "bottom";
        ctx.fillStyle = opts.text;
        ctx.fillText(label, x, y - 4);
      }
    });

    // ---- % acumulado sobre cada punto de la línea ----
    // Con un fondo del color de la tarjeta, para que la línea del umbral o la
    // cuadrícula no atraviesen el número.
    ctx.font = font(600, 11);
    ctx.textBaseline = "bottom";
    points.forEach((pt, i) => {
      const text = `${acum[i]} %`;
      const w = ctx.measureText(text).width;
      ctx.fillStyle = opts.surface;
      ctx.fillRect(pt.x - w / 2 - 3, pt.y - 9 - 13, w + 6, 15);
      ctx.fillStyle = opts.text;
      ctx.fillText(text, pt.x, pt.y - 9);
    });

    ctx.restore();
  },
};

export function ParetoChart({ rows, total, vitales, height = 420 }: ParetoChartProps) {
  const theme = useChartTheme();

  if (rows.length === 0 || total === 0) {
    return (
      <p className="py-8 text-center text-xs text-slate-500">
        Sin mantenimientos correctivos con los filtros elegidos.
      </p>
    );
  }

  const blue = theme.resolve(SERIES.blue);
  const gray = theme.resolve(NEUTRAL);
  const orange = theme.resolve(SERIES.orange);

  const data: ChartData<"bar" | "line", number[], string[]> = {
    labels: rows.map((r) => wrap(r.label)),
    datasets: [
      {
        type: "bar",
        label: "Fallas",
        data: rows.map((r) => r.value),
        yAxisID: "y",
        backgroundColor: rows.map((r) => (r.vital ? blue : gray)),
        borderRadius: { topLeft: 4, topRight: 4, bottomLeft: 0, bottomRight: 0 },
        borderSkipped: "start",
        categoryPercentage: 0.82,
        barPercentage: 0.94,
        maxBarThickness: 84,
        order: 2,
      },
      {
        type: "line",
        label: "% acumulado",
        data: rows.map((r) => r.acumulado),
        yAxisID: "y2",
        borderColor: orange,
        backgroundColor: orange,
        borderWidth: 2,
        pointRadius: 4.5,
        pointHoverRadius: 6.5,
        pointBorderColor: theme.surface,
        pointBorderWidth: 2,
        tension: 0,
        order: 1, // encima de las barras
      },
    ],
  };

  const axisTitle = (text: string) => ({
    display: true,
    text,
    color: theme.tick,
    font: { size: 11, weight: 600 as const },
  });

  const options: ChartOptions<"bar" | "line"> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 400 },
    layout: { padding: { top: TOP_PADDING } },
    interaction: { mode: "index", intersect: false },
    scales: {
      x: {
        grid: { display: false },
        border: { color: theme.grid },
        ticks: { color: theme.text, font: { size: 11 }, maxRotation: 0, autoSkip: false },
      },
      // Misma escala que y2: el total de fallas equivale al 100 %.
      y: {
        position: "left",
        min: 0,
        max: total,
        grid: { display: false },
        border: { color: theme.grid },
        ticks: { color: theme.tick, font: { size: 11 }, precision: 0 },
        // El tope (= total = 100 %) siempre se rotula; si queda pegado a la
        // marca anterior (96 y 90), se quita esa marca para que no se encimen.
        afterBuildTicks: (axis) => {
          const t = axis.ticks;
          if (t.length >= 3) {
            const step = t[1].value - t[0].value;
            const gap = t[t.length - 1].value - t[t.length - 2].value;
            if (gap < step * 0.75) t.splice(t.length - 2, 1);
          }
        },
        title: axisTitle("Número de fallas"),
      },
      y2: {
        position: "right",
        min: 0,
        max: 100,
        grid: { color: theme.grid },
        border: { color: theme.grid },
        ticks: { color: theme.tick, font: { size: 11 }, stepSize: 20, callback: (v) => `${v} %` },
        title: axisTitle("% acumulado"),
      },
    },
    plugins: {
      legend: { display: false }, // leyenda en HTML, arriba de la gráfica
      tooltip: {
        boxPadding: 4,
        callbacks: {
          title: (items) => rows[items[0]?.dataIndex ?? 0]?.label ?? "",
          label: (item) => {
            const r = rows[item.dataIndex];
            return item.datasetIndex === 0
              ? ` Fallas: ${r.value} (${r.pct} % del total)`
              : ` Acumulado: ${r.acumulado} %`;
          },
          afterBody: (items) => {
            const r = rows[items[0]?.dataIndex ?? 0];
            return r ? `\n${r.vital ? "Pocos vitales: atender primero" : "Muchos triviales"}` : "";
          },
        },
      },
      paretoMarks: {
        umbral: PARETO_UMBRAL,
        vitales,
        text: theme.text,
        muted: theme.tick,
        surface: theme.surface,
        zone: theme.mode === "dark" ? "rgba(148, 163, 184, 0.07)" : "rgba(100, 116, 139, 0.06)",
        onBar: "#ffffff",
        font: theme.font,
      },
    },
  };

  return (
    <div>
      <ParetoLegend />
      {/* En pantallas angostas la gráfica se desplaza dentro de la tarjeta. */}
      <div className="-mx-1 overflow-x-auto px-1">
        <div className="min-w-[640px]" style={{ height }}>
          <ChartJs
            type="bar"
            role="img"
            aria-label={`Diagrama de Pareto de causas de falla: ${vitales} de ${rows.length} causas forman los pocos vitales`}
            data={data}
            options={options}
            plugins={[paretoMarks]}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * Pasa los dos tonos de un ChartColor como variables CSS; las clases
 * `*-(--c-l) dark:*-(--c-d)` eligen el del modo activo. Así el HTML del
 * servidor y el del navegador coinciden (el servidor no conoce el tema).
 */
function colorVars(color: ChartColor): CSSProperties {
  const { light, dark } = typeof color === "string" ? { light: color, dark: color } : color;
  return { "--c-l": light, "--c-d": dark } as CSSProperties;
}

/** Leyenda: qué es cada barra, la línea y el umbral. */
function ParetoLegend() {
  const item = "flex items-center gap-2";
  const swatch = "h-2.5 w-2.5 rounded-sm bg-(--c-l) dark:bg-(--c-d)";
  return (
    <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-700">
      <li className={item}>
        <span className={swatch} style={colorVars(SERIES.blue)} />
        Pocos vitales (hasta el {PARETO_UMBRAL} %)
      </li>
      <li className={item}>
        <span className={swatch} style={colorVars(NEUTRAL)} />
        Muchos triviales
      </li>
      <li className={item}>
        <svg
          width="22"
          height="10"
          aria-hidden="true"
          className="fill-(--c-l) stroke-(--c-l) dark:fill-(--c-d) dark:stroke-(--c-d)"
          style={colorVars(SERIES.orange)}
        >
          <line x1="0" y1="5" x2="22" y2="5" strokeWidth="2" />
          <circle cx="11" cy="5" r="3.5" stroke="none" />
        </svg>
        % acumulado (eje derecho)
      </li>
      <li className={item}>
        <svg width="22" height="10" aria-hidden="true" className="stroke-slate-500">
          <line x1="0" y1="5" x2="22" y2="5" strokeWidth="1.5" strokeDasharray="5 3" />
        </svg>
        Umbral {PARETO_UMBRAL} %
      </li>
    </ul>
  );
}
