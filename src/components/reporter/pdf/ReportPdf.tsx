import "server-only";
import path from "node:path";
import { Document, Font, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { COMPANY, DOCUMENT, NOTES, PDF_LANDSCAPE_FROM, VALIDATION } from "@/config/reporter";
import { formatDate, formatNumber, initials } from "@/lib/format";
import type { ReportColumn, Row } from "@/types/reporter";

/**
 * Documento PDF del reporte (route handler /reporter/export/pdf).
 *
 * Se arma con los primitivos de @react-pdf/renderer (no con Tailwind) y
 * siempre en tema claro, porque es una hoja para imprimir. Estructura:
 *   - encabezado fijo en cada hoja (empresa, título, filtros, folio, emisión);
 *   - tabla con el encabezado repetido en cada hoja y filas que nunca se parten;
 *   - al final, UNA sola vez y juntas, las secciones 06 (validación) y
 *     07 (notas y responsables): si no caben en la última hoja pasan
 *     completas a la siguiente;
 *   - pie fijo con "Página X de Y".
 */

// ---------- Fuentes ----------
// Helvetica y Courier vienen integradas en el PDF (cubren acentos y ñ).
// La firma usa Lora cursiva, como en la vista (next/font no sirve aquí).
Font.register({
  family: "Lora",
  fontStyle: "italic",
  src: path.join(process.cwd(), "src/assets/fonts/Lora-Italic.ttf"),
});
// Sin guiones de división silábica (el algoritmo por defecto es para inglés);
// solo las palabras muy largas (claves, correos) se parten para no desbordar la celda.
Font.registerHyphenationCallback((word) =>
  word.length > 24 ? (word.match(/.{1,16}/g) ?? [word]) : [word],
);

// ---------- Colores del diseño (tema claro de globals.css) ----------
const C = {
  navy: "#16283A",
  primary: "#1D5A7A",
  primary50: "#E8F1F6",
  line: "#E2E8F0",
  slate50: "#F8FAFC",
  slate300: "#CBD5E1",
  slate400: "#94A3B8",
  slate500: "#64748B",
  slate600: "#475569",
  slate700: "#334155",
  slate900: "#0F172A",
  sky200: "#BAE6FD",
  amberBg: "#FEF3C7",
  amberText: "#92400E",
};

const s = StyleSheet.create({
  page: {
    paddingTop: 24,
    paddingHorizontal: 32,
    paddingBottom: 40,
    fontFamily: "Helvetica",
    fontSize: 8,
    color: C.slate700,
  },
  // Encabezado
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: 1.5,
    borderBottomColor: C.primary,
    paddingBottom: 7,
    marginBottom: 8,
  },
  empresa: { fontFamily: "Helvetica-Bold", fontSize: 10, color: C.slate900, textTransform: "uppercase" },
  muted: { color: C.slate500 },
  title: { fontFamily: "Helvetica-Bold", fontSize: 13, color: C.primary, marginTop: 3 },
  filters: { fontSize: 7, color: C.slate500, marginTop: 3, maxWidth: 420 },
  headerRight: { alignItems: "flex-end", fontSize: 7.5, color: C.slate500 },
  folio: { fontFamily: "Courier-Bold", fontSize: 9, color: C.slate900 },
  // Tabla
  thead: { flexDirection: "row", backgroundColor: C.navy },
  th: {
    paddingVertical: 5,
    paddingHorizontal: 4,
    fontFamily: "Helvetica-Bold",
    fontSize: 6.5,
    color: "#FFFFFF",
    textTransform: "uppercase",
  },
  tr: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: C.line },
  trAlt: { backgroundColor: C.slate50 },
  td: { paddingVertical: 3.5, paddingHorizontal: 4, fontSize: 7.5 },
  empty: { padding: 24, textAlign: "center", fontSize: 9, color: C.slate500 },
  summary: { marginTop: 6, fontSize: 7, color: C.slate500 },
  // Tarjetas de las secciones 06 y 07
  closing: { marginTop: 10 },
  card: { borderWidth: 0.75, borderColor: C.line, borderRadius: 6, marginBottom: 6 },
  cardHead: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 0.75,
    borderBottomColor: C.line,
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  cardNumber: {
    backgroundColor: C.primary,
    color: "#FFFFFF",
    fontFamily: "Courier-Bold",
    fontSize: 8,
    paddingVertical: 3,
    paddingHorizontal: 4,
    borderRadius: 3,
    marginRight: 8,
  },
  cardTitle: { fontFamily: "Helvetica-Bold", fontSize: 9.5, color: C.slate900 },
  cardSubtitle: { fontSize: 7, color: C.slate500, marginTop: 1 },
  // 06 · Validación
  validation: { flexDirection: "row", alignItems: "center", paddingVertical: 8, paddingHorizontal: 14 },
  badge: {
    alignSelf: "flex-start",
    backgroundColor: C.amberBg,
    color: C.amberText,
    fontFamily: "Helvetica-Bold",
    fontSize: 6.5,
    textTransform: "uppercase",
    paddingVertical: 2.5,
    paddingHorizontal: 7,
    borderRadius: 8,
  },
  sealOuter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 2.25,
    borderColor: C.primary,
    padding: 3.5,
  },
  sealInner: {
    flex: 1,
    borderRadius: 34,
    borderWidth: 0.75,
    borderStyle: "dashed",
    borderColor: C.primary,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  signature: { fontFamily: "Lora", fontStyle: "italic", fontSize: 20, color: C.slate700, textAlign: "center" },
  signatureLine: { borderBottomWidth: 0.75, borderBottomColor: C.slate300, marginVertical: 5 },
  // 07 · Notas
  notes: { flexDirection: "row", paddingVertical: 8, paddingHorizontal: 10, gap: 12 },
  notesBox: {
    minHeight: 36,
    borderWidth: 0.75,
    borderColor: C.slate300,
    borderRadius: 4,
    padding: 7,
    fontSize: 8.5,
    lineHeight: 1.4,
  },
  person: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: C.slate50,
    borderRadius: 5,
    paddingVertical: 4,
    paddingHorizontal: 8,
    marginBottom: 4,
  },
  avatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: C.primary50,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 7,
  },
  // Pie
  footer: {
    position: "absolute",
    bottom: 20,
    left: 32,
    right: 32,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 0.5,
    borderTopColor: C.line,
    paddingTop: 5,
    fontSize: 6.5,
    color: C.slate400,
  },
});

