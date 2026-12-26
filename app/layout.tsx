import type { Metadata, Viewport } from "next";
import { Big_Shoulders, Cinzel, Finger_Paint, IBM_Plex_Mono, Inter, Rye, Source_Serif_4 } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";

import { PageFloor } from "@/components/page-floor";
import { PageSnap } from "@/components/page-snap";
import "./globals.css";

const display = Cinzel({
  subsets: ["latin"],
  weight: ["600", "700", "900"],
  variable: "--font-display",
  display: "swap",
});

const reel = Big_Shoulders({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-reel",
  display: "swap",
  adjustFontFallback: false,
});

const readout = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-readout",
  display: "swap",
});

const flap = Inter({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--font-flap",
  display: "swap",
});

const nameplate = Rye({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-nameplate",
  display: "swap",
});

const body = Source_Serif_4({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-body",
  display: "swap",
});

const fingerPaint = Finger_Paint({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-finger-paint",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Bull-lion.app: The whimsical bullion spot calculator",
  description:
    "A steampunk slot machine that turns live gold, silver, platinum, palladium, and copper spot prices into a melt value.",
};

export const viewport: Viewport = {
  themeColor: "#140e0a",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-compact="3"
      data-plate="d3"
      data-orn="14a"
      data-bars="long"
      data-gearscale="1.2"
      data-ball="ruby"
      className={`${display.variable} ${nameplate.variable} ${reel.variable} ${readout.variable} ${body.variable} ${flap.variable} ${fingerPaint.variable} h-full antialiased`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              'try{if(localStorage.getItem("bull-lion:steam-hint-dismissed")==="1")document.documentElement.setAttribute("data-shutter-awake","1")}catch(e){}',
          }}
        />
      </head>
      <body className="min-h-full">
        <PageSnap />
        <div className="page-snap" data-snap="top" />
        {children}
        <div className="page-snap" data-snap="bottom" />
        <PageFloor />
        <Analytics />
      </body>
    </html>
  );
}
