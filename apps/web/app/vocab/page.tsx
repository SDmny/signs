import type { Metadata } from "next";
import { DeckList } from "@/components/vocab/deck-list";

export const metadata: Metadata = { title: "Vocabulario" };

export default function VocabPage() {
  return <DeckList />;
}
