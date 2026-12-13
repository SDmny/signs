import type { Metadata } from "next";
import { Suspense } from "react";
import { SignInForm } from "@/components/auth/sign-in-form";

export const metadata: Metadata = { title: "Iniciar sesión" };

export default function SignInPage() {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-12">
      <Suspense>
        <SignInForm />
      </Suspense>
    </main>
  );
}