export interface ReportPdfProps {
  title: string;
  /** "YYYY-MM-DD" */
  fechaEmision: string;
  filterText: string;
  columns: ReportColumn[];
  /** Filas ya formateadas como texto (fechas dd/mm/aaaa, NULL "—"). */
  rows: Row[];
  /** Texto que explica qué registros trae el PDF ("Todos los registros filtrados · 87"). */
  scopeText: string;
}

/** Genera el PDF y lo devuelve como Buffer listo para la respuesta HTTP. */
export function renderReportPdf(props: ReportPdfProps): Promise<Buffer> {
  return renderToBuffer(<ReportPdf {...props} />);
}

function ReportPdf({ title, fechaEmision, filterText, columns, rows, scopeText }: ReportPdfProps) {
  const landscape = columns.length >= PDF_LANDSCAPE_FROM;
  const widths = columnWidths(columns, rows);

  return (
    <Document
      title={`${title} · ${DOCUMENT.numero}`}
      author={COMPANY.empresa}
      subject={`${COMPANY.departamento} · ${COMPANY.zona}`}
      creator="SIGIAM-CC"
      producer="SIGIAM-CC"
      language="es-MX"
    >
      <Page size="LETTER" orientation={landscape ? "landscape" : "portrait"} style={s.page}>
        {/* ---------- Encabezado (se repite en cada hoja) ---------- */}
        <View style={s.header} fixed>
          <View>
            <Text style={s.empresa}>{COMPANY.empresa}</Text>
            <Text style={s.muted}>
              {COMPANY.departamento} · {COMPANY.zona}
            </Text>
            <Text style={s.title}>{title}</Text>
            {filterText && (
              <Text style={s.filters}>
                <Text style={{ fontFamily: "Helvetica-Bold" }}>Filtros: </Text>
                {filterText}
              </Text>
            )}
          </View>
          <View style={s.headerRight}>
            <Text style={s.folio}>{DOCUMENT.numero}</Text>
            <Text>Emisión: {formatDate(fechaEmision)}</Text>
            <Text style={{ color: C.slate400, marginTop: 2 }}>{scopeText}</Text>
          </View>
        </View>

        {/* ---------- Tabla ---------- */}
        <View>
          <View style={s.thead} fixed>
            {columns.map((c, i) => (
              <Text key={c.key} style={[s.th, { width: widths[i] }, c.source === "fk" ? { color: C.sky200 } : {}]}>
                {c.label}
              </Text>
            ))}
          </View>
          {rows.length === 0 && <Text style={s.empty}>Ningún registro coincide con la consulta.</Text>}
          {rows.map((row, r) => (
            <View key={r} style={r % 2 === 1 ? [s.tr, s.trAlt] : s.tr} wrap={false}>
              {columns.map((c, i) => (
                <Text key={c.key} style={[s.td, { width: widths[i] }]}>
                  {row[c.key]}
                </Text>
              ))}
            </View>
          ))}
        </View>
        <Text style={s.summary}>
          {formatNumber(rows.length)} {rows.length === 1 ? "registro" : "registros"} · {columns.length} columnas
        </Text>

        {/* ---------- Secciones 06 y 07: juntas y una sola vez, al final ---------- */}
        <View style={s.closing} wrap={false}>
          <ValidationBlock />
          <NotesBlock />
        </View>

        {/* ---------- Pie (se repite en cada hoja) ---------- */}
        <View style={s.footer} fixed>
          <Text>
            {COMPANY.clave} · {DOCUMENT.numero} · Validación {VALIDATION.folio}
          </Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

/** Encabezado de tarjeta con el número de sección, como SectionCard en la vista. */
function CardHead({ number, title, subtitle }: { number: string; title: string; subtitle: string }) {
  return (
    <View style={s.cardHead}>
      <Text style={s.cardNumber}>{number}</Text>
      <View>
        <Text style={s.cardTitle}>{title}</Text>
        <Text style={s.cardSubtitle}>{subtitle}</Text>
      </View>
    </View>
  );
}

/** Sección 06 · Estatus, sello institucional y firma (ver ValidationSection.tsx). */
function ValidationBlock() {
  return (
    <View style={s.card}>
      <CardHead number="06" title="Validación del reporte" subtitle="Sello y firma de autorización administrativa" />
      <View style={s.validation}>
        {/* Estatus */}
        <View style={{ flex: 1.1, paddingRight: 10 }}>
          <Text style={s.badge}>{VALIDATION.estatus}</Text>
          <Text style={{ fontSize: 8, color: C.slate600, marginTop: 5, lineHeight: 1.35 }}>
            {VALIDATION.instruccion}
          </Text>
          <Text style={{ fontFamily: "Courier-Bold", fontSize: 8, color: C.primary, marginTop: 5 }}>
            {VALIDATION.folio}
          </Text>
        </View>

        {/* Sello: doble círculo (borde sólido + borde punteado) */}
        <View style={{ flex: 0.9, alignItems: "center" }}>
          <View style={s.sealOuter}>
            <View style={s.sealInner}>
              <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 8.5, color: C.primary }}>VALIDADO</Text>
              <Text style={{ fontSize: 5, color: C.primary, textAlign: "center", marginTop: 2 }}>
                {VALIDATION.selloTexto.toUpperCase()}
              </Text>
              <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 6, color: C.primary, marginTop: 2 }}>
                {VALIDATION.selloAnio}
              </Text>
            </View>
          </View>
        </View>

        {/* Firma */}
        <View style={{ flex: 2, paddingHorizontal: 30 }}>
          <Text style={s.signature}>{VALIDATION.firmaNombre}</Text>
          <View style={s.signatureLine} />
          <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 9, color: C.slate900, textAlign: "center" }}>
            {VALIDATION.firmaNombre}
          </Text>
          <Text style={{ fontSize: 7.5, color: C.slate500, textAlign: "center", marginTop: 1 }}>
            {VALIDATION.firmaCargo}
          </Text>
        </View>
      </View>
    </View>
  );
}

