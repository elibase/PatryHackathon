import "./globals.css";
import type { ReactNode } from "react";

export const metadata = {
  title: "Relay | Outstanding items",
  icons: { icon: { url: "/relay.svg", type: "image/svg+xml", sizes: "any" } },
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
