import type { Metadata } from "next";
import { MyAccount } from "@/components/auth/my-account";

export const metadata: Metadata = { title: "Mi cuenta" };

export default function AccountPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8">
      <MyAccount />
    </main>
  );
}
