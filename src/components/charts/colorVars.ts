import type { CSSProperties } from "react";
import type { ChartColor } from "@/types/charts";

/**
 * Pasa los dos tonos de un ChartColor como variables CSS (`--c-l` y `--c-d`);
 * las clases `*-(--c-l) dark:*-(--c-d)` eligen el del modo activo. Así el HTML
 * del servidor y el del navegador coinciden (el servidor no conoce el tema).
 */
export function colorVars(color: ChartColor): CSSProperties {
  const { light, dark } = typeof color === "string" ? { light: color, dark: color } : color;
  return { "--c-l": light, "--c-d": dark } as CSSProperties;
}
