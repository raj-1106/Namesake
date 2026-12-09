import type { Metadata } from "next";
import { Barlow_Semi_Condensed, Geist_Mono, Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "./components/providers";
import { AppHeader } from "./components/app-header";
import { SampleBanner } from "./components/namesake/sample-banner";
import { SiteFooter } from "./components/namesake/site-footer";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const heading = Barlow_Semi_Condensed({
  variable: "--font-barlow",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Namesake: Say my name.",
  description:
    "See when a coin uses your name, and say publicly that it is not yours.",
  icons: {
    icon: "/icon.svg",
    shortcut: "/icon.svg",
    apple: "/icon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${heading.variable} ${geistMono.variable}`}
    >
      <body className="antialiased">
        <Providers>
          <div className="grain flex min-h-screen flex-col bg-background text-foreground">
            <a
              href="#main"
              className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-background focus:px-4 focus:py-3"
            >
              Skip to content
            </a>
            <AppHeader />
            <SampleBanner />
            <main id="main" tabIndex={-1} className="flex-1 px-4 py-8 sm:py-12">
              {children}
            </main>
            <SiteFooter />
          </div>
        </Providers>
      </body>
    </html>
  );
}
