import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "OptiSnap — Photo Metadata Manager",
  description:
    "Generate search-friendly metadata for your photos, publish-ready captions for six platforms, and export the image with SEO metadata embedded inside the file itself.",
  keywords: ["photo metadata", "SEO", "XMP", "alt text", "social captions", "OptiSnap"],
  icons: {
    icon: "/optisnap-icon.svg",
    apple: "/optisnap-icon.svg",
  },
  openGraph: {
    title: "OptiSnap — Photo Metadata Manager",
    description: "Make every photo findable: metadata, captions and embedded XMP in one workflow.",
    siteName: "OptiSnap",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#0b1220",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-background text-foreground`}
      >
        {children}
        <Toaster position="top-right" />
      </body>
    </html>
  );
}
