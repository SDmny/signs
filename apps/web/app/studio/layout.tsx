import type { Metadata } from "next";
import { StudioShell } from "@/components/layout/studio-nav";

export const metadata: Metadata = { title: "Data Studio" };

export default function StudioLayout({ children }: LayoutProps<"/studio">) {
  return <StudioShell>{children}</StudioShell>;
}
