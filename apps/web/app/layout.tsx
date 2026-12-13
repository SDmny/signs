import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible } from "next/font/google";
import { AppHeader } from "@/components/layout/app-header";
import { AccountProvider } from "@/lib/auth/account-provider";
import { DataProvider } from "@/lib/data/provider";
import "./globals.css";

// Atkinson Hyperlegible: tipografía diseñada para lectura fácil (baja visión).
const font = Atkinson_Hyperlegible({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-atkinson" });

export const metadata: Metadata = {
  title: { default: "Señas · LSM para salud y emergencias", template: "%s · Señas" },
  description: "Beta: captura de datos de Lengua de Señas Mexicana y simulador de diálogos para personal de salud, emergencias y DIF.",
};

export const viewport: Viewport = { themeColor: "#0f766e" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-MX" className={`${font.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-slate-50 text-slate-900">
        <DataProvider>
          <AccountProvider>
            <AppHeader />
            <div id="contenido" className="flex flex-1 flex-col">
              {children}
            </div>
          </AccountProvider>
        </DataProvider>
      </body>
    </html>
  );
}
