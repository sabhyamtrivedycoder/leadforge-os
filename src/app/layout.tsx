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
  title: "LeadForge — Find Real Leads Faster",
  description:
    "Focused lead discovery and outreach platform across Manual, Semi-Auto, and Automated workflows. Start with 10 free leads after login.",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: "LeadForge — Find Real Leads Faster",
    description:
      "Multi-category lead generation across Manual, Semi-Auto, and Automated workflows.",
    images: ["/logo-mark.png"],
  },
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
