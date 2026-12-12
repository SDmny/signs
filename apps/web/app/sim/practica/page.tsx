import type { Metadata } from "next";
import { PhrasePractice } from "@/components/sim/phrase-practice";

export const metadata: Metadata = { title: "Practicar frases" };

export default function PracticePage() {
  return <PhrasePractice />;
}
