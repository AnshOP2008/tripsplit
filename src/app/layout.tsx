import type { Metadata, Viewport } from "next";
import { Inter, Poppins } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});
const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://tripsplit-gdg.vercel.app"),
  title: { default: "TripSplit: plan group trips, split costs fairly", template: "%s · TripSplit" },
  description:
    "Plan multi-stop group trips together, track shared expenses as you go, and settle up fairly with the fewest payments. Handles late joiners, early leavers and partial participation.",
  applicationName: "TripSplit",
  manifest: "/manifest.webmanifest",
  openGraph: {
    title: "TripSplit: plan the route, split the bill, stay friends",
    description: "Collaborative group trip planner with smart expense settlement.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "TripSplit",
    description: "Plan the route. Split the bill. Stay friends.",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FFFDF5" },
    { media: "(prefers-color-scheme: dark)", color: "#111110" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${poppins.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <a
          href="#main"
          className="sr-only z-[100] rounded-[10px] border-2 border-foreground bg-primary px-4 py-2 font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
        >
          Skip to content
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
