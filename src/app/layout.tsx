import "@fontsource-variable/inter";
import "@fontsource-variable/manrope";
import "./globals.css";
import type { Viewport } from "next";
export const viewport: Viewport = { themeColor: "#101d35", width: "device-width", initialScale: 1 };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en-IN"><body>{children}</body></html>;
}
