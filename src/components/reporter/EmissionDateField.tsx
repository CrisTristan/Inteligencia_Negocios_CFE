"use client";
/**
 * Campo editable "Fecha de emisión" (sección 02).
 *
 * Por defecto muestra la fecha actual. Al elegir otra fecha se guarda en la
 * URL (?emision=YYYY-MM-DD) para que la usen el encabezado de la
 * previsualización y la exportación a Excel; elegir la fecha de hoy (o
 * vaciar el campo) la quita de la URL y vuelve al valor por defecto.
 */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Loader2 } from "lucide-react";
import { isIsoDate } from "@/lib/format";
import { reporterHref, type HrefDefaults } from "@/lib/url";
import type { ReporterQuery } from "@/types/reporter";

interface EmissionDateFieldProps {
  /** Fecha de emisión vigente ("YYYY-MM-DD"): la elegida o la de hoy. */
  value: string;
  /** Fecha actual ("YYYY-MM-DD"), calculada en el servidor. */
  today: string;
  query: ReporterQuery;
  hrefDefaults: HrefDefaults;
}

export function EmissionDateField({ value, today, query, hrefDefaults }: EmissionDateFieldProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // Lo que hay escrito en el campo. Se sincroniza cuando la fecha cambia
  // desde fuera (por ejemplo, con el botón Atrás del navegador).
  const [draft, setDraft] = useState(value);
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    setDraft(value);
  }

  function apply(next: string) {
    const emision = next === today ? null : next;
    startTransition(() => router.replace(reporterHref(query, { emision }, hrefDefaults), { scroll: false }));
  }

  function handleChange(next: string) {
    setDraft(next);
    if (next === "") apply(today); // campo vacío -> fecha actual
    // Mientras se escribe el año llegan valores intermedios (0002, 0020...):
    // solo se aplica una fecha completa y válida.
    else if (isIsoDate(next) && next !== value) apply(next);
  }

  return (
    <div>
      <label
        htmlFor="fecha-emision"
        className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-600"
      >
        Fecha de emisión
        {value !== today && (
          <button
            type="button"
            onClick={() => apply(today)}
            className="text-[11px] font-bold normal-case tracking-normal text-primary hover:underline"
          >
            Usar hoy
          </button>
        )}
      </label>
      <div className="flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-surface px-3 text-sm text-slate-800 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
        <span className="text-slate-500">
          {isPending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <CalendarDays className="size-4" aria-hidden />
          )}
        </span>
        <input
          id="fecha-emision"
          type="date"
          value={draft}
          onChange={(e) => handleChange(e.target.value)}
          onBlur={() => !isIsoDate(draft) && setDraft(value)}
          className="w-full min-w-0 bg-transparent outline-none"
        />
      </div>
    </div>
  );
}
