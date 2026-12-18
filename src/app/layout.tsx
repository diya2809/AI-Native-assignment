import type { Metadata, Viewport } from "next";
import { Inter, Instrument_Serif } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

const serif = Instrument_Serif({ variable: "--font-serif", subsets: ["latin"], weight: "400" });

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://ajaia-docs.amplify.app";
const description = "A simple editor to write, format, import and share documents with your team.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "DocFlow — write, share and import documents", template: "%s · DocFlow" },
  description,
  applicationName: "DocFlow",
  keywords: ["document editor", "collaboration", "markdown import"],
  authors: [{ name: "Diya Shah", url: "https://github.com/diya2809" }],
  creator: "Diya Shah",
  formatDetection: { telephone: false },
  openGraph: {
    type: "website",
    siteName: "DocFlow",
    locale: "en_US",
    title: "DocFlow — write, share and import documents",
    description,
  },
  twitter: {
    card: "summary_large_image",
    title: "DocFlow — write, share and import documents",
    description,
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#faf9fb",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${serif.variable} h-full`}>
      <body className="flex min-h-full flex-col bg-paper font-sans text-ink">{children}</body>
    </html>
  );
}
