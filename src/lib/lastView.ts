/**
 * Última URL visitada de cada vista (/reporter, /charts) dentro de la
 * pestaña, para que la barra de navegación regrese a ella en lugar de a la
 * vista vacía. Como todo el estado de cada vista vive en su URL, guardar la
 * URL basta para restaurar consulta, filtros, orden y página.
 *
 * Se usa sessionStorage: sobrevive a recargar la página y es propio de cada
 * pestaña. Si no está disponible (modo privado, bloqueado), todo cae al
 * enlace sin parámetros.
 */
import { useSyncExternalStore } from "react";

const KEY_PREFIX = "sigiam:vista:";
/** Evento propio: avisa a los suscriptores de esta misma pestaña. */
const CHANGE_EVENT = "sigiam:vista";

function read(base: string): string | null {
  try {
    const value = window.sessionStorage.getItem(KEY_PREFIX + base);
    // Solo se aceptan URLs de la misma vista (defensa ante valores ajenos).
    return value !== null && (value === base || value.startsWith(`${base}?`)) ? value : null;
  } catch {
    return null;
  }
}

/** Guarda la URL actual de una vista. */
export function rememberView(base: string, href: string): void {
  try {
    if (read(base) === href) return;
    window.sessionStorage.setItem(KEY_PREFIX + base, href);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // Sin almacenamiento: los enlaces siguen funcionando sin parámetros.
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * Enlace a una vista con su último estado. En el servidor (y durante la
 * hidratación) devuelve el enlace sin parámetros para no desajustar el HTML.
 */
export function useLastView(base: string): string {
  return useSyncExternalStore(
    subscribe,
    () => read(base) ?? base,
    () => base,
  );
}