/** Sección 07 · Notas, c.c.p. y responsables (ver NotesSection.tsx). */
function NotesBlock() {
  return (
    <View style={[s.card, { marginBottom: 0 }]}>
      <CardHead number="07" title="Notas, distribución y responsables" subtitle="C.c.p., envío y elaboración del reporte" />
      <View style={s.notes}>
        {/* Notas y copias */}
        <View style={{ flex: 2 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 3 }}>
            <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 7, color: C.slate600 }}>NOTAS</Text>
            <Text style={{ fontSize: 7, color: C.slate400 }}>
              {NOTES.notas.length} / {NOTES.maxCaracteres}
            </Text>
          </View>
          <Text style={s.notesBox}>{NOTES.notas}</Text>
          <Text style={{ fontSize: 7.5, color: C.slate500, marginTop: 6 }}>
            <Text style={{ fontFamily: "Helvetica-Bold", color: C.primary }}>C.c.p. </Text>
            {NOTES.ccp.join(" · ")}
          </Text>
        </View>

        {/* Responsables */}
        <View style={{ flex: 1 }}>
          <Person role="Envió" {...NOTES.envio} />
          <Person role="Elaboró" {...NOTES.elaboro} />
          <Text style={{ fontSize: 6.5, color: C.slate400, marginTop: 2 }}>{NOTES.trazabilidad}</Text>
        </View>
      </View>
    </View>
  );
}

/** Tarjeta de responsable con círculo de iniciales. */
function Person({ role, nombre, cargo }: { role: string; nombre: string; cargo: string }) {
  return (
    <View style={s.person}>
      <View style={s.avatar}>
        <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 7, color: C.primary }}>{initials(nombre)}</Text>
      </View>
      <View>
        <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 6, color: C.slate400, textTransform: "uppercase" }}>
          {role}
        </Text>
        <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 8.5, color: C.slate900 }}>{nombre}</Text>
        <Text style={{ fontSize: 7, color: C.slate500 }}>{cargo}</Text>
      </View>
    </View>
  );
}

/**
 * Ancho de cada columna en porcentaje, proporcional a su contenido más largo
 * (encabezado o celda) con un mínimo y un máximo, como el ancho del Excel.
 * Así las columnas cortas (IDs, fechas) no desperdician espacio y las de
 * texto largo se ajustan en varias líneas.
 */
function columnWidths(columns: ReportColumn[], rows: Row[]): string[] {
  const weights = columns.map((c) => {
    // El encabezado va en mayúsculas y negritas: cada letra ocupa ~30% más.
    const header = c.label.length * 1.3;
    const longest = rows.reduce((max, r) => Math.max(max, (r[c.key] ?? "").length), header);
    // +2 de aire para que las columnas cortas no queden pegadas a la siguiente.
    return Math.min(Math.max(longest, 5), 32) + 2;
  });
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  return weights.map((w) => `${((w / total) * 100).toFixed(2)}%`);
}
