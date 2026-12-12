import { Suspense, type ReactNode } from "react";

/**
 * Con Cache Components, los parámetros de una ruta dinámica (/frases/[id]) solo
 * se conocen al pedir la página, así que se leen dentro de <Suspense>. Next arma
 * en el build una "cáscara" estática y llena el contenido al abrirla.
 */
export function WithParam<T extends Record<string, string>>({ params, children }: { params: Promise<T>; children: (p: T) => ReactNode }) {
  return <Suspense fallback={<p className="p-6 text-slate-600">Cargando…</p>}>{params.then(children)}</Suspense>;
}
