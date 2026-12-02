/**
 * Tipos de la vista /charts (tablero de gráficas). Los comparten la capa de
 * datos (src/lib/queries/charts.ts) y los componentes de gráficas.
 */

/** Color de una serie: fijo o con un tono distinto para modo claro/oscuro. */
export type ChartColor = string | { light: string; dark: string };

/** Una serie de datos para ColumnChart / LineChart. */
export interface ChartDataset {
  label: string;
  /** `null` = sin dato (la línea se corta en ese punto). */
  data: (number | null)[];
  color: ChartColor;
}

/** Filtros aplicados (ya validados); `null` = "Todos". */
export interface ChartFilters {
  zona: string | null;
  tipo: number | null;
  anio: number | null;
}

/** Opciones de los selectores de filtro, leídas de la base. */
export interface ChartFilterOptions {
  zonas: string[];
  tipos: { id: number; nombre: string }[];
  anios: number[];
}

/** Par etiqueta-valor de una gráfica de barras horizontales. */
export interface LabeledValue {
  label: string;
  value: number;
}

/** Todo lo que pinta el tablero, calculado con los filtros aplicados. */
export interface DashboardData {
  kpis: {
    equipos: number;
    tipos: number;
    funcionando: number;
    conFalla: number;
    fueraServicio: number;
    realizados: number;
    realizadosPreventivos: number;
    realizadosCorrectivos: number;
    pendientes: number;
    vencidos: number;
    programados: number;
    /** % de preventivos realizados sobre los programados hasta el corte; null si no hay. */
    cumplimiento: number | null;
  };
  porTipo: LabeledValue[];
  porEstado: LabeledValue[];
  porMarca: LabeledValue[];
  /** Una entrada por mes del rango: "2025-01", ... */
  porMes: { mes: string; realizados: number; vencidos: number; programados: number }[];
  /** % de cumplimiento preventivo por año, 12 meses (null = sin dato o posterior al corte). */
  cumplimientoMensual: { anio: number; data: (number | null)[] }[];
  pareto: ParetoData;
  heatmap: HeatmapData;
}

/** Una barra del Pareto: una causa de falla con su peso y su acumulado. */
export interface ParetoRow extends LabeledValue {
  /** % de esta causa sobre el total de fallas (1 decimal). */
  pct: number;
  /** % acumulado de mayor a menor, hasta esta causa (1 decimal). */
  acumulado: number;
  /** true = "pocos vitales": la causa empieza antes de llegar al 80 %. */
  vital: boolean;
}

/** Pareto de causas de falla (observaciones de los mantenimientos correctivos). */
export interface ParetoData {
  /** Todas las causas, de mayor a menor número de fallas. */
  rows: ParetoRow[];
  /** Total de correctivos (= 100 % del eje). */
  totalFallas: number;
  /** Cuántas causas forman los "pocos vitales". */
  vitales: number;
  /** % de fallas que explican esas causas vitales. */
  pctVitales: number;
}

/** Una fila del mapa de calor: una subestación con sus fallas por mes. */
export interface HeatmapRow {
  label: string;
  /** 12 valores, Ene–Dic: número de mantenimientos correctivos. */
  values: number[];
  total: number;
}

/** Mapa de calor de fallas (correctivos) por subestación y mes del año. */
export interface HeatmapData {
  /** Subestaciones de mayor a menor número de fallas. */
  rows: HeatmapRow[];
  /** Total de fallas de cada mes (12 valores). */
  colTotals: number[];
  /** Valor de la celda más alta (tope de la escala de color). */
  max: number;
  /** Total de fallas (= suma de todas las celdas). */
  total: number;
}
