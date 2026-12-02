"use client";
/**
 * Botón con menú para elegir qué registros lleva el documento (sección 04):
 * "Página actual" o "Todos los filtrados". Lo usan dos botones:
 *
 *   - kind="pdf"   -> cada opción es un enlace que descarga el PDF.
 *   - kind="print" -> cada opción genera ese mismo PDF, lo carga en un iframe
 *                     invisible y abre el diálogo de impresión del navegador,
 *                     así la vista previa de impresión es idéntica al PDF.
 *
 * Las URLs se calculan en el servidor (reporterPdfHref); aquí solo vive el
 * estado del menú (abierto, imprimiendo, error).
 */
import { useEffect, useRef, useState } from "react";
import { ChevronDown, FileText, Loader2, Printer, TriangleAlert } from "lucide-react";
import { buttonClassName } from "@/components/ui/Button";

export interface ScopeMenuItem {
  label: string;
  detail: string;
  href: string;
  /** Opción visible pero no elegible (p. ej. más registros que el tope). */
  disabled?: boolean;
}

interface ScopeMenuProps {
  kind: "pdf" | "print";
  items: ScopeMenuItem[];
  /** Sin registros: el botón entero se muestra desactivado. */
  disabled?: boolean;
}

const KINDS = {
  pdf: { label: "Exportar PDF", icon: FileText, variant: "primary" },
  print: { label: "Imprimir", icon: Printer, variant: "outline" },
} as const;

/** Iframe de impresión vigente y la URL del PDF que muestra. */
type PrintFrame = { iframe: HTMLIFrameElement; url: string };

export function ScopeMenu({ kind, items, disabled = false }: ScopeMenuProps) {
  const { label, icon: Icon, variant } = KINDS[kind];
  const [open, setOpen] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [error, setError] = useState<{ message: string; href?: string } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // No se quita al terminar print(): en Chrome el diálogo sigue abierto y
  // necesita el documento. Se reemplaza en la siguiente impresión o al desmontar.
  const frameRef = useRef<PrintFrame | null>(null);

  // Cerrar con clic fuera del menú o con Esc.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  // Al desmontar, quitar el iframe de impresión que siga vivo.
  useEffect(() => () => disposeFrame(frameRef), []);

  async function printPdf(href: string) {
    setError(null);
    setPrinting(true);
    try {
      const res = await fetch(href, { cache: "no-store" });
      if (!res.ok) {
        // 413 (tope de registros) o 500: el servidor explica qué pasó.
        setError({ message: (await res.text()) || "No se pudo generar el documento." });
        return;
      }
      const url = URL.createObjectURL(await res.blob());

      disposeFrame(frameRef);
      const iframe = document.createElement("iframe");
      iframe.title = "Documento para imprimir";
      // Fuera de vista pero renderizado: con display:none Chrome no carga el visor de PDF.
      Object.assign(iframe.style, {
        position: "fixed",
        right: "0",
        bottom: "0",
        width: "1px",
        height: "1px",
        border: "0",
        opacity: "0",
        pointerEvents: "none",
      });
      iframe.src = url;
      document.body.appendChild(iframe);
      frameRef.current = { iframe, url };

      await new Promise<void>((resolve) => {
        iframe.onload = () => {
          // Pausa breve para que el visor de PDF termine de montar el documento.
          window.setTimeout(() => {
            try {
              iframe.contentWindow?.focus();
              if (!iframe.contentWindow) throw new Error("sin contentWindow");
              iframe.contentWindow.print();
            } catch {
              // Safari o visor de PDF desactivado: abrir el PDF para imprimirlo desde ahí.
              if (!window.open(href, "_blank")) {
                setError({ message: "Tu navegador no pudo abrir la impresión.", href });
              }
            }
            resolve();
          }, 300);
        };
      });
      setOpen(false);
    } catch {
      setError({ message: "No se pudo preparar la impresión. Inténtalo de nuevo.", href });
    } finally {
      setPrinting(false);
    }
  }

  if (disabled) {
    return (
      <button type="button" disabled title="No hay registros para exportar" className={buttonClassName(variant)}>
        <Icon className="size-4" aria-hidden /> {label}
      </button>
    );
  }

  const item = "flex w-full flex-col rounded-md px-3 py-2 text-left";

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={printing}
        onClick={() => setOpen((o) => !o)}
        className={buttonClassName(variant)}
      >
        {printing ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Icon className="size-4" aria-hidden />}
        {printing ? "Preparando…" : label}
        <ChevronDown className={`size-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-20 mt-1.5 w-64 rounded-lg border border-line bg-surface p-1.5 shadow-lg"
        >
          {items.map((opt) => {
            const text = (
              <>
                <span className={`text-xs font-semibold ${opt.disabled ? "text-slate-500" : "text-slate-900"}`}>
                  {opt.label}
                </span>
                <span className="text-[11px] text-slate-500">{opt.detail}</span>
              </>
            );
            if (opt.disabled) {
              return (
                <span key={opt.label} role="menuitem" aria-disabled className={`${item} cursor-not-allowed opacity-60`}>
                  {text}
                </span>
              );
            }
            // PDF: enlace normal (la ruta responde como adjunto, sin `download`
            // para que un error se vea en el navegador y no como archivo roto).
            return kind === "pdf" ? (
              <a key={opt.label} role="menuitem" href={opt.href} onClick={() => setOpen(false)} className={`${item} hover:bg-slate-50`}>
                {text}
              </a>
            ) : (
              <button
                key={opt.label}
                type="button"
                role="menuitem"
                disabled={printing}
                onClick={() => printPdf(opt.href)}
                className={`${item} hover:bg-slate-50 disabled:opacity-60`}
              >
                {text}
              </button>
            );
          })}

          {error && (
            <p role="alert" className="mx-1 mt-1 flex gap-1.5 rounded-md bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
              <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
              <span>
                {error.message}{" "}
                {error.href && (
                  <a href={error.href} target="_blank" rel="noopener" className="font-semibold underline">
                    Abrir el PDF
                  </a>
                )}
              </span>
            </p>
          )}

          <p className="mt-1 border-t border-line px-3 pt-1.5 text-[10px] text-slate-400">
            Incluye validación (06) y notas (07) al final.
          </p>
        </div>
      )}
    </div>
  );
}

/** Quita el iframe de impresión anterior y libera la URL del PDF. */
function disposeFrame(ref: { current: PrintFrame | null }) {
  const frame = ref.current;
  if (!frame) return;
  frame.iframe.remove();
  URL.revokeObjectURL(frame.url);
  ref.current = null;
}
