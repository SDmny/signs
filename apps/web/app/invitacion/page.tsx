import type { Metadata } from "next";
import { AcceptInvitation } from "@/components/auth/accept-invitation";

export const metadata: Metadata = { title: "Crear mi cuenta", robots: { index: false } };

export default function InvitationPage() {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-12">
      <AcceptInvitation />
    </main>
  );
}
