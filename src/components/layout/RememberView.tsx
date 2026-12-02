"use client";
/**
 * Guarda la URL actual de una vista para que la barra de navegación vuelva
 * a ella (ver src/lib/lastView.ts). No renderiza nada.
 *
 * La página lo coloca dentro de su <Suspense> con el href ya validado en el
 * servidor; cada vez que se aplica una consulta o se cambia de página, el
 * href cambia y se vuelve a guardar.
 */
import { useEffect } from "react";
import { rememberView } from "@/lib/lastView";

export function RememberView({ base, href }: { base: string; href: string }) {
  useEffect(() => {
    rememberView(base, href);
  }, [base, href]);
  return null;
}
