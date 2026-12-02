# Diagrama de Pareto · causas de falla

Explicación del diagrama de Pareto de la vista **/charts**: de dónde salen los datos, cómo se transforman y cómo se dibujan en pantalla. También se explica `ChartCard`, el marco que envuelve a esta (y a todas) las gráficas del tablero.

Archivos que intervienen:

| Capa | Archivo | Qué hace |
|------|---------|----------|
| Datos (servidor) | [src/lib/queries/charts.ts](../src/lib/queries/charts.ts) | Consulta SQL de causas y función `buildPareto` |
| Tipos | [src/types/charts.ts](../src/types/charts.ts) | `ParetoRow` y `ParetoData` |
| Configuración | [src/config/charts.ts](../src/config/charts.ts) | `PARETO_UMBRAL = 80` y la paleta de colores |
| Página (servidor) | [src/app/charts/page.tsx](../src/app/charts/page.tsx) | Une datos, `ChartCard` y `ParetoChart` |
| Marco | [src/components/dashboard/ChartCard.tsx](../src/components/dashboard/ChartCard.tsx) | Título, meta, nota y tabla de datos |
| Gráfica (cliente) | [src/components/charts/ParetoChart.tsx](../src/components/charts/ParetoChart.tsx) | Dibuja barras, línea y anotaciones con Chart.js |
| Soporte | [setup.ts](../src/components/charts/setup.ts), [useChartTheme.ts](../src/components/charts/useChartTheme.ts), [colorVars.ts](../src/components/charts/colorVars.ts) | Registro de Chart.js, colores del tema |

---

## 1. Qué es un diagrama de Pareto

Es una gráfica que responde: **¿qué pocas causas explican la mayoría de los problemas?** Se basa en la regla 80/20: por lo general, alrededor del 20 % de las causas produce el 80 % de las fallas.

Tiene dos partes:

- **Barras** de frecuencia (número de fallas por causa), ordenadas de mayor a menor.
- **Línea** del porcentaje acumulado, que va sumando cada causa hasta llegar al 100 %.

Las causas de la izquierda, hasta cruzar el 80 %, son los **"pocos vitales"** (atenderlas primero da el mayor beneficio). El resto son los **"muchos triviales"**.

---

## 2. Recorrido de los datos

```
 PostgreSQL                 Servidor (Node)                        Navegador
 ──────────                 ───────────────                        ─────────
 tabla mantenimiento  ──►  getDashboard()                          
 (correctivos,             └─ consulta "causas"                    
  observaciones)              (label, value) ordenadas             
                           buildPareto(causas)                     
                           └─ pct, acumulado, vital,              
                              totalFallas, vitales, pctVitales    
                                    │                              
                           page.tsx (Server Component)             
                           ├─ <ChartCard>  título, meta, MiniStats,
                           │               nota, tabla             
                           └─ <ParetoChart rows total vitales> ──► "use client"
                                                                   Chart.js dibuja en <canvas>
```

Todo el cálculo pesado ocurre **en el servidor**. Al navegador solo viaja el arreglo ya listo (`rows`, `total`, `vitales`) como props del componente cliente.

### 2.1 Filtros: la URL manda

