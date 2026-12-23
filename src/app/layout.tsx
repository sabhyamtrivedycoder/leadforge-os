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
  title: "LeadForge — Focused Lead Discovery & Outreach Workspace",
  description:
    "Honest, multi-category lead generation across Manual, Semi-Auto, and Automated workflows. Start with 10 free leads after login.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="font-sans bg-[#F8F8F7] text-[#18181B]">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
