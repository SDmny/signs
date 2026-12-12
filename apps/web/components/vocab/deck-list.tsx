"use client";

import { Card, LinkButton, PageHeader, Stat } from "@/components/ui/primitives";
import { useAppState } from "@/lib/data/provider";
import { useDeviceState, useMountTime } from "@/lib/device-store";
import { STUDENT_KEY } from "@/lib/sim/student.ts";
import { buildDeck } from "@/lib/vocab/deck.ts";

const NO_CARDS: Record<string, { dueAt: string }> = {};

export function DeckList() {
  const { db } = useAppState();
  const [cards] = useDeviceState(STUDENT_KEY.cards, NO_CARDS);
  const now = useMountTime();

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <PageHeader title="Vocabulario" description="Un mazo por paquete. Cada seña tiene una tarjeta de reconocimiento (ves la seña) y una de producción (la haces tú)." />
      <div className="grid gap-6 md:grid-cols-2">
        {db.packages.map((p) => {
          const deck = buildDeck(db.entries, p.id);
          const seen = deck.filter((c) => cards[c.id]);
          const due = now === null ? 0 : seen.filter((c) => Date.parse(cards[c.id].dueAt) <= now).length;
          const fresh = deck.length - seen.length;
          return (
            <Card key={p.id}>
              <h2 className="text-2xl font-bold">{p.name}</h2>
              <p className="text-slate-700">{p.description}</p>
              <div className="mt-4 grid grid-cols-3 gap-2">
                <Stat label="Para hoy" value={due} />
                <Stat label="Nuevas" value={fresh} />
                <Stat label="Tarjetas" value={deck.length} />
              </div>
              <LinkButton href={`/vocab/${p.id}`} className="mt-4">Estudiar</LinkButton>
            </Card>
          );
        })}
      </div>
    </main>
  );
}
