import Link from "next/link";

/** FR27: etiqueta visible en todas las pantallas del Studio y del simulador. */
export function BetaBadge() {
  return (
    <Link
      href="/acerca"
      className="inline-flex items-center gap-2 rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-950 ring-1 ring-amber-300 hover:bg-amber-200"
    >
      <span aria-hidden className="size-2 rounded-full bg-amber-500" />
      Beta, señas no validadas por la comunidad
    </Link>
  );
}
