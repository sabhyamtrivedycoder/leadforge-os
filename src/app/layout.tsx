import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import "@/app/globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "LeadForge OS | Multi-Mode Lead Generation Platform",
  description:
    "Lead generation and intelligence operating system spanning 10 industry categories and Manual, Semi-Automatic (HITL), and Fully Automatic (Autopilot) workflows.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="font-sans bg-[#F7F7F5] text-[#141413]">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
