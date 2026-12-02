import { Hash } from "lucide-react";
import { SectionCard } from "@/components/ui/SectionCard";
import { Field } from "@/components/ui/Field";
import { EmissionDateField } from "@/components/reporter/EmissionDateField";
import { DOCUMENT } from "@/config/reporter";
import type { HrefDefaults } from "@/lib/url";
import type { ReporterQuery } from "@/types/reporter";

interface DocumentSectionProps {
  /** Nombre legible de la tabla consultada; se usa para armar el asunto. */
  tableLabel: string;
  /** Fecha de emisión vigente ("YYYY-MM-DD"): la elegida o la de hoy. */
  fechaEmision: string;
  /** Fecha actual ("YYYY-MM-DD"), valor por defecto de la fecha de emisión. */
  today: string;
  query: ReporterQuery;
  hrefDefaults: HrefDefaults;
}

/** Sección 02 · Datos de control administrativo del documento. */
export function DocumentSection({ tableLabel, fechaEmision, today, query, hrefDefaults }: DocumentSectionProps) {
  const asunto = `${DOCUMENT.asuntoPrefijo} ${tableLabel.toLowerCase()} · ${DOCUMENT.periodo}`;

  return (
    <SectionCard
      number="02"
      title="Documento, fecha y asunto"
      subtitle="Control administrativo del reporte"
    >
      <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-[2fr_1fr]">
        <Field label="Número de documento" value={DOCUMENT.numero} icon={<Hash className="size-4" />} />
        <EmissionDateField value={fechaEmision} today={today} query={query} hrefDefaults={hrefDefaults} />
      </div>
      <div className="px-5 pb-5">
        <Field label="Asunto" value={asunto} />
      </div>
    </SectionCard>
  );
}
