import type { MetadataRoute } from "next";

/** Manifiesto de la PWA: permite instalar la app (AD-01). El modo sin conexión llega con la Historia 2.5. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Señas · LSM para salud y emergencias",
    short_name: "Señas",
    description: "Beta de captura de LSM y simulador de diálogos.",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#0f766e",
    lang: "es-MX",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
