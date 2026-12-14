import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { AppUpdatePrompt } from "@/components/app-update-prompt";
import { CapacitorAuthDeepLink } from "@/components/capacitor/auth-deeplink";

import { AuthProvider } from "@/components/auth/auth-provider";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { ThemeScript } from "@/components/theme/theme-script";

import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Kraftwood Factory",
  description: "Kraftwood factory",
  icons: {
    icon: [{ url: "/kraftwood_logo.svg", type: "image/svg+xml" }],
    apple: [{ url: "/kraftwood_logo.svg", type: "image/svg+xml" }],
    shortcut: "/kraftwood_logo.svg",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`h-full antialiased ${inter.variable}`} suppressHydrationWarning>
      <body className="min-h-full flex flex-col font-sans">
        <ThemeScript />
        <ThemeProvider>
          <AuthProvider><CapacitorAuthDeepLink/><AppUpdatePrompt/>{children}</AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
