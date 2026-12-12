import Link from "next/link";
import { Card } from "@/components/ui/primitives";

const MODULES = [
  {
    href: "/studio",
    title: "LSM Data Studio",
    who: "Para quien graba, revisa y publica",
    text: "Graba frases frente a la cámara, extrae los puntos del cuerpo, manos y rostro, y lleva cada toma de Borrador a Validado y a un paquete publicado.",
    color: "bg-teal-700",
  },
  {
    href: "/sim",
    title: "Simulador de diálogos",
    who: "Para personal de salud, emergencias y DIF",
    text: "Practica un primer contacto en urgencias con una persona sorda. La app reconoce tus señas en tu dispositivo y te dice qué corregir en manos, movimiento y rostro.",
    color: "bg-sky-700",
  },
  {
    href: "/vocab",
    title: "Vocabulario con tarjetas",
    who: "Para repasar cada día",
    text: "Tarjetas de reconocimiento y de producción con repetición espaciada: la app te muestra cada seña justo antes de que la olvides.",
    color: "bg-fuchsia-700",
  },
];

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10">
      <section className="max-w-3xl">
        <p className="font-semibold text-teal-800">Lengua de Señas Mexicana · nivel intermedio</p>
        <h1 className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">Comunicación directa con personas sordas en momentos críticos</h1>
        <p className="mt-4 text-lg text-slate-700">
          Un ecosistema para recolectar datos de LSM con calidad y capacitar a personal de salud, emergencias y DIF. Lo que ves es la beta: todo el
          software funciona, pero las señas aún no están validadas por la comunidad sorda.
        </p>
      </section>
      <div className="mt-10 grid gap-6 md:grid-cols-3">
        {MODULES.map((m) => (
          <Link key={m.href} href={m.href} className="group rounded-2xl focus-visible:outline-3 focus-visible:outline-teal-600">
            <Card className="h-full transition group-hover:-translate-y-0.5 group-hover:shadow-md">
              <span aria-hidden className={`mb-4 block h-1.5 w-12 rounded-full ${m.color}`} />
              <h2 className="text-2xl font-bold">{m.title}</h2>
              <p className="mt-1 font-semibold text-slate-600">{m.who}</p>
              <p className="mt-3 text-slate-700">{m.text}</p>
              <p className="mt-4 font-semibold text-teal-800 group-hover:underline">Entrar →</p>
            </Card>
          </Link>
        ))}
      </div>
      <Card className="mt-10">
        <h2 className="text-xl font-bold">Cómo usar esta demo</h2>
        <ul className="mt-3 list-disc space-y-1 pl-6 text-slate-700">
          <li>Arriba a la derecha, en <strong>Ver como</strong>, cambia de cuenta para ver la app con cada uno de los seis roles.</li>
          <li>Los cambios que hagas se guardan solo en este navegador. Puedes volver a empezar desde <Link className="font-semibold text-teal-800 underline" href="/acerca">Acerca de la beta</Link>.</li>
          <li>Las tomas, revisiones y resultados del reconocedor son de ejemplo hasta que existan tomas grabadas y el modelo entrenado.</li>
        </ul>
      </Card>
    </main>
  );
}
