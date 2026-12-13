import type { Metadata } from "next";
import { StudentHome } from "@/components/sim/student-home";

export const metadata: Metadata = { title: "Simulador" };

export default function SimPage() {
  return <StudentHome />;
}