Los filtros **Zona**, **Tipo de equipo** y **Año** viven en la URL (`/charts?zona=…&tipo=…&anio=…`). En [page.tsx](../src/app/charts/page.tsx#L44-L48):

```ts
const params  = await searchParams;
const options = await getChartFilterOptions();          // zonas, tipos y años que existen en la base
const filters = resolveChartFilters(params, options);   // lista blanca: lo inválido se vuelve "Todos" (null)
const d       = await getDashboard(filters, options);   // todas las gráficas, incluido d.pareto
```

`resolveChartFilters` compara cada parámetro con los valores reales de la base; si alguien escribe `?zona=xyz`, se ignora. Cuando el usuario cambia un selector, [ChartFilters.tsx](../src/components/dashboard/ChartFilters.tsx) navega a la nueva URL y el servidor vuelve a calcular todo.

### 2.2 La consulta SQL

En [charts.ts:186-195](../src/lib/queries/charts.ts#L186-L195):

```sql
WITH eq AS (...), m AS (...)               -- equipos y mantenimientos ya filtrados
SELECT COALESCE(NULLIF(TRIM(m.observaciones), ''), 'Sin causa registrada') AS label,
       COUNT(*)::int AS value
  FROM m
 WHERE m.tipo_mantenimiento = 'Correctivo'
 GROUP BY 1
 ORDER BY value DESC, label
```

Paso a paso:

1. **CTE `eq`**: equipos filtrados por zona (`$1`) y tipo (`$2`). Si el parámetro es `NULL`, la condición `($1::text IS NULL OR u.zona = $1)` deja pasar todo.
2. **CTE `m`**: mantenimientos de esos equipos, filtrados por año (`$3`) de la fecha programada.
3. Solo se toman los **correctivos**: un correctivo es una falla que hubo que reparar. Se cuentan los realizados y los pendientes.
4. La **causa** es el texto de `observaciones`. `TRIM` quita espacios, `NULLIF(…, '')` convierte el texto vacío en `NULL` y `COALESCE` reemplaza ese `NULL` por `'Sin causa registrada'`. Así ninguna falla se pierde por no tener descripción.
5. `GROUP BY 1` agrupa por causa y `COUNT(*)` cuenta las fallas de cada una.
6. `ORDER BY value DESC, label`: de mayor a menor (requisito del Pareto); en un empate, por nombre, para que el orden sea siempre el mismo.

Los filtros viajan como parámetros (`$1`, `$2`, `$3`) y nunca se concatenan en el texto SQL, lo que evita la inyección SQL ([db.ts](../src/lib/db.ts)).

Resultado: un arreglo `LabeledValue[]`, por ejemplo:

```ts
[
  { label: "Falla de fuente de alimentación", value: 38 },
  { label: "Daño por descarga eléctrica",     value: 24 },
  ...
]
```

### 2.3 `buildPareto`: de conteos a Pareto

En [charts.ts:283-306](../src/lib/queries/charts.ts#L283-L306). Recorre las causas (ya ordenadas) una sola vez y le agrega a cada una tres campos:

| Campo | Cálculo | Significado |
|-------|---------|-------------|
| `pct` | `100 × value / total` | Peso de esta causa sobre el total |
| `acumulado` | `100 × suma / total` (la suma incluye esta causa) | Altura del punto de la línea naranja |
| `vital` | `antes < 80` | ¿La causa **empieza** antes del 80 %? |

```ts
let suma = 0;
const rows = causas.map((r) => {
  const antes = total > 0 ? (100 * suma) / total : 100;  // % acumulado ANTES de esta causa
  suma += r.value;
  return {
    ...r,
    pct:       round1((100 * r.value) / total),
    acumulado: round1((100 * suma) / total),
    vital:     antes < PARETO_UMBRAL,
  };
});
```

**¿Por qué `antes` y no `acumulado`?** Para que la causa que **cruza** el 80 % también cuente como vital. Si se usara `acumulado <= 80`, la causa que lleva la suma del 76 % al 86 % quedaría fuera y los vitales explicarían menos del 80 %.

Ejemplo con 100 fallas:

| Causa | Fallas | `antes` | `acumulado` | `vital` |
|-------|-------:|--------:|------------:|:-------:|
| A | 38 | 0 % | 38 % | ✔ |
| B | 24 | 38 % | 62 % | ✔ |
| C | 14 | 62 % | 76 % | ✔ |
| D | 10 | 76 % | **86 %** | ✔ (cruza el 80 %) |
| E | 8 | 86 % | 94 % | ✘ |
| F | 6 | 94 % | 100 % | ✘ |

Al final se arma el objeto `ParetoData` ([types/charts.ts:76-85](../src/types/charts.ts#L76-L85)):

```ts
{
  rows,                     // las 6 filas de arriba
  totalFallas: 100,         // = 100 % del eje
  vitales: 4,               // cuántas filas tienen vital = true
  pctVitales: 86,           // acumulado de la última vital
}
```

Los porcentajes se redondean a un decimal (`round1`). Si no hay fallas (`total = 0`) todo queda en 0 y la gráfica muestra un mensaje en lugar de dibujarse.

---

## 3. La página: cómo se arma la tarjeta

En [page.tsx:225-276](../src/app/charts/page.tsx#L225-L276) el Pareto se compone así:

```tsx
<ChartCard
  title="Diagrama de Pareto · causas de falla"
  meta="mantenimientos correctivos por causa · regla 80/20"
  footer={<p>Cómo se lee: …</p>}               // explicación con los números reales
  table={{ headers: [...], rows: p.rows.map(...) }}  // tabla accesible
>
  <dl> 4 × <MiniStat /> </dl>                  // lectura rápida
  <ParetoChart rows={p.rows} total={p.totalFallas} vitales={p.vitales} />
</ChartCard>
```

Dentro de la tarjeta, antes de la gráfica, hay cuatro **MiniStat** (indicadores compactos):

| MiniStat | Valor | Origen |
|----------|-------|--------|
| Fallas analizadas | `totalFallas` | Total de correctivos |
| Causas distintas | `rows.length` | Cuántas causas diferentes hay |
| Pocos vitales (resaltado) | `pctVitales %` | Qué % explican las causas vitales |
| Causa principal | `rows[0].pct %` | La barra más alta |

El `footer` redacta la conclusión con los datos ("Las **4 causas** a la izquierda del corte explican el **86 %** de los 100 correctivos…"), de modo que el usuario no tenga que interpretar la gráfica por su cuenta.

---

## 4. `ParetoChart`: cómo se dibuja

[ParetoChart.tsx](../src/components/charts/ParetoChart.tsx) es un **Client Component** (`"use client"`) porque Chart.js dibuja en un `<canvas>` del navegador.

### 4.1 Props

```ts
interface ParetoChartProps {
  rows: ParetoRow[];   // causas con value, pct, acumulado, vital
  total: number;       // total de fallas (= 100 %)
  vitales: number;     // cuántas causas son "pocos vitales"
  height?: number;     // alto en px, 420 por defecto
}
```

El componente **no calcula nada de negocio**: solo traduce los datos que ya vienen listos a la configuración de Chart.js.

### 4.2 Estado vacío

```tsx
if (rows.length === 0 || total === 0) {
  return <p>Sin mantenimientos correctivos con los filtros elegidos.</p>;
}
```

Si los filtros no dejan correctivos, se muestra un texto en lugar de una gráfica vacía.

### 4.3 Una gráfica mixta: barras + línea

Se usa el componente genérico `<Chart type="bar">` de `react-chartjs-2` con **dos datasets** de tipos distintos ([líneas 203-235](../src/components/charts/ParetoChart.tsx#L203-L235)):

| Dataset | Tipo | Datos | Eje | Estilo |
|---------|------|-------|-----|--------|
| `Fallas` | `bar` | `rows.map(r => r.value)` | `y` (izquierda) | Azul si `vital`, gris si no; esquinas superiores redondeadas |
| `% acumulado` | `line` | `rows.map(r => r.acumulado)` | `y2` (derecha) | Naranja, puntos con anillo del color de la tarjeta, sin curvatura (`tension: 0`) |

- El color de cada barra se decide **por barra**: `backgroundColor: rows.map(r => r.vital ? blue : gray)`.
- `order: 1` en la línea y `order: 2` en las barras hacen que la línea se pinte **encima**.
- Como es una gráfica mixta, [setup.ts](../src/components/charts/setup.ts) registra a mano `BarController` y `LineController` (Chart.js es modular y solo incluye lo que se registra).

### 4.4 Los dos ejes son la misma escala

Este es el detalle más importante del diseño ([líneas 257-284](../src/components/charts/ParetoChart.tsx#L257-L284)):

```ts
y:  { min: 0, max: total }   // eje izquierdo: número de fallas
y2: { min: 0, max: 100 }     // eje derecho: % acumulado
```

Como `total` fallas = 100 %, ambos ejes miden **lo mismo con dos lecturas**. Consecuencia: el primer punto de la línea (acumulado = `value₁ / total × 100`) cae **exactamente en la punta de la primera barra**, como en el Pareto clásico. Si el eje izquierdo se ajustara solo a la barra más alta, la línea quedaría "flotando" y desconectada de las barras.

Un detalle extra: `afterBuildTicks` en el eje `y` garantiza que el tope (el total) siempre se rotule, y si queda demasiado pegado a la marca anterior (p. ej. 90 y 96) quita esa marca para que los números no se encimen.

### 4.5 Plugin propio `paretoMarks`: las anotaciones

Chart.js no trae líneas de umbral ni zonas sombreadas, así que el componente define un **plugin** que dibuja directamente en el canvas ([líneas 69-186](../src/components/charts/ParetoChart.tsx#L69-L186)). Usa dos momentos del ciclo de dibujo:

**`beforeDatasetsDraw`** (debajo de las barras):

- **Zona sombreada** de los triviales: un rectángulo gris muy tenue desde el corte hasta el borde derecho.

**`afterDatasetsDraw`** (encima de todo):

1. **Umbral 80 %**: línea horizontal punteada. Su altura se obtiene con `scales.y2.getPixelForValue(80)`, que convierte "80 %" en píxeles. Lleva el rótulo "Regla 80/20".
2. **Corte vertical**: línea punteada justo entre la última barra vital y la primera trivial:
   ```ts
   const cutX = (bars[vitales - 1].x + bars[vitales].x) / 2;
   ```
3. **Rótulos de zona** en el margen superior: "POCOS VITALES · 4 CAUSAS" y "MUCHOS TRIVIALES · 2", centrados en su zona. Para que quepan, la gráfica reserva espacio arriba con `layout.padding.top = TOP_PADDING` (44 px).
4. **Número de fallas en cada barra**: si la barra mide 26 px o más, el número va **dentro** (blanco sobre azul); si es más baja, va **encima** de la barra.
5. **% acumulado sobre cada punto** de la línea, con un rectángulo de fondo del color de la tarjeta para que la cuadrícula o el umbral no atraviesen el número.

La función `haloText` dibuja el texto con un contorno del color de la tarjeta (`strokeText` + `fillText`) para que se lea sobre las líneas.

Las opciones del plugin (umbral, número de vitales, colores, fuente) se pasan en `options.plugins.paretoMarks`, y su tipo `ParetoMarksOptions` se declara en [setup.ts](../src/components/charts/setup.ts#L45-L59).

### 4.6 Etiquetas del eje X sin rotar

Los nombres de las causas suelen ser largos. En lugar de girarlos 45°, `wrap()` los parte en renglones de unos 16 caracteres (Chart.js acepta un arreglo de strings como etiqueta multilínea) y se configura `maxRotation: 0`:

```ts
wrap("Falla de fuente de alimentación")
// → ["Falla de fuente", "de alimentación"]
```

### 4.7 Tooltip

Con `interaction: { mode: "index", intersect: false }`, al pasar el mouse por cualquier parte de la columna aparece un tooltip con la información completa de la causa:

```
Falla de fuente de alimentación
 Fallas: 38 (38 % del total)
 Acumulado: 38 %

Pocos vitales: atender primero
```

El título usa la etiqueta original (sin partir) y `afterBody` agrega a qué grupo pertenece.

### 4.8 Colores y modo oscuro

Chart.js pinta en un canvas, así que **no entiende clases de Tailwind ni variables CSS**. Hay que darle colores hexadecimales concretos. De eso se encarga [useChartTheme](../src/components/charts/useChartTheme.ts):

- Lee los tokens de `globals.css` (`--color-slate-500`, `--color-surface`, …) con `getComputedStyle`.
- Observa el atributo `data-theme` de `<html>` con un `MutationObserver` (vía `useSyncExternalStore`); cuando el usuario cambia de tema, el componente se vuelve a renderizar con la paleta nueva.
- `theme.resolve(SERIES.blue)` elige el tono claro u oscuro de un color de [config/charts.ts](../src/config/charts.ts).

| Elemento | Color |
|----------|-------|
| Barras vitales | `SERIES.blue` (`#2a78d6` / `#3987e5`) |
| Barras triviales | `NEUTRAL` (`#b8c2cf` / `#4b5563`) |
| Línea acumulada | `SERIES.orange` (`#eb6834` / `#d95926`) |
| Umbral, corte, ejes | `theme.tick` (gris medio) |

Azul contra naranja es una combinación distinguible también para personas con daltonismo, y el gris comunica "secundario" sin competir con lo importante.

### 4.9 Leyenda en HTML

La leyenda de Chart.js se desactiva (`legend: { display: false }`) y se reemplaza por `ParetoLegend`, una lista HTML arriba de la gráfica con cuatro elementos: pocos vitales, muchos triviales, % acumulado (con una mini línea SVG con punto) y umbral 80 % (línea punteada SVG).

Como es HTML que se genera en el servidor, no puede saber si el tema es claro u oscuro. Por eso [colorVars](../src/components/charts/colorVars.ts) pasa **los dos tonos** como variables CSS (`--c-l`, `--c-d`) y las clases `bg-(--c-l) dark:bg-(--c-d)` eligen el correcto en el navegador. Así el HTML del servidor y el del cliente coinciden.

### 4.10 Pantallas angostas y accesibilidad

```tsx
<div className="-mx-1 overflow-x-auto px-1">
  <div className="min-w-[640px]" style={{ height }}>
    <ChartJs role="img" aria-label="Diagrama de Pareto de causas de falla: 4 de 6 causas forman los pocos vitales" … />
```

- En un celular la gráfica conserva al menos 640 px de ancho y **se desplaza dentro de la tarjeta**, en vez de aplastar las barras.
- `responsive: true` + `maintainAspectRatio: false` hacen que ocupe todo el ancho disponible con el alto fijo de `height`.
- El canvas lleva `role="img"` y un `aria-label` con la conclusión para lectores de pantalla; la tabla de datos de `ChartCard` ofrece los números exactos.

---

## 5. `ChartCard`: el marco de cada gráfica

[ChartCard.tsx](../src/components/dashboard/ChartCard.tsx) es el contenedor común de **todas** las gráficas del tablero. Es un Server Component (no tiene `"use client"`): no necesita JavaScript en el navegador.

### 5.1 Contrato (props)

```ts
interface ChartCardProps {
  title: string;          // obligatorio: qué muestra la gráfica
  meta?: string;          // texto pequeño a la derecha: unidad, periodo o regla
  children: ReactNode;    // la gráfica (y lo que vaya con ella, p. ej. MiniStats)
  footer?: ReactNode;     // nota bajo la gráfica: cómo leerla
  table?: ChartTable;     // datos en tabla → "Ver tabla de datos"
  className?: string;     // clases extra (p. ej. ocupar 2 columnas del grid)
}

interface ChartTable {
  headers: string[];
  rows: (string | number)[][];
}
```

Cada gráfica del tablero debe cumplir este marco: **título** que diga qué se mide, **meta** con el contexto (unidad, periodo, regla), la **gráfica**, una **nota** opcional para interpretarla y la **tabla** con los mismos datos.

### 5.2 Estructura visual

```
┌──────────────────────────────────────────────────────────────┐
│ Diagrama de Pareto · causas de falla      mantenimientos …  │  ← header: title + meta
│                                                              │
│  [MiniStat] [MiniStat] [MiniStat] [MiniStat]                 │  ← children
│  ■ Pocos vitales  ■ Muchos triviales  ─●─ % acum.  - - 80 %  │
│  ┌────────────────────────────────────────────────────────┐  │
│  │                 <canvas> Pareto                        │  │
│  └────────────────────────────────────────────────────────┘  │
│                                                              │
│  Cómo se lee: cada barra es una causa…                       │  ← footer
│  ▸ Ver tabla de datos                                        │  ← table (desplegable)
└──────────────────────────────────────────────────────────────┘
```

### 5.3 Detalles de implementación

| Parte | Código | Por qué |
|-------|--------|---------|
| Tarjeta | `rounded-xl border border-line bg-surface p-5` | Tokens de tema (`line`, `surface`) que cambian solos en modo oscuro |
| Columna flexible | `flex flex-col` + `flex-1` en el contenido | En un grid, las tarjetas de una misma fila quedan del mismo alto y la nota/tabla se alinean abajo |
| Encabezado | `flex flex-wrap items-baseline justify-between` | Título a la izquierda, meta a la derecha; en pantallas angostas la meta baja de renglón |
| Título | `<h2>` | Jerarquía correcta: el `<h1>` es el título de la página |
| Tabla | `<details>` / `<summary>` | Desplegable **nativo** del navegador: funciona sin JavaScript y con teclado |
| Encabezados de tabla | `sticky top-0` dentro de `max-h-64 overflow-auto` | Si hay muchas filas, la tabla hace scroll y los encabezados quedan fijos |
| Números | `tabular-nums` desde la 2.ª columna | Dígitos de ancho fijo: las cifras quedan alineadas en columna |

### 5.4 Por qué la tabla importa

La tabla de datos no es decorativa:

- **Accesibilidad**: un lector de pantalla no puede "ver" un canvas; la tabla le da los mismos datos.
- **Independencia del color**: quien no distinga azul de gris puede leer la columna "Grupo" (Pocos vitales / Muchos triviales).
- **Precisión**: en la gráfica los valores se estiman a ojo; en la tabla se leen exactos.

Para el Pareto, la tabla tiene las columnas **Causa · Fallas · % del total · % acumulado · Grupo**, calculadas en [page.tsx:243-252](../src/app/charts/page.tsx#L243-L252) a partir de las mismas `rows` que recibe la gráfica, así que gráfica y tabla nunca se contradicen.

---

## 6. Resumen

1. **Base de datos**: los mantenimientos **correctivos** se agrupan por el texto de `observaciones` (la causa) y se cuentan, de mayor a menor, con los filtros de la URL.
2. **`buildPareto`** (servidor): calcula para cada causa su `%`, su `% acumulado` y si es **vital** (empieza antes del 80 %), además del total y cuántas causas son vitales.
3. **`page.tsx`**: envuelve la gráfica en un **`ChartCard`** con título, meta, cuatro indicadores rápidos, una nota que redacta la conclusión y la tabla de datos.
4. **`ParetoChart`** (navegador): dibuja con Chart.js una gráfica mixta de barras (azul/gris) y línea (naranja) sobre **dos ejes con la misma escala**, y un plugin propio agrega el umbral 80 %, el corte vertical, la zona sombreada, los rótulos de zona y los valores.
5. **Presentación**: colores del tema con modo oscuro, leyenda HTML, etiquetas partidas en renglones, tooltip con el grupo, scroll horizontal en móvil y descripción accesible.
