import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Registro central de PP2",
  description:
    "Padrón de usuarios común a todos los proyectos de Prácticas Profesionalizantes 2 — ISFT N°177",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
