import type { Metadata, Viewport } from "next";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/inter";
import Providers from "./providers";
import "./globals.css";


export const metadata: Metadata = {
  title: "Semester · a semester, funded together",
  description: "Your family funds your semester together. One link, any crypto they hold, a prepaid weekly allowance.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#fbf8f2" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh">
        <Providers>
          <div className="flex min-h-dvh flex-col">{children}</div>
        </Providers>
      </body>
    </html>
  );
}
