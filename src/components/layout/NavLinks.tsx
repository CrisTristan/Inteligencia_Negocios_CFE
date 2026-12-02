"use client";
/**
 * Enlaces entre las vistas de la app; marca la ruta activa. Cada enlace
 * lleva a la última URL visitada de su vista en esta pestaña, así al volver
 * se conservan consulta, filtros, orden y página.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLastView } from "@/lib/lastView";

const LINKS = [
  { href: "/reporter", label: "Reporteador" },
  { href: "/charts", label: "Gráficas" },
];

export function NavLinks() {
  const pathname = usePathname();
  return (
    <nav aria-label="Vistas" className="flex items-center gap-1">
      {LINKS.map(({ href, label }) => (
        <NavLink key={href} base={href} label={label} active={pathname.startsWith(href)} />
      ))}
    </nav>
  );
}

function NavLink({ base, label, active }: { base: string; label: string; active: boolean }) {
  const href = useLastView(base);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
        active ? "bg-white/15 text-white" : "text-white/70 hover:bg-white/10 hover:text-white"
      }`}
    >
      {label}
    </Link>
  );
}
