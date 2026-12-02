/**
 * Registro único de Chart.js (lo importan los tres componentes de gráficas).
 * Chart.js es modular: solo se registran las piezas que se usan, así el
 * paquete que llega al navegador es más pequeño.
 */
import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  type ChartType,
} from "chart.js";

// Los controladores se registran aquí para la gráfica mixta (barras + línea)
// del Pareto, que no usa los componentes <Bar>/<Line> de react-chartjs-2.
Chart.register(
  CategoryScale,
  LinearScale,
  BarController,
  BarElement,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  Legend,
);

/** Opciones de los plugins propios. */
declare module "chart.js" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface PluginOptionsByType<TType extends ChartType> {
    /** Valor al final de cada barra (HorizontalChart). */
    valueLabels?: { color: string; font: string } | false;
    /** Anotaciones del diagrama de Pareto (ParetoChart). */
    paretoMarks?: ParetoMarksOptions | false;
  }
}

export interface ParetoMarksOptions {
  /** Umbral en % (80). */
  umbral: number;
  /** Cuántas barras (desde la izquierda) son "pocos vitales". */
  vitales: number;
  /** Colores ya resueltos para el modo activo. */
  text: string;
  muted: string;
  surface: string;
  zone: string;
  /** Texto sobre barras de color sólido. */
  onBar: string;
  /** Familia tipográfica. */
  font: string;
}

export { Chart };
